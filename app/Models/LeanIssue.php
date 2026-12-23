<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class LeanIssue extends Model
{
    use HasFactory, SoftDeletes;

    public const MAX_REPORTER_EDITS = 2;
    public const REPORTER_EDIT_WINDOW_MINUTES = 30;

    protected $table = 'lean_issues';

    protected $fillable = [
        'client_uuid',
        'location',
        'title',
        'description',
        'target_departments',
        'reporter_user_id',
        'reporter_name',
        'reporter_dept',
        'reporter_phone',
        'image_url',
        'status',
        'department_accs',
        'claimed_by_name',
        'claimed_by_dept',
        'claimed_at',
        'resolved_by_name',
        'resolved_by_dept',
        'resolved_at',
        'resolution_note',
        'resolution_image_url',
        'ai_status',
        'ai_category',
        'ai_sub_category',
        'ai_urgency',
        'ai_is_minimal',
        'ai_analysis',
        'ai_processed_at',
        'deleted_by_name',
        'transfer_history',
        'pending_transfer',
        'initial_workers',
        'progress_workers',
        'active_workers',
        'contributors',
        'progress_logs',
        'pending_reason',
        'pending_since',
        'total_pending_minutes',
        'pending_history',
        'pending_reminded_at',
        'reopen_count',
        'reopen_history',
        'edit_count',
        'edit_history',
        'last_progress_at',
        'group_escalated_at',
        'owner_escalated_at',
        'escalation_group_count',
        'escalation_owner_count',
        'estimated_completion_at',
        'needs_sheets_sync',
        'sheets_synced_at',
        'sheets_sync_error',
        'map_resort',
        'map_x',
        'map_y',
        'map_label',
    ];

    protected $casts = [
        'map_x'                   => 'float',
        'map_y'                   => 'float',
        'target_departments' => 'array',
        'reporter_user_id'   => 'integer',
        'department_accs'    => 'array',
        'transfer_history'   => 'array',
        'pending_transfer'   => 'array',
        'initial_workers'    => 'array',
        'progress_workers'   => 'array',
        'active_workers'     => 'array',
        'contributors'       => 'array',
        'progress_logs'      => 'array',
        'ai_analysis'        => 'array',
        'ai_is_minimal'      => 'boolean',
        'needs_sheets_sync'  => 'boolean',
        'claimed_at'         => 'datetime',
        'resolved_at'        => 'datetime',
        'ai_processed_at'         => 'datetime',
        'pending_since'           => 'datetime',
        'total_pending_minutes'   => 'integer',
        'pending_history'         => 'array',
        'pending_reminded_at'     => 'datetime',
        'reopen_count'            => 'integer',
        'reopen_history'          => 'array',
        'edit_count'              => 'integer',
        'edit_history'            => 'array',
        'last_progress_at'        => 'datetime',
        'group_escalated_at'      => 'datetime',
        'owner_escalated_at'      => 'datetime',
        'escalation_group_count'  => 'integer',
        'escalation_owner_count'  => 'integer',
        'estimated_completion_at' => 'datetime',
        'sheets_synced_at'        => 'datetime',
    ];

    protected static function booted(): void
    {
        static::saving(function (LeanIssue $issue) {
            $syncColumns = [
                'needs_sheets_sync',
                'sheets_synced_at',
                'sheets_sync_error',
                'group_escalated_at',
                'owner_escalated_at',
                'escalation_group_count',
                'escalation_owner_count',
                'pending_reminded_at',
            ];
            $dirtyNonSyncKeys = array_diff(array_keys($issue->getDirty()), $syncColumns);

            if (!$issue->exists || !empty($dirtyNonSyncKeys)) {
                $issue->needs_sheets_sync = true;
            }
        });

        static::deleted(function (LeanIssue $issue) {
            if ($issue->exists && !$issue->isForceDeleting()) {
                $issue->needs_sheets_sync = true;
                static::withTrashed()->where('id', $issue->id)->update([
                    'needs_sheets_sync' => true,
                ]);
            }
        });

        static::restored(function (LeanIssue $issue) {
            if ($issue->exists) {
                $issue->needs_sheets_sync = true;
                static::withTrashed()->where('id', $issue->id)->update([
                    'needs_sheets_sync' => true,
                ]);
            }
        });
    }

    public function markSheetsSynced(): void
    {
        $now = now();
        $this->needs_sheets_sync = false;
        $this->sheets_synced_at = $now;
        $this->sheets_sync_error = null;

        if ($this->exists) {
            static::withTrashed()->where('id', $this->id)->update([
                'needs_sheets_sync' => false,
                'sheets_synced_at'  => $now,
                'sheets_sync_error' => null,
            ]);
        }
    }

    public function markSheetsSyncFailed(string $error): void
    {
        $truncatedError = mb_substr($error, 0, 1000);
        $this->needs_sheets_sync = true;
        $this->sheets_sync_error = $truncatedError;

        if ($this->exists) {
            static::withTrashed()->where('id', $this->id)->update([
                'needs_sheets_sync' => true,
                'sheets_sync_error' => $truncatedError,
            ]);
        }
    }

    /**
     * Normalize incoming workers (array or comma-separated string) into deduplicated names.
     */
    public static function normalizeWorkerList($workers): array
    {
        if (is_string($workers)) {
            $workers = explode(',', $workers);
        }
        if (!is_array($workers)) {
            return [];
        }

        $result = [];
        $seen = [];
        foreach ($workers as $w) {
            $trimmed = trim((string) $w);
            if ($trimmed === '') {
                continue;
            }
            $lower = mb_strtolower($trimmed);
            if (!isset($seen[$lower])) {
                $seen[$lower] = true;
                $result[] = $trimmed;
            }
        }

        return $result;
    }

    /**
     * Merge incoming contributor names into an existing array without duplicates.
     */
    public static function mergeUniqueNames(?array $existing, array $incoming): array
    {
        return self::normalizeWorkerList(array_merge($existing ?? [], $incoming));
    }

    /**
     * Reset the automatic 1h Group / 3h Owner progress-reminder timer to the given timestamp (default now in app timezone).
     */
    public function resetProgressTimer(?\Illuminate\Support\Carbon $at = null): void
    {
        $tz = config('app.timezone', 'UTC');
        $this->last_progress_at = ($at ?? now($tz))->copy()->setTimezone($tz);
        $this->group_escalated_at = null;
        $this->owner_escalated_at = null;
    }

    /**
     * Append a structured entry to the issue's activity & progress timeline.
     */
    public function addProgressLog(string $type, string $actor, ?string $actorDept = null, ?string $message = null, array $meta = []): string
    {
        $logId = isset($meta['id']) && is_string($meta['id']) && $meta['id'] !== ''
            ? $meta['id']
            : uniqid('log_', true);

        $logs = $this->progress_logs ?? [];
        $logs[] = array_merge([
            'id'         => $logId,
            'type'       => $type, // created | claim | progress | pending | transfer | resolved | escalation_group | escalation_owner
            'actor'      => $actor,
            'actor_dept' => $actorDept,
            'message'    => $message,
            'created_at' => now('Asia/Jakarta')->toIso8601String(),
        ], $meta, ['id' => $logId]);

        $this->progress_logs = $logs;

        return $logId;
    }

    /**
     * Close the active pending window (if currently pending with pending_since) and
     * accumulate paused minutes into total_pending_minutes & pending_history.
     */
    public function closeActivePendingWindow(string $endedBy, string $endedVia, ?\Illuminate\Support\Carbon $at = null, ?string $closeReason = null): int
    {
        if ($this->status !== 'pending') {
            return 0;
        }

        $anchor = $this->pending_since
            ?: ($this->last_progress_at
                ?: ($this->updated_at
                    ?: ($this->claimed_at ?: $this->created_at)));

        if (!$anchor) {
            return 0;
        }

        $tz = config('app.timezone', 'UTC');
        $end = ($at ?? now($tz))->copy()->setTimezone($tz);
        $start = $anchor->copy()->setTimezone($tz);
        $mins = (int) max(0, round($start->diffInSeconds($end, false) / 60));

        $this->total_pending_minutes = (int) ($this->total_pending_minutes ?? 0) + $mins;

        $cleanCloseReason = ($closeReason !== null && trim($closeReason) !== '') ? trim($closeReason) : null;

        $history = is_array($this->pending_history) ? $this->pending_history : [];
        $history[] = [
            'reason'           => (string) ($this->pending_reason ?: 'Tertunda'),
            'close_reason'     => $cleanCloseReason,
            'started_at'       => $start->copy()->setTimezone('Asia/Jakarta')->toIso8601String(),
            'ended_at'         => $end->copy()->setTimezone('Asia/Jakarta')->toIso8601String(),
            'duration_minutes' => $mins,
            'ended_by'         => $endedBy,
            'ended_via'        => $endedVia,
        ];

        $this->pending_history = $history;
        $this->pending_reminded_at = null;

        return $mins;
    }

    /**
     * Determine whether the given user is the original reporter who owns this issue.
     */
    public function isReporter(?User $user): bool
    {
        if (!$user || $user->is_active === false) {
            return false;
        }

        if ($this->reporter_user_id !== null) {
            return (int) $this->reporter_user_id === (int) $user->id;
        }

        // Legacy fallback for tickets created before reporter_user_id was tracked
        $ticketReporter = mb_strtolower(trim((string) $this->reporter_name));
        if ($ticketReporter === '') {
            return false;
        }

        $userStaffName = mb_strtolower(trim((string) ($user->staff_name ?: '')));
        $userName = mb_strtolower(trim((string) ($user->name ?: '')));
        $nameMatches = ($userStaffName !== '' && $ticketReporter === $userStaffName)
            || ($userName !== '' && $ticketReporter === $userName);

        if (!$nameMatches) {
            return false;
        }

        $ticketDept = trim((string) ($this->reporter_dept ?? ''));
        $userDept = trim((string) ($user->department ?? ''));
        if ($ticketDept !== '' && $userDept !== '') {
            $normTicketDept = \App\Http\Controllers\LeanController::normalizeDepartment($ticketDept);
            $normUserDept = \App\Http\Controllers\LeanController::normalizeDepartment($userDept);
            if ($normTicketDept !== '' && $normUserDept !== '' && strcasecmp($normTicketDept, $normUserDept) !== 0) {
                return false;
            }
        }

        return true;
    }

    /**
     * Expiration timestamp of the reporter's 30-minute edit window (strictly from initial creation).
     */
    public function getEditWindowExpiresAt(): ?\Illuminate\Support\Carbon
    {
        return $this->created_at
            ? $this->created_at->copy()->addMinutes(self::REPORTER_EDIT_WINDOW_MINUTES)
            : null;
    }

    /**
     * Check whether the given user can edit this report right now (reporter-only, Open, max 2 edits, <= 30 min from created_at).
     */
    public function canBeEditedBy(?User $user): bool
    {
        if (!$this->isReporter($user)) {
            return false;
        }

        if ($this->status !== 'open') {
            return false;
        }

        if ((int) ($this->edit_count ?? 0) >= self::MAX_REPORTER_EDITS) {
            return false;
        }

        $expiresAt = $this->getEditWindowExpiresAt();
        if (!$expiresAt) {
            return false;
        }

        return now()->lte($expiresAt);
    }
}

