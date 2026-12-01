<?php

namespace App\Observers;

use App\Models\LeanIssue;
use App\Services\GoogleSheetsSyncService;
use Illuminate\Support\Facades\Log;

class LeanIssueObserver
{
    /**
     * Flag to prevent recursion or disable during bulk migrations/seeders.
     */
    public static bool $disabled = false;

    /**
     * Per-request coalesced terminating sync queue keyed by issue ID.
     */
    protected static array $pendingSyncs = [];
    protected static bool $terminatingRegistered = false;

    /**
     * Handle the LeanIssue "saved" event (created or updated).
     */
    public function saved(LeanIssue $issue): void
    {
        if (static::$disabled) {
            return;
        }

        // Avoid duplicate sync if soft-deleted (deleted event handles it)
        if ($issue->trashed()) {
            return;
        }

        $issueId = $issue->id;
        $this->dispatchSync($issueId, false, null);
    }

    /**
     * Handle the LeanIssue "deleted" event (soft delete).
     */
    public function deleted(LeanIssue $issue): void
    {
        if (static::$disabled) {
            return;
        }

        $issueId = $issue->id;
        $deletedBy = $issue->deleted_by_name ?? 'Supervisor';

        $this->dispatchSync($issueId, true, $deletedBy);
    }

    /**
     * Handle the LeanIssue "restored" event.
     */
    public function restored(LeanIssue $issue): void
    {
        if (static::$disabled) {
            return;
        }

        $issueId = $issue->id;
        $this->dispatchSync($issueId, false, null);
    }

    /**
     * Coalesce sync requests per issue ID within a request and flush once during termination,
     * preventing duplicate webhook calls and racing saved/deleted events.
     */
    protected function dispatchSync(int $issueId, bool $isDeleted, ?string $deletedBy): void
    {
        static::$pendingSyncs[$issueId] = [
            'isDeleted' => $isDeleted,
            'deletedBy' => $deletedBy,
        ];

        if (static::$terminatingRegistered) {
            return;
        }

        static::$terminatingRegistered = true;

        app()->terminating(static function () {
            $batch = static::$pendingSyncs;
            static::$pendingSyncs = [];
            static::$terminatingRegistered = false;

            $syncService = app(GoogleSheetsSyncService::class);
            foreach ($batch as $id => $meta) {
                try {
                    $target = LeanIssue::withTrashed()->find($id);
                    if ($target) {
                        $syncService->syncIssue($target, $meta['isDeleted'], $meta['deletedBy']);
                    }
                } catch (\Throwable $e) {
                    Log::warning("LeanIssueObserver: Auto-sync to Google Sheets failed for issue #{$id}: " . $e->getMessage());
                }
            }
        });
    }
}
