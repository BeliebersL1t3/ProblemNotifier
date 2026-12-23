<?php

namespace App\Services;

use App\Models\PushSubscription;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use Minishlink\WebPush\WebPush;

class WebPushService
{
    /**
     * Get configured WebPush client instance
     */
    protected static function getClient(): ?WebPush
    {
        // Windows OpenSSL configuration safety fallback
        if (PHP_OS_FAMILY === 'Windows' && !getenv('OPENSSL_CONF')) {
            $possibleCnf = 'C:\laragon\bin\php\php-8.3.30-Win32-vs16-x64\extras\ssl\openssl.cnf';
            if (file_exists($possibleCnf)) {
                putenv("OPENSSL_CONF={$possibleCnf}");
            }
        }

        $publicKey = config('services.webpush.vapid_public_key');
        $privateKey = config('services.webpush.vapid_private_key');
        $subject = config('services.webpush.vapid_subject', 'mailto:admin@telunasresorts.com');

        if (empty($publicKey) || empty($privateKey)) {
            Log::warning('WebPushService: VAPID keys are not configured in services.webpush.');
            return null;
        }

        $auth = [
            'VAPID' => [
                'subject' => $subject,
                'publicKey' => $publicKey,
                'privateKey' => $privateKey,
            ],
        ];

        return new WebPush($auth, [
            'TTL' => 86400, // 24 hours queue retention
            'timeout' => 4, // 4-second request timeout to prevent blocking worker
        ]);
    }

    /**
     * Send Web Push notification to a collection or single PushSubscription
     */
    public static function sendToSubscriptions($subscriptions, array $payload): array
    {
        $webPush = self::getClient();
        if (!$webPush) {
            return ['success' => 0, 'failed' => 0, 'cleaned' => 0];
        }

        if ($subscriptions instanceof PushSubscription) {
            $subscriptions = collect([$subscriptions]);
        }

        if (empty($subscriptions) || count($subscriptions) === 0) {
            return ['success' => 0, 'failed' => 0, 'cleaned' => 0];
        }

        $jsonPayload = json_encode(array_merge([
            'icon' => '/logo.png',
            'badge' => '/logo.png',
            'vibrate' => [200, 100, 200],
            'timestamp' => round(microtime(true) * 1000),
        ], $payload));

        $subMap = [];
        foreach ($subscriptions as $sub) {
            try {
                $webPushSub = $sub->toWebPushSubscription();
                $webPush->queueNotification($webPushSub, $jsonPayload);
                $subMap[$sub->endpoint] = $sub->id;
            } catch (\Throwable $e) {
                Log::warning("WebPushService subscription queue error: {$e->getMessage()}");
            }
        }

        $successCount = 0;
        $failedCount = 0;
        $cleanedIds = [];

        try {
            foreach ($webPush->flush() as $report) {
                $endpoint = $report->getEndpoint();
                if ($report->isSuccess()) {
                    $successCount++;
                } else {
                    $failedCount++;
                    Log::info("WebPush dispatch notice for {$endpoint}: {$report->getReason()}");

                    // If device unsubscribed or subscription expired (404/410), delete stale subscription
                    if ($report->isSubscriptionExpired() && isset($subMap[$endpoint])) {
                        $cleanedIds[] = $subMap[$endpoint];
                    }
                }
            }

            if (!empty($cleanedIds)) {
                PushSubscription::whereIn('id', $cleanedIds)->delete();
            }
        } catch (\Throwable $e) {
            Log::error("WebPushService flush execution failed: {$e->getMessage()}");
        }

        return [
            'success' => $successCount,
            'failed' => $failedCount,
            'cleaned' => count($cleanedIds),
        ];
    }

    /**
     * Send notification to a specific user
     */
    public static function notifyUser(int $userId, array $payload): array
    {
        $subs = PushSubscription::where('user_id', $userId)->get();
        return self::sendToSubscriptions($subs, $payload);
    }

    /**
     * Send notification to multiple users
     */
    public static function notifyUsers(array $userIds, array $payload): array
    {
        $subs = PushSubscription::whereIn('user_id', $userIds)->get();
        return self::sendToSubscriptions($subs, $payload);
    }

    /**
     * Helper to extract all relevant departments from an issue payload
     */
    private static function extractDepartments(array $issue): array
    {
        $departments = [];
        foreach (['department', 'origin_department', 'assigned_departments', 'tagged_departments'] as $key) {
            if (!empty($issue[$key])) {
                $val = $issue[$key];
                if (is_array($val)) {
                    $departments = array_merge($departments, $val);
                } elseif (is_string($val)) {
                    $departments = array_merge($departments, explode(',', $val));
                }
            }
        }
        return array_unique(array_filter(array_map('trim', $departments)));
    }

