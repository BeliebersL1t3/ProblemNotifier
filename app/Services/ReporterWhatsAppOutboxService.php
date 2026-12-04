<?php

namespace App\Services;

use App\Models\LeanIssue;
use App\Models\PendingWhatsappNotification;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class ReporterWhatsAppOutboxService
{
    public const RETRY_WINDOW_HOURS = 24;

    /**
     * Attempt immediate delivery to reporter; if bot is offline/fails, persist into FIFO outbox
     * and synchronize the matching progress_logs / transfer_history entry on the issue.
     *
     * @return array{sent: bool, status: string, notification_id: ?int, error: ?string}
     */
    public function dispatchOrQueue(
        LeanIssue $issue,
        ?string $progressLogId,
        string $eventType,
        string $phone,
        string $message,
        ?Carbon $occurredAt = null,
    ): array {
        $appTz = config('app.timezone', 'UTC');
        $occurred = ($occurredAt ?? now())->copy()->setTimezone($appTz);
        $result = TicketNotificationService::sendWhatsAppDetailed($phone, $message);

        if ($result['ok']) {
            $this->syncIssueLogWaStatus($issue->id, $progressLogId, [
                'notified_wa'        => true,
                'wa_status'          => 'sent',
                'wa_sent_at'         => now('Asia/Jakarta')->toIso8601String(),
                'wa_was_delayed'     => false,
                'wa_error'           => null,
                'wa_notification_id' => null,
            ]);

            return [
                'sent'            => true,
                'status'          => 'sent',
                'notification_id' => null,
                'error'           => null,
            ];
        }

        $isPermanent = (bool) $result['permanent'];
        $status = $isPermanent ? 'failed' : 'pending';
        $error = $result['error'] ?: 'Gagal mengirim notifikasi WhatsApp.';

        $record = PendingWhatsappNotification::create([
            'lean_issue_id'     => $issue->id,
            'progress_log_id'   => $progressLogId,
            'event_type'        => $eventType,
            'phone'             => $phone,
            'message'           => $message,
            'event_occurred_at' => $occurred,
            'status'            => $status,
            'attempts'          => 1,
            'last_error'        => $error,
            'expires_at'        => $occurred->copy()->addHours(self::RETRY_WINDOW_HOURS),
        ]);

        $this->syncIssueLogWaStatus($issue->id, $progressLogId, [
            'notified_wa'        => false,
            'wa_status'          => $status,
            'wa_queued_at'       => now('Asia/Jakarta')->toIso8601String(),
            'wa_notification_id' => $record->id,
            'wa_error'           => $isPermanent ? $error : null,
        ]);

        return [
            'sent'            => false,
            'status'          => $status,
            'notification_id' => $record->id,
            'error'           => $error,
        ];
    }

    /**
     * Inject the original status-change WIB timestamp into a delayed/retried notification message.
     */
    public function appendDelayedTimestampToMessage(string $message, Carbon $occurredAt): string
    {
        if (str_contains($message, 'Waktu Perubahan Status:')) {
            return $message;
        }

        $wib = $occurredAt->copy()->timezone('Asia/Jakarta');
        $months = [
            1 => 'Jan', 2 => 'Feb', 3 => 'Mar', 4 => 'Apr',
            5 => 'Mei', 6 => 'Jun', 7 => 'Jul', 8 => 'Agu',
            9 => 'Sep', 10 => 'Okt', 11 => 'Nov', 12 => 'Des',
        ];
        $monthName = $months[(int) $wib->format('n')] ?? $wib->format('M');
        $formattedTime = $wib->format('d') . ' ' . $monthName . ' ' . $wib->format('Y, H.i') . ' WIB';

        $delayedLine = "🕒 *Waktu Perubahan Status:* {$formattedTime} _(notifikasi tertunda saat WhatsApp kembali aktif)_";

        $linkPos = strrpos($message, "\n\n🔗");
        if ($linkPos !== false) {
            return substr($message, 0, $linkPos) . "\n\n{$delayedLine}" . substr($message, $linkPos);
        }

        return rtrim($message) . "\n\n{$delayedLine}";
    }

    /**
     * Flush queued reporter notifications in chronological FIFO order.
     *
     * @return array{skipped: bool, sent: int, failed: int, still_pending: int}
     */
    public function flushPending(int $limit = 50, ?int $delayMs = null): array
    {
        $delayMs = $delayMs ?? (app()->environment('testing') ? 0 : 400);
        $limit = max(1, min($limit, 200));

        $lock = Cache::lock('wa_reporter_outbox_flush', 60);
        if (!$lock->get()) {
            return [
                'skipped'       => true,
                'sent'          => 0,
                'failed'        => 0,
                'still_pending' => 0,
            ];
        }

        $sentCount = 0;
        $failedCount = 0;
        $stillPendingCount = 0;

        try {
            // 1. Recover any stale 'processing' rows left by a crashed worker (>3 minutes old)
            PendingWhatsappNotification::where('status', 'processing')
                ->where('updated_at', '<', now()->subMinutes(3))
                ->update(['status' => 'pending']);

            // 2. Expire notifications that have exceeded the 24-hour retry window
            $expiredRows = PendingWhatsappNotification::where('status', 'pending')
                ->whereNotNull('expires_at')
                ->where('expires_at', '<=', now())
                ->get();

            foreach ($expiredRows as $expired) {
                $expireMsg = 'Melewati batas waktu pengiriman ulang 24 jam.';
                $expired->forceFill([
                    'status'     => 'failed',
                    'last_error' => $expireMsg,
                ])->save();

                $this->syncIssueLogWaStatus($expired->lean_issue_id, $expired->progress_log_id, [
                    'notified_wa'        => false,
                    'wa_status'          => 'failed',
                    'wa_error'           => $expireMsg,
                    'wa_notification_id' => $expired->id,
                ]);
                $failedCount++;
            }

            // 3. Atomically claim pending notifications in chronological FIFO order
            /** @var \Illuminate\Database\Eloquent\Collection<int, PendingWhatsappNotification> $claimed */
            $claimed = DB::transaction(function () use ($limit) {
                $rows = PendingWhatsappNotification::where('status', 'pending')
                    ->orderBy('event_occurred_at', 'asc')
                    ->orderBy('id', 'asc')
                    ->limit($limit)
                    ->lockForUpdate()
                    ->get();

                if ($rows->isNotEmpty()) {
                    PendingWhatsappNotification::whereIn('id', $rows->pluck('id'))
                        ->update([
                            'status'     => 'processing',
                            'updated_at' => now(),
                        ]);
                }

                return $rows;
            });

            $totalClaimed = $claimed->count();
            foreach ($claimed as $index => $item) {
                $occurredAt = $item->event_occurred_at ?? $item->created_at ?? now();
                $payloadMessage = $this->appendDelayedTimestampToMessage($item->message, $occurredAt);
                $res = TicketNotificationService::sendWhatsAppDetailed($item->phone, $payloadMessage);

                if ($res['ok']) {
                    $sentAt = now(config('app.timezone', 'UTC'));
                    $item->forceFill([
                        'status'     => 'sent',
                        'attempts'   => ((int) $item->attempts) + 1,
                        'sent_at'    => $sentAt,
                        'last_error' => null,
                    ])->save();

                    $this->syncIssueLogWaStatus($item->lean_issue_id, $item->progress_log_id, [
                        'notified_wa'        => true,
                        'wa_status'          => 'sent',
                        'wa_sent_at'         => $sentAt->copy()->timezone('Asia/Jakarta')->toIso8601String(),
                        'wa_was_delayed'     => true,
                        'wa_error'           => null,
                        'wa_notification_id' => $item->id,
                    ]);

                    $sentCount++;

                    if ($delayMs > 0 && ($index + 1) < $totalClaimed) {
                        usleep($delayMs * 1000);
                    }
                    continue;
                }

                $isExpiredNow = $item->expires_at && $item->expires_at->isPast();
                if ($res['permanent'] || $isExpiredNow) {
                    $err = $res['error'] ?: ($isExpiredNow ? 'Melewati batas waktu pengiriman ulang 24 jam.' : 'Pengiriman WhatsApp gagal permanen.');
                    $item->forceFill([
                        'status'     => 'failed',
                        'attempts'   => ((int) $item->attempts) + 1,
                        'last_error' => $err,
                    ])->save();

                    $this->syncIssueLogWaStatus($item->lean_issue_id, $item->progress_log_id, [
                        'notified_wa'        => false,
                        'wa_status'          => 'failed',
                        'wa_error'           => $err,
                        'wa_notification_id' => $item->id,
                    ]);

                    $failedCount++;
                    continue;
                }

                // Transient / offline failure: return current item to pending
                $item->forceFill([
                    'status'     => 'pending',
                    'attempts'   => ((int) $item->attempts) + 1,
                    'last_error' => $res['error'],
                ])->save();
                $stillPendingCount++;

                // If bot is offline/unreachable (503 or connection timeout), abort remaining batch cleanly
                if ($res['status'] === 503 || $res['status'] === null) {
                    $remainingIds = $claimed->slice($index + 1)->pluck('id')->all();
                    if (!empty($remainingIds)) {
                        PendingWhatsappNotification::whereIn('id', $remainingIds)->update([
                            'status'     => 'pending',
                            'updated_at' => now(),
                        ]);
                        $stillPendingCount += count($remainingIds);
                    }
                    break;
                }
            }
        } catch (\Throwable $e) {
            Log::error('ReporterWhatsAppOutboxService::flushPending error: ' . $e->getMessage());
        } finally {
            $lock->release();
        }

        return [
            'skipped'       => false,
            'sent'          => $sentCount,
            'failed'        => $failedCount,
            'still_pending' => $stillPendingCount,
        ];
    }

    /**
     * Manually retry a single pending or failed notification for an issue.
     *
     * @return array{sent: bool, status: string, already_sent: bool, error: ?string}
     */
    public function retrySingle(LeanIssue $issue, PendingWhatsappNotification $notification): array
    {
        if ((int) $notification->lean_issue_id !== (int) $issue->id) {
            throw new \InvalidArgumentException('Notifikasi WhatsApp bukan milik isu ini.');
        }

        $claimed = DB::transaction(function () use ($notification) {
            $locked = PendingWhatsappNotification::whereKey($notification->id)->lockForUpdate()->firstOrFail();
            if ($locked->status === 'sent') {
                return ['already_sent' => true, 'record' => $locked];
            }
            $locked->status = 'processing';
            $locked->save();
            return ['already_sent' => false, 'record' => $locked];
        });

        /** @var PendingWhatsappNotification $locked */
        $locked = $claimed['record'];
        if ($claimed['already_sent']) {
            return [
                'sent'         => true,
                'status'       => 'sent',
                'already_sent' => true,
                'error'        => null,
            ];
        }

        $occurredAt = $locked->event_occurred_at ?? $locked->created_at ?? now();
        $payloadMessage = $this->appendDelayedTimestampToMessage($locked->message, $occurredAt);
        $res = TicketNotificationService::sendWhatsAppDetailed($locked->phone, $payloadMessage);

        if ($res['ok']) {
            $sentAt = now(config('app.timezone', 'UTC'));
            $locked->forceFill([
                'status'     => 'sent',
                'attempts'   => ((int) $locked->attempts) + 1,
                'sent_at'    => $sentAt,
                'last_error' => null,
            ])->save();

            $this->syncIssueLogWaStatus($issue->id, $locked->progress_log_id, [
                'notified_wa'        => true,
                'wa_status'          => 'sent',
                'wa_sent_at'         => $sentAt->copy()->timezone('Asia/Jakarta')->toIso8601String(),
                'wa_was_delayed'     => true,
                'wa_error'           => null,
                'wa_notification_id' => $locked->id,
            ]);

            return [
                'sent'         => true,
                'status'       => 'sent',
                'already_sent' => false,
                'error'        => null,
            ];
        }

        $newStatus = $res['permanent'] ? 'failed' : 'pending';
        $err = $res['error'] ?: 'Gagal mengirim ulang pesan WhatsApp.';
        $locked->forceFill([
            'status'     => $newStatus,
            'attempts'   => ((int) $locked->attempts) + 1,
            'last_error' => $err,
            'expires_at' => $res['permanent'] ? $locked->expires_at : now()->addHours(self::RETRY_WINDOW_HOURS),
        ])->save();

        $this->syncIssueLogWaStatus($issue->id, $locked->progress_log_id, [
            'notified_wa'        => false,
            'wa_status'          => $newStatus,
            'wa_error'           => $err,
            'wa_notification_id' => $locked->id,
        ]);

        return [
            'sent'         => false,
            'status'       => $newStatus,
            'already_sent' => false,
            'error'        => $err,
        ];
    }

    /**
     * Atomically update WhatsApp delivery status fields on the matching progress_logs and transfer_history entries.
     */
    public function syncIssueLogWaStatus(int $issueId, ?string $progressLogId, array $fields): void
    {
        if (empty($progressLogId)) {
            return;
        }

        DB::transaction(function () use ($issueId, $progressLogId, $fields) {
            $locked = LeanIssue::whereKey($issueId)->lockForUpdate()->first();
            if (!$locked) {
                return;
            }

            $dirty = false;

            $logs = is_array($locked->progress_logs) ? $locked->progress_logs : [];
            foreach ($logs as $idx => $entry) {
                if (is_array($entry) && (($entry['id'] ?? null) === $progressLogId)) {
                    $logs[$idx] = array_merge($entry, $fields);
                    $dirty = true;
                    break;
                }
            }
            if ($dirty) {
                $locked->progress_logs = $logs;
            }

            $history = is_array($locked->transfer_history) ? $locked->transfer_history : [];
            $historyDirty = false;
            foreach ($history as $idx => $entry) {
                if (is_array($entry) && (($entry['log_id'] ?? null) === $progressLogId)) {
                    $history[$idx] = array_merge($entry, $fields);
                    $historyDirty = true;
                    break;
                }
            }
            if ($historyDirty) {
                $locked->transfer_history = $history;
            }

            if ($dirty || $historyDirty) {
                $locked->save();
            }
        });
    }
}
