<?php

namespace App\Services;

use App\Models\ApprovalTicket;
use App\Models\DashboardNotification;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class TicketNotificationService
{
    /**
     * Resolve public Tailscale application URL for clickable links in WhatsApp messages.
     */
    public static function getTailscaleAppUrl(?string $path = null): string
    {
        $base = rtrim((string) (config('telunas.public_url') ?: config('app.url', 'http://localhost')), '/');
        if (!empty($path)) {
            $path = '/' . ltrim($path, '/');
            return $base . $path;
        }
        return $base;
    }

    /**
     * Notify running WhatsApp Bot V2 to immediately reload departments catalog & re-sync group routing.
     */
    public static function triggerBotDepartmentSync(): void
    {
        try {
            Http::withHeaders([
                'X-Bot-Key' => config('services.bot.api_key'),
            ])->connectTimeout(1)->timeout(2)->post(self::botBaseUrl() . '/sync-departments');
        } catch (\Throwable $e) {
            Log::info('WhatsApp bot department sync trigger skipped (bot offline / unreachable): ' . $e->getMessage());
        }
    }

    /**
     * Resolve configured WhatsApp Bot HTTP base URL.
     */
    protected static function botBaseUrl(): string
    {
        $port = (int) config('services.bot.port', 3000);
        if ($port <= 0 || $port > 65535) {
            $port = 3000;
        }

        return "http://127.0.0.1:{$port}";
    }

    /**
     * Translate raw transport / HTTP / Baileys delivery errors into concise user-facing text
     * without leaking cURL URLs or technical stack strings to the toast UI.
     */
    public static function humanizeDeliveryError(?string $rawError, ?int $status = null, bool $isEn = false): string
    {
        $rawLower = strtolower(trim((string) ($rawError ?? '')));

        if (
            str_contains($rawLower, 'curl error 7')
            || str_contains($rawLower, 'could not connect')
            || str_contains($rawLower, 'connection refused')
            || str_contains($rawLower, 'failed to connect')
        ) {
            return $isEn
                ? 'WhatsApp bot is offline or not running'
                : 'Bot WhatsApp sedang mati atau tidak aktif';
        }

        if (
            str_contains($rawLower, 'curl error 28')
            || str_contains($rawLower, 'timed out')
            || str_contains($rawLower, 'timeout')
        ) {
            return $isEn
                ? 'WhatsApp bot timed out while sending'
                : 'Bot WhatsApp timeout saat mengirim pesan';
        }

        if (
            $status === 503
            || str_contains($rawLower, 'http 503')
            || str_contains($rawLower, 'socket not connected')
            || str_contains($rawLower, 'socket closed')
            || str_contains($rawLower, 'not connected')
        ) {
            return $isEn
                ? 'WhatsApp bot is not connected to WhatsApp'
                : 'Bot WhatsApp belum tersambung ke WhatsApp';
        }

        if (
            $status === 401
            || str_contains($rawLower, 'http 401')
            || str_contains($rawLower, 'unauthorized')
        ) {
            return $isEn
                ? 'WhatsApp bot authentication failed'
                : 'Autentikasi bot WhatsApp gagal';
        }

        if (
            $status === 400
            || str_contains($rawLower, 'http 400')
            || str_contains($rawLower, 'invalid phone')
            || str_contains($rawLower, 'kosong atau tidak valid')
        ) {
            return $isEn
                ? 'Invalid reporter WhatsApp number'
                : 'Nomor WhatsApp pelapor tidak valid';
        }

        return $isEn
            ? 'WhatsApp bot could not deliver the message'
            : 'Bot WhatsApp gagal mengirim pesan';
    }

    /**
     * Send direct WhatsApp message via bot with structured delivery result.
     *
     * @return array{ok: bool, permanent: bool, error: ?string, status: ?int}
     */
    public static function sendWhatsAppDetailed(string $phone, string $message): array
    {
        $cleanPhone = preg_replace('/[^0-9]/', '', $phone);
        if (empty($cleanPhone) || strlen($cleanPhone) < 8) {
            return [
                'ok'        => false,
                'permanent' => true,
                'error'     => 'Nomor WhatsApp pelapor kosong atau tidak valid.',
                'status'    => null,
            ];
        }

        if (str_starts_with($cleanPhone, '0')) {
            $cleanPhone = '62' . substr($cleanPhone, 1);
        } elseif (str_starts_with($cleanPhone, '8')) {
            $cleanPhone = '62' . $cleanPhone;
        }

        try {
            $response = Http::withHeaders([
                'X-Bot-Key' => config('services.bot.api_key'),
            ])->connectTimeout(2)->timeout(8)->post(self::botBaseUrl() . '/notify-direct', [
                'phone'   => $cleanPhone,
                'message' => $message,
            ]);

            if ($response->successful()) {
                return [
                    'ok'        => true,
                    'permanent' => false,
                    'error'     => null,
                    'status'    => $response->status(),
                ];
            }

            $status = $response->status();
            $bodySnippet = trim(mb_substr($response->body(), 0, 200));
            $isPermanent = $status === 400;

            Log::warning("WhatsApp direct notification failed (HTTP {$status}): {$bodySnippet}");

            return [
                'ok'        => false,
                'permanent' => $isPermanent,
                'error'     => $bodySnippet !== '' ? "HTTP {$status}: {$bodySnippet}" : "HTTP {$status}",
                'status'    => $status,
            ];
        } catch (\Throwable $e) {
            $errMsg = mb_substr($e->getMessage(), 0, 200);
            Log::warning("WhatsApp direct notification skipped (bot offline / unreachable): " . $errMsg);

            return [
                'ok'        => false,
                'permanent' => false,
                'error'     => $errMsg !== '' ? $errMsg : 'Bot WhatsApp offline atau tidak dapat dijangkau.',
                'status'    => null,
            ];
        }
    }

    /**
     * Send direct WhatsApp message via bot, queueing into the 72h outbox on transient/offline failure unless disabled.
     */
    public static function sendWhatsApp(
        string $phone,
        string $message,
        bool $queueOnFailure = true,
        string $eventType = 'direct',
        ?int $leanIssueId = null
    ): bool {
        $res = self::sendWhatsAppDetailed($phone, $message);
        if (!$res['ok'] && !$res['permanent'] && $queueOnFailure) {
            try {
                app(ReporterWhatsAppOutboxService::class)->enqueueDirect(
                    $phone,
                    $message,
                    $eventType,
                    $leanIssueId,
                    null,
                    now(),
                    $res['error']
                );
            } catch (\Throwable $e) {
                Log::warning('Failed queueing offline direct WhatsApp message: ' . $e->getMessage());
            }
        }
        return $res['ok'];
    }

    /**
     * Send group WhatsApp notification via bot (/notify endpoint) with detailed failure metadata.
     *
     * @return array{ok: bool, permanent: bool, error: ?string, status: ?int}
     */
    public static function sendWhatsAppGroupDetailed(array $payload): array
    {
        $message = trim((string) ($payload['message'] ?? ''));
        if ($message === '') {
            return [
                'ok'        => false,
                'permanent' => true,
                'error'     => 'Pesan grup WhatsApp kosong.',
                'status'    => null,
            ];
        }

        try {
            $response = Http::withHeaders([
                'X-Bot-Key' => config('services.bot.api_key'),
            ])->connectTimeout(2)->timeout(8)->post(self::botBaseUrl() . '/notify', $payload);

            if ($response->successful()) {
                return [
                    'ok'        => true,
                    'permanent' => false,
                    'error'     => null,
                    'status'    => $response->status(),
                ];
            }

            $status = $response->status();
            $bodySnippet = trim(mb_substr($response->body(), 0, 300));
            $isPermanent = $status === 400;

            Log::warning("WhatsApp group notification failed (HTTP {$status}): {$bodySnippet}");

            return [
                'ok'        => false,
                'permanent' => $isPermanent,
                'error'     => $bodySnippet !== '' ? "HTTP {$status}: {$bodySnippet}" : "HTTP {$status}",
                'status'    => $status,
            ];
        } catch (\Throwable $e) {
            $errMsg = mb_substr($e->getMessage(), 0, 200);
            Log::warning("WhatsApp group notification skipped (bot offline / unreachable): " . $errMsg);

            return [
                'ok'        => false,
                'permanent' => false,
                'error'     => $errMsg !== '' ? $errMsg : 'Bot WhatsApp offline atau tidak dapat dijangkau.',
                'status'    => null,
            ];
        }
    }

    /**
     * Send group WhatsApp notification via bot (/notify endpoint).
     * Supports targeting departments, location groups, and broadcast generalGroupId fallback.
     */
    public static function sendWhatsAppGroup(
        array $payload,
        bool $queueOnFailure = true,
        string $eventType = 'group',
        ?int $leanIssueId = null
    ): bool {
        $res = self::sendWhatsAppGroupDetailed($payload);
        if (!$res['ok'] && !$res['permanent'] && $queueOnFailure) {
            try {
                app(ReporterWhatsAppOutboxService::class)->enqueueGroup(
                    $payload,
                    $eventType,
                    $leanIssueId,
                    now(),
                    $res['error']
                );
            } catch (\Throwable $e) {
                Log::warning('Failed queueing offline group WhatsApp message: ' . $e->getMessage());
            }
        }
        return $res['ok'];
    }

    /**
     * Validate Indonesian mobile phone format (08xx, 10-13 digits)
     */
    public static function isValidIndonesianMobile(?string $phone): bool
    {
        $clean = preg_replace('/[^0-9]/', '', (string)$phone);
        // Valid Indonesian mobile prefixes: 0811..0899, length 10 to 13 digits (or with 628: 11 to 14 digits)
        return (bool) preg_match('/^(?:08[1-9][0-9]{7,10}|628[1-9][0-9]{7,10}|8[1-9][0-9]{7,10})$/', $clean);
    }

    /**
     * Check if a phone number exists on WhatsApp via bot
     *
     * @return array{success: bool, bot_online: bool, exists: bool|null, message: string}
     */
    public static function checkWhatsAppNumber(?string $phone): array
    {
        $clean = preg_replace('/[^0-9]/', '', (string)$phone);
        if (empty($clean)) {
            return [
                'success' => false,
                'bot_online' => false,
                'exists' => null,
                'message' => 'Nomor telepon tidak boleh kosong.',
            ];
        }

        if (!self::isValidIndonesianMobile($clean)) {
            return [
                'success' => false,
                'bot_online' => false,
                'exists' => false,
                'message' => 'Format nomor tidak valid. Nomor seluler Indonesia harus diawali 08xx dengan panjang 10-13 digit.',
            ];
        }

        if (str_starts_with($clean, '0')) {
            $cleanPhone = '62' . substr($clean, 1);
        } elseif (str_starts_with($clean, '8')) {
            $cleanPhone = '62' . $clean;
        } else {
            $cleanPhone = $clean;
        }

        try {
            $response = Http::withHeaders([
                'X-Bot-Key' => config('services.bot.api_key'),
            ])->connectTimeout(2)->timeout(3)->post(self::botBaseUrl() . '/api/check-number', [
                'phone' => $cleanPhone,
            ]);

            if ($response->successful()) {
                $data = $response->json();
                $botOnline = (bool)($data['botOnline'] ?? false);
                $exists = isset($data['exists']) ? (bool)$data['exists'] : null;

                if (!$botOnline) {
                    return [
                        'success' => true,
                        'bot_online' => false,
                        'exists' => null,
                        'message' => 'Bot WhatsApp sedang offline.',
                    ];
                }

                return [
                    'success' => true,
                    'bot_online' => true,
                    'exists' => $exists,
                    'message' => $exists 
                        ? 'Nomor terdaftar dan aktif di WhatsApp.' 
                        : 'Nomor ini tidak terdaftar di WhatsApp. Pastikan nomor sudah aktif.',
                ];
            }

            return [
                'success' => false,
                'bot_online' => false,
                'exists' => null,
                'message' => 'Gagal menghubungi bot WhatsApp (Server Error).',
            ];
        } catch (\Throwable $e) {
            Log::info("WhatsApp number check skipped (bot offline / unreachable): " . $e->getMessage());
            return [
                'success' => true,
                'bot_online' => false,
                'exists' => null,
                'message' => 'Bot WhatsApp sedang offline.',
            ];
        }
    }

    /**
     * Create Dashboard Notification
     */
    public static function createDashboardNotification(array $data): DashboardNotification
    {
        return DashboardNotification::create([
            'user_id' => $data['user_id'] ?? null,
            'department' => $data['department'] ?? null,
            'role_target' => $data['role_target'] ?? null,
            'type' => $data['type'] ?? 'ticket_request',
            'title' => $data['title'],
            'message' => $data['message'],
            'link' => $data['link'] ?? null,
            'is_read' => false,
        ]);
    }

    /**
     * Notify HODs when a new registration or request is made in their department
     */
    public static function notifyHods(ApprovalTicket $ticket, string $actionTitle): void
    {
        $deptDisplay = \App\Http\Controllers\LeanController::formatDepartmentDisplay($ticket->department);
        // 1. In-app notification for HODs of the department
        self::createDashboardNotification([
            'department' => $ticket->department,
            'role_target' => 'hod',
            'type' => 'ticket_request',
            'title' => "Tiket Baru: {$actionTitle} ({$ticket->ticket_number})",
            'message' => "Staf {$ticket->staff_name} mengajukan {$ticket->type} di departemen {$deptDisplay}. Perlu tinjauan HOD.",
            'link' => "/tickets?id={$ticket->id}",
        ]);

        // 2. Direct WhatsApp to HODs if enabled
        $hods = User::hodsOfDepartment($ticket->department)
            ->where('notify_whatsapp_tickets', true)
            ->whereNotNull('whatsapp_number')
            ->get();

        $ticketLink = self::getTailscaleAppUrl("/tickets?id={$ticket->id}");

        foreach ($hods as $hod) {
            $msg = "🔔 *Pemberitahuan Tiket Menunggu Tinjauan HOD*\n\n"
                 . "Tipe: *{$actionTitle}*\n"
                 . "Nomor Tiket: *{$ticket->ticket_number}*\n"
                 . "Staf: *{$ticket->staff_name}*\n"
                 . "Departemen: *{$deptDisplay}*\n\n"
                 . "Silakan masuk ke Web Dashboard untuk meninjau dan memberikan persetujuan:\n"
                 . "🔗 {$ticketLink}";
            self::sendWhatsApp($hod->whatsapp_number, $msg);
        }
    }

    /**
     * Resolve active supervisors for a department with automatic failover if a supervisor resigns / is inactive.
     *
     * @param string $department
     * @return array{recipients: \Illuminate\Support\Collection, is_fallback: bool, fallback_reason: ?string}
     */
    public static function resolveActiveSupervisors(string $department): array
    {
        $cleanDept = trim($department);
        if ($cleanDept === '') {
            $cleanDept = 'Umum';
        }

        // 1. Search for active supervisor(s) in the target department
        $supervisors = User::supervisorsOfDepartment($cleanDept)
            ->whereNotNull('whatsapp_number')
            ->where('whatsapp_number', '!=', '')
            ->get();

        if ($supervisors->isNotEmpty()) {
            return [
                'recipients'      => $supervisors,
                'is_fallback'     => false,
                'fallback_reason' => null,
            ];
        }

        // 2. Check if there were supervisors who resigned / are inactive in this department
        $resignedSupervisors = User::where('is_hod', true)
            ->where('is_active', false)
            ->where(function ($q) use ($cleanDept) {
                $q->whereRaw('LOWER(department) = ?', [strtolower($cleanDept)])
                  ->orWhere('department', 'like', "%{$cleanDept}%");
            })
            ->pluck('name')
            ->toArray();

        $deptLabel = \App\Http\Controllers\LeanController::formatDepartmentDisplay($cleanDept);
        $fallbackReason = !empty($resignedSupervisors)
            ? "Supervisor departemen {$deptLabel} (" . implode(', ', $resignedSupervisors) . ") saat ini tidak aktif / telah resign. Notifikasi dialihkan otomatis ke Administrator."
            : "Departemen {$deptLabel} belum memiliki supervisor aktif. Notifikasi dialihkan otomatis ke Administrator.";

        // 3. Fallback to active Admins so no ticket notice is ever lost
        $admins = User::where('role', 'admin')
            ->where('is_active', true)
            ->whereNotNull('whatsapp_number')
            ->where('whatsapp_number', '!=', '')
            ->get();

        return [
            'recipients'      => $admins,
            'is_fallback'     => true,
            'fallback_reason' => $fallbackReason,
        ];
    }

    /**
     * Send direct WhatsApp DM & in-app dashboard notification to active Supervisor(s) of target department(s)
     * exclusively on 1-hour progress escalation (no DM spam on new issue creation),
     * with automatic failover to another active supervisor or Admin if a supervisor resigned/is inactive.
     *
     * @param mixed $issue
     * @param string $action
     * @param array<string, mixed> $context
     * @return array{sent: bool, recipients: array<int, string>, is_fallback: bool}
     */
    public static function notifyDepartmentSupervisor($issue, string $action = 'escalation_1h', array $context = []): array
    {
        $targetDepts = is_array($issue->target_departments) && !empty($issue->target_departments)
            ? array_values(array_unique(array_filter(array_map('trim', $issue->target_departments))))
            : [trim((string) ($issue->department ?? 'Umum')) ?: 'Umum'];

        $deptDisplay = \App\Http\Controllers\LeanController::formatDepartmentList($targetDepts);
        $issueCode = $context['issueCode'] ?? \App\Http\Controllers\LeanController::formatIssueCode($issue);
        $tailscaleLink = self::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $location = $issue->location ?: '-';
        $reporter = $issue->reporter_name ?: 'Staf';
        $reporterDept = $issue->reporter_dept ? ' (' . \App\Http\Controllers\LeanController::formatDepartmentDisplay($issue->reporter_dept) . ')' : '';
        $idleFormatted = $context['idleFormatted'] ?? '1 jam';
        $lastUpdateWib = $context['lastUpdateWib'] ?? '-';
        $statusLabel = $context['statusLabel'] ?? ($issue->status === 'in_progress'
            ? 'Sedang Dikerjakan (In Progress — belum ada update baru)'
            : 'Open (Belum Ditangani)');
        $workersLine = $context['workersLine'] ?? (!empty($issue->claimed_by_name) ? "\n• *Petugas:* {$issue->claimed_by_name}" : '');

        $notifiedUserIds = [];
        $notifiedNames = [];
        $anyDelivered = false;
        $anyQueued = false;
        $anyFallback = false;

        foreach ($targetDepts as $targetDept) {
            $resolved = self::resolveActiveSupervisors($targetDept);
            $recipients = $resolved['recipients'];
            $isFallback = (bool) $resolved['is_fallback'];
            $fallbackReason = $resolved['fallback_reason'];

            if ($isFallback) {
                $anyFallback = true;
            }

            if ($recipients->isEmpty()) {
                Log::warning("[Supervisor Escalation] No active supervisor or admin found with WhatsApp number for dept {$targetDept} (ticket #{$issueCode})");
                continue;
            }

            foreach ($recipients as $recipient) {
                if (isset($notifiedUserIds[$recipient->id])) {
                    continue;
                }
                $notifiedUserIds[$recipient->id] = true;

                $targetDeptLabel = \App\Http\Controllers\LeanController::formatDepartmentDisplay($targetDept);
                $spvTitle = $recipient->hod_title ?: ($recipient->role === 'admin' ? 'Administrator' : 'Supervisor ' . $targetDeptLabel);
                $spvName = $recipient->staff_name ?: $recipient->name;

                // In-app dashboard notification
                self::createDashboardNotification([
                    'user_id'     => $recipient->id,
                    'department'  => $targetDept,
                    'role_target' => $recipient->role === 'admin' ? 'admin' : 'supervisor',
                    'type'        => 'issue_escalation',
                    'title'       => "⏰ Eskalasi 1 Jam ({$issueCode})",
                    'message'     => "Isu #{$issueCode} [{$targetDeptLabel}]: {$issue->title} di {$location} belum diperbarui selama {$idleFormatted}.",
                    'link'        => "/lapangan?focus={$issueCode}",
                ]);

                // WhatsApp Direct DM
                if ($recipient->notify_whatsapp_tickets !== false && !empty($recipient->whatsapp_number)) {
                    $msg = WhatsAppTemplateService::render('escalation_supervisor_1h', [
                        'spv_name'          => $spvName,
                        'spv_title'         => $spvTitle,
                        'target_department' => $targetDeptLabel,
                        'idle_formatted'    => $idleFormatted,
                        'issue_code'        => $issueCode,
                        'title'             => (string) $issue->title,
                        'location'          => $location,
                        'all_departments'   => $deptDisplay,
                        'reporter_name'     => $reporter,
                        'reporter_dept'     => $issue->reporter_dept ? \App\Http\Controllers\LeanController::formatDepartmentDisplay($issue->reporter_dept) : '',
                        'status_label'      => $statusLabel,
                        'workers'           => (string) ($issue->claimed_by_name ?? ''),
                        'last_update_wib'   => $lastUpdateWib,
                        'fallback_reason'   => $isFallback ? (string) $fallbackReason : '',
                        'link'              => $tailscaleLink,
                    ]);

                    if ($msg === null) {
                        Log::info("[Supervisor Escalation] Skipping 1h DM for ticket #{$issueCode}: template escalation_supervisor_1h disabled.");
                        continue;
                    }

                    $dispatch = app(ReporterWhatsAppOutboxService::class)->dispatchOrQueueDirect(
                        $recipient->whatsapp_number,
                        $msg,
                        'escalation_1h',
                        $issue->id ?? null
                    );
                    if ($dispatch['sent']) {
                        $anyDelivered = true;
                        $notifiedNames[] = $spvName;
                    } elseif ($dispatch['status'] === 'pending') {
                        $anyQueued = true;
                        $notifiedNames[] = $spvName;
                        Log::warning("[Supervisor Escalation] Queued 1h DM for {$spvName} ({$recipient->whatsapp_number}) on ticket #{$issueCode} while bot offline.");
                    } else {
                        Log::warning("[Supervisor Escalation] Failed sending 1h DM to {$spvName} ({$recipient->whatsapp_number}) for ticket #{$issueCode}.");
                    }
                }
            }
        }

        return [
            'sent'        => $anyDelivered,
            'queued'      => $anyQueued,
            'recipients'  => $notifiedNames,
            'is_fallback' => $anyFallback,
        ];
    }

    /**
     * Alert active Supervisor(s) / Admin via Dashboard + WhatsApp DM when an aged or
     * escalated open/active ticket is deleted by a non-Admin staff member.
     */
    public static function notifySupervisorTicketDeleted($issue, \App\Models\User $actor, string $deletionReason, array $meta = []): array
    {
        $targetDepts = is_array($issue->target_departments) && !empty($issue->target_departments)
            ? array_values(array_unique(array_filter(array_map('trim', $issue->target_departments))))
            : [trim((string) ($issue->department ?? 'Umum')) ?: 'Umum'];

        $deptDisplay = \App\Http\Controllers\LeanController::formatDepartmentList($targetDepts);
        $issueCode = \App\Http\Controllers\LeanController::formatIssueCode($issue);
        $actorName = $actor->staff_name ?: $actor->name;
        $actorDept = \App\Http\Controllers\LeanController::formatDepartmentDisplay($actor->department ?: 'Staff');
        $ageMinutes = (int) ($meta['age_minutes'] ?? 0);
        $wasEscalated = !empty($meta['was_escalated']);
        $statusBefore = strtoupper((string) ($meta['status_at_deletion'] ?? ($issue->status ?: 'open')));
        $auditUrl = self::getTailscaleAppUrl('/users');

        $notifiedUserIds = [];
        $notifiedNames = [];
        $anyDelivered = false;
        $anyQueued = false;

        foreach ($targetDepts as $targetDept) {
            $resolved = self::resolveActiveSupervisors($targetDept);
            $recipients = $resolved['recipients']->filter(fn ($u) => (int) $u->id !== (int) $actor->id)->values();

            if ($recipients->isEmpty()) {
                $recipients = \App\Models\User::where('role', 'admin')
                    ->where('is_active', true)
                    ->where('approval_status', 'approved')
                    ->where('id', '!=', $actor->id)
                    ->whereNotNull('whatsapp_number')
                    ->where('whatsapp_number', '!=', '')
                    ->get();
            }

            foreach ($recipients as $recipient) {
                if (isset($notifiedUserIds[$recipient->id])) {
                    continue;
                }
                $notifiedUserIds[$recipient->id] = true;

                $spvName = $recipient->staff_name ?: $recipient->name;
                $flagText = $wasEscalated
                    ? "Tiket ini sudah masuk eskalasi ({$ageMinutes} menit sejak dibuat)."
                    : "Tiket aktif ini sudah berusia {$ageMinutes} menit (>= 60 menit).";

                self::createDashboardNotification([
                    'user_id'     => $recipient->id,
                    'department'  => $targetDept,
                    'role_target' => $recipient->role === 'admin' ? 'admin' : 'supervisor',
                    'type'        => 'issue_deleted_alert',
                    'title'       => "🗑️ Tiket Aktif Dihapus ({$issueCode})",
                    'message'     => "{$actorName} ({$actorDept}) menghapus tiket #{$issueCode} [{$statusBefore}]: \"{$deletionReason}\".",
                    'link'        => '/users',
                ]);

                if ($recipient->notify_whatsapp_tickets !== false && !empty($recipient->whatsapp_number)) {
                    $msg = WhatsAppTemplateService::render('audit_ticket_deleted', [
                        'spv_name'        => $spvName,
                        'issue_code'      => $issueCode,
                        'title'           => (string) $issue->title,
                        'location'        => (string) ($issue->location ?: '-'),
                        'department'      => $deptDisplay,
                        'status_before'   => $statusBefore,
                        'actor_name'      => $actorName,
                        'actor_dept'      => $actorDept,
                        'deletion_reason' => $deletionReason,
                        'flag_text'       => $flagText,
                        'audit_url'       => $auditUrl,
                    ]);

                    if ($msg === null) {
                        Log::info("[Ticket Delete Audit Alert] Skipping WA alert for ticket #{$issueCode}: template audit_ticket_deleted disabled.");
                        continue;
                    }

                    $dispatch = app(ReporterWhatsAppOutboxService::class)->dispatchOrQueueDirect(
                        $recipient->whatsapp_number,
                        $msg,
                        'ticket_deleted_alert',
                        $issue->id ?? null
                    );
                    if ($dispatch['sent']) {
                        $anyDelivered = true;
                        $notifiedNames[] = $spvName;
                    } elseif ($dispatch['status'] === 'pending') {
                        $anyQueued = true;
                        $notifiedNames[] = $spvName;
                        Log::warning("[Ticket Delete Audit Alert] Queued WA alert for {$spvName} ({$recipient->whatsapp_number}) on ticket #{$issueCode}.");
                    } else {
                        Log::warning("[Ticket Delete Audit Alert] Failed sending WA alert to {$spvName} ({$recipient->whatsapp_number}) for ticket #{$issueCode}.");
                    }
                }
            }
        }

        return [
            'sent'       => $anyDelivered,
            'queued'     => $anyQueued,
            'recipients' => $notifiedNames,
        ];
    }

    /**
     * Remind active Supervisor(s) / Admin via Dashboard + WhatsApp DM when a ticket stays in Pending >= 24h.
     */
    public static function notifySupervisorStalePending($issue, int $pendingHours): array
    {
        $targetDepts = is_array($issue->target_departments) && !empty($issue->target_departments)
            ? array_values(array_unique(array_filter(array_map('trim', $issue->target_departments))))
            : [trim((string) ($issue->department ?? 'Umum')) ?: 'Umum'];

        $deptDisplay = \App\Http\Controllers\LeanController::formatDepartmentList($targetDepts);
        $issueCode = \App\Http\Controllers\LeanController::formatIssueCode($issue);
        $tailscaleLink = self::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $location = $issue->location ?: '-';
        $pendingReason = $issue->pending_reason ?: '-';
        $pendingAnchor = $issue->pending_since
            ?: ($issue->last_progress_at
                ?: ($issue->updated_at
                    ?: ($issue->claimed_at ?: $issue->created_at)));
        $pendingSinceWib = $pendingAnchor
            ? $pendingAnchor->copy()->setTimezone('Asia/Jakarta')->format('d M Y, H:i') . ' WIB'
            : '-';

        $notifiedUserIds = [];
        $notifiedNames = [];
        $anyDelivered = false;
        $anyQueued = false;
        $anyFallback = false;

        foreach ($targetDepts as $targetDept) {
            $resolved = self::resolveActiveSupervisors($targetDept);
            $recipients = $resolved['recipients'];
            if (!empty($resolved['is_fallback'])) {
                $anyFallback = true;
            }

            foreach ($recipients as $recipient) {
                if (isset($notifiedUserIds[$recipient->id])) {
                    continue;
                }
                $notifiedUserIds[$recipient->id] = true;

                $spvName = $recipient->staff_name ?: $recipient->name;

                $targetDeptLabel = \App\Http\Controllers\LeanController::formatDepartmentDisplay($targetDept);
                self::createDashboardNotification([
                    'user_id'     => $recipient->id,
                    'department'  => $targetDept,
                    'role_target' => $recipient->role === 'admin' ? 'admin' : 'supervisor',
                    'type'        => 'issue_pending_reminder',
                    'title'       => "⏸️ Pengingat Pending {$pendingHours} Jam ({$issueCode})",
                    'message'     => "Isu #{$issueCode} [{$targetDeptLabel}] berstatus Pending selama {$pendingHours} jam: \"{$pendingReason}\".",
                    'link'        => "/lapangan?focus={$issueCode}",
                ]);

                if ($recipient->notify_whatsapp_tickets !== false && !empty($recipient->whatsapp_number)) {
                    $msg = WhatsAppTemplateService::render('pending_reminder_24h', [
                        'pending_hours'     => (string) $pendingHours,
                        'spv_name'          => $spvName,
                        'target_department' => $targetDeptLabel,
                        'issue_code'        => $issueCode,
                        'title'             => (string) $issue->title,
                        'location'          => $location,
                        'all_departments'   => $deptDisplay,
                        'pending_since_wib' => $pendingSinceWib,
                        'pending_reason'    => $pendingReason,
                        'link'              => $tailscaleLink,
                    ]);

                    if ($msg === null) {
                        Log::info("[Stale Pending Reminder] Skipping WA reminder for ticket #{$issueCode}: template pending_reminder_24h disabled.");
                        continue;
                    }

                    $dispatch = app(ReporterWhatsAppOutboxService::class)->dispatchOrQueueDirect(
                        $recipient->whatsapp_number,
                        $msg,
                        'pending_reminder',
                        $issue->id ?? null
                    );
                    if ($dispatch['sent']) {
                        $anyDelivered = true;
                        $notifiedNames[] = $spvName;
                    } elseif ($dispatch['status'] === 'pending') {
                        $anyQueued = true;
                        $notifiedNames[] = $spvName;
                        Log::warning("[Stale Pending Reminder] Queued WA reminder for {$spvName} ({$recipient->whatsapp_number}) on ticket #{$issueCode}.");
                    } else {
                        Log::warning("[Stale Pending Reminder] Failed sending WA reminder to {$spvName} ({$recipient->whatsapp_number}) for ticket #{$issueCode}.");
                    }
                }
            }
        }

        return [
            'sent'        => $anyDelivered,
            'queued'      => $anyQueued,
            'recipients'  => $notifiedNames,
            'is_fallback' => $anyFallback,
        ];
    }

    /**
     * Notify Admins for informational monitoring when a new user registers (pending HOD)
     */
    public static function notifyAdminsNewRegistration(ApprovalTicket $ticket): void
    {
        $deptDisplay = \App\Http\Controllers\LeanController::formatDepartmentDisplay($ticket->department);
        // 1. In-app notification for Admins
        self::createDashboardNotification([
            'role_target' => 'admin',
            'type' => 'ticket_request',
            'title' => "Info Registrasi Akun Baru: {$ticket->staff_name} ({$ticket->ticket_number})",
            'message' => "Pengguna baru {$ticket->staff_name} telah mendaftar di departemen {$deptDisplay}. Saat ini sedang menunggu tinjauan HOD.",
            'link' => "/tickets?id={$ticket->id}",
        ]);

        // 2. Direct WhatsApp to Admins if enabled
        $admins = User::where('role', 'admin')
            ->where('notify_whatsapp_tickets', true)
            ->whereNotNull('whatsapp_number')
            ->get();

        $ticketLink = self::getTailscaleAppUrl("/tickets?id={$ticket->id}");

        foreach ($admins as $admin) {
            $msg = "📋 *[Info Monitoring] Pendaftaran Akun Baru*\n\n"
                 . "Pengguna: *{$ticket->staff_name}*\n"
                 . "Departemen: *{$deptDisplay}*\n"
                 . "Nomor Tiket: *{$ticket->ticket_number}*\n"
                 . "Status: *Menunggu Tinjauan HOD*\n\n"
                 . "User baru telah mendaftar dan menunggu verifikasi dari HOD departemen terkait.\n"
                 . "🔗 *Pantau Tiket:* {$ticketLink}";
            self::sendWhatsApp($admin->whatsapp_number, $msg);
        }
    }

    /**
     * Notify Admin when a ticket needs final ACC
     */
    public static function notifyAdmins(ApprovalTicket $ticket, string $actionTitle): void
    {
        $isDirectHodTransfer = ($ticket->type === 'department_transfer' && !$ticket->hod_id);
        $deptDisplay = \App\Http\Controllers\LeanController::formatDepartmentDisplay($ticket->department);
        $targetDisplay = str_replace('::', ' - ', $ticket->requested_value ?: '-');
        if ($ticket->type === 'department_transfer' && $ticket->requested_value) {
            $parts = explode('::', $ticket->requested_value);
            $parts[0] = \App\Http\Controllers\LeanController::formatDepartmentDisplay($parts[0]);
            $targetDisplay = implode(' - ', $parts);
        }

        // 1. In-app notification for Admins
        self::createDashboardNotification([
            'role_target' => 'admin',
            'type' => 'ticket_request',
            'title' => "Tiket Menunggu ACC Admin: {$actionTitle} ({$ticket->ticket_number})",
            'message' => $isDirectHodTransfer
                ? "HoD {$ticket->staff_name} ({$deptDisplay} ➔ {$targetDisplay}) mengajukan pindah departemen. Menunggu ACC final Admin."
                : "Tiket {$ticket->ticket_number} ({$ticket->staff_name} - {$deptDisplay}) telah disetujui HOD dan menunggu ACC final Admin.",
            'link' => "/tickets?id={$ticket->id}",
        ]);

        // 2. Direct WhatsApp to Admins if enabled
        $admins = User::where('role', 'admin')
            ->where('notify_whatsapp_tickets', true)
            ->whereNotNull('whatsapp_number')
            ->get();

        $ticketLink = self::getTailscaleAppUrl("/tickets?id={$ticket->id}");

        foreach ($admins as $admin) {
            if ($isDirectHodTransfer) {
                $msg = "👑 *Permohonan Pindah Departemen (HOD)*\n\n"
                     . "Nomor Tiket: *#{$ticket->ticket_number}*\n"
                     . "Pemohon: *{$ticket->staff_name}* (HOD {$deptDisplay})\n"
                     . "Departemen Tujuan: *{$targetDisplay}*\n"
                     . "Alasan: " . ($ticket->reason ?: '-') . "\n\n"
                     . "Status: Menunggu ACC Final Admin (Tersedia opsi penetapan status HOD di departemen baru).\n"
                     . "🔗 *Tinjau Tiket:* {$ticketLink}";
            } else {
                $msg = "👑 *Pemberitahuan Tiket Menunggu ACC Final Admin*\n\n"
                     . "Tipe: *{$actionTitle}*\n"
                     . "Nomor: *{$ticket->ticket_number}*\n"
                     . "Staf: *{$ticket->staff_name}* ({$deptDisplay})\n"
                     . "Catatan HOD: " . ($ticket->hod_notes ?: '-') . "\n\n"
                     . "Silakan login ke Web Dashboard untuk memberikan persetujuan final:\n"
                     . "🔗 {$ticketLink}";
            }
            self::sendWhatsApp($admin->whatsapp_number, $msg);
        }
    }

    /**
     * Notify User about their ticket resolution (Approved or Rejected)
     */
    public static function notifyUserResolution(ApprovalTicket $ticket, bool $approved, ?string $reason = null): void
    {
        $statusLabel = $approved ? 'Disetujui' : 'Ditolak';
        $typeLabel = match ($ticket->type) {
            'account_registration' => 'Pendaftaran Akun',
            'whatsapp_change' => 'Perubahan Nomor WhatsApp',
            'whatsapp_unlink' => 'Pelepasan Nomor WhatsApp',
            'password_reset' => 'Reset Password',
            'department_transfer' => 'Mutasi / Pindah Departemen',
            default => 'Pengajuan Tiket',
        };

        $msgBody = $approved
            ? "Permohonan {$typeLabel} Anda (#{$ticket->ticket_number}) telah DISETUJUI."
            : "Permohonan {$typeLabel} Anda (#{$ticket->ticket_number}) DITOLAK. Alasan: " . ($reason ?: 'Tidak memenuhi persyaratan.');

        // 1. In-app notification if user account exists
        if ($ticket->user_id) {
            self::createDashboardNotification([
                'user_id' => $ticket->user_id,
                'type' => $approved ? 'ticket_approved' : 'ticket_rejected',
                'title' => "{$typeLabel} {$statusLabel} (#{$ticket->ticket_number})",
                'message' => $msgBody,
                'link' => "/tickets?id={$ticket->id}",
            ]);
        }

        // 2. Direct WhatsApp notification to user
        $targetPhone = $ticket->requested_value ?: $ticket->current_value;
        if (!$targetPhone && $ticket->user && $ticket->user->whatsapp_number) {
            $targetPhone = $ticket->user->whatsapp_number;
        }

        // Check if user allowed WhatsApp notifications (or default true for registration)
        $allowed = true;
        if ($ticket->user && isset($ticket->user->notify_whatsapp_tickets)) {
            $allowed = (bool) $ticket->user->notify_whatsapp_tickets;
        }

        if ($targetPhone && $allowed) {
            $icon = $approved ? '✅' : '❌';
            $ticketLink = self::getTailscaleAppUrl("/tickets?id={$ticket->id}");
            $waMsg = "{$icon} *Pemberitahuan Status Tiket {$ticket->ticket_number}*\n\n"
                   . "Halo *{$ticket->staff_name}*,\n\n"
                   . "Permohonan *{$typeLabel}* Anda berstatus: *{$statusLabel}*.\n\n"
                   . ($approved ? "Sekarang Anda dapat menggunakan akun/fitur tersebut di Web Dashboard." : "⚠️ Alasan Penolakan:\n_{$reason}_") . "\n\n"
                   . "🔗 *Lihat Tiket:* {$ticketLink}\n\n"
                   . "Terima kasih.";
            self::sendWhatsApp($targetPhone, $waMsg);
        }
    }

    /**
     * Notify a user when their HOD status is granted or revoked, including which admin did it.
     */
    public static function notifyHodStatusChange(User $targetUser, bool $isGranted, ?User $adminUser, ?string $hodTitle = null): void
    {
        $adminName = $adminUser ? ($adminUser->staff_name ?: $adminUser->name) : 'Administrator';
        $department = \App\Http\Controllers\LeanController::formatDepartmentDisplay($targetUser->department ?: 'Umum');

        if ($isGranted) {
            $userTitle = "👑 Diangkat Menjadi Head of Department (HOD)";
            $userMessage = "Selamat! Anda telah diangkat menjadi Head of Department (HOD) untuk departemen {$department}"
                         . ($hodTitle ? " ({$hodTitle})" : "")
                         . " oleh Admin: {$adminName}.";

            $adminTitle = "Perubahan HOD: {$targetUser->name} ({$department})";
            $adminMessage = "Admin {$adminName} telah mengangkat {$targetUser->name} sebagai HOD departemen {$department}"
                          . ($hodTitle ? " ({$hodTitle})" : "") . ".";
        } else {
            $userTitle = "⚠️ Status Head of Department (HOD) Dicabut";
            $userMessage = "Status Head of Department (HOD) Anda untuk departemen {$department} telah dicabut oleh Admin: {$adminName}.";

            $adminTitle = "Pencabutan HOD: {$targetUser->name} ({$department})";
            $adminMessage = "Admin {$adminName} telah mencabut status HOD dari {$targetUser->name} ({$department}).";
        }

        // 1. In-app notification for the affected user
        self::createDashboardNotification([
            'user_id' => $targetUser->id,
            'department' => $targetUser->department,
            'type' => 'hod_status_change',
            'title' => $userTitle,
            'message' => $userMessage,
            'link' => '/profile',
        ]);

        // 2. In-app notification for other Admins
        self::createDashboardNotification([
            'role_target' => 'admin',
            'type' => 'hod_status_change',
            'title' => $adminTitle,
            'message' => $adminMessage,
            'link' => '/users',
        ]);

        // 3. Direct WhatsApp notification to user if enabled
        if ($targetUser->notify_whatsapp_tickets && !empty($targetUser->whatsapp_number)) {
            $profileLink = self::getTailscaleAppUrl('/profile');
            $waMsg = $isGranted
                ? WhatsAppTemplateService::render('hod_status_granted', [
                    'user_name'   => (string) $targetUser->name,
                    'department'  => $department,
                    'hod_title'   => (string) ($hodTitle ?? ''),
                    'admin_name'  => $adminName,
                    'profile_url' => $profileLink,
                ])
                : WhatsAppTemplateService::render('hod_status_revoked', [
                    'user_name'   => (string) $targetUser->name,
                    'department'  => $department,
                    'admin_name'  => $adminName,
                    'profile_url' => $profileLink,
                ]);
            if ($waMsg !== null) {
                self::sendWhatsApp($targetUser->whatsapp_number, $waMsg);
            }
        }
    }

    /**
     * Snapshot all currently active Administrator recipients BEFORE any role/status mutation.
     * Optionally includes a target user using their original pre-change phone & email so an
     * attacker cannot silence alerts by clearing/modifying contact info alongside a demotion.
     *
     * @return array<int, array{id: int, name: string, whatsapp_number: ?string, email: ?string}>
     */
    public static function snapshotActiveAdmins(?User $extraUser = null, ?string $originalPhone = null, ?string $originalEmail = null): array
    {
        $admins = User::where('role', 'admin')
            ->where('is_active', true)
            ->whereNull('deleted_at')
            ->get(['id', 'name', 'staff_name', 'whatsapp_number', 'email']);

        $byId = [];
        foreach ($admins as $admin) {
            $byId[$admin->id] = [
                'id'              => (int) $admin->id,
                'name'            => (string) ($admin->staff_name ?: $admin->name ?: 'Administrator'),
                'whatsapp_number' => $admin->whatsapp_number ? trim((string) $admin->whatsapp_number) : null,
                'email'           => $admin->email ? trim((string) $admin->email) : null,
            ];
        }

        if ($extraUser) {
            $phone = $originalPhone !== null ? trim($originalPhone) : ($extraUser->whatsapp_number ? trim((string) $extraUser->whatsapp_number) : null);
            $email = $originalEmail !== null ? trim($originalEmail) : ($extraUser->email ? trim((string) $extraUser->email) : null);

            $byId[(int) $extraUser->id] = [
                'id'              => (int) $extraUser->id,
                'name'            => (string) ($extraUser->staff_name ?: $extraUser->name ?: 'Administrator'),
                'whatsapp_number' => $phone !== '' ? $phone : null,
                'email'           => $email !== '' ? $email : null,
            ];
        }

        return array_values($byId);
    }

    /**
     * Build security alert message payloads (WhatsApp + Email fallback) for Admin privilege changes.
     *
     * @return array{subject: string, whatsapp: string, email: string}
     */
    public static function buildAdminPrivilegeAlertMessage(array $event, bool $isAffectedTarget = false): array
    {
        $type = (string) ($event['type'] ?? 'PROMOTED_TO_ADMIN');
        $targetName = (string) ($event['target_name'] ?? '-');
        $targetEmail = (string) ($event['target_email'] ?? '-');
        $targetDept = \App\Http\Controllers\LeanController::formatDepartmentDisplay((string) ($event['target_department'] ?? 'Umum'));
        $changeDetail = (string) ($event['change_detail'] ?? '-');
        $actorName = (string) ($event['actor_name'] ?? 'Administrator');
        $actorIp = (string) ($event['actor_ip'] ?? '-');
        $source = (string) ($event['source'] ?? 'Web Manajemen User');
        $timestamp = (string) ($event['timestamp'] ?? Carbon::now('Asia/Jakarta')->format('d M Y, H:i') . ' WIB');
        $auditUrl = self::getTailscaleAppUrl('/users');

        $typeTitle = match ($type) {
            'NEW_ADMIN'          => 'Akun Administrator Baru Dibuat',
            'PROMOTED_TO_ADMIN'  => 'Promosi Hak Akses ke Administrator',
            'DEMOTED_FROM_ADMIN' => 'Pencabutan Hak Akses Administrator',
            'ADMIN_DEACTIVATED'  => 'Penonaktifan / Arsip Akun Administrator',
            default              => 'Perubahan Hak Akses Administrator',
        };

        $subject = "[SECURITY ALERT] {$typeTitle}: {$targetName} - Telunas Issue Tracker";

        if ($isAffectedTarget) {
            $waLead = "⚠️ *Pemberitahuan Khusus untuk Anda ({$targetName}):*\n"
                . "Hak akses *Administrator* pada akun Anda sedang diubah / dicabut. Pesan ini dikirim sebelum status Administrator Anda berakhir.";
            $emailLead = "PEMBERITAHUAN KHUSUS UNTUK ANDA ({$targetName}):\n"
                . "Hak akses Administrator pada akun Anda sedang diubah / dicabut. Pemberitahuan ini dikirim sebelum status Administrator Anda berakhir.";
        } else {
            $waLead = "🔔 *Pemberitahuan Keamanan untuk Seluruh Administrator Aktif:*\n"
                . "Terdeteksi perubahan penting pada hak akses *Administrator* di sistem Telunas Issue Tracker.";
            $emailLead = "PEMBERITAHUAN KEAMANAN UNTUK SELURUH ADMINISTRATOR AKTIF:\n"
                . "Terdeteksi perubahan penting pada hak akses Administrator di sistem Telunas Issue Tracker.";
        }

        $waTemplateKey = $isAffectedTarget ? 'admin_privilege_alert_target' : 'admin_privilege_alert_broadcast';
        $waMsg = (string) WhatsAppTemplateService::render($waTemplateKey, [
            'target_name'       => $targetName,
            'type_title'        => $typeTitle,
            'target_email'      => $targetEmail,
            'target_department' => $targetDept,
            'change_detail'     => $changeDetail,
            'actor_name'        => $actorName,
            'actor_ip'          => ($actorIp !== '-' && $actorIp !== '') ? $actorIp : '',
            'source'            => $source,
            'timestamp'         => $timestamp,
            'audit_url'         => $auditUrl,
        ], ignoreDisabled: true);

        $emailMsg = "PERINGATAN KEAMANAN AKSES ADMINISTRATOR - TELUNAS ISSUE TRACKER\n\n"
            . "{$emailLead}\n\n"
            . "Kejadian       : {$typeTitle}\n"
            . "Akun Target    : {$targetName} ({$targetEmail})\n"
            . "Departemen     : {$targetDept}\n"
            . "Perubahan      : {$changeDetail}\n"
            . "Dilakukan Oleh : {$actorName}" . ($actorIp !== '-' && $actorIp !== '' ? " (IP: {$actorIp})" : "") . "\n"
            . "Sumber         : {$source}\n"
            . "Waktu          : {$timestamp}\n\n"
            . "Cek Audit Trail: {$auditUrl}\n\n"
            . "Jika perubahan ini tidak Anda kenali atau tidak sah, segera periksa Audit Trail dan hubungi tim IT.\n"
            . "--\nSistem Keamanan Telunas Issue Tracker";

        return [
            'subject'  => $subject,
            'whatsapp' => $waMsg,
            'email'    => $emailMsg,
        ];
    }

    /**
     * Deliver a security alert to a single recipient via WhatsApp with automatic Email fallback.
     *
     * @return array{whatsapp_sent: bool, email_sent: bool}
     */
    private static function deliverSecurityAlertToRecipient(array $recipient, array $messages, string $contextLabel): array
    {
        $whatsappSent = false;
        $emailSent = false;
        $phone = !empty($recipient['whatsapp_number']) ? trim((string) $recipient['whatsapp_number']) : '';
        $email = !empty($recipient['email']) ? trim((string) $recipient['email']) : '';
        $name = (string) ($recipient['name'] ?? 'Admin');

        if ($phone !== '') {
            try {
                $whatsappSent = self::sendWhatsApp($phone, $messages['whatsapp']);
            } catch (\Throwable $waEx) {
                Log::warning("AdminSecurityAlert ({$contextLabel}): WhatsApp send error for {$name}: " . $waEx->getMessage());
            }
        }

        // Automatic fallback to Email if WhatsApp number is empty OR WhatsApp delivery failed
        if (!$whatsappSent && $email !== '') {
            try {
                Mail::raw($messages['email'], function ($mail) use ($email, $messages) {
                    $mail->to($email)->subject($messages['subject']);
                });
                $emailSent = true;
                Log::info("AdminSecurityAlert ({$contextLabel}): Fallback email sent to {$email} ({$name}).");
            } catch (\Throwable $mailEx) {
                Log::warning("AdminSecurityAlert ({$contextLabel}): Fallback email failed for {$email} ({$name}): " . $mailEx->getMessage());
            }
        }

        if (!$whatsappSent && !$emailSent) {
            Log::warning("AdminSecurityAlert ({$contextLabel}): No delivery channel succeeded for {$name} (phone=" . ($phone !== '' ? 'set' : 'empty') . ", email=" . ($email !== '' ? 'set' : 'empty') . ").");
        }

        return [
            'whatsapp_sent' => $whatsappSent,
            'email_sent'    => $emailSent,
        ];
    }

    /**
     * Synchronously notify an Admin BEFORE their Administrator privileges are revoked or deactivated.
     * Guarantees the affected admin receives the alert while they are still an Administrator.
     */
    public static function notifyTargetAdminBeforeRevocation(array $event, array $targetRecipient): array
    {
        $messages = self::buildAdminPrivilegeAlertMessage($event, true);
        return self::deliverSecurityAlertToRecipient($targetRecipient, $messages, 'pre-revocation');
    }

    /**
     * Notify all active Administrators captured in the pre-change snapshot (WhatsApp + Email fallback).
     * Skips $alreadyNotifiedUserId so a demoted/deactivated admin does not receive a duplicate alert.
     */
    public static function notifyActiveAdminsOfPrivilegeChange(array $event, array $recipientSnapshot, ?int $alreadyNotifiedUserId = null): array
    {
        $messages = self::buildAdminPrivilegeAlertMessage($event, false);
        $whatsappCount = 0;
        $emailCount = 0;
        $seenPhones = [];
        $seenEmails = [];

        foreach ($recipientSnapshot as $recipient) {
            $recipientId = isset($recipient['id']) ? (int) $recipient['id'] : null;
            if ($alreadyNotifiedUserId !== null && $recipientId === $alreadyNotifiedUserId) {
                continue;
            }

            $normPhone = !empty($recipient['whatsapp_number'])
                ? preg_replace('/[^0-9]/', '', (string) $recipient['whatsapp_number'])
                : '';
            $normEmail = !empty($recipient['email']) ? strtolower(trim((string) $recipient['email'])) : '';

            if (($normPhone !== '' && isset($seenPhones[$normPhone])) || ($normPhone === '' && $normEmail !== '' && isset($seenEmails[$normEmail]))) {
                continue;
            }
            if ($normPhone !== '') {
                $seenPhones[$normPhone] = true;
            }
            if ($normEmail !== '') {
                $seenEmails[$normEmail] = true;
            }

            $res = self::deliverSecurityAlertToRecipient($recipient, $messages, 'admin-broadcast');
            if ($res['whatsapp_sent']) {
                $whatsappCount++;
            }
            if ($res['email_sent']) {
                $emailCount++;
            }
        }

        return [
            'whatsapp_sent' => $whatsappCount,
            'email_sent'    => $emailCount,
        ];
    }
}