    /**
     * Send notification to all active staff across one or multiple departments and/or admins
     */
    public static function notifyDepartments(array|string $departments, array $payload, ?int $exceptUserId = null, bool $forceNotifyActor = false): array
    {
        $deptList = [];
        if (is_array($departments)) {
            foreach ($departments as $d) {
                if (is_string($d) && trim($d) !== '') {
                    foreach (explode(',', $d) as $sub) {
                        $sub = trim($sub);
                        if ($sub !== '') {
                            $deptList[] = $sub;
                        }
                    }
                }
            }
        } elseif (is_string($departments) && trim($departments) !== '') {
            foreach (explode(',', $departments) as $sub) {
                $sub = trim($sub);
                if ($sub !== '') {
                    $deptList[] = $sub;
                }
            }
        }
        $deptList = array_unique(array_filter($deptList));

        $isAllDepts = in_array('ALL', $deptList, true) || empty($deptList);
        $deptSet = array_map('mb_strtolower', $deptList);

        $notifyActor = $forceNotifyActor || (bool) config('services.webpush.notify_actor', true);

        $userIds = User::select(['id', 'role', 'department', 'permissions', 'is_active', 'approval_status'])
            ->get()
            ->filter(function (User $u) use ($isAllDepts, $deptSet, $exceptUserId, $notifyActor) {
                if (!($u->is_active ?? true) || ($u->approval_status ?? 'approved') !== 'approved') {
                    return false;
                }
                if ($exceptUserId && !$notifyActor && (int) $u->id === (int) $exceptUserId) {
                    return false;
                }
                if ($isAllDepts || $u->isAdmin() || $u->hasPermission('can_view_all_departments')) {
                    return true;
                }
                $uDept = mb_strtolower(trim((string) ($u->department ?? '')));
                return $uDept !== '' && in_array($uDept, $deptSet, true);
            })
            ->pluck('id')
            ->unique()
            ->values()
            ->toArray();

        return self::notifyUsers($userIds, $payload);
    }

    /**
     * Send notification to all active staff in a department and/or admins
     */
    public static function notifyDepartment(string|array $department, array $payload, ?int $exceptUserId = null): array
    {
        return self::notifyDepartments((array)$department, $payload, $exceptUserId);
    }

    /**
     * Send high-priority broadcast for new issue or SOS
     */
    public static function notifyNewIssue(array $issue, ?int $reportedByUserId = null): array
    {
        $isEmergency = !empty($issue['is_emergency']) || (!empty($issue['priority']) && strtolower($issue['priority']) === 'urgent');
        $title = $isEmergency 
            ? "🚨 DARURAT (SOS): " . ($issue['title'] ?? 'Tiket Baru')
            : "🔔 Tiket Baru: " . ($issue['title'] ?? 'Isu Baru');

        $dept = $issue['department'] ?? 'General';
        $location = $issue['location'] ?? 'Lokasi Umum';
        $body = "Dept: {$dept} | Lokasi: {$location}" . (!empty($issue['reporter']) ? " | Pelapor: {$issue['reporter']}" : "");

        $issueId = $issue['id'] ?? '';
        $url = $issueId ? "/?issue=" . urlencode($issueId) : "/";

        $payload = [
            'title' => $title,
            'body' => $body,
            'icon' => '/logo.png',
            'badge' => '/logo.png',
            'tag' => 'issue-' . ($issueId ?: uniqid()),
            'data' => [
                'url' => $url,
                'issueId' => $issueId,
                'isEmergency' => $isEmergency,
            ],
            'requireInteraction' => $isEmergency, // Persistent on screen if emergency
        ];

        $depts = self::extractDepartments($issue);
        return self::notifyDepartments(!empty($depts) ? $depts : [$dept], $payload, $reportedByUserId);
    }

    /**
     * Send notification when an issue is claimed (taken / in progress)
     */
    public static function notifyIssueTaken(array $issue, string $takerName, ?int $takerUserId = null): array
    {
        $issueId = $issue['id'] ?? '';
        $title = "👷 Isu Sedang Dikerjakan (#{$issueId})";
        $body = "{$takerName} mulai menangani: " . ($issue['title'] ?? 'Isu') . " di " . ($issue['location'] ?? 'lokasi');
        $url = "/?issue=" . urlencode($issueId);

        $payload = [
            'title' => $title,
            'body' => $body,
            'icon' => '/logo.png',
            'tag' => 'issue-taken-' . $issueId,
            'data' => [
                'url' => $url,
                'issueId' => $issueId,
            ],
        ];

        $depts = self::extractDepartments($issue);
        return self::notifyDepartments(!empty($depts) ? $depts : [$issue['department'] ?? ''], $payload, $takerUserId);
    }

