<?php

namespace App\Console\Commands;

use App\Http\Controllers\LeanController;
use App\Models\LeanIssue;
use App\Services\ReporterWhatsAppOutboxService;
use App\Services\TicketNotificationService;
use App\Services\WhatsAppTemplateService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class CheckLeanIssueEscalationsCommand extends Command
{
    protected $signature = 'lean:check-escalations';

    protected $description = 'Check active lean issues without progress updates for 1h (Supervisor WA DM with failover) and 3h (Owner WA escalation)';

    public const GROUP_ESCALATION_MINUTES = 60;
    public const OWNER_ESCALATION_MINUTES = 180;
    public const STALE_PENDING_HOURS = 24;

    public function handle(): int
    {
        $tz = config('app.timezone', 'UTC');
        $now = Carbon::now($tz);
        $groupThreshold = $now->copy()->subMinutes(self::GROUP_ESCALATION_MINUTES);
        $ownerThreshold = $now->copy()->subMinutes(self::OWNER_ESCALATION_MINUTES);

        $ownerPhones = $this->resolveOwnerPhones();

        // Active tickets whose timer is running (open or in_progress; pending and active 2-stage transfers are paused, resolved is stopped)
        $candidates = LeanIssue::query()
            ->whereIn('status', ['open', 'in_progress'])
            ->whereNull('pending_transfer')
            ->where(function ($q) use ($groupThreshold, $ownerThreshold) {
                $q->where(function ($q1) use ($groupThreshold) {
                    $q1->whereNull('group_escalated_at')
                       ->whereRaw('COALESCE(last_progress_at, created_at) <= ?', [$groupThreshold->toDateTimeString()]);
                })->orWhere(function ($q2) use ($ownerThreshold) {
                    $q2->whereNull('owner_escalated_at')
                       ->whereRaw('COALESCE(last_progress_at, created_at) <= ?', [$ownerThreshold->toDateTimeString()]);
                });
            })
            ->orderBy('id')
            ->get();

        $groupSent = 0;
        $ownerSent = 0;

        foreach ($candidates as $issue) {
            $anchor = $issue->last_progress_at
                ? $issue->last_progress_at->copy()->setTimezone($tz)
                : $issue->created_at->copy()->setTimezone($tz);

            $idleMinutes = (int) floor($anchor->diffInMinutes($now, false));
            if ($idleMinutes < self::GROUP_ESCALATION_MINUTES) {
                continue;
            }

            $issueCode = LeanController::formatIssueCode($issue);
            $targetDepts = is_array($issue->target_departments) && !empty($issue->target_departments)
                ? $issue->target_departments
                : ['Umum'];
            $deptDisplay = LeanController::formatDepartmentList($targetDepts);
            $idleFormatted = $this->formatMinutesIndonesian($idleMinutes);
            $createdWib = $issue->created_at
                ? $issue->created_at->copy()->setTimezone('Asia/Jakarta')->format('d M Y, H:i') . ' WIB'
                : '-';
            $lastUpdateWib = $anchor->copy()->setTimezone('Asia/Jakarta')->format('d M Y, H:i') . ' WIB';
            $statusLabel = $issue->status === 'in_progress'
                ? 'Sedang Dikerjakan (In Progress — belum ada update baru)'
                : 'Open (Belum Ditangani)';
            $workersLine = !empty($issue->claimed_by_name)
                ? "\n• *Petugas:* {$issue->claimed_by_name}"
                : '';

            $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");

            // Stage 1: >= 1 hour without update -> notify active department Supervisor(s) directly via WA DM (with auto-failover to another active Supervisor or Admin)
            if ($issue->group_escalated_at === null && $idleMinutes >= self::GROUP_ESCALATION_MINUTES) {
                $spvResult = TicketNotificationService::notifyDepartmentSupervisor($issue, 'escalation_1h', [
                    'issueCode'     => $issueCode,
                    'idleFormatted' => $idleFormatted,
                    'lastUpdateWib' => $lastUpdateWib,
                    'statusLabel'   => $statusLabel,
                    'workersLine'   => $workersLine,
                ]);

                if ($spvResult['sent'] || !empty($spvResult['queued'])) {
                    $recipientNames = !empty($spvResult['recipients']) ? implode(', ', $spvResult['recipients']) : 'Supervisor';
                    $targetRoleLabel = $spvResult['is_fallback'] ? 'Admin (Failover Supervisor)' : 'Supervisor';
                    $deliverySuffix = $spvResult['sent'] ? 'terkirim otomatis' : 'diantrekan otomatis (bot offline)';
                    $escalationEntry = [
                        'id'         => uniqid('log_', true),
                        'type'       => 'escalation_group',
                        'actor'      => 'Sistem Timer Otomatis',
                        'actor_dept' => $deptDisplay,
                        'message'    => "Eskalasi 1 jam tanpa kabar ({$idleFormatted}) {$deliverySuffix} ke WhatsApp {$targetRoleLabel} ({$recipientNames}).",
                        'created_at' => $now->copy()->setTimezone('Asia/Jakarta')->toIso8601String(),
                    ];

                    $persisted = DB::transaction(function () use ($issue, $now, $escalationEntry) {
                        $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->first();
                        if (!$locked || $locked->group_escalated_at !== null) {
                            return null;
                        }

                        $freshLogs = is_array($locked->progress_logs) ? $locked->progress_logs : [];
                        $freshLogs[] = $escalationEntry;
                        $newCount = (int) ($locked->escalation_group_count ?? 0) + 1;

                        LeanIssue::whereKey($locked->id)
                            ->whereNull('group_escalated_at')
                            ->update([
                                'group_escalated_at'     => $now,
                                'escalation_group_count' => $newCount,
                                'progress_logs'          => json_encode($freshLogs),
                            ]);

                        return ['count' => $newCount, 'logs' => $freshLogs];
                    });

                    if ($persisted !== null) {
                        $issue->group_escalated_at = $now;
                        $issue->escalation_group_count = $persisted['count'];
                        $issue->progress_logs = $persisted['logs'];
                        $groupSent++;
                    }
                } else {
                    Log::warning("[lean:check-escalations] Failed sending 1h supervisor DM escalation for ticket #{$issueCode} (ID {$issue->id}). Will retry next cycle.");
                }
            }

            // Stage 2: >= 3 hours without update -> notify Owner directly via WhatsApp
            if ($issue->owner_escalated_at === null && $idleMinutes >= self::OWNER_ESCALATION_MINUTES) {
                if (empty($ownerPhones)) {
                    Log::warning("[lean:check-escalations] Owner WhatsApp number is not configured (services.bot.owner_whatsapp); skipping 3h owner escalation for ticket #{$issueCode}.");
                    continue;
                }

                $ownerMessage = WhatsAppTemplateService::render('escalation_owner_3h', [
                    'issue_code'      => $issueCode,
                    'title'           => (string) $issue->title,
                    'location'        => (string) ($issue->location ?: '-'),
                    'department'      => $deptDisplay,
                    'reporter_name'   => (string) ($issue->reporter_name ?: 'Staf'),
                    'status_label'    => $statusLabel,
                    'workers'         => (string) ($issue->claimed_by_name ?? ''),
                    'created_wib'     => $createdWib,
                    'last_update_wib' => $lastUpdateWib,
                    'idle_formatted'  => $idleFormatted,
                    'link'            => $tailscaleLink,
                ]);

                if ($ownerMessage === null) {
                    Log::info("[lean:check-escalations] Skipping 3h owner escalation for ticket #{$issueCode}: template escalation_owner_3h disabled.");
                    continue;
                }

                $anyOwnerDelivered = false;
                $anyOwnerQueued = false;
                $outbox = app(ReporterWhatsAppOutboxService::class);
                foreach ($ownerPhones as $phone) {
                    $ownerRes = $outbox->dispatchOrQueueDirect(
                        $phone,
                        $ownerMessage,
                        'escalation_owner',
                        $issue->id,
                        null,
                        $now
                    );
                    if ($ownerRes['sent']) {
                        $anyOwnerDelivered = true;
                    } elseif ($ownerRes['status'] === 'pending') {
                        $anyOwnerQueued = true;
                        Log::warning("[lean:check-escalations] Queued 3h owner escalation to {$phone} for ticket #{$issueCode} (ID {$issue->id}) while bot offline.");
                    } else {
                        Log::warning("[lean:check-escalations] Failed sending 3h owner escalation to {$phone} for ticket #{$issueCode} (ID {$issue->id}).");
                    }
                }

                if ($anyOwnerDelivered || $anyOwnerQueued) {
                    $ownerDeliverySuffix = $anyOwnerDelivered ? 'terkirim otomatis' : 'diantrekan otomatis (bot offline)';
                    $ownerEntry = [
                        'id'         => uniqid('log_', true),
                        'type'       => 'escalation_owner',
                        'actor'      => 'Sistem Timer Otomatis',
                        'actor_dept' => 'Owner',
                        'message'    => "Eskalasi 3 jam tanpa kabar ({$idleFormatted}) {$ownerDeliverySuffix} ke WhatsApp Owner.",
                        'created_at' => $now->copy()->setTimezone('Asia/Jakarta')->toIso8601String(),
                    ];

                    $persisted = DB::transaction(function () use ($issue, $now, $ownerEntry) {
                        $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->first();
                        if (!$locked || $locked->owner_escalated_at !== null) {
                            return null;
                        }

                        $freshLogs = is_array($locked->progress_logs) ? $locked->progress_logs : [];
                        $freshLogs[] = $ownerEntry;
                        $newCount = (int) ($locked->escalation_owner_count ?? 0) + 1;

                        LeanIssue::whereKey($locked->id)
                            ->whereNull('owner_escalated_at')
                            ->update([
                                'owner_escalated_at'     => $now,
                                'escalation_owner_count' => $newCount,
                                'progress_logs'          => json_encode($freshLogs),
                            ]);

                        return ['count' => $newCount, 'logs' => $freshLogs];
                    });

                    if ($persisted !== null) {
                        $issue->owner_escalated_at = $now;
                        $issue->escalation_owner_count = $persisted['count'];
                        $issue->progress_logs = $persisted['logs'];
                        $ownerSent++;
                    }
                }
            }
        }

        // Stage 3: Stale Pending tickets (>= 24h in Pending without reminder in last 24h)
        $pendingThreshold = $now->copy()->subHours(self::STALE_PENDING_HOURS);
        $stalePendingCandidates = LeanIssue::query()
            ->where('status', 'pending')
            ->whereRaw('COALESCE(pending_since, updated_at) <= ?', [$pendingThreshold->toDateTimeString()])
            ->where(function ($q) use ($pendingThreshold) {
                $q->whereNull('pending_reminded_at')
                    ->orWhere('pending_reminded_at', '<=', $pendingThreshold->toDateTimeString());
            })
            ->orderBy('id')
            ->get();

        $pendingSent = 0;
        foreach ($stalePendingCandidates as $pendingIssue) {
            $pAnchor = ($pendingIssue->pending_since ?: $pendingIssue->updated_at)->copy()->setTimezone($tz);
            $pendingHours = (int) floor($pAnchor->diffInHours($now, false));
            if ($pendingHours < self::STALE_PENDING_HOURS) {
                continue;
            }

            $spvPendingRes = TicketNotificationService::notifySupervisorStalePending($pendingIssue, $pendingHours);
            if ($spvPendingRes['sent'] || !empty($spvPendingRes['queued'])) {
                $recipientNames = !empty($spvPendingRes['recipients']) ? implode(', ', $spvPendingRes['recipients']) : 'Supervisor';
                $targetDepts = is_array($pendingIssue->target_departments) && !empty($pendingIssue->target_departments)
                    ? implode(', ', $pendingIssue->target_departments)
                    : 'Umum';
                $pendingDeliverySuffix = $spvPendingRes['sent'] ? 'terkirim otomatis' : 'diantrekan otomatis (bot offline)';
                $pendingEntry = [
                    'id'         => uniqid('log_', true),
                    'type'       => 'pending_reminder',
                    'actor'      => 'Sistem Timer Otomatis',
                    'actor_dept' => $targetDepts,
                    'message'    => "Pengingat Pending {$pendingHours} jam {$pendingDeliverySuffix} ke WhatsApp Supervisor ({$recipientNames}).",
                    'created_at' => $now->copy()->setTimezone('Asia/Jakarta')->toIso8601String(),
                ];

                $persisted = DB::transaction(function () use ($pendingIssue, $now, $pendingThreshold, $pendingEntry) {
                    $locked = LeanIssue::whereKey($pendingIssue->id)->lockForUpdate()->first();
                    if (!$locked || $locked->status !== 'pending') {
                        return false;
                    }
                    if ($locked->pending_reminded_at && $locked->pending_reminded_at->gt($pendingThreshold)) {
                        return false;
                    }

                    $freshLogs = is_array($locked->progress_logs) ? $locked->progress_logs : [];
                    $freshLogs[] = $pendingEntry;

                    LeanIssue::whereKey($locked->id)->update([
                        'pending_reminded_at' => $now,
                        'progress_logs'       => json_encode($freshLogs),
                    ]);

                    return true;
                });

                if ($persisted) {
                    $pendingSent++;
                }
            } else {
                $issueCode = LeanController::formatIssueCode($pendingIssue);
                Log::warning("[lean:check-escalations] Failed sending 24h stale-pending reminder for ticket #{$issueCode} (ID {$pendingIssue->id}).");
            }
        }

        $this->info("Checked {$candidates->count()} candidate(s): {$groupSent} group reminder(s), {$ownerSent} owner escalation(s), {$pendingSent} stale-pending reminder(s) sent.");

        return self::SUCCESS;
    }

    /**
     * Resolve configured Owner WhatsApp number(s) (supports comma-separated list).
     *
     * @return array<int, string>
     */
    protected function resolveOwnerPhones(): array
    {
        $raw = (string) config('services.bot.owner_whatsapp', '08113861133');
        $parts = array_filter(array_map('trim', explode(',', $raw)), fn (string $v) => $v !== '');
        return array_values(array_unique($parts));
    }

    protected function formatMinutesIndonesian(int $minutes): string
    {
        if ($minutes < 60) {
            return "{$minutes} menit";
        }

        $hours = intdiv($minutes, 60);
        $mins = $minutes % 60;
        if ($mins === 0) {
            return "{$hours} jam";
        }

        return "{$hours} jam {$mins} menit";
    }
}