    /**
     * Send notification when an issue is marked as pending
     */
    public static function notifyIssuePending(array $issue, string $pendingByName, string $reason = '', ?int $actorUserId = null): array
    {
        $issueId = $issue['id'] ?? '';
        $title = "⏸️ Isu Tertunda (Pending) (#{$issueId})";
        $reasonSnippet = !empty($reason) ? " Alasan: {$reason}" : '';
        $body = "Ditandai pending oleh {$pendingByName}.{$reasonSnippet}";
        $url = "/?issue=" . urlencode($issueId);

        $payload = [
            'title' => $title,
            'body' => $body,
            'icon' => '/logo.png',
            'tag' => 'issue-pending-' . $issueId,
            'data' => [
                'url' => $url,
                'issueId' => $issueId,
            ],
        ];

        $depts = self::extractDepartments($issue);
        return self::notifyDepartments(!empty($depts) ? $depts : [$issue['department'] ?? ''], $payload, $actorUserId);
    }

    /**
     * Send notification when an issue is solved
     */
    public static function notifyIssueSolved(array $issue, string $solverName, ?int $solverUserId = null): array
    {
        $issueId = $issue['id'] ?? '';
        $title = "✅ Isu Selesai (#{$issueId})";
        $body = "Diselesaikan oleh {$solverName}: " . ($issue['title'] ?? 'Isu');
        $url = "/?issue=" . urlencode($issueId);

        $payload = [
            'title' => $title,
            'body' => $body,
            'icon' => '/logo.png',
            'tag' => 'issue-solved-' . $issueId,
            'data' => [
                'url' => $url,
                'issueId' => $issueId,
            ],
        ];

        $depts = self::extractDepartments($issue);
        return self::notifyDepartments(!empty($depts) ? $depts : [$issue['department'] ?? ''], $payload, $solverUserId);
    }

    /**
     * Send Web Push notification to all active, approved Administrators.
     */
    public static function notifyAdmins(array $payload): array
    {
        $adminIds = User::where('role', 'admin')
            ->where('is_active', true)
            ->whereNull('deleted_at')
            ->get(['id', 'approval_status'])
            ->filter(fn (User $u) => ($u->approval_status ?? 'approved') === 'approved')
            ->pluck('id')
            ->unique()
            ->values()
            ->toArray();

        if (empty($adminIds)) {
            return ['success' => 0, 'failed' => 0, 'cleaned' => 0];
        }

        return self::notifyUsers($adminIds, $payload);
    }

    /**
     * Build structured Web Push payload for Admin ticket deletion requests.
     */
    public static function buildDeleteRequestPayload(
        string $issueCode,
        string $title,
        string $requesterName,
        string $requesterDept,
        string $reason
    ): array {
        return [
            'title'              => "🗑️ Pengajuan Hapus Tiket #{$issueCode}",
            'body'               => "{$requesterName} ({$requesterDept}): \"{$reason}\" — {$title}",
            'icon'               => '/logo.png',
            'badge'              => '/logo.png',
            'tag'                => "issue-delete-req-{$issueCode}",
            'requireInteraction' => true,
            'data'               => [
                'url'       => "/?focus={$issueCode}",
                'issueCode' => $issueCode,
                'type'      => 'issue_delete_request',
            ],
        ];
    }

    /**
     * Notify all active Administrators via Web Push when a ticket deletion is requested.
     */
    public static function notifyAdminDeleteRequest(
        string $issueCode,
        string $title,
        string $requesterName,
        string $requesterDept,
        string $reason
    ): array {
        return self::notifyAdmins(
            self::buildDeleteRequestPayload($issueCode, $title, $requesterName, $requesterDept, $reason)
        );
    }

    /**
     * Notify the requesting user via Web Push when Admin rejects a ticket deletion request.
     */
    public static function notifyDeleteRequestRejected(
        int $requesterUserId,
        string $issueCode,
        string $title,
        string $adminName,
        string $rejectionReason
    ): array {
        return self::notifyUser($requesterUserId, [
            'title' => "❌ Pengajuan Hapus Ditolak (#{$issueCode})",
            'body'  => "Admin {$adminName}: \"{$rejectionReason}\" — {$title}",
            'icon'  => '/logo.png',
            'badge' => '/logo.png',
            'tag'   => "issue-delete-rej-{$issueCode}",
            'data'  => [
                'url'       => "/?focus={$issueCode}",
                'issueCode' => $issueCode,
                'type'      => 'issue_delete_rejected',
            ],
        ]);
    }
}
