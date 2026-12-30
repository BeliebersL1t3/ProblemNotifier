<?php

namespace App\Http\Controllers;

use App\Models\LeanIssue;
use App\Models\PendingWhatsappNotification;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\GoogleSheetsSyncService;
use App\Services\ReporterWhatsAppOutboxService;
use App\Services\TicketNotificationService;
use App\Services\WebPushService;
use App\Services\WhatsAppTemplateService;
use Carbon\Carbon;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Inertia\Inertia;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class LeanController extends Controller
{
    public const DEPARTMENTS = [
        'Engineer',
        'HK',
        'Fasilitas',
        'Kitchen',
        'GR',
        'IT',
        'OE',
        'Procurement',
        'Finance',
        'Reservasi',
        'HR',
    ];

    public const MAIN_LOCATIONS = [
        'TPI',
        'TBR',
        'Kantor',
    ];

    /**
     * Save an uploaded image using strictly MIME-verified safe extensions (never client-supplied extension).
     */
    private function storeSafeUploadImage(UploadedFile $file, string $prefix, string $fieldName = 'image'): string
    {
        $allowedExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif'];
        $detectedExt = strtolower((string) ($file->extension() ?: $file->guessExtension() ?: ''));
        if ($detectedExt === 'jpeg') {
            $detectedExt = 'jpg';
        }
        if (!in_array($detectedExt, $allowedExtensions, true)) {
            throw ValidationException::withMessages([
                $fieldName => ['Format file gambar tidak didukung. Gunakan JPG, PNG, GIF, WEBP, atau HEIC.'],
            ]);
        }

        $uploadDir = public_path('uploads');
        if (!is_dir($uploadDir)) {
            mkdir($uploadDir, 0755, true);
        }

        $filename = $prefix . '_' . time() . '_' . Str::random(8) . '.' . $detectedExt;
        $file->move($uploadDir, $filename);

        return '/uploads/' . $filename;
    }

    /**
     * Safely unlink a local file inside public/uploads/ when a DB save fails or deduplicates.
     */
    private function deleteLocalUpload(?string $imageUrl): void
    {
        if (empty($imageUrl) || !str_starts_with($imageUrl, '/uploads/')) {
            return;
        }

        $uploadDir = realpath(public_path('uploads'));
        if ($uploadDir === false) {
            return;
        }

        $filename = basename($imageUrl);
        if ($filename === '' || $filename === '.' || $filename === '..') {
            return;
        }

        $fullPath = $uploadDir . DIRECTORY_SEPARATOR . $filename;
        if (is_file($fullPath)) {
            if (!@unlink($fullPath)) {
                Log::warning("Failed deleting orphaned upload file: {$fullPath}");
            }
        }
    }

    /**
     * Format a standardized idempotent JSON / Inertia response for deduplicated store() calls.
     */
    private function deduplicatedStoreResponse(Request $request, LeanIssue $existing)
    {
        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json([
                'success'      => true,
                'message'      => __('telunas.lean_store_success'),
                'issue'        => $existing,
                'deduplicated' => true,
            ]);
        }

        return redirect()->back()->with('success', __('telunas.lean_store_success'));
    }

    /**
     * Format a standardized idempotent JSON response for deduplicated apiStore() calls.
     */
    private function deduplicatedApiStoreResponse(LeanIssue $existing)
    {
        $code = self::formatIssueCode($existing);
        return response()->json([
            'success'      => true,
            'deduplicated' => true,
            'message'      => __('telunas.lean_api_store_success'),
            'data'         => [
                'id'               => $code,
                'raw_id'           => $existing->id,
                'title'            => $existing->title,
                'location'         => $existing->location,
                'department'       => $existing->target_departments[0] ?? '',
                'reporter'         => $existing->reporter_name,
                'reporter_phone'   => $existing->reporter_phone,
                'status'           => $existing->status,
                'last_progress_at' => $existing->last_progress_at ? $existing->last_progress_at->toIso8601String() : null,
                'imageUrl'         => $existing->image_url,
            ],
        ]);
    }

    /**
     * Normalize department names across UI, database accounts, and tests (e.g. Engineering -> Engineer).
     */
    public static function normalizeDepartment(?string $dept): string
    {
        return \App\Services\DepartmentService::normalizeDepartment($dept);
    }

    /**
     * Format a canonical department key into its user-facing display label.
     * Keeps DB storage, ticket codes, Sheets sync, and WA group routing canonical.
     */
    public static function formatDepartmentDisplay(?string $dept): string
    {
        return \App\Services\DepartmentService::formatDepartmentDisplay($dept);
    }

    /**
     * Format a list of canonical department keys into a readable comma-separated label.
     */
    public static function formatDepartmentList(array $departments, string $fallback = 'Umum'): string
    {
        $formatted = [];
        foreach ($departments as $dept) {
            $label = self::formatDepartmentDisplay((string) $dept);
            if ($label !== '' && !in_array($label, $formatted, true)) {
                $formatted[] = $label;
            }
        }

        return !empty($formatted) ? implode(', ', $formatted) : $fallback;
    }

    /**
     * Determine whether a user is allowed to mutate an issue's status/workflow.
     * Everyone can view all issues, but only Admin or accounts in target_departments can manage status.
     */
    public static function canUserManageIssue(?User $user, LeanIssue $issue): bool
    {
        if (!$user || $user->is_active === false) {
            return false;
        }

        if ($user->isAdmin()) {
            return true;
        }

        if (!$user->hasPermission('can_manage_issues')) {
            return false;
        }

        $userDept = self::normalizeDepartment($user->department);
        if ($userDept === '') {
            return false;
        }

        $targets = is_array($issue->target_departments)
            ? $issue->target_departments
            : (json_decode((string) $issue->target_departments, true) ?: []);

        foreach ($targets as $target) {
            if (strcasecmp(self::normalizeDepartment((string) $target), $userDept) === 0) {
                return true;
            }
        }

        return false;
    }

    /**
     * Check if a user can ACC or Reject a pending department transfer request.
     * Restricted strictly to Admins or authorized staff of the destination department (to_department).
     */
    public static function canUserDecidePendingTransfer(?User $user, LeanIssue $issue): bool
    {
        if (!$user || $user->is_active === false) {
            return false;
        }

        $pending = is_array($issue->pending_transfer) ? $issue->pending_transfer : null;
        if (empty($pending['to_department'])) {
            return false;
        }

        if ($user->isAdmin()) {
            return true;
        }

        if (!$user->hasPermission('can_manage_issues')) {
            return false;
        }

        $userDept = self::normalizeDepartment((string) $user->department);
        $toDept = self::normalizeDepartment((string) $pending['to_department']) ?: trim((string) $pending['to_department']);

        return $userDept !== '' && strcasecmp($userDept, $toDept) === 0;
    }

    /**
     * Check if a user can cancel an active pending transfer request (Admin or current owning dept).
     */
    public static function canUserCancelPendingTransfer(?User $user, LeanIssue $issue): bool
    {
        if (!$user || $user->is_active === false || empty($issue->pending_transfer)) {
            return false;
        }

        return $user->isAdmin() || self::canUserManageIssue($user, $issue);
    }

    /**
     * Enforce department ownership authorization on status-changing endpoints.
     */
    protected function authorizeDepartmentAction(LeanIssue $issue): User
    {
        $user = auth()->user();
        if (!$user) {
            abort(403, __('telunas.lean_auth_required'));
        }

        if (!self::canUserManageIssue($user, $issue)) {
            $targetsStr = implode(', ', is_array($issue->target_departments) ? $issue->target_departments : []);
            abort(403, __('telunas.lean_dept_denied', ['targets' => $targetsStr]));
        }

        return $user;
    }

    /**
     * Determine whether a ticket was reported by and assigned exclusively to the same department
     * (used to prevent duplicate DM + group WhatsApp notifications on self-department issues).
     */
    public static function isSelfDepartmentReport(LeanIssue $issue): bool
    {
        $reporterDeptRaw = trim((string) ($issue->reporter_dept ?? ''));
        if ($reporterDeptRaw === '') {
            return false;
        }
        $reporterDept = self::normalizeDepartment($reporterDeptRaw) ?: $reporterDeptRaw;

        $targets = is_array($issue->target_departments)
            ? array_values(array_filter(array_map(fn ($d) => trim((string) $d), $issue->target_departments), fn ($d) => $d !== ''))
            : [];
        if (empty($targets)) {
            return false;
        }

        foreach ($targets as $target) {
            $normTarget = self::normalizeDepartment($target) ?: $target;
            if (strcasecmp($normTarget, $reporterDept) !== 0) {
                return false;
            }
        }

        return true;
    }

    /**
     * Resolve reporter WhatsApp number from active approved staff records when phone input is left blank.
     */
    protected function resolveReporterPhoneFallback(?string $submittedPhone, string $reporterName, ?string $reporterDept = null): ?string
    {
        $cleanSubmitted = trim((string) $submittedPhone);
        if ($cleanSubmitted !== '') {
            return $cleanSubmitted;
        }

        $targetName = mb_strtolower(trim($reporterName));
        if ($targetName === '') {
            return null;
        }

        $matches = User::activeApproved()
            ->whereNotNull('whatsapp_number')
            ->where('whatsapp_number', '!=', '')
            ->get(['id', 'name', 'staff_name', 'department', 'whatsapp_number'])
            ->filter(function (User $u) use ($targetName) {
                $staffLower = mb_strtolower(trim((string) $u->staff_name));
                $nameLower = mb_strtolower(trim((string) $u->name));
                return $staffLower === $targetName || $nameLower === $targetName;
            })
            ->values();

        if ($matches->count() === 1) {
            return trim((string) $matches->first()->whatsapp_number) ?: null;
        }

        if ($matches->count() > 1 && !empty($reporterDept)) {
            $normDept = self::normalizeDepartment($reporterDept);
            $deptMatches = $matches->filter(function (User $u) use ($normDept) {
                return strcasecmp(self::normalizeDepartment((string) $u->department), $normDept) === 0;
            })->values();

            if ($deptMatches->count() === 1) {
                return trim((string) $deptMatches->first()->whatsapp_number) ?: null;
            }
        }

        return null;
    }

    /**
     * Resolve reporter WhatsApp number for an existing issue, falling back to staff directory lookup.
     */
    protected function resolveIssueReporterPhone(LeanIssue $issue): ?string
    {
        return $this->resolveReporterPhoneFallback(
            $issue->reporter_phone,
            (string) $issue->reporter_name,
            $issue->reporter_dept
        );
    }

    /**
     * Parse optional Estimated Completion Time input, treating naive browser datetime-local values as Asia/Jakarta (WIB).
     */
    protected function parseEstimatedCompletionValue(mixed $value): ?Carbon
    {
        $raw = trim((string) ($value ?? ''));
        if ($raw === '') {
            return null;
        }

        try {
            $parsed = Carbon::parse($raw, 'Asia/Jakarta');
        } catch (\Throwable $t) {
            Log::warning('Invalid estimated_completion_at input: ' . $raw, ['error' => $t->getMessage()]);
            throw ValidationException::withMessages([
                'estimated_completion_at' => [__('validation.date', ['attribute' => __('validation.attributes.estimated_completion_at')])],
            ]);
        }

        return $parsed->setTimezone(config('app.timezone'))->startOfMinute();
    }

    /**
     * Resolve whether estimated_completion_at is updated, preserved, or explicitly cleared on workflow actions.
     */
    protected function resolveEstimatedCompletionUpdate(
        Request $request,
        ?Carbon $currentEta,
        bool $preserveWhenBlankWithoutClear = false
    ): array {
        $clearFlag = $request->has('clear_eta')
            && filter_var($request->input('clear_eta'), FILTER_VALIDATE_BOOLEAN);

        $previous = $currentEta
            ? $currentEta->copy()->setTimezone(config('app.timezone'))->startOfMinute()
            : null;

        if ($clearFlag) {
            return [
                'eta'     => null,
                'changed' => $previous !== null,
                'cleared' => $previous !== null,
            ];
        }

        if (!$request->exists('estimated_completion_at')) {
            return [
                'eta'     => $previous,
                'changed' => false,
                'cleared' => false,
            ];
        }

        $raw = $request->input('estimated_completion_at');
        if ($raw === null || trim((string) $raw) === '') {
            if ($preserveWhenBlankWithoutClear) {
                return [
                    'eta'     => $previous,
                    'changed' => false,
                    'cleared' => false,
                ];
            }

            return [
                'eta'     => null,
                'changed' => $previous !== null,
                'cleared' => $previous !== null,
            ];
        }

        $parsed = $this->parseEstimatedCompletionValue($raw);
        $changed = ($previous?->timestamp) !== ($parsed?->timestamp);

        return [
            'eta'     => $parsed,
            'changed' => $changed,
            'cleared' => false,
        ];
    }

    /**
     * Format an ETA timestamp cleanly in Asia/Jakarta (WIB) for operational notifications and logs.
     */
    protected function formatEtaWib(?Carbon $eta): ?string
    {
        if (!$eta) {
            return null;
        }

        return $eta->copy()->setTimezone('Asia/Jakarta')->format('d M Y, H:i') . ' WIB';
    }

    /**
     * Evaluate resolved ticket SLA punctuality against estimated_completion_at.
     */
    protected function evaluateSlaStatus(LeanIssue $issue): array
    {
        if (!$issue->estimated_completion_at || !$issue->resolved_at) {
            return [
                'has_eta'    => (bool) $issue->estimated_completion_at,
                'sla_status' => null,
            ];
        }

        $etaMinute = $issue->estimated_completion_at->copy()->setTimezone(config('app.timezone'))->startOfMinute();
        $resolvedMinute = $issue->resolved_at->copy()->setTimezone(config('app.timezone'))->startOfMinute();

        return [
            'has_eta'    => true,
            'sla_status' => $resolvedMinute->lte($etaMinute) ? 'on_time' : 'overdue',
        ];
    }

    /**
     * Build shared dataset for Lean views (Dashboard, Map, Analytics).
     */
    protected static function appendLocalUploadVersion(?string $rawUrl, ?Carbon $updatedAt = null): ?string
    {
        if (!$rawUrl) {
            return null;
        }
        $path = parse_url($rawUrl, PHP_URL_PATH) ?: $rawUrl;
        if (str_starts_with($path, '/uploads/') && !str_contains($path, '..')) {
            if ($updatedAt !== null) {
                return $path . '?v=' . $updatedAt->timestamp;
            }
            $fullPath = public_path(ltrim($path, '/'));
            if (is_file($fullPath)) {
                $mtime = filemtime($fullPath);
                if ($mtime !== false) {
                    return $path . '?v=' . $mtime;
                }
            }
        }
        return $path;
    }

    protected function buildIssuesPayload(User $authUser)
    {
        return LeanIssue::query()
            ->select([
                'id',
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
                'initial_workers',
                'progress_workers',
                'active_workers',
                'contributors',
                'progress_logs',
                'pending_reason',
                'pending_since',
                'last_progress_at',
                'group_escalated_at',
                'owner_escalated_at',
                'escalation_group_count',
                'escalation_owner_count',
                'resolved_by_name',
                'resolved_by_dept',
                'resolved_at',
                'resolution_note',
                'resolution_image_url',
                'created_at',
                'updated_at',
                'total_pending_minutes',
                'pending_history',
                'reopen_count',
                'reopen_history',
                'edit_count',
                'edit_history',
                'transfer_history',
                'pending_transfer',
                'map_resort',
                'map_x',
                'map_y',
                'map_label',
                'deleted_at',
            ])
            ->orderBy('created_at', 'desc')
            ->get()
            ->map(function ($item) use ($authUser) {
                $code = self::formatIssueCode($item);
                $imageUrl = self::appendLocalUploadVersion($item->image_url, $item->updated_at);
                $resImageUrl = self::appendLocalUploadVersion($item->resolution_image_url, $item->updated_at);

                return [
                    'id'                   => $item->id,
                    'issue_code'           => $code,
                    'location'             => $item->location,
                    'title'                => $item->title,
                    'description'          => $item->description,
                    'target_departments'     => $item->target_departments ?? [],
                    'reporter_user_id'       => $item->reporter_user_id ? (int) $item->reporter_user_id : null,
                    'reporter_name'          => $item->reporter_name,
                    'reporter_dept'          => $item->reporter_dept,
                    'reporter_phone'         => $item->reporter_phone,
                    'image_url'              => $imageUrl,
                    'status'                 => $item->status,
                    'department_accs'        => $item->department_accs ?? [],
                    'claimed_by_name'        => $item->claimed_by_name,
                    'claimed_by_dept'        => $item->claimed_by_dept,
                    'claimed_at'             => $item->claimed_at ? $item->claimed_at->toIso8601String() : null,
                    'initial_workers'        => $item->initial_workers ?? [],
                    'progress_workers'       => $item->progress_workers ?? [],
                    'active_workers'         => $item->active_workers ?? [],
                    'contributors'           => $item->contributors ?? [],
                    'progress_logs'          => $item->progress_logs ?? [],
                    'pending_reason'         => $item->pending_reason,
                    'pending_since'          => $item->pending_since ? $item->pending_since->toIso8601String() : null,
                    'last_progress_at'       => $item->last_progress_at ? $item->last_progress_at->toIso8601String() : ($item->created_at ? $item->created_at->toIso8601String() : null),
                    'group_escalated_at'     => $item->group_escalated_at ? $item->group_escalated_at->toIso8601String() : null,
                    'owner_escalated_at'     => $item->owner_escalated_at ? $item->owner_escalated_at->toIso8601String() : null,
                    'escalation_group_count' => (int) ($item->escalation_group_count ?? 0),
                    'escalation_owner_count' => (int) ($item->escalation_owner_count ?? 0),
                    'resolved_by_name'       => $item->resolved_by_name,
                    'resolved_by_dept'       => $item->resolved_by_dept,
                    'resolved_at'            => $item->resolved_at ? $item->resolved_at->toIso8601String() : null,
                    'resolution_note'        => $item->resolution_note,
                    'resolution_image_url'   => $resImageUrl,
                    'created_at'             => $item->created_at ? $item->created_at->toIso8601String() : null,
                    'created_at_human'       => $item->created_at ? $item->created_at->locale(app()->getLocale())->diffForHumans() : '',
                    'total_pending_minutes'  => (int) ($item->total_pending_minutes ?? 0),
                    'pending_history'        => $item->pending_history ?? [],
                    'reopen_count'           => (int) ($item->reopen_count ?? 0),
                    'reopen_history'         => $item->reopen_history ?? [],
                    'can_reopen'             => $authUser->isAdmin() || ((bool) $authUser->is_hod && self::canUserManageIssue($authUser, $item)),
                    'edit_count'             => (int) ($item->edit_count ?? 0),
                    'edit_history'           => $item->edit_history ?? [],
                    'max_edits'              => LeanIssue::MAX_REPORTER_EDITS,
                    'edit_window_expires_at' => $item->getEditWindowExpiresAt()?->toIso8601String(),
                    'can_edit_report'        => $item->canBeEditedBy($authUser),
                    'can_delete'             => $authUser->isAdmin(),
                    'can_request_delete'     => !$authUser->isAdmin() && ($item->isReporter($authUser) || self::canUserManageIssue($authUser, $item)),
                    'transfer_history'       => $item->transfer_history ?? [],
                    'pending_transfer'       => $item->pending_transfer,
                    'can_decide_transfer'    => self::canUserDecidePendingTransfer($authUser, $item),
                    'can_cancel_transfer'    => self::canUserCancelPendingTransfer($authUser, $item),
                    'can_manage'             => self::canUserManageIssue($authUser, $item),
                    'map_resort'             => $item->map_resort,
                    'map_x'                  => $item->map_x !== null ? (float) $item->map_x : null,
                    'map_y'                  => $item->map_y !== null ? (float) $item->map_y : null,
                    'map_label'              => $item->map_label,
                ];
            });
    }

    /**
     * Build a lighter issues dataset tailored for the interactive island map view.
     */
    protected function buildMapIssuesPayload()
    {
        return LeanIssue::query()
            ->select([
                'id',
                'location',
                'title',
                'description',
                'target_departments',
                'reporter_name',
                'reporter_dept',
                'image_url',
                'status',
                'claimed_at',
                'progress_logs',
                'reopen_count',
                'resolved_at',
                'created_at',
                'updated_at',
                'transfer_history',
                'map_resort',
                'map_x',
                'map_y',
                'map_label',
                'deleted_at',
            ])
            ->orderBy('created_at', 'desc')
            ->get()
            ->map(function ($item) {
                return [
                    'id'                 => $item->id,
                    'issue_code'         => self::formatIssueCode($item),
                    'location'           => $item->location,
                    'title'              => $item->title,
                    'description'        => $item->description,
                    'target_departments' => $item->target_departments ?? [],
                    'reporter_name'      => $item->reporter_name,
                    'reporter_dept'      => $item->reporter_dept,
                    'image_url'          => self::appendLocalUploadVersion($item->image_url, $item->updated_at),
                    'status'             => $item->status,
                    'claimed_at'         => $item->claimed_at ? $item->claimed_at->toIso8601String() : null,
                    'progress_logs'      => $item->progress_logs ?? [],
                    'reopen_count'       => (int) ($item->reopen_count ?? 0),
                    'resolved_at'        => $item->resolved_at ? $item->resolved_at->toIso8601String() : null,
                    'created_at'         => $item->created_at ? $item->created_at->toIso8601String() : null,
                    'updated_at'         => $item->updated_at ? $item->updated_at->toIso8601String() : null,
                    'transfer_history'   => $item->transfer_history ?? [],
                    'map_resort'         => $item->map_resort,
                    'map_x'              => $item->map_x !== null ? (float) $item->map_x : null,
                    'map_y'              => $item->map_y !== null ? (float) $item->map_y : null,
                    'map_label'          => $item->map_label,
                ];
            });
    }

    protected function buildStaffDirectoryPayload(): array
    {
        return Cache::remember('lean_staff_directory_payload', 120, function () {
            return User::activeApproved()
                ->select('id', 'name', 'staff_name', 'department', 'subdivision', 'whatsapp_number')
                ->orderBy('name')
                ->get()
                ->map(function ($u) {
                    return [
                        'id'              => $u->id,
                        'name'            => $u->staff_name ?: $u->name,
                        'department'      => $u->department,
                        'subdivision'     => $u->subdivision,
                        'whatsapp_number' => $u->whatsapp_number,
                    ];
                })
                ->all();
        });
    }

    protected function buildSharedLeanData(string $view = 'index'): array
    {
        $authUser = auth()->user();
        if (!$authUser) {
            abort(401, __('telunas.lean_dashboard_auth'));
        }

        $currentUser = [
            'id'          => $authUser->id,
            'name'        => $authUser->name,
            'staff_name'  => $authUser->staff_name ?: $authUser->name,
            'department'  => $authUser->department,
            'subdivision' => $authUser->subdivision,
            'is_admin'    => $authUser->role === 'admin',
            'is_hod'      => (bool) $authUser->is_hod,
            'hod_title'   => $authUser->hod_title,
            'avatar_url'  => $authUser->avatar_url,
        ];

        $base = [
            'departments' => \App\Services\DepartmentService::activeNames(),
            'locations'   => self::MAIN_LOCATIONS,
            'currentUser' => $currentUser,
        ];

        if ($view === 'map') {
            return [
                ...$base,
                'issues' => Inertia::defer(fn () => $this->buildMapIssuesPayload(), 'issues'),
            ];
        }

        $isAdmin = $authUser->isAdmin();
        $spreadsheetId = trim((string) config('services.google.lean_spreadsheet_id', ''));
        $spreadsheetUrl = ($isAdmin && $spreadsheetId !== '')
            ? "https://docs.google.com/spreadsheets/d/{$spreadsheetId}/edit?usp=sharing"
            : null;

        if ($view === 'analytics') {
            return [
                ...$base,
                'issues'                => Inertia::defer(fn () => $this->buildIssuesPayload($authUser), 'issues'),
                'spreadsheetUrl'        => $spreadsheetUrl,
                'monthGids'             => Inertia::defer(fn () => $isAdmin ? app(\App\Services\LeanSheetDirectService::class)->getMonthGids() : [], 'meta'),
                'unconnectedYearAlerts' => Inertia::defer(fn () => $isAdmin ? app(\App\Services\LeanSheetDirectService::class)->getUnconnectedYearsWithPendingIssues() : [], 'meta'),
            ];
        }

        $hasPendingSync = LeanIssue::withTrashed()->where('needs_sheets_sync', true)->exists();
        $needsAutoReconcile = $hasPendingSync || \App\Services\LeanSheetDirectService::hasPendingClear();

        return [
            ...$base,
            'issues'                => Inertia::defer(fn () => $this->buildIssuesPayload($authUser), 'issues'),
            'staffDirectory'        => Inertia::defer(fn () => $this->buildStaffDirectoryPayload(), 'meta'),
            'spreadsheetUrl'        => $spreadsheetUrl,
            'monthGids'             => Inertia::defer(fn () => $isAdmin ? app(\App\Services\LeanSheetDirectService::class)->getMonthGids() : [], 'meta'),
            'needsAutoReconcile'    => $needsAutoReconcile,
            'unconnectedYearAlerts' => Inertia::defer(fn () => $isAdmin ? app(\App\Services\LeanSheetDirectService::class)->getUnconnectedYearsWithPendingIssues() : [], 'meta'),
        ];
    }

    /**
     * Display the mobile-first lean dashboard.
     */
    public function index(Request $request)
    {
        return Inertia::render('Lean/Index', $this->buildSharedLeanData('index'));
    }

    /**
     * Display the dedicated interactive island map page.
     */
    public function map(Request $request)
    {
        return Inertia::render('Lean/Map', $this->buildSharedLeanData('map'));
    }

    /**
     * Lightweight endpoint returning a compact issues version signature for polling.
     */
    public function issuesVersion()
    {
        $row = LeanIssue::query()
            ->selectRaw('COUNT(*) as total_count, MAX(updated_at) as last_updated, MAX(id) as max_id')
            ->first();

        return response()->json([
            'version' => sprintf(
                '%d:%d:%s',
                (int) ($row->total_count ?? 0),
                (int) ($row->max_id ?? 0),
                (string) ($row->last_updated ?? '')
            ),
        ]);
    }

    /**
     * Display the dedicated operational analytics & statistics page.
     */
    public function analytics(Request $request)
    {
        return Inertia::render('Lean/Analytics', $this->buildSharedLeanData('analytics'));
    }

    /**
     * Store a newly created lean issue in the official tracker.
     */
    public function store(Request $request)
    {
        $currentUser = auth()->user();
        if (!$currentUser) {
            abort(403, __('telunas.lean_auth_required'));
        }
        if ($currentUser->is_active === false) {
            abort(403, 'Akun Anda telah dinonaktifkan. Silakan hubungi Administrator.');
        }

        $validated = $request->validate([
            'client_uuid'          => 'nullable|string|max:64',
            'location'             => 'required|string|max:255',
            'title'                => 'required|string|max:255',
            'description'          => 'nullable|string|max:5000',
            'target_departments'   => 'required|array|min:1|max:1',
            'target_departments.*' => 'required|string|max:50',
            'reporter_name'        => 'nullable|string|max:255',
            'reporter_dept'        => 'nullable|string|max:100',
            'reporter_phone'       => 'nullable|string|max:30',
            'image'                => 'nullable|image|mimes:jpg,jpeg,png,gif,webp,heic,heif|max:10240',
            'reported_at'          => 'nullable|date',
            'map_resort'           => 'nullable|string|in:TPI,TBR',
            'map_x'                => 'nullable|numeric|between:0,100',
            'map_y'                => 'nullable|numeric|between:0,100',
            'map_label'            => 'nullable|string|max:100',
        ]);

        $reporterName = $currentUser->staff_name ?: $currentUser->name;
        $reporterDept = !empty($currentUser->department)
            ? (self::normalizeDepartment((string) $currentUser->department) ?: trim((string) $currentUser->department))
            : null;
        $rawTarget = trim((string) ($validated['target_departments'][0] ?? ''));
        $targetDept = self::normalizeDepartment($rawTarget) ?: $rawTarget;
        $targetDepts = [$targetDept];

        $clientUuid = $request->input('client_uuid');
        if (!empty($clientUuid)) {
            $existing = LeanIssue::withTrashed()->where('client_uuid', $clientUuid)->first();
            if ($existing) {
                Log::info("Idempotent store: LeanIssue #{$existing->id} already exists for client_uuid {$clientUuid}");
                return $this->deduplicatedStoreResponse($request, $existing);
            }
        } else {
            // Failsafe deduplication (no client_uuid): catch rapid accidental double-clicks with same title, location & description
            $descVal = $validated['description'] ?? null;
            $recentDuplicate = LeanIssue::where('title', $validated['title'])
                ->where('location', $validated['location'])
                ->where('reporter_name', $reporterName)
                ->where(function ($q) use ($descVal) {
                    if ($descVal === null || $descVal === '') {
                        $q->whereNull('description')->orWhere('description', '');
                    } else {
                        $q->where('description', $descVal);
                    }
                })
                ->where('created_at', '>=', Carbon::now()->subMinutes(3))
                ->latest('id')
                ->first();

            if ($recentDuplicate) {
                Log::info("Failsafe deduplication: LeanIssue #{$recentDuplicate->id} matched within 3-minute window.");
                return $this->deduplicatedStoreResponse($request, $recentDuplicate);
            }
        }

        $imageUrl = null;
        if ($request->hasFile('image')) {
            $imageUrl = $this->storeSafeUploadImage($request->file('image'), 'lean', 'image');
        }

        $accs = [
            $targetDept => [
                'is_acc' => false,
                'acc_by' => null,
                'acc_at' => null,
            ],
        ];

        $resolvedReporterPhone = $this->resolveReporterPhoneFallback(
            $currentUser->whatsapp_number ?: ($validated['reporter_phone'] ?? null),
            $reporterName,
            $reporterDept
        );

        $tz = config('app.timezone', 'UTC');
        $now = Carbon::now($tz);
        $timerAnchor = $now->copy();
        if (!empty($validated['reported_at'])) {
            try {
                $parsedAnchor = Carbon::parse($validated['reported_at'])->setTimezone($tz);
                $minAllowed = $now->copy()->subDays(30);
                $maxAllowed = $now->copy()->addMinutes(5);
                if ($parsedAnchor->between($minAllowed, $maxAllowed)) {
                    $timerAnchor = $parsedAnchor;
                } else {
                    Log::warning("Clamped out-of-range reported_at ({$validated['reported_at']}) to server now for user {$currentUser->id}");
                }
            } catch (\Throwable $t) {
                Log::warning('Failed parsing reported_at for LeanIssue: ' . $t->getMessage());
            }
        }

        $issue = new LeanIssue([
            'client_uuid'             => !empty($clientUuid) ? $clientUuid : null,
            'location'                => $validated['location'],
            'title'                   => $validated['title'],
            'description'             => $validated['description'] ?? null,
            'target_departments'      => $targetDepts,
            'reporter_user_id'        => $currentUser->id,
            'reporter_name'           => $reporterName,
            'reporter_dept'           => $reporterDept,
            'reporter_phone'          => $resolvedReporterPhone,
            'image_url'               => $imageUrl,
            'status'                  => 'open',
            'department_accs'         => $accs,
            'claimed_by_name'         => null,
            'claimed_by_dept'         => null,
            'claimed_at'              => null,
            'last_progress_at'        => $timerAnchor,
            'estimated_completion_at' => null,
            'map_resort'              => $request->input('map_resort'),
            'map_x'                   => $request->filled('map_x') ? (float) $request->input('map_x') : null,
            'map_y'                   => $request->filled('map_y') ? (float) $request->input('map_y') : null,
            'map_label'               => $request->input('map_label'),
            'initial_workers'         => [],
            'progress_workers'        => [],
            'active_workers'          => [],
            'contributors'            => [],
            'edit_count'              => 0,
            'edit_history'            => [],
        ]);

        $createdLogId = $issue->addProgressLog(
            'created',
            $reporterName,
            $reporterDept ?: 'Umum',
            'Laporan dikirim oleh pelapor.',
            ['created_on_report' => true, 'actor_user_id' => $currentUser->id]
        );

        if (!empty($validated['reported_at'])) {
            $issue->created_at = $timerAnchor;
        }

        try {
            $issue->save();
        } catch (UniqueConstraintViolationException $e) {
            $this->deleteLocalUpload($imageUrl);
            if (!empty($clientUuid)) {
                $existing = LeanIssue::withTrashed()->where('client_uuid', $clientUuid)->first();
                if ($existing) {
                    Log::info("Concurrent idempotent store: LeanIssue #{$existing->id} resolved via unique constraint for client_uuid {$clientUuid}");
                    return $this->deduplicatedStoreResponse($request, $existing);
                }
            }
            throw $e;
        } catch (\Throwable $e) {
            $this->deleteLocalUpload($imageUrl);
            throw $e;
        }

        // Dispatch automated WhatsApp notifications and Google Sheets sync in background after HTTP response is returned
        dispatch(function () use ($issue, $reporterName, $targetDept, $createdLogId) {
            try {
                $this->notifyReporterCreated($issue, $reporterName, $targetDept, null, $createdLogId);
                $this->notifyGroupsCreated($issue, $reporterName, $targetDept, null);
            } catch (\Throwable $e) {
                Log::error('Background notification error on store: ' . $e->getMessage());
            }

            try {
                app(GoogleSheetsSyncService::class)->syncIssue($issue);
                app(\App\Services\LeanSheetDirectService::class)->syncSingleIssue($issue);
            } catch (\Throwable $e) {
                Log::error('Sheets sync error on store: ' . $e->getMessage());
            }
        })->afterResponse();

        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json([
                'success' => true,
                'message' => __('telunas.lean_store_success'),
                'issue'   => $issue,
            ]);
        }

        return redirect()->back()->with('success', __('telunas.lean_store_success'));
    }

    /**
     * Allow ONLY the owning reporter to edit description, location, map pin, or photo
     * strictly while status is Open, up to 2 times, within 30 minutes of initial creation.
     */
    public function updateByReporter(Request $request, LeanIssue $issue)
    {
        $user = $request->user();
        if (!$user || $user->is_active === false || !$issue->isReporter($user)) {
            $msg = 'Hanya pelapor pemilik laporan yang dapat mengedit isu ini.';
            if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
                return response()->json(['success' => false, 'message' => $msg], 403);
            }
            abort(403, $msg);
        }

        if ($request->filled('title') && trim((string) $request->input('title')) !== trim((string) $issue->title)) {
            return $this->actionErrorResponse(
                $request,
                'Judul masalah bersifat permanen dan tidak dapat diubah.',
                422,
                ['title' => ['Judul masalah bersifat permanen dan tidak dapat diubah.']]
            );
        }

        if ($request->has('target_departments')) {
            $incomingDepts = is_array($request->input('target_departments'))
                ? array_values(array_filter(array_map(fn ($d) => self::normalizeDepartment((string) $d) ?: trim((string) $d), $request->input('target_departments'))))
                : [];
            $existingDepts = is_array($issue->target_departments)
                ? array_values(array_filter(array_map(fn ($d) => self::normalizeDepartment((string) $d) ?: trim((string) $d), $issue->target_departments)))
                : [];
            if ($incomingDepts !== $existingDepts) {
                return $this->actionErrorResponse(
                    $request,
                    'Departemen tujuan tidak dapat diubah melalui edit laporan.',
                    422,
                    ['target_departments' => ['Departemen tujuan tidak dapat diubah melalui edit laporan.']]
                );
            }
        }

        $validated = $request->validate([
            'location'     => 'required|string|max:255',
            'description'  => 'nullable|string|max:5000',
            'image'        => 'nullable|image|mimes:jpg,jpeg,png,gif,webp,heic,heif|max:10240',
            'remove_image' => 'nullable|boolean',
            'map_resort'   => 'nullable|string|in:TPI,TBR',
            'map_x'        => 'nullable|numeric|between:0,100',
            'map_y'        => 'nullable|numeric|between:0,100',
            'map_label'    => 'nullable|string|max:100',
        ]);

        // Fail fast before storing uploaded image if edit preconditions are already violated
        if ($issue->status !== 'open') {
            return $this->actionErrorResponse($request, 'Laporan hanya dapat diedit selama status masih Open (belum diklaim).', 422);
        }
        if ((int) ($issue->edit_count ?? 0) >= LeanIssue::MAX_REPORTER_EDITS) {
            return $this->actionErrorResponse($request, 'Batas maksimal pengeditan (2 kali) telah tercapai.', 422);
        }
        $expiresAtCheck = $issue->getEditWindowExpiresAt();
        if (!$expiresAtCheck || now()->gt($expiresAtCheck)) {
            return $this->actionErrorResponse($request, 'Batas waktu edit (30 menit sejak laporan dibuat) telah berakhir.', 422);
        }

        $newImageUrl = null;
        if ($request->hasFile('image')) {
            $newImageUrl = $this->storeSafeUploadImage($request->file('image'), 'lean', 'image');
        }

        $actorName = $user->staff_name ?: $user->name;
        $actorDept = self::normalizeDepartment((string) $user->department) ?: ($issue->reporter_dept ?: 'Umum');
        $errorResp = null;
        $oldImageToDelete = null;
        $changes = [];
        $newEditCount = 0;
        $imageChanged = false;

        try {
            $lockedIssue = DB::transaction(function () use (
                $request,
                $issue,
                $user,
                $validated,
                $newImageUrl,
                $actorName,
                $actorDept,
                &$errorResp,
                &$oldImageToDelete,
                &$changes,
                &$newEditCount,
                &$imageChanged
            ) {
                $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

                if (!$locked->isReporter($user)) {
                    $errorResp = $this->actionErrorResponse($request, 'Hanya pelapor pemilik laporan yang dapat mengedit isu ini.', 403);
                    return $locked;
                }
                if ($locked->status !== 'open') {
                    $errorResp = $this->actionErrorResponse($request, 'Laporan hanya dapat diedit selama status masih Open (belum diklaim).', 422);
                    return $locked;
                }
                if ((int) ($locked->edit_count ?? 0) >= LeanIssue::MAX_REPORTER_EDITS) {
                    $errorResp = $this->actionErrorResponse($request, 'Batas maksimal pengeditan (2 kali) telah tercapai.', 422);
                    return $locked;
                }
                $expiresAt = $locked->getEditWindowExpiresAt();
                if (!$expiresAt || now()->gt($expiresAt)) {
                    $errorResp = $this->actionErrorResponse($request, 'Batas waktu edit (30 menit sejak laporan dibuat) telah berakhir.', 422);
                    return $locked;
                }

                $nextLocation = trim((string) $validated['location']);
                if ($nextLocation !== trim((string) $locked->location)) {
                    $changes['Lokasi'] = [
                        'from' => (string) $locked->location,
                        'to'   => $nextLocation,
                    ];
                    $locked->location = $nextLocation;
                }

                $nextDesc = array_key_exists('description', $validated) ? trim((string) ($validated['description'] ?? '')) : trim((string) ($locked->description ?? ''));
                $prevDesc = trim((string) ($locked->description ?? ''));
                if ($nextDesc !== $prevDesc) {
                    $changes['Deskripsi'] = [
                        'from' => $prevDesc !== '' ? $prevDesc : '(kosong)',
                        'to'   => $nextDesc !== '' ? $nextDesc : '(kosong)',
                    ];
                    $locked->description = $nextDesc !== '' ? $nextDesc : null;
                }

                if ($request->has('map_resort') || $request->has('map_x') || $request->has('map_y') || $request->has('map_label')) {
                    $nextResort = $request->input('map_resort');
                    $nextX = $request->filled('map_x') ? round((float) $request->input('map_x'), 2) : null;
                    $nextY = $request->filled('map_y') ? round((float) $request->input('map_y'), 2) : null;
                    $nextLabel = $request->input('map_label') ? trim((string) $request->input('map_label')) : null;

                    $prevX = $locked->map_x !== null ? round((float) $locked->map_x, 2) : null;
                    $prevY = $locked->map_y !== null ? round((float) $locked->map_y, 2) : null;
                    if (
                        $nextResort !== $locked->map_resort
                        || $nextX !== $prevX
                        || $nextY !== $prevY
                        || $nextLabel !== $locked->map_label
                    ) {
                        $changes['Pin Peta'] = [
                            'from' => $locked->map_resort ? "{$locked->map_resort}" : '(tanpa pin)',
                            'to'   => $nextResort ? "{$nextResort}" : '(tanpa pin)',
                        ];
                        $locked->map_resort = $nextResort;
                        $locked->map_x = $nextX;
                        $locked->map_y = $nextY;
                        $locked->map_label = $nextLabel;
                    }
                }

                $removeImage = $request->boolean('remove_image');
                if ($newImageUrl !== null) {
                    $oldImageToDelete = $locked->image_url;
                    $locked->image_url = $newImageUrl;
                    $changes['Foto'] = [
                        'from' => $oldImageToDelete ? 'Foto lama' : '(tanpa foto)',
                        'to'   => 'Foto baru diperbarui',
                    ];
                    $imageChanged = true;
                } elseif ($removeImage && !empty($locked->image_url)) {
                    $oldImageToDelete = $locked->image_url;
                    $locked->image_url = null;
                    $changes['Foto'] = [
                        'from' => 'Ada foto',
                        'to'   => '(foto dihapus)',
                    ];
                    $imageChanged = true;
                }

                if (empty($changes)) {
                    $errorResp = $this->actionErrorResponse($request, 'Tidak ada perubahan data untuk disimpan.', 422);
                    return $locked;
                }

                $newEditCount = (int) ($locked->edit_count ?? 0) + 1;
                $locked->edit_count = $newEditCount;

                $nowWibIso = Carbon::now('Asia/Jakarta')->toIso8601String();
                $history = is_array($locked->edit_history) ? $locked->edit_history : [];
                $history[] = [
                    'edit_number'       => $newEditCount,
                    'edited_by'         => $actorName,
                    'edited_by_user_id' => $user->id,
                    'edited_by_dept'    => $actorDept,
                    'edited_at'         => $nowWibIso,
                    'changes'           => $changes,
                ];
                $locked->edit_history = $history;

                $changedFieldsSummary = implode(', ', array_keys($changes));
                $locked->addProgressLog(
                    'edited',
                    $actorName,
                    $actorDept,
                    "Laporan diperbarui pelapor (Edit {$newEditCount}/" . LeanIssue::MAX_REPORTER_EDITS . "): {$changedFieldsSummary}.",
                    [
                        'edit_number'   => $newEditCount,
                        'changes'       => $changes,
                        'actor_user_id' => $user->id,
                    ]
                );

                $locked->save();

                return $locked;
            });
        } catch (\Throwable $e) {
            if ($newImageUrl) {
                $this->deleteLocalUpload($newImageUrl);
            }
            throw $e;
        }

        if ($errorResp) {
            if ($newImageUrl) {
                $this->deleteLocalUpload($newImageUrl);
            }
            return $errorResp;
        }

        if ($oldImageToDelete && $oldImageToDelete !== $lockedIssue->image_url) {
            $this->deleteLocalUpload($oldImageToDelete);
        }

        $editedIssue = $lockedIssue->fresh();
        try {
            $issueCode = self::formatIssueCode($editedIssue);
            UserAuditLog::record(
                $user,
                null,
                'ISSUE_UPDATED',
                [
                    'issue_id'    => $editedIssue->id,
                    'issue_code'  => $issueCode,
                    'title'       => $editedIssue->title,
                    'location'    => $editedIssue->location,
                    'edit_number' => $newEditCount,
                    'changes'     => $changes,
                ],
                null,
                null,
                "#{$issueCode} — {$editedIssue->title}"
            );
        } catch (\Throwable $e) {
            Log::warning("Failed recording ISSUE_UPDATED audit log for issue #{$editedIssue->id}: " . $e->getMessage());
        }

        dispatch(function () use ($editedIssue, $actorName, $actorDept, $newEditCount, $changes, $imageChanged) {
            try {
                $this->notifyGroupsEdited($editedIssue, $actorName, $actorDept, $newEditCount, $changes, $imageChanged);
            } catch (\Throwable $e) {
                Log::error("Failed sending WhatsApp group edit notice for issue #{$editedIssue->id}: " . $e->getMessage());
            }

            try {
                app(GoogleSheetsSyncService::class)->syncIssue($editedIssue);
                app(\App\Services\LeanSheetDirectService::class)->syncSingleIssue($editedIssue);
            } catch (\Throwable $e) {
                Log::error("Google Sheets sync on reporter edit failed for issue #{$editedIssue->id}: " . $e->getMessage());
            }
        })->afterResponse();

        $remaining = max(0, LeanIssue::MAX_REPORTER_EDITS - $newEditCount);
        return $this->actionSuccessResponse(
            $request,
            $editedIssue,
            "Laporan berhasil diperbarui (Edit {$newEditCount}/" . LeanIssue::MAX_REPORTER_EDITS . ", sisa kuota edit: {$remaining})."
        );
    }

    /**
     * Claim / Start (or resume from Pending) working on an issue with multi-select workers.
     */
    public function claim(Request $request, LeanIssue $issue)
    {
        $user = $this->authorizeDepartmentAction($issue);

        if ($issue->status === 'resolved') {
            return $this->actionErrorResponse($request, __('telunas.lean_claim_resolved_err'), 422);
        }

        $validator = Validator::make($request->all(), [
            'workers'                 => 'nullable|array|min:1',
            'workers.*'               => 'string|max:100',
            'staff_name'              => 'nullable|string|max:255',
            'dept'                    => 'nullable|string|max:50',
            'note'                    => 'nullable|string|max:1000',
            'close_reason'            => 'nullable|string|max:1000',
            'notify_reporter'         => 'nullable',
        ], [
            'workers.min' => __('telunas.lean_workers_min_err'),
        ]);
        if ($validator->fails()) {
            return $this->actionErrorResponse($request, $validator->errors()->first(), 422, $validator->errors()->toArray());
        }

        $actorName = $user->staff_name ?: $user->name;
        $note = trim((string) $request->input('note', ''));
        $closeReason = trim((string) ($request->input('close_reason') ?: $note));
        if ($issue->status === 'pending' && $closeReason === '') {
            return $this->actionErrorResponse($request, __('telunas.lean_claim_resume_reason_req'), 422, [
                'close_reason' => [__('telunas.lean_claim_resume_reason_req')],
            ]);
        }
        $notifyReporter = $request->has('notify_reporter')
            ? filter_var($request->input('notify_reporter'), FILTER_VALIDATE_BOOLEAN)
            : true;

        $errorResp = null;
        $wasPending = false;
        $workersStr = '';
        $dept = '';
        $claimLogId = null;
        $effectiveNote = $note;

        $issue = DB::transaction(function () use ($request, $issue, $user, $actorName, $note, $closeReason, &$errorResp, &$wasPending, &$workersStr, &$dept, &$claimLogId, &$effectiveNote) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'resolved') {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_claim_resolved_err'), 422);
                return $locked;
            }
            if ($locked->status === 'pending' && $closeReason === '') {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_claim_resume_reason_req'), 422, [
                    'close_reason' => [__('telunas.lean_claim_resume_reason_req')],
                ]);
                return $locked;
            }

            $rawDept = $user->isAdmin() && $request->filled('dept')
                ? $request->input('dept')
                : ($user->department ?: ($request->input('dept') ?: ($locked->target_departments[0] ?? 'Umum')));
            $dept = self::normalizeDepartment($rawDept) ?: ($locked->target_departments[0] ?? 'Umum');

            $rawWorkers = $request->input('workers');
            if (empty($rawWorkers) && $request->filled('staff_name')) {
                $rawWorkers = $request->input('staff_name');
            }
            $workersList = LeanIssue::normalizeWorkerList($rawWorkers);
            if (empty($workersList)) {
                if (!empty($locked->active_workers)) {
                    $workersList = $locked->active_workers;
                } elseif (!empty($locked->initial_workers)) {
                    $workersList = $locked->initial_workers;
                } else {
                    $workersList = [$actorName];
                }
            }
            $workersStr = implode(', ', $workersList);

            $wasPending = $locked->status === 'pending';

            $prevWorkers = !empty($locked->active_workers)
                ? $locked->active_workers
                : (!empty($locked->initial_workers) ? $locked->initial_workers : []);
            $prevLower = array_map('mb_strtolower', $prevWorkers);
            $newLower = array_map('mb_strtolower', $workersList);
            $addedWorkers = array_values(array_filter($workersList, fn ($w) => !in_array(mb_strtolower($w), $prevLower, true)));
            $removedWorkers = array_values(array_filter($prevWorkers, fn ($w) => !in_array(mb_strtolower($w), $newLower, true)));

            $tsStr = Carbon::now('Asia/Jakarta')->format('d/m/Y H:i');
            $diffParts = [];
            if (!empty($addedWorkers)) {
                $diffParts[] = '+Bergabung: ' . implode(', ', $addedWorkers) . " ({$tsStr})";
            }
            if (!empty($removedWorkers)) {
                $diffParts[] = '-Dilepas: ' . implode(', ', $removedWorkers) . " ({$tsStr})";
            }
            $diffText = implode(' | ', $diffParts);

            if (empty($locked->initial_workers)) {
                $locked->initial_workers = $workersList;
            }
            $locked->active_workers = $workersList;
            $locked->progress_workers = LeanIssue::mergeUniqueNames($locked->progress_workers, $workersList);
            $locked->contributors = LeanIssue::mergeUniqueNames($locked->contributors, array_merge($prevWorkers, $workersList));

            $accs = $locked->department_accs ?? [];
            $matchedKey = null;
            foreach ($accs as $d => $val) {
                if (strcasecmp(self::normalizeDepartment((string) $d), $dept) === 0) {
                    $matchedKey = $d;
                    break;
                }
            }
            $accKey = $matchedKey ?: $dept;
            $accs[$accKey] = [
                'is_acc' => true,
                'acc_by' => $workersStr,
                'acc_at' => Carbon::now('Asia/Jakarta')->toIso8601String(),
            ];
            $locked->department_accs = $accs;

            $closedPendingMins = $locked->closeActivePendingWindow($actorName, 'resume', null, $wasPending ? $closeReason : null);
            $locked->status = 'in_progress';
            $locked->claimed_by_name = $workersStr;
            $locked->claimed_by_dept = $dept;
            if (!$locked->claimed_at) {
                $locked->claimed_at = Carbon::now(config('app.timezone'));
            }
            $locked->pending_reason = null;
            $locked->pending_since = null;
            if (is_string($locked->resolution_note) && str_starts_with($locked->resolution_note, 'Pending:')) {
                $locked->resolution_note = null;
            }
            $locked->estimated_completion_at = null;
            $locked->resetProgressTimer();

            $effectiveNote = ($wasPending && $closeReason !== '') ? $closeReason : $note;
            $logType = $wasPending ? 'progress' : 'claim';
            $baseMsg = $effectiveNote !== ''
                ? ($wasPending ? "Close Pending: {$effectiveNote}" : $effectiveNote)
                : ($wasPending ? 'Melanjutkan kembali ke tahap Progress.' : 'Mulai dikerjakan.');
            $logMsg = (!$wasPending || $effectiveNote !== '') && $diffText !== '' ? "{$baseMsg} ({$diffText})" : $baseMsg;

            $logMeta = [
                'workers'                  => $workersList,
                'active_workers'           => $workersList,
                'added_workers'            => $addedWorkers,
                'removed_workers'          => $removedWorkers,
                'timestamp'                => $tsStr,
                'notified_wa'              => false,
                'pending_close_reason'     => $wasPending ? $closeReason : null,
                'pending_duration_minutes' => $wasPending ? $closedPendingMins : null,
            ];

            $claimLogId = $locked->addProgressLog($logType, $actorName, $dept, $logMsg, $logMeta);
            $locked->save();

            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        if (!$wasPending || $notifyReporter) {
            $this->notifyReporterClaimed($issue, $workersStr, $dept, $wasPending, $effectiveNote, $claimLogId);
            $issue->refresh();
        }

        $this->notifyGroupsClaimed($issue, $workersStr, $dept, $wasPending, $effectiveNote);
        $this->syncIssueToSheets($issue, 'claim');

        $successText = $wasPending
            ? __('telunas.lean_claim_resumed_ok', ['workers' => $workersStr, 'dept' => $dept])
            : __('telunas.lean_claim_started_ok', ['workers' => $workersStr, 'dept' => $dept]);

        return $this->actionSuccessResponse($request, $issue, $successText);
    }

    /**
     * Add progress comment and/or add/remove active workers while In Progress.
     */
    public function updateProgress(Request $request, LeanIssue $issue)
    {
        $user = $this->authorizeDepartmentAction($issue);

        if ($issue->status !== 'in_progress') {
            return $this->actionErrorResponse($request, __('telunas.lean_progress_status_err'), 422);
        }

        $validator = Validator::make($request->all(), [
            'comment'         => 'nullable|string|max:2000',
            'workers'         => 'nullable|array',
            'workers.*'       => 'string|max:100',
            'notify_reporter' => 'nullable',
        ]);
        if ($validator->fails()) {
            return $this->actionErrorResponse($request, $validator->errors()->first(), 422, $validator->errors()->toArray());
        }

        $comment = trim((string) $request->input('comment', ''));
        $notifyReporter = $request->has('notify_reporter')
            ? filter_var($request->input('notify_reporter'), FILTER_VALIDATE_BOOLEAN)
            : true;

        $actorName = $user->staff_name ?: $user->name;
        $errorResp = null;
        $actorDept = '';
        $newWorkers = [];
        $addedWorkers = [];
        $removedWorkers = [];
        $progressLogId = null;

        $issue = DB::transaction(function () use ($request, $issue, $user, $comment, $actorName, &$errorResp, &$actorDept, &$newWorkers, &$addedWorkers, &$removedWorkers, &$progressLogId) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status !== 'in_progress') {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_progress_status_err'), 422);
                return $locked;
            }

            $previousWorkers = !empty($locked->active_workers)
                ? $locked->active_workers
                : LeanIssue::normalizeWorkerList($locked->claimed_by_name);

            if ($request->has('workers')) {
                $newWorkers = LeanIssue::normalizeWorkerList($request->input('workers', []));
                if (empty($newWorkers)) {
                    $errorResp = $this->actionErrorResponse($request, __('telunas.lean_progress_min_worker_msg'), 422, [
                        'workers' => __('telunas.lean_progress_min_worker_err'),
                    ]);
                    return $locked;
                }
            } else {
                $newWorkers = $previousWorkers;
            }

            $prevLower = array_map('mb_strtolower', $previousWorkers);
            $newLower = array_map('mb_strtolower', $newWorkers);

            $addedWorkers = array_values(array_filter($newWorkers, fn ($w) => !in_array(mb_strtolower($w), $prevLower, true)));
            $removedWorkers = array_values(array_filter($previousWorkers, fn ($w) => !in_array(mb_strtolower($w), $newLower, true)));

            if ($comment === '' && empty($addedWorkers) && empty($removedWorkers)) {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_progress_empty_msg'), 422, [
                    'comment' => __('telunas.lean_progress_empty_err'),
                ]);
                return $locked;
            }

            $actorDept = self::normalizeDepartment($user->department) ?: ($locked->target_departments[0] ?? 'Umum');

            $locked->active_workers = $newWorkers;
            if (!empty($newWorkers)) {
                $locked->claimed_by_name = implode(', ', $newWorkers);
            }
            $locked->progress_workers = LeanIssue::mergeUniqueNames($locked->progress_workers, $newWorkers);
            $locked->contributors = LeanIssue::mergeUniqueNames($locked->contributors, array_merge($previousWorkers, $newWorkers));
            $locked->estimated_completion_at = null;
            $locked->resetProgressTimer();

            $tsStr = Carbon::now('Asia/Jakarta')->format('d/m/Y H:i');
            $diffParts = [];
            if (!empty($addedWorkers)) {
                $diffParts[] = '+Ditambah: ' . implode(', ', $addedWorkers) . " ({$tsStr})";
            }
            if (!empty($removedWorkers)) {
                $diffParts[] = '-Dikurangi: ' . implode(', ', $removedWorkers) . " ({$tsStr})";
            }
            $diffText = implode(' | ', $diffParts);
            if ($comment !== '') {
                $fullMessage = $diffText !== '' ? "{$comment} ({$diffText})" : $comment;
            } else {
                $fullMessage = "Perubahan tim pelaksana ({$diffText})";
            }

            $progressMeta = [
                'workers'         => $newWorkers,
                'added_workers'   => $addedWorkers,
                'removed_workers' => $removedWorkers,
                'timestamp'       => $tsStr,
                'notified_wa'     => false,
            ];

            $progressLogId = $locked->addProgressLog('progress', $actorName, $actorDept, $fullMessage, $progressMeta);
            $locked->save();

            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        if ($notifyReporter) {
            $this->notifyReporterProgress($issue, $actorName, $actorDept, $comment, $newWorkers, $addedWorkers, $removedWorkers, $progressLogId);
            $issue->refresh();
        }
        $this->notifyGroupsProgress($issue, $actorName, $actorDept, $comment, $newWorkers, $addedWorkers, $removedWorkers);

        $this->syncIssueToSheets($issue, 'progress');

        return $this->actionSuccessResponse($request, $issue, __('telunas.lean_progress_saved'));
    }

    /**
     * Mark issue as Pending (from open, in_progress, or pending again) with a mandatory reason.
     */
    public function pending(Request $request, LeanIssue $issue)
    {
        $user = $this->authorizeDepartmentAction($issue);

        if ($issue->status === 'resolved') {
            return $this->actionErrorResponse($request, __('telunas.lean_pending_resolved_err'), 422);
        }
        if ($issue->status !== 'in_progress' && $issue->status !== 'pending') {
            return $this->actionErrorResponse($request, __('telunas.lean_pending_must_be_in_progress'), 422);
        }

        $validator = Validator::make($request->all(), [
            'reason' => 'required|string|max:1000',
        ], [
            'reason.required' => __('telunas.lean_pending_reason_req'),
        ]);
        if ($validator->fails()) {
            return $this->actionErrorResponse($request, $validator->errors()->first(), 422, $validator->errors()->toArray());
        }
        $validated = $validator->validated();

        $reason = trim($validated['reason']);
        if ($reason === '') {
            return $this->actionErrorResponse($request, __('telunas.lean_pending_reason_req'), 422, [
                'reason' => __('telunas.lean_pending_reason_req'),
            ]);
        }

        $actorName = $user->staff_name ?: $user->name;
        $errorResp = null;
        $actorDept = '';
        $isUpdatePending = false;
        $pendingLogId = null;

        $issue = DB::transaction(function () use ($issue, $user, $reason, $actorName, $request, &$errorResp, &$actorDept, &$isUpdatePending, &$pendingLogId) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'resolved') {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_pending_resolved_err'), 422);
                return $locked;
            }
            if ($locked->status !== 'in_progress' && $locked->status !== 'pending') {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_pending_must_be_in_progress'), 422);
                return $locked;
            }

            $actorDept = self::normalizeDepartment($user->department) ?: ($locked->target_departments[0] ?? 'Umum');
            $isUpdatePending = $locked->status === 'pending';
            if ($isUpdatePending) {
                $locked->closeActivePendingWindow($actorName, 'pending_update');
                $locked->pending_since = Carbon::now(config('app.timezone'));
            }

            $locked->status = 'pending';
            $locked->pending_reason = $reason;
            $locked->resolution_note = "Pending: {$reason}";
            $locked->estimated_completion_at = null;
            if (!$locked->pending_since) {
                $locked->pending_since = Carbon::now(config('app.timezone'));
            }
            $locked->pending_reminded_at = null;

            $pendingMeta = ['pending_reason' => $reason];

            $pendingLogId = $locked->addProgressLog(
                'pending',
                $actorName,
                $actorDept,
                ($isUpdatePending ? 'Update alasan pending: ' : 'Ditunda (Pending): ') . $reason,
                $pendingMeta
            );

            $locked->save();
            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        $this->notifyReporterPending($issue, $actorName, $actorDept, $reason, $isUpdatePending, $pendingLogId);
        $issue->refresh();
        $this->notifyGroupsPending($issue, $actorName, $actorDept, $reason, $isUpdatePending);
        $this->syncIssueToSheets($issue, 'pending');

        return $this->actionSuccessResponse($request, $issue, $isUpdatePending ? __('telunas.lean_pending_updated') : __('telunas.lean_pending_marked'));
    }

    /**
     * Mark an issue as solved / resolved (required note, optional photo, cumulative contributors).
     */
    public function resolve(Request $request, LeanIssue $issue)
    {
        $user = $this->authorizeDepartmentAction($issue);

        if ($issue->status === 'resolved') {
            return $this->actionErrorResponse($request, __('telunas.lean_resolve_already_err'), 422);
        }
        if ($issue->status !== 'in_progress') {
            return $this->actionErrorResponse($request, __('telunas.lean_resolve_must_be_in_progress'), 422);
        }

        $validator = Validator::make($request->all(), [
            'note'               => 'required|string|max:2000',
            'proof_image'        => 'nullable|image|mimes:jpg,jpeg,png,gif,webp,heic,heif|max:10240',
            'final_workers'      => 'nullable|array',
            'final_workers.*'    => 'string|max:100',
            'staff_name'         => 'nullable|string|max:255',
            'dept'               => 'nullable|string|max:50',
            'confirm_multi_dept' => 'nullable',
        ], [
            'note.required' => __('telunas.lean_resolve_note_req'),
        ]);
        if ($validator->fails()) {
            return $this->actionErrorResponse($request, $validator->errors()->first(), 422, $validator->errors()->toArray());
        }
        $validated = $validator->validated();

        $note = trim($validated['note']);
        if ($note === '') {
            return $this->actionErrorResponse($request, __('telunas.lean_resolve_note_req'), 422, [
                'note' => __('telunas.lean_resolve_note_req'),
            ]);
        }

        $resolutionImageUrl = null;
        if ($request->hasFile('proof_image')) {
            $resolutionImageUrl = $this->storeSafeUploadImage($request->file('proof_image'), 'lean_solve', 'proof_image');
        }

        $actorName = $user->staff_name ?: $user->name;
        $errorResp = null;
        $finalWorkersStr = '';
        $dept = '';
        $resolvedLogId = null;

        try {
            $issue = DB::transaction(function () use ($request, $issue, $user, $note, $resolutionImageUrl, $actorName, &$errorResp, &$finalWorkersStr, &$dept, &$resolvedLogId) {
                $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

                if ($locked->status === 'resolved') {
                    $errorResp = $this->actionErrorResponse($request, __('telunas.lean_resolve_already_err'), 422);
                    return $locked;
                }
                if ($locked->status !== 'in_progress') {
                    $errorResp = $this->actionErrorResponse($request, __('telunas.lean_resolve_must_be_in_progress'), 422);
                    return $locked;
                }

                $rawDept = $user->isAdmin() && $request->filled('dept')
                    ? $request->input('dept')
                    : ($user->department ?: ($request->input('dept') ?: ($locked->target_departments[0] ?? 'Umum')));
                $dept = self::normalizeDepartment($rawDept) ?: 'Umum';

                // Multi-department soft guard when explicitly submitted unconfirmed by non-Admin
                $targetsList = is_array($locked->target_departments) ? $locked->target_departments : [];
                if (!$user->isAdmin() && count($targetsList) > 1 && $request->has('confirm_multi_dept')) {
                    $confirmedMulti = filter_var($request->input('confirm_multi_dept'), FILTER_VALIDATE_BOOLEAN);
                    if (!$confirmedMulti) {
                        $accsMap = is_array($locked->department_accs) ? $locked->department_accs : [];
                        $hasUnconfirmedSibling = false;
                        foreach ($targetsList as $tDept) {
                            $normT = self::normalizeDepartment((string) $tDept) ?: trim((string) $tDept);
                            if (strcasecmp($normT, $dept) === 0) {
                                continue;
                            }
                            $entry = null;
                            foreach ($accsMap as $k => $v) {
                                if (strcasecmp(self::normalizeDepartment((string) $k), $normT) === 0) {
                                    $entry = $v;
                                    break;
                                }
                            }
                            if (!$entry || empty($entry['is_acc'])) {
                                $hasUnconfirmedSibling = true;
                                break;
                            }
                        }
                        if ($hasUnconfirmedSibling) {
                            $errorResp = $this->actionErrorResponse(
                                $request,
                                'Harap konfirmasi bahwa seluruh departemen terkait telah menyelesaikan tugasnya sebelum menutup tiket.',
                                422,
                                ['confirm_multi_dept' => ['Konfirmasi penyelesaian lintas departemen wajib dicentang.']]
                            );
                            return $locked;
                        }
                    }
                }

                $finalWorkers = LeanIssue::normalizeWorkerList($request->input('final_workers'));
                if (empty($finalWorkers) && $request->filled('staff_name')) {
                    $finalWorkers = LeanIssue::normalizeWorkerList($request->input('staff_name'));
                }
                if (empty($finalWorkers)) {
                    $finalWorkers = !empty($locked->active_workers)
                        ? $locked->active_workers
                        : (!empty($locked->progress_workers)
                            ? $locked->progress_workers
                            : (!empty($locked->initial_workers)
                                ? $locked->initial_workers
                                : [$actorName]));
                }
                $finalWorkersStr = implode(', ', $finalWorkers);

                $previousWorkers = !empty($locked->active_workers) ? $locked->active_workers : [];
                $prevLower = array_map('mb_strtolower', $previousWorkers);
                $finalLower = array_map('mb_strtolower', $finalWorkers);
                $removedWorkers = array_values(array_filter($previousWorkers, fn ($w) => !in_array(mb_strtolower($w), $finalLower, true)));
                $addedWorkers = array_values(array_filter($finalWorkers, fn ($w) => !in_array(mb_strtolower($w), $prevLower, true)));
                $tsStr = Carbon::now('Asia/Jakarta')->format('d/m/Y H:i');

                $locked->closeActivePendingWindow($actorName, 'resolve');
                $locked->status = 'resolved';
                $locked->resolved_by_name = $finalWorkersStr;
                $locked->resolved_by_dept = $dept;
                $locked->resolved_at = Carbon::now(config('app.timezone'));
                $locked->resolution_note = $note;
                if ($resolutionImageUrl) {
                    $locked->resolution_image_url = $resolutionImageUrl;
                }
                $locked->pending_reason = null;
                $locked->pending_since = null;
                $locked->active_workers = [];
                $locked->contributors = LeanIssue::mergeUniqueNames($locked->contributors, array_merge($previousWorkers, $finalWorkers));

                $diffParts = [];
                if (!empty($addedWorkers)) {
                    $diffParts[] = '+Ditambah saat selesai: ' . implode(', ', $addedWorkers) . " ({$tsStr})";
                }
                if (!empty($removedWorkers)) {
                    $diffParts[] = '-Dilepas saat penyelesaian: ' . implode(', ', $removedWorkers) . " ({$tsStr})";
                }
                $diffText = implode(' | ', $diffParts);
                $fullNote = $diffText !== '' ? "{$note} ({$diffText})" : $note;

                $resolvedMeta = [
                    'workers'               => $finalWorkers,
                    'contributors'          => $locked->contributors,
                    'added_at_completion'   => $addedWorkers,
                    'removed_at_completion' => $removedWorkers,
                    'timestamp'             => $tsStr,
                    'has_photo'             => (bool) $resolutionImageUrl,
                ];

                $resolvedLogId = $locked->addProgressLog('resolved', $actorName, $dept, $fullNote, $resolvedMeta);
                $locked->save();

                return $locked;
            });
        } catch (\Throwable $e) {
            $this->deleteLocalUpload($resolutionImageUrl);
            throw $e;
        }

        if ($errorResp) {
            $this->deleteLocalUpload($resolutionImageUrl);
            return $errorResp;
        }

        $this->notifyReporterResolved($issue, $finalWorkersStr, $dept, $note, $resolvedLogId);
        $issue->refresh();
        $this->notifyGroupsResolved($issue, $finalWorkersStr, $dept, $note);
        $this->syncIssueToSheets($issue, 'resolve');

        return $this->actionSuccessResponse($request, $issue, __('telunas.lean_resolve_success'));
    }

    /**
     * Reopen a previously resolved issue (Admin or owning department HOD/Supervisor only, with mandatory reason).
     */
    public function reopen(Request $request, LeanIssue $issue)
    {
        $user = $request->user();
        if (!$user || !$user->is_active) {
            abort(403, 'Akses ditolak.');
        }

        $isOwningHod = (bool) $user->is_hod && self::canUserManageIssue($user, $issue);
        if (!$user->isAdmin() && !$isOwningHod) {
            abort(403, 'Hanya Admin atau Supervisor/HOD departemen penangan yang dapat membuka kembali tiket selesai.');
        }

        if ($issue->status !== 'resolved') {
            return $this->actionErrorResponse($request, 'Hanya tiket berstatus Resolved (Selesai) yang dapat dibuka kembali.', 422);
        }

        $reason = trim((string) $request->input('reason', ''));
        if (mb_strlen($reason) < 5) {
            return $this->actionErrorResponse(
                $request,
                'Alasan pembukaan kembali (reopen) wajib diisi minimal 5 karakter.',
                422,
                ['reason' => ['Alasan pembukaan kembali (reopen) wajib diisi minimal 5 karakter.']]
            );
        }
        if (mb_strlen($reason) > 1000) {
            return $this->actionErrorResponse(
                $request,
                'Alasan reopen maksimal 1000 karakter.',
                422,
                ['reason' => ['Alasan reopen maksimal 1000 karakter.']]
            );
        }

        $actorName = $user->staff_name ?: $user->name;
        $actorDept = self::normalizeDepartment((string) $user->department) ?: ($issue->target_departments[0] ?? 'Umum');
        $errorResp = null;
        $reopenLogId = null;

        $issue = DB::transaction(function () use ($request, $issue, $user, $actorName, $actorDept, $reason, &$errorResp, &$reopenLogId) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();
            if ($locked->status !== 'resolved') {
                $errorResp = $this->actionErrorResponse($request, 'Hanya tiket berstatus Resolved (Selesai) yang dapat dibuka kembali.', 422);
                return $locked;
            }

            $nowWib = Carbon::now('Asia/Jakarta');
            $reopenHistory = is_array($locked->reopen_history) ? $locked->reopen_history : [];
            $reopenHistory[] = [
                'previous_resolved_at'          => $locked->resolved_at ? $locked->resolved_at->copy()->timezone('Asia/Jakarta')->toIso8601String() : null,
                'previous_resolved_by_name'     => $locked->resolved_by_name,
                'previous_resolved_by_dept'     => $locked->resolved_by_dept,
                'previous_resolution_note'      => $locked->resolution_note,
                'previous_resolution_image_url' => $locked->resolution_image_url,
                'previous_workers'              => !empty($locked->active_workers)
                    ? $locked->active_workers
                    : ($locked->claimed_by_name ? LeanIssue::normalizeWorkerList($locked->claimed_by_name) : []),
                'reopened_by'                   => $actorName,
                'reopened_by_dept'              => $actorDept,
                'reopened_at'                   => $nowWib->toIso8601String(),
                'reason'                        => $reason,
            ];

            $newCount = (int) ($locked->reopen_count ?? 0) + 1;
            $locked->reopen_count = $newCount;
            $locked->reopen_history = $reopenHistory;
            $locked->status = 'open';
            $locked->resolved_at = null;
            $locked->resolved_by_name = null;
            $locked->resolved_by_dept = null;
            $locked->resolution_note = null;
            $locked->resolution_image_url = null;
            $locked->resetProgressTimer();

            $reopenLogId = $locked->addProgressLog(
                'reopen',
                $actorName,
                $actorDept,
                "Tiket dibuka kembali (Reopen #{$newCount}): {$reason}",
                [
                    'reason'        => $reason,
                    'reopen_count'  => $newCount,
                    'actor_user_id' => $user->id,
                ]
            );
            $locked->save();

            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        $issueCode = self::formatIssueCode($issue);
        try {
            UserAuditLog::record(
                $user,
                null,
                'ISSUE_REOPENED',
                [
                    'issue_id'           => $issue->id,
                    'issue_code'         => $issueCode,
                    'title'              => $issue->title,
                    'target_departments' => $issue->target_departments ?? [],
                    'reopen_count'       => (int) $issue->reopen_count,
                    'reason'             => $reason,
                ],
                null,
                null,
                "#{$issueCode} — {$issue->title}"
            );
        } catch (\Throwable $e) {
            Log::warning("Failed recording UserAuditLog on ticket reopen #{$issue->id}: " . $e->getMessage());
        }

        $this->syncIssueToSheets($issue, 'reopen');

        $reopenCount = (int) $issue->reopen_count;
        $this->notifyReporterReopened($issue, $actorName, $actorDept, $reason, $reopenCount, $reopenLogId);
        $this->notifyGroupsReopened($issue, $actorName, $actorDept, $reason, $reopenCount);

        return $this->actionSuccessResponse($request, $issue, "Tiket #{$issueCode} berhasil dibuka kembali (Reopen #{$issue->reopen_count}).");
    }

    /**
     * Stage 1 of Department Transfer: Request transfer to another department ("Alihkan ke Dept Lain") awaiting ACC or Rejection.
     * Ticket remains owned by the source department until destination department ACCs.
     */
    public function transfer(Request $request, LeanIssue $issue)
    {
        $user = $this->authorizeDepartmentAction($issue);

        if ($issue->status === 'resolved') {
            return $this->actionErrorResponse($request, __('telunas.lean_transfer_resolved_err'), 422);
        }

        if (!empty($issue->pending_transfer)) {
            return $this->actionErrorResponse($request, 'Tiket ini sudah memiliki pengajuan pengalihan yang sedang menunggu ACC departemen tujuan.', 422);
        }

        $validator = Validator::make($request->all(), [
            'to_department' => 'required|string|max:100',
            'reason'        => 'required|string|max:1000',
        ], [
            'to_department.required' => __('telunas.lean_transfer_dept_req'),
            'reason.required'        => __('telunas.lean_transfer_reason_req'),
        ]);
        if ($validator->fails()) {
            return $this->actionErrorResponse($request, $validator->errors()->first(), 422, $validator->errors()->toArray());
        }
        $validated = $validator->validated();

        $toDept = self::normalizeDepartment($validated['to_department']) ?: trim($validated['to_department']);
        $reason = trim($validated['reason']);
        $actorName = $user->staff_name ?: $user->name;
        $errorResp = null;
        $oldDepts = [];
        $oldDept = 'Umum';
        $transferLogId = '';

        $issue = DB::transaction(function () use ($issue, $user, $toDept, $reason, $actorName, $request, &$errorResp, &$oldDepts, &$oldDept, &$transferLogId) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'resolved') {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_transfer_resolved_err'), 422);
                return $locked;
            }

            if (!empty($locked->pending_transfer)) {
                $errorResp = $this->actionErrorResponse($request, 'Tiket ini sudah memiliki pengajuan pengalihan yang sedang menunggu ACC departemen tujuan.', 422);
                return $locked;
            }

            $oldDepts = is_array($locked->target_departments) ? $locked->target_departments : [];
            $oldDept = $oldDepts[0] ?? 'Umum';

            if (count($oldDepts) === 1 && strcasecmp(self::normalizeDepartment((string) $oldDept), $toDept) === 0) {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_transfer_same_dept_msg', ['dept' => $toDept]), 422, [
                    'to_department' => __('telunas.lean_transfer_same_dept_err'),
                ]);
                return $locked;
            }

            $actorDept = self::normalizeDepartment($user->department) ?: $oldDept;
            $result = $this->recordPendingTransferRequest(
                $locked,
                $toDept,
                $reason,
                $actorName,
                $actorDept,
                $user->whatsapp_number ?? ''
            );
            $transferLogId = $result['log_id'];

            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        $this->notifyReporterTransferRequested($issue, $oldDept, $toDept, $actorName, $reason, $transferLogId);
        $issue->refresh();
        $this->notifyGroupTransferRequested($issue, $oldDept, $toDept, $actorName, $reason);
        $this->syncIssueToSheets($issue, 'transfer_request');

        $isEn = app()->getLocale() === 'en';
        $msg = $isEn
            ? "Transfer request to {$toDept} submitted (awaiting {$toDept} ACC)."
            : "Pengajuan pengalihan ke {$toDept} dikirim (Menunggu ACC departemen {$toDept}).";

        return $this->actionSuccessResponse($request, $issue, $msg);
    }

    /**
     * Stage 2A: Destination department (or Admin) accepts pending transfer — officially switches ownership & code.
     */
    public function acceptTransfer(Request $request, LeanIssue $issue)
    {
        $user = auth()->user();
        if (!self::canUserDecidePendingTransfer($user, $issue)) {
            abort(403, 'Hanya Admin atau staf departemen tujuan yang berhak menyetujui (ACC) pengalihan ini.');
        }

        $actorName = $user->staff_name ?: $user->name;
        $actorDept = self::normalizeDepartment((string) $user->department) ?: ($issue->pending_transfer['to_department'] ?? 'Umum');
        $errorResp = null;
        $oldDepts = [];
        $oldDept = 'Umum';
        $toDept = '';
        $reason = '-';
        $requestedBy = $actorName;
        $acceptLogId = uniqid('log_', true);

        $issue = DB::transaction(function () use ($request, $issue, $actorName, $actorDept, $acceptLogId, &$errorResp, &$oldDepts, &$oldDept, &$toDept, &$reason, &$requestedBy) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'resolved') {
                $errorResp = $this->actionErrorResponse($request, __('telunas.lean_transfer_resolved_err'), 422);
                return $locked;
            }

            $pending = is_array($locked->pending_transfer) ? $locked->pending_transfer : null;
            if (empty($pending['to_department'])) {
                $errorResp = $this->actionErrorResponse($request, 'Tidak ada pengajuan pengalihan aktif untuk di-ACC.', 422);
                return $locked;
            }

            $oldDepts = is_array($locked->target_departments) ? $locked->target_departments : [];
            $oldDept = trim((string) ($pending['from_department'] ?? ($oldDepts[0] ?? 'Umum'))) ?: 'Umum';
            $toDept = self::normalizeDepartment((string) $pending['to_department']) ?: trim((string) $pending['to_department']);
            $reason = trim((string) ($pending['reason'] ?? '-')) ?: '-';
            $requestedBy = trim((string) ($pending['requested_by'] ?? $actorName)) ?: $actorName;
            $nowWib = Carbon::now('Asia/Jakarta');

            $allContributors = LeanIssue::mergeUniqueNames(
                is_array($locked->contributors) ? $locked->contributors : [],
                array_merge(
                    is_array($locked->initial_workers) ? $locked->initial_workers : [],
                    is_array($locked->progress_workers) ? $locked->progress_workers : [],
                    is_array($locked->active_workers) ? $locked->active_workers : [],
                    is_array($pending['previous_workers'] ?? null) ? $pending['previous_workers'] : []
                )
            );

            $locked->closeActivePendingWindow($actorName, 'transfer_accepted');
            $locked->target_departments = [$toDept];
            $locked->status = 'open';
            $locked->contributors = $allContributors;
            $locked->active_workers = [];
            $locked->initial_workers = [];
            $locked->progress_workers = [];
            $locked->claimed_by_name = null;
            $locked->claimed_by_dept = null;
            $locked->claimed_at = null;
            $locked->pending_reason = null;
            $locked->pending_since = null;
            $locked->estimated_completion_at = null;
            $locked->resetProgressTimer();
            $locked->department_accs = [
                $toDept => [
                    'is_acc' => true,
                    'acc_by' => $actorName,
                    'acc_at' => $nowWib->toIso8601String(),
                ],
            ];

            $locked->transfer_history = $this->updateTransferHistoryDecision(
                $locked->transfer_history ?? [],
                $pending['transfer_id'] ?? null,
                [
                    'status'          => 'accepted',
                    'decided_by'      => $actorName,
                    'decided_by_dept' => $actorDept,
                    'decided_at'      => $nowWib->toIso8601String(),
                    'log_id'          => $acceptLogId,
                ]
            );
            $locked->pending_transfer = null;

            $locked->addProgressLog(
                'transfer_accepted',
                $actorName,
                $actorDept,
                "Pengalihan dari {$oldDept} ke {$toDept} di-ACC oleh {$actorName} ({$toDept}).",
                [
                    'id'              => $acceptLogId,
                    'from_department' => $oldDept,
                    'to_department'   => $toDept,
                    'reason'          => $reason,
                    'requested_by'    => $requestedBy,
                    'contributors'    => $allContributors,
                ]
            );

            $locked->save();
            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        $this->notifyReporterTransferred($issue, $oldDept, $toDept, $requestedBy, $reason, $actorName, $acceptLogId);
        $issue->refresh();
        $this->notifyGroupsTransferred($issue, $oldDepts, $oldDept, $toDept, $actorName, $reason);
        $this->syncIssueTransferToSheets($issue, $oldDept, $toDept, $requestedBy, $reason);

        return $this->actionSuccessResponse($request, $issue, __('telunas.lean_transfer_success', ['dept' => $toDept]));
    }

    /**
     * Stage 2B: Destination department (or Admin) rejects pending transfer — keeps issue on source department.
     */
    public function rejectTransfer(Request $request, LeanIssue $issue)
    {
        $user = auth()->user();
        if (!self::canUserDecidePendingTransfer($user, $issue)) {
            abort(403, 'Hanya Admin atau staf departemen tujuan yang berhak menolak pengalihan ini.');
        }

        $validator = Validator::make($request->all(), [
            'rejection_reason' => 'required|string|min:3|max:1000',
        ], [
            'rejection_reason.required' => 'Alasan penolakan pengalihan wajib diisi.',
            'rejection_reason.min'      => 'Alasan penolakan minimal 3 karakter.',
        ]);
        if ($validator->fails()) {
            return $this->actionErrorResponse($request, $validator->errors()->first(), 422, $validator->errors()->toArray());
        }

        $rejectReason = trim((string) $validator->validated()['rejection_reason']);
        $actorName = $user->staff_name ?: $user->name;
        $actorDept = self::normalizeDepartment((string) $user->department) ?: ($issue->pending_transfer['to_department'] ?? 'Umum');
        $errorResp = null;
        $oldDepts = [];
        $oldDept = 'Umum';
        $toDept = '';
        $rejectLogId = uniqid('log_', true);

        $issue = DB::transaction(function () use ($request, $issue, $rejectReason, $actorName, $actorDept, $rejectLogId, &$errorResp, &$oldDepts, &$oldDept, &$toDept) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            $pending = is_array($locked->pending_transfer) ? $locked->pending_transfer : null;
            if (empty($pending['to_department'])) {
                $errorResp = $this->actionErrorResponse($request, 'Tidak ada pengajuan pengalihan aktif untuk ditolak.', 422);
                return $locked;
            }

            $oldDepts = is_array($locked->target_departments) ? $locked->target_departments : [];
            $oldDept = trim((string) ($pending['from_department'] ?? ($oldDepts[0] ?? 'Umum'))) ?: 'Umum';
            $toDept = self::normalizeDepartment((string) $pending['to_department']) ?: trim((string) $pending['to_department']);
            $nowWib = Carbon::now('Asia/Jakarta');

            $locked->transfer_history = $this->updateTransferHistoryDecision(
                $locked->transfer_history ?? [],
                $pending['transfer_id'] ?? null,
                [
                    'status'           => 'rejected',
                    'decided_by'       => $actorName,
                    'decided_by_dept'  => $actorDept,
                    'decided_at'       => $nowWib->toIso8601String(),
                    'rejection_reason' => $rejectReason,
                    'log_id'           => $rejectLogId,
                ]
            );
            $locked->pending_transfer = null;

            $locked->addProgressLog(
                'transfer_rejected',
                $actorName,
                $actorDept,
                "Pengalihan ke {$toDept} ditolak oleh {$actorName} ({$toDept}): {$rejectReason}",
                [
                    'id'               => $rejectLogId,
                    'from_department'  => $oldDept,
                    'to_department'    => $toDept,
                    'rejection_reason' => $rejectReason,
                ]
            );

            $locked->save();
            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        $this->notifyReporterTransferRejected($issue, $oldDept, $toDept, $actorName, $rejectReason, $rejectLogId);
        $issue->refresh();
        $this->notifySourceGroupTransferRejected($issue, $oldDepts, $oldDept, $toDept, $actorName, $rejectReason);
        $this->syncIssueToSheets($issue, 'transfer_rejected');

        $isEn = app()->getLocale() === 'en';
        $msg = $isEn
            ? "Transfer to {$toDept} rejected. Issue remains with {$oldDept}."
            : "Pengalihan ke {$toDept} ditolak. Isu tetap berada di departemen {$oldDept}.";

        return $this->actionSuccessResponse($request, $issue, $msg);
    }

    /**
     * Cancel an active pending transfer request (Admin or source owning department).
     */
    public function cancelTransfer(Request $request, LeanIssue $issue)
    {
        $user = auth()->user();
        if (!self::canUserCancelPendingTransfer($user, $issue)) {
            abort(403, 'Anda tidak berwenang membatalkan pengajuan pengalihan ini.');
        }

        $actorName = $user->staff_name ?: $user->name;
        $actorDept = self::normalizeDepartment((string) $user->department) ?: ($issue->target_departments[0] ?? 'Umum');
        $errorResp = null;
        $toDept = '';

        $issue = DB::transaction(function () use ($request, $issue, $actorName, $actorDept, &$errorResp, &$toDept) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            $pending = is_array($locked->pending_transfer) ? $locked->pending_transfer : null;
            if (empty($pending['to_department'])) {
                $errorResp = $this->actionErrorResponse($request, 'Tidak ada pengajuan pengalihan aktif untuk dibatalkan.', 422);
                return $locked;
            }

            $toDept = (string) $pending['to_department'];
            $nowWib = Carbon::now('Asia/Jakarta');

            $locked->transfer_history = $this->updateTransferHistoryDecision(
                $locked->transfer_history ?? [],
                $pending['transfer_id'] ?? null,
                [
                    'status'          => 'cancelled',
                    'decided_by'      => $actorName,
                    'decided_by_dept' => $actorDept,
                    'decided_at'      => $nowWib->toIso8601String(),
                ]
            );
            $locked->pending_transfer = null;

            $locked->addProgressLog(
                'transfer_cancelled',
                $actorName,
                $actorDept,
                "Pengajuan pengalihan ke {$toDept} dibatalkan oleh {$actorName}."
            );

            $locked->save();
            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        $this->syncIssueToSheets($issue, 'transfer_cancelled');
        $issue->refresh();

        $isEn = app()->getLocale() === 'en';
        $msg = $isEn
            ? "Pending transfer request to {$toDept} cancelled."
            : "Pengajuan pengalihan ke {$toDept} telah dibatalkan.";

        return $this->actionSuccessResponse($request, $issue, $msg);
    }

    /**
     * Record a pending department transfer request inside a locked transaction without releasing source ownership yet.
     *
     * @return array{transfer_id: string, log_id: string, old_depts: array, old_dept: string, snapshot: array}
     */
    protected function recordPendingTransferRequest(
        LeanIssue $locked,
        string $toDept,
        string $reason,
        string $actorName,
        string $actorDept,
        ?string $actorPhone = null,
        ?int $actorUserId = null
    ): array {
        $oldDepts = is_array($locked->target_departments) ? $locked->target_departments : [];
        $oldDept = $oldDepts[0] ?? 'Umum';
        $nowWib = Carbon::now('Asia/Jakarta');
        $snapshot = $this->buildTransferSnapshot($locked, $nowWib);
        $transferId = uniqid('tr_', true);
        $transferLogId = uniqid('log_', true);
        $fromCombined = implode(', ', $oldDepts) ?: $oldDept;

        $pendingData = array_merge([
            'transfer_id'        => $transferId,
            'log_id'             => $transferLogId,
            'from_department'    => $oldDept,
            'from_departments'   => $oldDepts,
            'to_department'      => $toDept,
            'reason'             => $reason,
            'requested_by'       => $actorName,
            'requested_by_dept'  => $actorDept,
            'requested_by_phone' => (string) ($actorPhone ?? ''),
            'requested_at'       => $nowWib->toIso8601String(),
        ], $snapshot);

        $history = is_array($locked->transfer_history) ? $locked->transfer_history : [];
        $history[] = array_merge([
            'transfer_id'          => $transferId,
            'log_id'               => $transferLogId,
            'status'               => 'pending_acc',
            'from_department'      => $fromCombined,
            'to_department'        => $toDept,
            'reason'               => $reason,
            'transferred_by'       => $actorName,
            'transferred_by_dept'  => $actorDept,
            'transferred_by_phone' => (string) ($actorPhone ?? ''),
            'transferred_at'       => $nowWib->toIso8601String(),
        ], $snapshot);

        $locked->pending_transfer = $pendingData;
        $locked->transfer_history = $history;

        $meta = [
            'id'               => $transferLogId,
            'transfer_id'      => $transferId,
            'from_department'  => $oldDept,
            'to_department'    => $toDept,
            'reason'           => $reason,
            'previous_status'  => $snapshot['previous_status'],
            'previous_workers' => $snapshot['previous_workers'],
            'held_minutes'     => $snapshot['held_minutes'],
        ];
        if ($actorUserId !== null) {
            $meta['actor_user_id'] = $actorUserId;
        }

        $locked->addProgressLog(
            'transfer_request',
            $actorName,
            $actorDept,
            "Pengajuan pengalihan dari {$oldDept} ke {$toDept} (Menunggu ACC): {$reason}",
            $meta
        );

        $locked->save();

        return [
            'transfer_id' => $transferId,
            'log_id'      => $transferLogId,
            'old_depts'   => $oldDepts,
            'old_dept'    => $oldDept,
            'snapshot'    => $snapshot,
        ];
    }

    /**
     * Update a matching transfer_history entry with acceptance, rejection, or cancellation decision metadata.
     */
    protected function updateTransferHistoryDecision(array $history, ?string $transferId, array $updates): array
    {
        $matchedIdx = null;
        if (!empty($transferId)) {
            foreach ($history as $idx => $entry) {
                if (is_array($entry) && (($entry['transfer_id'] ?? null) === $transferId)) {
                    $matchedIdx = $idx;
                    break;
                }
            }
        }
        if ($matchedIdx === null) {
            for ($idx = count($history) - 1; $idx >= 0; $idx--) {
                if (is_array($history[$idx]) && (($history[$idx]['status'] ?? 'accepted') === 'pending_acc')) {
                    $matchedIdx = $idx;
                    break;
                }
            }
        }
        if ($matchedIdx !== null) {
            $history[$matchedIdx] = array_merge($history[$matchedIdx], $updates);
        }

        return $history;
    }

    /**
     * Capture pre-transfer operational snapshot before resetting live ticket state.
     */
    protected function buildTransferSnapshot(LeanIssue $locked, Carbon $nowWib): array
    {
        $rawWorkers = (is_array($locked->active_workers) && count($locked->active_workers) > 0)
            ? $locked->active_workers
            : $locked->claimed_by_name;
        $previousWorkers = LeanIssue::normalizeWorkerList($rawWorkers);

        $anchor = null;
        $history = is_array($locked->transfer_history) ? $locked->transfer_history : [];
        for ($i = count($history) - 1; $i >= 0; $i--) {
            $entry = $history[$i];
            if (!is_array($entry) || (($entry['status'] ?? 'accepted') !== 'accepted')) {
                continue;
            }
            $tsVal = $entry['decided_at'] ?? ($entry['transferred_at'] ?? null);
            if (!empty($tsVal)) {
                try {
                    $anchor = Carbon::parse($tsVal)->timezone('Asia/Jakarta');
                    break;
                } catch (\Throwable $e) {
                    Log::warning('Failed to parse previous transferred_at timestamp for transfer snapshot', [
                        'issue_id'       => $locked->id,
                        'transferred_at' => $tsVal,
                        'error'          => $e->getMessage(),
                    ]);
                }
            }
        }

        if ($anchor === null && $locked->created_at) {
            $anchor = $locked->created_at->copy()->timezone('Asia/Jakarta');
        }

        $heldMinutes = null;
        if ($anchor !== null) {
            $heldMinutes = (int) max(0, round($anchor->diffInSeconds($nowWib, false) / 60));
        }

        return [
            'previous_status'           => (string) ($locked->status ?: 'open'),
            'previous_workers'          => $previousWorkers,
            'previous_initial_workers'  => LeanIssue::normalizeWorkerList($locked->initial_workers),
            'previous_progress_workers' => LeanIssue::normalizeWorkerList($locked->progress_workers),
            'previous_claimed_at'       => $locked->claimed_at
                ? $locked->claimed_at->copy()->timezone('Asia/Jakarta')->toIso8601String()
                : null,
            'previous_pending_reason'   => $locked->pending_reason ?: null,
            'previous_pending_since'    => $locked->pending_since
                ? $locked->pending_since->copy()->timezone('Asia/Jakarta')->toIso8601String()
                : null,
            'held_minutes'              => $heldMinutes,
        ];
    }

    protected function syncIssueTransferToSheets(LeanIssue $issue, string $oldDept, string $toDept, string $actorName, string $reason): void
    {
        try {
            app(\App\Services\LeanSheetDirectService::class)->syncIssueTransfer($issue, $oldDept, $toDept, $actorName, $reason);
            app(GoogleSheetsSyncService::class)->syncIssue($issue);
        } catch (\Throwable $e) {
            Log::error("Sheets sync error on transfer: " . $e->getMessage());
        }
    }

    protected function syncIssueToSheets(LeanIssue $issue, string $context): void
    {
        try {
            app(GoogleSheetsSyncService::class)->syncIssue($issue);
            app(\App\Services\LeanSheetDirectService::class)->syncSingleIssue($issue);
        } catch (\Throwable $e) {
            Log::error("Sheets sync error on {$context}: " . $e->getMessage());
        }
    }

    protected function actionSuccessResponse(Request $request, LeanIssue $issue, string $message)
    {
        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json([
                'success' => true,
                'message' => $message,
                'issue'   => $issue->fresh(),
            ]);
        }

        return redirect()->back()->with('success', $message);
    }

    protected function actionErrorResponse(Request $request, string $message, int $status = 422, array $errors = [])
    {
        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json([
                'success' => false,
                'message' => $message,
                'errors'  => $errors ?: ['error' => [$message]],
            ], $status);
        }

        return redirect()->back()->with('error', $message)->withErrors($errors);
    }

    /**
     * Update or attach/clear interactive map coordinates for a Lean issue.
     */
    public function updateLocationPin(Request $request, LeanIssue $issue)
    {
        $validated = $request->validate([
            'clear'      => 'nullable|boolean',
            'map_resort' => 'required_unless:clear,true,1|nullable|string|in:TPI,TBR',
            'map_x'      => 'required_unless:clear,true,1|nullable|numeric|between:0,100',
            'map_y'      => 'required_unless:clear,true,1|nullable|numeric|between:0,100',
            'map_label'  => 'nullable|string|max:100',
        ]);

        $currentUser = auth()->user();
        if (!$currentUser || $currentUser->is_active === false) {
            return response()->json([
                'success' => false,
                'message' => 'Akun Anda tidak aktif atau tidak terautentikasi.',
            ], 403);
        }

        $isAdmin = $currentUser->isAdmin();
        $userDept = $currentUser->department;
        $userNormDept = self::normalizeDepartment($userDept);
        $actorName = $currentUser->staff_name ?: $currentUser->name;

        $isAuthorized = $isAdmin;
        if (!$isAuthorized && $userNormDept !== '' && $currentUser->hasPermission('can_manage_issues')) {
            $targets = is_array($issue->target_departments) ? $issue->target_departments : [];
            foreach ($targets as $target) {
                if (strcasecmp(self::normalizeDepartment((string) $target), $userNormDept) === 0) {
                    $isAuthorized = true;
                    break;
                }
            }
            if (!$isAuthorized && strcasecmp(self::normalizeDepartment((string) $issue->reporter_dept), $userNormDept) === 0) {
                $isAuthorized = true;
            }
        }

        if (!$isAuthorized) {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak memiliki hak akses untuk mengubah lokasi peta isu departemen lain.',
            ], 403);
        }

        if ($request->boolean('clear')) {
            $prevResort = $issue->map_resort;
            $prevLabel = $issue->map_label ?: $issue->location;

            $issue->map_resort = null;
            $issue->map_x = null;
            $issue->map_y = null;
            $issue->map_label = null;

            $logMsg = $prevResort
                ? "Melepas pin lokasi dari Denah {$prevResort}" . ($prevLabel ? " ({$prevLabel})" : '') . "."
                : "Melepas pin lokasi dari denah pulau.";

            $issue->addProgressLog('pin_removed', $actorName, $userDept, $logMsg, [
                'action'      => 'unpin',
                'prev_resort' => $prevResort,
                'prev_label'  => $prevLabel,
            ]);
            $issue->save();

            return response()->json([
                'success' => true,
                'message' => 'Pin lokasi berhasil dihapus dari isu #' . $issue->id,
                'issue'   => $issue,
            ]);
        }

        $resort = $validated['map_resort'];
        $mapX = (float) $validated['map_x'];
        $mapY = (float) $validated['map_y'];
        $label = $validated['map_label'] ?? $issue->map_label;
        $isRelocation = $issue->map_x !== null && $issue->map_y !== null;

        $issue->map_resort = $resort;
        $issue->map_x = $mapX;
        $issue->map_y = $mapY;
        $issue->map_label = $label;

        $locationLabel = $label ?: $issue->location ?: "titik ({$mapX}%, {$mapY}%)";
        $logAction = $isRelocation ? 'pin_moved' : 'pin_placed';
        $logMsg = $isRelocation
            ? "Memindahkan pin lokasi di Denah {$resort} ke {$locationLabel}."
            : "Menempatkan pin lokasi di Denah {$resort} pada {$locationLabel}.";

        $issue->addProgressLog($logAction, $actorName, $userDept, $logMsg, [
            'map_resort' => $resort,
            'map_label'  => $label,
            'map_x'      => $mapX,
            'map_y'      => $mapY,
        ]);
        $issue->save();

        return response()->json([
            'success' => true,
            'message' => 'Pin lokasi berhasil ditautkan ke isu #' . $issue->id,
            'issue'   => $issue,
        ]);
    }

    /**
     * Allow the owning reporter or target department to formally request Admin soft-deletion.
     */
    public function requestDelete(Request $request, LeanIssue $issue)
    {
        $user = $request->user();
        if (!$user || $user->is_active === false) {
            return $this->actionErrorResponse($request, 'Akun Anda tidak aktif atau tidak terautentikasi.', 403);
        }
        if ($user->isAdmin()) {
            return $this->actionErrorResponse($request, 'Akun Admin dapat langsung menghapus tiket menggunakan tombol Hapus Tiket.', 422);
        }

        $isReporter = $issue->isReporter($user);
        $canManage = self::canUserManageIssue($user, $issue);
        if (!$isReporter && !$canManage) {
            return $this->actionErrorResponse(
                $request,
                'Hanya pelapor pemilik laporan atau departemen penangan yang dapat mengajukan penghapusan tiket ini.',
                403
            );
        }

        $reason = trim((string) $request->input('reason', ''));
        if (mb_strlen($reason) < 5) {
            return $this->actionErrorResponse(
                $request,
                'Alasan pengajuan hapus wajib diisi minimal 5 karakter.',
                422,
                ['reason' => ['Alasan pengajuan hapus wajib diisi minimal 5 karakter.']]
            );
        }
        if (mb_strlen($reason) > 500) {
            return $this->actionErrorResponse(
                $request,
                'Alasan pengajuan hapus maksimal 500 karakter.',
                422,
                ['reason' => ['Alasan pengajuan hapus maksimal 500 karakter.']]
            );
        }

        $actorName = $user->staff_name ?: $user->name;
        $actorDept = self::normalizeDepartment((string) $user->department) ?: ($issue->reporter_dept ?: 'Umum');
        $roleLabel = $isReporter ? 'Pelapor' : 'Departemen Penangan';
        $cooldownErr = null;
        $nowCutoff = Carbon::now('Asia/Jakarta')->subMinutes(10);

        $lockedIssue = DB::transaction(function () use (
            $request,
            $issue,
            $user,
            $actorName,
            $actorDept,
            $reason,
            $isReporter,
            $nowCutoff,
            &$cooldownErr
        ) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            $logs = is_array($locked->progress_logs) ? $locked->progress_logs : [];
            $lastRejectedIdx = -1;
            foreach ($logs as $idx => $entry) {
                if (is_array($entry) && ($entry['type'] ?? null) === 'delete_rejected') {
                    $lastRejectedIdx = (int) $idx;
                }
            }

            foreach ($logs as $idx => $entry) {
                if ((int) $idx <= $lastRejectedIdx) {
                    continue;
                }
                if (!is_array($entry) || ($entry['type'] ?? null) !== 'delete_requested') {
                    continue;
                }
                if ((int) ($entry['actor_user_id'] ?? 0) !== (int) $user->id) {
                    continue;
                }
                $tsVal = $entry['created_at'] ?? null;
                if (!empty($tsVal)) {
                    try {
                        if (Carbon::parse($tsVal)->gt($nowCutoff)) {
                            $cooldownErr = $this->actionErrorResponse(
                                $request,
                                'Pengajuan hapus untuk tiket ini baru saja dikirim ke Admin. Mohon tunggu respon Admin atau coba lagi dalam 10 menit.',
                                422
                            );
                            return $locked;
                        }
                    } catch (\Throwable $e) {
                        Log::warning('Failed parsing delete_requested timestamp during cooldown check', [
                            'issue_id' => $locked->id,
                            'error'    => $e->getMessage(),
                        ]);
                    }
                }
            }

            $locked->addProgressLog(
                'delete_requested',
                $actorName,
                $actorDept,
                "Mengajukan penghapusan tiket ke Admin: \"{$reason}\"",
                [
                    'actor_user_id' => $user->id,
                    'reason'        => $reason,
                    'role_context'  => $isReporter ? 'reporter' : 'target_department',
                ]
            );
            $locked->save();

            return $locked;
        });

        if ($cooldownErr !== null) {
            return $cooldownErr;
        }

        $issueCode = self::formatIssueCode($lockedIssue);

        try {
            UserAuditLog::record(
                $user,
                null,
                'ISSUE_DELETE_REQUESTED',
                [
                    'issue_id'           => $lockedIssue->id,
                    'issue_code'         => $issueCode,
                    'title'              => $lockedIssue->title,
                    'location'           => $lockedIssue->location,
                    'target_departments' => $lockedIssue->target_departments ?? [],
                    'reporter_dept'      => $lockedIssue->reporter_dept,
                    'status'             => $lockedIssue->status,
                    'role_context'       => $isReporter ? 'reporter' : 'target_department',
                    'reason'             => $reason,
                ],
                null,
                null,
                "#{$issueCode} — {$lockedIssue->title}"
            );
        } catch (\Throwable $e) {
            Log::warning("Failed recording UserAuditLog on requestDelete #{$lockedIssue->id}: " . $e->getMessage());
        }

        try {
            TicketNotificationService::createDashboardNotification([
                'role_target' => 'admin',
                'type'        => 'issue_delete_request',
                'title'       => "Pengajuan Hapus Tiket #{$issueCode}",
                'message'     => "{$actorName} ({$actorDept}) mengajukan hapus tiket \"{$lockedIssue->title}\": {$reason}",
                'link'        => "/lapangan?focus={$issueCode}",
            ]);
        } catch (\Throwable $e) {
            Log::warning("Failed creating DashboardNotification on requestDelete #{$lockedIssue->id}: " . $e->getMessage());
        }

        $webpushSentCount = 0;
        try {
            $pushRes = WebPushService::notifyAdminDeleteRequest(
                $issueCode,
                (string) $lockedIssue->title,
                $actorName,
                $actorDept,
                $reason
            );
            $webpushSentCount = (int) ($pushRes['success'] ?? 0);
        } catch (\Throwable $e) {
            Log::warning("Failed sending WebPush on requestDelete #{$lockedIssue->id}: " . $e->getMessage());
        }

        $admins = TicketNotificationService::snapshotActiveAdmins();
        $targetDepts = is_array($lockedIssue->target_departments) ? $lockedIssue->target_departments : [];
        $deptDisplay = implode(', ', $targetDepts) ?: 'Umum';
        $statusUpper = strtoupper((string) ($lockedIssue->status ?: 'open'));
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $location = $lockedIssue->location ?: '-';

        $waMessage = WhatsAppTemplateService::render('delete_request_admin', [
            'issue_code'        => $issueCode,
            'title'             => (string) $lockedIssue->title,
            'location'          => (string) $location,
            'target_department' => $deptDisplay,
            'status_upper'      => $statusUpper,
            'actor_name'        => $actorName,
            'actor_dept'        => $actorDept,
            'role_label'        => $roleLabel,
            'reason'            => $reason,
            'link'              => $tailscaleLink,
        ]);

        $seenPhones = [];
        $adminCount = 0;
        $waSentCount = 0;
        $waQueuedCount = 0;
        if ($waMessage !== null) {
            $outbox = app(ReporterWhatsAppOutboxService::class);
            foreach ($admins as $admin) {
                $rawPhone = trim((string) ($admin['whatsapp_number'] ?? ''));
                if ($rawPhone === '') {
                    continue;
                }
                $normDigits = preg_replace('/[^0-9]/', '', $rawPhone);
                if ($normDigits === '') {
                    continue;
                }
                if (str_starts_with($normDigits, '0')) {
                    $normDigits = '62' . substr($normDigits, 1);
                } elseif (str_starts_with($normDigits, '8')) {
                    $normDigits = '62' . $normDigits;
                }
                if (isset($seenPhones[$normDigits])) {
                    continue;
                }
                $seenPhones[$normDigits] = true;
                $adminCount++;

                $res = $outbox->dispatchOrQueueDirect(
                    $rawPhone,
                    $waMessage,
                    'delete_request_admin',
                    $lockedIssue->id
                );
                if ($res['sent']) {
                    $waSentCount++;
                } elseif ($res['status'] === 'pending') {
                    $waQueuedCount++;
                    Log::warning("Queued delete request WA to Admin {$admin['name']} for #{$issueCode} while bot offline.");
                } else {
                    Log::warning("Failed sending delete request WA to Admin {$admin['name']} for #{$issueCode}: " . ($res['error'] ?? 'unknown'));
                }
            }
        }

        $message = $waSentCount > 0
            ? "Pengajuan hapus tiket #{$issueCode} berhasil dikirim ke WhatsApp Admin ({$waSentCount} Admin) dan dicatat di timeline."
            : ($waQueuedCount > 0
                ? "Pengajuan hapus tiket #{$issueCode} dicatat di timeline & dashboard Admin. WhatsApp Admin ({$waQueuedCount} Admin) diantrekan otomatis dan akan dikirim saat bot aktif kembali."
                : "Pengajuan hapus tiket #{$issueCode} dicatat di timeline & notifikasi dashboard Admin, namun WhatsApp Admin belum terkirim (bot offline atau nomor Admin belum diatur).");

        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json([
                'success'            => true,
                'message'            => $message,
                'wa_sent_count'      => $waSentCount,
                'wa_queued_count'    => $waQueuedCount,
                'admin_count'        => $adminCount,
                'webpush_sent_count' => $webpushSentCount,
                'issue'              => $lockedIssue->fresh(),
            ]);
        }

        return redirect()->back()->with('success', $message);
    }

    /**
     * Allow an Administrator to reject an active ticket deletion request with a mandatory reason.
     */
    public function rejectDeleteRequest(Request $request, LeanIssue $issue)
    {
        $user = $request->user();
        if (!$user || $user->is_active === false || !$user->isAdmin()) {
            $msg = 'Hanya Administrator yang dapat menolak pengajuan penghapusan tiket.';
            if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
                return response()->json(['success' => false, 'message' => $msg], 403);
            }
            abort(403, $msg);
        }

        $reason = trim((string) $request->input('reason', ''));
        if (mb_strlen($reason) < 5) {
            return $this->actionErrorResponse(
                $request,
                'Alasan penolakan pengajuan hapus wajib diisi minimal 5 karakter.',
                422,
                ['reason' => ['Alasan penolakan pengajuan hapus wajib diisi minimal 5 karakter.']]
            );
        }
        if (mb_strlen($reason) > 500) {
            return $this->actionErrorResponse(
                $request,
                'Alasan penolakan maksimal 500 karakter.',
                422,
                ['reason' => ['Alasan penolakan maksimal 500 karakter.']]
            );
        }

        $adminName = $user->staff_name ?: $user->name;
        $noPendingErr = null;
        $pendingMeta = null;

        $lockedIssue = DB::transaction(function () use (
            $request,
            $issue,
            $user,
            $adminName,
            $reason,
            &$noPendingErr,
            &$pendingMeta
        ) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();
            $logs = is_array($locked->progress_logs) ? $locked->progress_logs : [];

            $latestDeleteEvent = null;
            for ($i = count($logs) - 1; $i >= 0; $i--) {
                $entry = $logs[$i] ?? null;
                if (!is_array($entry)) {
                    continue;
                }
                $type = $entry['type'] ?? null;
                if ($type === 'delete_requested' || $type === 'delete_rejected') {
                    $latestDeleteEvent = $entry;
                    break;
                }
            }

            if (!$latestDeleteEvent || ($latestDeleteEvent['type'] ?? null) !== 'delete_requested') {
                $noPendingErr = $this->actionErrorResponse(
                    $request,
                    'Tidak ada pengajuan penghapusan aktif yang menunggu keputusan Admin pada tiket ini.',
                    422
                );
                return $locked;
            }

            $requesterName = (string) ($latestDeleteEvent['actor'] ?? ($locked->reporter_name ?: 'Pelapor'));
            $requesterDept = $latestDeleteEvent['actor_dept'] ?? $locked->reporter_dept;
            $requesterUserId = !empty($latestDeleteEvent['actor_user_id'])
                ? (int) $latestDeleteEvent['actor_user_id']
                : ($locked->reporter_user_id ? (int) $locked->reporter_user_id : null);
            $originalReason = (string) ($latestDeleteEvent['reason'] ?? '');

            $pendingMeta = [
                'requester_name'    => $requesterName,
                'requester_dept'    => $requesterDept,
                'requester_user_id' => $requesterUserId,
                'original_reason'   => $originalReason,
            ];

            $locked->addProgressLog(
                'delete_rejected',
                $adminName,
                'Admin',
                "Menolak pengajuan hapus dari {$requesterName}: \"{$reason}\"",
                [
                    'actor_user_id'           => $user->id,
                    'rejection_reason'        => $reason,
                    'rejected_requester'      => $requesterName,
                    'rejected_requester_id'   => $requesterUserId,
                    'original_request_reason' => $originalReason,
                ]
            );
            $locked->save();

            return $locked;
        });

        if ($noPendingErr !== null) {
            return $noPendingErr;
        }

        $issueCode = self::formatIssueCode($lockedIssue);
        $requesterUserId = $pendingMeta['requester_user_id'] ?? null;
        $requesterName = $pendingMeta['requester_name'] ?? 'Pelapor';
        $requesterUser = $requesterUserId ? User::find($requesterUserId) : null;

        try {
            UserAuditLog::record(
                $user,
                $requesterUser,
                'ISSUE_DELETE_REQUEST_REJECTED',
                [
                    'issue_id'                => $lockedIssue->id,
                    'issue_code'              => $issueCode,
                    'title'                   => $lockedIssue->title,
                    'location'                => $lockedIssue->location,
                    'rejected_requester'      => $requesterName,
                    'rejected_requester_id'   => $requesterUserId,
                    'original_request_reason' => $pendingMeta['original_reason'] ?? '',
                    'rejection_reason'        => $reason,
                ],
                null,
                null,
                "#{$issueCode} — {$lockedIssue->title}"
            );
        } catch (\Throwable $e) {
            Log::warning("Failed recording UserAuditLog on rejectDeleteRequest #{$lockedIssue->id}: " . $e->getMessage());
        }

        if ($requesterUser) {
            try {
                TicketNotificationService::createDashboardNotification([
                    'user_id' => $requesterUser->id,
                    'type'    => 'issue_delete_rejected',
                    'title'   => "Pengajuan Hapus Ditolak (#{$issueCode})",
                    'message' => "Admin {$adminName} menolak pengajuan hapus tiket \"{$lockedIssue->title}\": {$reason}",
                    'link'    => "/lapangan?focus={$issueCode}",
                ]);
            } catch (\Throwable $e) {
                Log::warning("Failed creating DashboardNotification on rejectDeleteRequest #{$lockedIssue->id}: " . $e->getMessage());
            }

            try {
                WebPushService::notifyDeleteRequestRejected(
                    (int) $requesterUser->id,
                    $issueCode,
                    (string) $lockedIssue->title,
                    $adminName,
                    $reason
                );
            } catch (\Throwable $e) {
                Log::warning("Failed sending WebPush on rejectDeleteRequest #{$lockedIssue->id}: " . $e->getMessage());
            }
        }

        $waSent = false;
        $targetPhone = trim((string) ($requesterUser?->whatsapp_number ?? ''));
        if ($targetPhone === '' && $requesterUserId && (int) $requesterUserId === (int) $lockedIssue->reporter_user_id) {
            $targetPhone = trim((string) ($lockedIssue->reporter_phone ?? ''));
        }

        if ($targetPhone !== '') {
            $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
            $location = $lockedIssue->location ?: '-';
            $waMessage = WhatsAppTemplateService::render('delete_request_rejected', [
                'issue_code' => $issueCode,
                'title'      => (string) $lockedIssue->title,
                'location'   => (string) $location,
                'admin_name' => $adminName,
                'reason'     => $reason,
                'link'       => $tailscaleLink,
            ]);

            $waQueued = false;
            if ($waMessage !== null) {
                try {
                    $res = app(ReporterWhatsAppOutboxService::class)->dispatchOrQueueDirect(
                        $targetPhone,
                        $waMessage,
                        'delete_request_rejected',
                        $lockedIssue->id
                    );
                    $waSent = $res['sent'];
                    $waQueued = $res['status'] === 'pending';
                    if (!$waSent && !$waQueued) {
                        Log::warning("Failed sending delete rejection WA to {$requesterName} for #{$issueCode}: " . ($res['error'] ?? 'unknown'));
                    }
                } catch (\Throwable $e) {
                    Log::warning("Exception sending delete rejection WA to {$requesterName} for #{$issueCode}: " . $e->getMessage());
                }
            }
        }

        $message = $waSent
            ? "Pengajuan hapus tiket #{$issueCode} ditolak dan pemberitahuan telah dikirim ke {$requesterName} via WhatsApp & Dashboard."
            : (!empty($waQueued)
                ? "Pengajuan hapus tiket #{$issueCode} ditolak dan pemberitahuan WhatsApp ke {$requesterName} diantrekan otomatis saat bot aktif."
                : "Pengajuan hapus tiket #{$issueCode} ditolak dan dicatat di timeline & notifikasi dashboard {$requesterName}.");

        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json([
                'success' => true,
                'message' => $message,
                'wa_sent' => $waSent,
                'issue'   => $lockedIssue->fresh(),
            ]);
        }

        return redirect()->back()->with('success', $message);
    }

    /**
     * Soft delete an issue (mark as inactive 0 in Google Sheets, hidden from dashboard).
     */
    public function destroy(Request $request, LeanIssue $issue, GoogleSheetsSyncService $sheetsService)
    {
        $user = $request->user();
        if (!$user || $user->is_active === false || !$user->isAdmin()) {
            $msg = 'Hanya Administrator yang memiliki wewenang untuk menghapus (soft delete) isu. Silakan hubungi Admin jika terjadi kesalahan input.';
            if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
                return response()->json(['success' => false, 'message' => $msg], 403);
            }
            abort(403, $msg);
        }

        $deletionReason = trim((string) $request->input('deletion_reason', ''));
        if (mb_strlen($deletionReason) < 5) {
            return $this->actionErrorResponse(
                $request,
                'Alasan penghapusan tiket wajib diisi minimal 5 karakter.',
                422,
                ['deletion_reason' => ['Alasan penghapusan tiket wajib diisi minimal 5 karakter.']]
            );
        }
        if (mb_strlen($deletionReason) > 500) {
            return $this->actionErrorResponse(
                $request,
                'Alasan penghapusan maksimal 500 karakter.',
                422,
                ['deletion_reason' => ['Alasan penghapusan maksimal 500 karakter.']]
            );
        }

        $deletedBy = $user->staff_name ?: $user->name;
        $actorDept = self::normalizeDepartment((string) $user->department) ?: ($issue->target_departments[0] ?? 'Admin');
        $issueCode = self::formatIssueCode($issue);
        $statusBefore = (string) ($issue->status ?: 'open');
        $ageMinutes = $issue->created_at
            ? (int) max(0, round($issue->created_at->diffInSeconds(now(), false) / 60))
            : 0;
        $groupEscCount = (int) ($issue->escalation_group_count ?? 0);
        $ownerEscCount = (int) ($issue->escalation_owner_count ?? 0);
        $wasEscalated = $groupEscCount > 0 || $ownerEscCount > 0;

        $issue->deleted_by_name = $deletedBy;
        $deleteLogId = $issue->addProgressLog(
            'deleted',
            $deletedBy,
            $actorDept,
            "Tiket dihapus Admin: {$deletionReason}",
            [
                'deletion_reason'    => $deletionReason,
                'status_at_deletion' => $statusBefore,
                'age_minutes'        => $ageMinutes,
                'was_escalated'      => $wasEscalated,
                'actor_user_id'      => $user->id,
            ]
        );
        $issue->save();
        $issue->delete();

        try {
            UserAuditLog::record(
                $user,
                null,
                'ISSUE_DELETED',
                [
                    'issue_id'               => $issue->id,
                    'issue_code'             => $issueCode,
                    'title'                  => $issue->title,
                    'location'               => $issue->location,
                    'target_departments'     => $issue->target_departments ?? [],
                    'reporter_dept'          => $issue->reporter_dept,
                    'status_at_deletion'     => $statusBefore,
                    'age_minutes'            => $ageMinutes,
                    'escalation_group_count' => $groupEscCount,
                    'escalation_owner_count' => $ownerEscCount,
                    'deletion_reason'        => $deletionReason,
                ],
                null,
                null,
                "#{$issueCode} — {$issue->title}"
            );
        } catch (\Throwable $e) {
            Log::warning("Failed recording UserAuditLog on ticket destroy #{$issue->id}: " . $e->getMessage());
        }

        dispatch(function () use ($issue, $deletedBy, $deletionReason, $statusBefore, $deleteLogId) {
            try {
                $this->notifyGroupsDeleted($issue, $deletedBy, $deletionReason, $statusBefore);
                $this->notifyReporterDeleted($issue, $deletedBy, $deletionReason, $statusBefore, $deleteLogId);
            } catch (\Throwable $e) {
                Log::warning("Failed sending WhatsApp delete notifications for ticket #{$issue->id}: " . $e->getMessage());
            }
        })->afterResponse();

        try {
            $sheetsService->syncIssue($issue, true, $deletedBy);
            app(\App\Services\LeanSheetDirectService::class)->deleteSingleIssue($issue, $deletedBy);
        } catch (\Throwable $e) {
            Log::error('Google Sheets sync on destroy failed: ' . $e->getMessage());
        }

        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json([
                'success' => true,
                'message' => __('telunas.lean_destroy_success'),
            ]);
        }

        return redirect()->back()->with('success', __('telunas.lean_destroy_success'));
    }

    /**
     * Trigger full sync of all issues and locations to Google Sheets (Admin only, locked against concurrent runs).
     */
    public function syncGoogleSheets(Request $request, GoogleSheetsSyncService $sheetsService)
    {
        $user = $request->user();
        if (!$user || !$user->isAdmin()) {
            $msg = 'Hanya Admin yang dapat menjalankan sinkronisasi penuh Google Sheets.';
            if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
                return response()->json(['success' => false, 'message' => $msg], 403);
            }
            return redirect()->back()->with('error', $msg);
        }

        $lock = Cache::lock('lean_full_sheets_sync', 120);
        if (!$lock->get()) {
            $busyMsg = 'Sinkronisasi Google Sheets sedang berjalan. Mohon tunggu hingga selesai.';
            if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
                return response()->json(['success' => false, 'message' => $busyMsg], 409);
            }
            return redirect()->back()->with('error', $busyMsg);
        }

        $directResult = null;
        try {
            $result = $sheetsService->syncAll();

            try {
                $directResult = app(\App\Services\LeanSheetDirectService::class)->syncAllIssues();
            } catch (\Throwable $e) {
                Log::error('LeanSheetDirectService syncAll failed: ' . $e->getMessage());
                $result = [
                    'success' => false,
                    'message' => 'Sinkronisasi Google Sheets gagal: ' . $e->getMessage(),
                ];
            }
        } finally {
            $lock->release();
        }

        try {
            if (!empty($result['success'])) {
                \App\Services\SheetDriftMonitorService::forgetSnapshot();
            }
            UserAuditLog::record(
                $user,
                null,
                'SHEETS_FULL_SYNC',
                [
                    'success'      => (bool) ($result['success'] ?? false),
                    'total_issues' => is_array($directResult) ? ($directResult['total_issues'] ?? null) : null,
                    'message'      => $result['message'] ?? null,
                ],
                null,
                null,
                'Google Sheets (Lean Issues)'
            );
        } catch (\Throwable $e) {
            Log::warning('Failed recording UserAuditLog on syncGoogleSheets: ' . $e->getMessage());
        }

        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json($result, $result['success'] ? 200 : 500);
        }

        return redirect()->back()->with(
            $result['success'] ? 'success' : 'error',
            $result['message']
        );
    }

    /**
     * Silent self-healing reconciliation endpoint for pending SQL-to-Sheets changes.
     */
    public function autoSyncSheets()
    {
        $result = app(\App\Services\LeanSheetDirectService::class)->reconcilePendingIssues();
        return response()->json($result);
    }

    /**
     * Get list of connected yearly Google Spreadsheets and bot service account email.
     */
    public function getSpreadsheetsConfig(Request $request)
    {
        $authUser = $request->user();
        if (!$authUser || !$authUser->isAdmin()) {
            abort(403, 'Akses ditolak. Konfigurasi Google Spreadsheet hanya dapat diakses oleh Administrator.');
        }

        $service = app(\App\Services\LeanSheetDirectService::class);
        $configs = $service->getYearlySpreadsheets();

        return response()->json([
            'success' => true,
            'data' => $configs,
            'yearly_spreadsheets' => $configs,
            'bot_email' => \App\Services\LeanSheetDirectService::getServiceAccountEmail(),
        ]);
    }

    /**
     * Connect a Google Spreadsheet for a given year and format/sync it.
     */
    public function connectSpreadsheet(Request $request)
    {
        $authUser = $request->user();
        if (!$authUser || !$authUser->isAdmin()) {
            abort(403, 'Akses ditolak. Menghubungkan Google Spreadsheet hanya dapat dilakukan oleh Administrator.');
        }

        $validated = $request->validate([
            'year' => 'required|integer|min:2020|max:2100',
            'url'  => 'required|string',
        ]);

        $service = app(\App\Services\LeanSheetDirectService::class);
        $result = $service->connectYearlySpreadsheet(
            (int) $validated['year'],
            (string) $validated['url']
        );

        $configs = $service->getYearlySpreadsheets();
        $result['yearly_spreadsheets'] = $configs;
        $result['data'] = $configs;

        if (!empty($result['success'])) {
            \App\Services\SheetDriftMonitorService::forgetSnapshot();
            $yearKey = (string) $validated['year'];
            try {
                UserAuditLog::record(
                    $authUser,
                    null,
                    'SPREADSHEET_CONNECTED',
                    [
                        'year'           => (int) $validated['year'],
                        'spreadsheet_id' => $configs[$yearKey]['spreadsheet_id'] ?? null,
                        'url'            => $configs[$yearKey]['url'] ?? $validated['url'],
                    ],
                    null,
                    null,
                    "Spreadsheet Tahun {$yearKey}"
                );
            } catch (\Throwable $e) {
                Log::warning('Failed recording UserAuditLog on connectSpreadsheet: ' . $e->getMessage());
            }
        }

        return response()->json($result, $result['success'] ? 200 : 422);
    }

    /**
     * Manual trigger to preview (dry_run=true) or apply (dry_run=false) safe text-only edits
     * from a connected yearly Google Spreadsheet into LeanIssue records (Admin only, Option 1).
     */
    public function pullSpreadsheetEdits(Request $request)
    {
        $authUser = $request->user();
        if (!$authUser || !$authUser->isAdmin()) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang dapat menarik perubahan dari Google Spreadsheet.',
            ], 403);
        }

        $validated = $request->validate([
            'year'                  => 'required|integer|min:2020|max:2100',
            'dry_run'               => 'nullable|boolean',
            'issue_ids'             => 'nullable|array',
            'issue_ids.*'           => 'integer',
            'expected_preview_hash' => 'nullable|string|max:128',
        ]);

        $year = (int) $validated['year'];
        $dryRun = $request->has('dry_run') ? $request->boolean('dry_run') : true;
        $issueIds = isset($validated['issue_ids']) ? array_map('intval', $validated['issue_ids']) : null;
        $expectedPreviewHash = isset($validated['expected_preview_hash']) && trim((string) $validated['expected_preview_hash']) !== ''
            ? trim((string) $validated['expected_preview_hash'])
            : null;

        $service = app(\App\Services\LeanSheetDirectService::class);

        if ($dryRun) {
            $result = $service->pullSafeEditsFromSheet($year, true, $authUser);
            return response()->json($result, !empty($result['success']) ? 200 : 422);
        }

        $lock = Cache::lock("lean_sheets_pull_{$year}", 60);
        if (!$lock->get()) {
            return response()->json([
                'success' => false,
                'message' => 'Proses tarik perubahan dari Sheet sedang berjalan. Mohon tunggu sebentar.',
            ], 409);
        }

        try {
            $result = $service->pullSafeEditsFromSheet($year, false, $authUser, $issueIds, $expectedPreviewHash);
        } finally {
            $lock->release();
        }

        if (!empty($result['stale_preview'])) {
            return response()->json($result, 409);
        }

        if (!empty($result['success'])) {
            app(\App\Services\SheetDriftMonitorService::class)->refreshSingleYearInSnapshot($year, false);
        }

        return response()->json($result, !empty($result['success']) ? 200 : 422);
    }

    /**
     * Admin-only non-blocking status endpoint returning cached (15m) or refreshed
     * Google Sheet drift findings across all connected yearly Spreadsheets.
     */
    public function getSpreadsheetDriftStatus(Request $request)
    {
        $authUser = $request->user();
        if (!$authUser || !$authUser->isAdmin()) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang dapat mengakses status integritas Google Spreadsheet.',
            ], 403);
        }

        $force = $request->boolean('refresh', false);
        $status = app(\App\Services\SheetDriftMonitorService::class)->getStatus($force, true, !$force);

        return response()->json($status);
    }

    /**
     * Format human-readable issue codes using a configurable Carbon date format.
     */
    private static function buildIssueCodeWithDateFormat($issue, ?string $dept, string $dateFormat): string
    {
        $deptName = !empty($dept)
            ? $dept
            : (is_array($issue->target_departments) ? ($issue->target_departments[0] ?? 'GEN') : ($issue->target_departments ?? 'GEN'));
        $deptCode = \App\Services\DepartmentService::getTicketCodePrefix($deptName);
        $dateStr = $issue->created_at
            ? $issue->created_at->copy()->setTimezone('Asia/Jakarta')->format($dateFormat)
            : Carbon::now('Asia/Jakarta')->format($dateFormat);
        return "{$deptCode}-{$dateStr}-{$issue->id}";
    }

    /**
     * Helper to format human-readable issue codes like ENG-261202-395 (YYMMDD) for a specific department
     */
    public static function formatIssueCodeWithDept($issue, ?string $dept = null)
    {
        return self::buildIssueCodeWithDateFormat($issue, $dept, 'ymd');
    }

    /**
     * Legacy DDMMYY formatter preserved solely for in-place matching of pre-existing Google Sheet rows.
     */
    public static function formatLegacyIssueCodeWithDept($issue, ?string $dept = null): string
    {
        return self::buildIssueCodeWithDateFormat($issue, $dept, 'dmy');
    }

    /**
     * Helper to format human-readable issue codes like ENG-261202-395
     */
    public static function formatIssueCode($issue)
    {
        return self::formatIssueCodeWithDept($issue, null);
    }

    /**
     * Helper to find LeanIssue by numeric ID or formatted code
     */
    public static function findIssueByIdOrCode($idOrCode)
    {
        $clean = trim(str_replace('#', '', (string) $idOrCode));
        if ($clean === '') {
            return null;
        }
        if (preg_match('/^\d+$/', $clean)) {
            return LeanIssue::find((int) $clean);
        }
        if (preg_match('/^(?:[A-Z0-9]{2,6}-\d{6}|LEAN)-(\d+)$/i', $clean, $m)) {
            return LeanIssue::find((int) $m[1]);
        }
        return null;
    }

    /**
     * API: List all lean issues for bot testing
     */
    public function apiIndex()
    {
        $issues = LeanIssue::orderBy('created_at', 'desc')->get()->map(function ($item) {
            $code = self::formatIssueCode($item);
            $dept = is_array($item->target_departments) ? ($item->target_departments[0] ?? 'General') : ($item->target_departments ?? 'General');
            return [
                'id'                   => $code,
                'raw_id'               => $item->id,
                'location'             => $item->location,
                'title'                => $item->title,
                'description'          => $item->description,
                'department'           => $dept,
                'assignedDepartments'  => is_array($item->target_departments) ? $item->target_departments : [$dept],
                'reporter'             => $item->reporter_name,
                'reporter_dept'        => $item->reporter_dept,
                'image_url'            => $item->image_url,
                'imageUrl'             => $item->image_url,
                'status'               => $item->status,
                'taker'                => $item->claimed_by_name,
                'claimed_by_dept'      => $item->claimed_by_dept,
                'claimed_at'           => $item->claimed_at ? $item->claimed_at->toIso8601String() : null,
                'initial_workers'      => $item->initial_workers ?? [],
                'progress_workers'     => $item->progress_workers ?? [],
                'active_workers'       => $item->active_workers ?? [],
                'contributors'         => $item->contributors ?? [],
                'progress_logs'          => $item->progress_logs ?? [],
                'pending_reason'         => $item->pending_reason,
                'pending_since'          => $item->pending_since ? $item->pending_since->toIso8601String() : null,
                'last_progress_at'       => $item->last_progress_at ? $item->last_progress_at->toIso8601String() : ($item->created_at ? $item->created_at->toIso8601String() : null),
                'group_escalated_at'     => $item->group_escalated_at ? $item->group_escalated_at->toIso8601String() : null,
                'owner_escalated_at'     => $item->owner_escalated_at ? $item->owner_escalated_at->toIso8601String() : null,
                'escalation_group_count' => (int) ($item->escalation_group_count ?? 0),
                'escalation_owner_count' => (int) ($item->escalation_owner_count ?? 0),
                'solver'                 => $item->resolved_by_name,
                'resolved_by_dept'     => $item->resolved_by_dept,
                'resolved_at'          => $item->resolved_at ? $item->resolved_at->copy()->setTimezone('Asia/Jakarta')->format('d/m/Y H:i') . ' WIB' : null,
                'resolved_at_raw'      => $item->resolved_at ? $item->resolved_at->toIso8601String() : null,
                'fixDescription'       => $item->resolution_note,
                'proofImageUrl'        => $item->resolution_image_url,
                'transfer_history'     => $item->transfer_history ?? [],
                'created_at'           => $item->created_at ? $item->created_at->copy()->setTimezone('Asia/Jakarta')->format('d/m/Y H:i') . ' WIB' : null,
                'created_at_raw'       => $item->created_at ? $item->created_at->toIso8601String() : null,
                'created_at_human'     => $item->created_at ? $item->created_at->locale(app()->getLocale())->diffForHumans() : '',
                'map_resort'           => $item->map_resort,
                'map_x'                => $item->map_x !== null ? (float) $item->map_x : null,
                'map_y'                => $item->map_y !== null ? (float) $item->map_y : null,
                'map_label'            => $item->map_label,
            ];
        });

        return response()->json([
            'success' => true,
            'data'    => $issues,
        ]);
    }

    /**
     * API: Store issue from WhatsApp Bot V2
     */
    public function apiStore(Request $request)
    {
        $validated = $request->validate([
            'client_uuid'             => 'nullable|string|max:64',
            'title'                   => 'required|string|max:255',
            'description'             => 'nullable|string|max:5000',
            'location'                => 'required|string|max:255',
            'department'              => 'required|string|max:100',
            'reporter'                => 'required|string|max:255',
            'reporter_dept'           => 'nullable|string|max:100',
            'reporter_phone'          => 'nullable|string|max:30',
            'source'                  => 'nullable|string|max:50',
            'image'                   => 'nullable|image|mimes:jpg,jpeg,png,gif,webp,heic,heif|max:10240',
            'map_resort'              => 'nullable|string|in:TPI,TBR',
            'map_x'                   => 'nullable|numeric|between:0,100',
            'map_y'                   => 'nullable|numeric|between:0,100',
            'map_label'               => 'nullable|string|max:100',
        ]);

        $clientUuid = $request->input('client_uuid');
        if (!empty($clientUuid)) {
            $existing = LeanIssue::withTrashed()->where('client_uuid', $clientUuid)->first();
            if ($existing) {
                Log::info("Idempotent apiStore: LeanIssue #{$existing->id} already exists for client_uuid {$clientUuid}");
                return $this->deduplicatedApiStoreResponse($existing);
            }
        }

        $imageUrl = null;
        if ($request->hasFile('image')) {
            $imageUrl = $this->storeSafeUploadImage($request->file('image'), 'lean', 'image');
        }

        $targetDept = self::normalizeDepartment($validated['department']) ?: trim($validated['department']);
        $reporterDept = trim((string) ($validated['reporter_dept'] ?? $request->input('reporter_dept', 'Umum'))) ?: 'Umum';
        $resolvedReporterPhone = $this->resolveReporterPhoneFallback(
            $validated['reporter_phone'] ?? null,
            $validated['reporter'],
            $reporterDept
        );

        try {
            $issue = LeanIssue::create([
                'client_uuid'             => !empty($clientUuid) ? $clientUuid : null,
                'location'                => $validated['location'],
                'title'                   => $validated['title'],
                'description'             => $validated['description'] ?? null,
                'target_departments'      => [$targetDept],
                'reporter_name'           => $validated['reporter'],
                'reporter_dept'           => $reporterDept,
                'reporter_phone'          => $resolvedReporterPhone,
                'image_url'               => $imageUrl,
                'status'                  => 'open',
                'map_resort'              => $request->input('map_resort'),
                'map_x'                   => $request->filled('map_x') ? (float) $request->input('map_x') : null,
                'map_y'                   => $request->filled('map_y') ? (float) $request->input('map_y') : null,
                'map_label'               => $request->input('map_label'),
                'last_progress_at'        => Carbon::now(config('app.timezone')),
                'estimated_completion_at' => null,
                'department_accs'         => [
                    $targetDept => [
                        'is_acc' => true,
                        'acc_by' => $validated['reporter'],
                        'acc_at' => Carbon::now('Asia/Jakarta')->toIso8601String(),
                    ]
                ],
            ]);
        } catch (UniqueConstraintViolationException $e) {
            $this->deleteLocalUpload($imageUrl);
            if (!empty($clientUuid)) {
                $existing = LeanIssue::withTrashed()->where('client_uuid', $clientUuid)->first();
                if ($existing) {
                    Log::info("Concurrent idempotent apiStore: LeanIssue #{$existing->id} resolved via unique constraint for client_uuid {$clientUuid}");
                    return $this->deduplicatedApiStoreResponse($existing);
                }
            }
            throw $e;
        } catch (\Throwable $e) {
            $this->deleteLocalUpload($imageUrl);
            throw $e;
        }

        $source = $validated['source'] ?? '';
        $apiCreatedLogId = null;
        if ($source !== 'whatsapp_bot') {
            $apiCreatedLogId = $issue->addProgressLog(
                'created',
                $validated['reporter'],
                $validated['reporter_dept'] ?? 'Umum',
                'Laporan dicatat ke sistem.',
                ['created_on_report' => true]
            );
            $issue->save();
        }

        dispatch(function () use ($issue, $targetDept, $source, $apiCreatedLogId) {
            // Skip DM confirmation when submitted directly from WhatsApp Bot V2 (bot replies immediately in DM chat)
            if ($source !== 'whatsapp_bot') {
                try {
                    $this->notifyReporterCreated($issue, 'WhatsApp Bot', $targetDept, null, $apiCreatedLogId);
                } catch (\Throwable $e) {
                    Log::error('Background notifyReporterCreated error on apiStore: ' . $e->getMessage());
                }
            }

            // Failsafe Google Sheets sync for WhatsApp Bot V2
            try {
                app(GoogleSheetsSyncService::class)->syncIssue($issue);
                app(\App\Services\LeanSheetDirectService::class)->syncSingleIssue($issue);
            } catch (\Throwable $e) {
                Log::error('Sheets sync error on apiStore: ' . $e->getMessage());
            }
        })->afterResponse();

        $code = self::formatIssueCode($issue);

        return response()->json([
            'success' => true,
            'message' => __('telunas.lean_api_store_success'),
            'data'    => [
                'id'               => $code,
                'raw_id'           => $issue->id,
                'title'            => $issue->title,
                'location'         => $issue->location,
                'department'       => $targetDept,
                'reporter'         => $issue->reporter_name,
                'reporter_phone'   => $issue->reporter_phone,
                'status'           => 'open',
                'last_progress_at' => $issue->last_progress_at ? $issue->last_progress_at->toIso8601String() : null,
                'imageUrl'         => $imageUrl,
            ],
        ]);
    }

    /**
     * Authorize WhatsApp bot actions when group/sender context is supplied and resolve User if matched.
     *
     * @param  array<int, string>  $extraPhoneKeys
     * @return array{error: ?\Illuminate\Http\JsonResponse, actor_user: ?User, source_dept: ?string}
     */
    protected function authorizeBotDepartmentAction(Request $request, LeanIssue $issue, array $extraPhoneKeys = []): array
    {
        $targets = array_values(array_filter(array_map(
            fn ($d) => self::normalizeDepartment((string) $d) ?: trim((string) $d),
            is_array($issue->target_departments) ? $issue->target_departments : []
        )));

        $matchesTargets = function (string $dept) use ($targets): bool {
            if (empty($targets)) {
                return true;
            }
            $norm = self::normalizeDepartment($dept) ?: trim($dept);
            foreach ($targets as $t) {
                if (strcasecmp($norm, $t) === 0) {
                    return true;
                }
            }
            return false;
        };

        $rawSourceDept = trim((string) ($request->input('source_department') ?: $request->input('actor_dept', '')));
        $normSource = null;
        if ($rawSourceDept !== '') {
            $globalLabels = ['general', 'umum', 'admin', 'owner', 'utama'];
            $normSource = self::normalizeDepartment($rawSourceDept) ?: $rawSourceDept;
            if (!in_array(strtolower($normSource), $globalLabels, true) && !in_array(strtolower($rawSourceDept), $globalLabels, true)) {
                if (!$matchesTargets($normSource)) {
                    $targetsDisplay = !empty($targets) ? implode(', ', $targets) : 'Umum';
                    return [
                        'error' => response()->json([
                            'success' => false,
                            'message' => "Tiket ini ditangani oleh departemen {$targetsDisplay}, bukan {$normSource}.",
                        ], 403),
                        'actor_user'  => null,
                        'source_dept' => $normSource,
                    ];
                }
            }
        }

        $matchedUser = null;
        $phoneKeys = array_merge(['sender_phone'], $extraPhoneKeys);
        $rawPhone = '';
        foreach ($phoneKeys as $k) {
            $val = trim((string) $request->input($k, ''));
            if ($val !== '') {
                $rawPhone = $val;
                break;
            }
        }

        if ($rawPhone !== '') {
            $digits = preg_replace('/\D+/', '', $rawPhone);
            if ($digits !== '') {
                $localDigits = str_starts_with($digits, '62') ? '0' . substr($digits, 2) : (str_starts_with($digits, '0') ? $digits : '0' . $digits);
                $intlDigits = str_starts_with($digits, '0') ? '62' . substr($digits, 1) : (str_starts_with($digits, '62') ? $digits : '62' . $digits);
                $candidates = array_values(array_unique([$digits, $localDigits, $intlDigits, '+' . $intlDigits]));

                $matchedUser = User::where('is_active', true)
                    ->where('approval_status', 'approved')
                    ->whereIn('whatsapp_number', $candidates)
                    ->first();

                if ($matchedUser && !$matchedUser->isAdmin()) {
                    $userDept = self::normalizeDepartment((string) $matchedUser->department) ?: trim((string) $matchedUser->department);
                    if ($userDept === '' || !$matchesTargets($userDept)) {
                        $targetsDisplay = !empty($targets) ? implode(', ', $targets) : 'Umum';
                        $actorLabel = $matchedUser->staff_name ?: $matchedUser->name;
                        return [
                            'error' => response()->json([
                                'success' => false,
                                'message' => "Akun WhatsApp {$actorLabel} (" . ($userDept ?: 'Non-Dept') . ") tidak memiliki akses ke tiket departemen {$targetsDisplay}.",
                            ], 403),
                            'actor_user'  => $matchedUser,
                            'source_dept' => $normSource,
                        ];
                    }
                }
            }
        }

        return [
            'error'       => null,
            'actor_user'  => $matchedUser,
            'source_dept' => $normSource,
        ];
    }

    /**
     * API: Claim issue from WhatsApp Bot V2
     */
    public function apiClaim(Request $request, $idOrCode)
    {
        $issue = self::findIssueByIdOrCode($idOrCode);
        if (!$issue) {
            return response()->json(['success' => false, 'message' => __('telunas.lean_issue_not_found')], 404);
        }

        if ($issue->status === 'resolved') {
            return response()->json(['success' => false, 'message' => __('telunas.lean_claim_resolved_err')], 422);
        }

        $botAuth = $this->authorizeBotDepartmentAction($request, $issue);
        if ($botAuth['error']) {
            return $botAuth['error'];
        }

        $validated = $request->validate([
            'taker'      => 'nullable|string|max:255',
            'department' => 'nullable|string|max:100',
        ]);

        $matchedUser = $botAuth['actor_user'];
        $rawTaker = trim((string) ($validated['taker'] ?? ''));
        $taker = $rawTaker !== ''
            ? $rawTaker
            : ($matchedUser ? ($matchedUser->staff_name ?: $matchedUser->name) : 'Staf WhatsApp');
        $wasPending = false;
        $dept = '';
        $apiClaimLogId = null;

        $errorResp = null;
        $issue = DB::transaction(function () use ($issue, $validated, $taker, $matchedUser, &$wasPending, &$dept, &$errorResp, &$apiClaimLogId) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'resolved') {
                $errorResp = response()->json(['success' => false, 'message' => __('telunas.lean_claim_resolved_err')], 422);
                return $locked;
            }

            $rawDept = $validated['department'] ?? (is_array($locked->target_departments) ? ($locked->target_departments[0] ?? '') : '');
            $dept = self::normalizeDepartment((string) $rawDept) ?: trim((string) $rawDept);
            $wasPending = $locked->status === 'pending';

            // Automatically set ACC / readiness response for this department
            $accs = $locked->department_accs ?? [];
            $found = false;
            foreach ($accs as $d => $val) {
                if (strcasecmp(self::normalizeDepartment((string) $d), $dept) === 0 || empty($dept)) {
                    $accs[$d] = [
                        'is_acc' => true,
                        'acc_by' => $taker,
                        'acc_at' => Carbon::now('Asia/Jakarta')->toIso8601String(),
                    ];
                    $found = true;
                }
            }
            if (!$found && !empty($dept)) {
                $accs[$dept] = [
                    'is_acc' => true,
                    'acc_by' => $taker,
                    'acc_at' => Carbon::now('Asia/Jakarta')->toIso8601String(),
                ];
            }

            $workersList = LeanIssue::normalizeWorkerList($taker) ?: [$taker];
            if (empty($locked->initial_workers)) {
                $locked->initial_workers = $workersList;
            }
            $locked->active_workers = $workersList;
            $locked->progress_workers = LeanIssue::mergeUniqueNames($locked->progress_workers, $workersList);
            $locked->contributors = LeanIssue::mergeUniqueNames($locked->contributors, $workersList);

            $locked->closeActivePendingWindow($taker, 'api_resume');
            $locked->status = 'in_progress';
            $locked->claimed_by_name = $taker;
            $locked->claimed_by_dept = $dept;
            $locked->claimed_at = $locked->claimed_at ?: Carbon::now(config('app.timezone'));
            $locked->pending_reason = null;
            $locked->pending_since = null;
            if (is_string($locked->resolution_note) && str_starts_with($locked->resolution_note, 'Pending:')) {
                $locked->resolution_note = null;
            }
            $locked->estimated_completion_at = null;
            $locked->resetProgressTimer();
            $locked->department_accs = $accs;
            $logType = $wasPending ? 'progress' : 'claim';
            $logMsg = $wasPending ? 'Melanjutkan kembali ke tahap Progress via WhatsApp.' : 'Mulai dikerjakan via WhatsApp.';
            $apiClaimMeta = ['workers' => $workersList];
            if ($matchedUser) {
                $apiClaimMeta['actor_user_id'] = $matchedUser->id;
            }
            $apiClaimLogId = $locked->addProgressLog($logType, $taker, $dept, $logMsg, $apiClaimMeta);
            $locked->save();

            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        // Notify reporting staff DM centrally (bot replies directly in originating group)
        $targetDeptDisplay = !empty($issue->target_departments) ? $issue->target_departments[0] : ($dept ?: 'Resort');
        $this->notifyReporterClaimed($issue, $taker, $targetDeptDisplay, $wasPending, '', $apiClaimLogId);
        $issue->refresh();

        try {
            app(GoogleSheetsSyncService::class)->syncIssue($issue);
            app(\App\Services\LeanSheetDirectService::class)->syncSingleIssue($issue);
        } catch (\Throwable $e) {
            Log::error('Sheets sync error on apiClaim: ' . $e->getMessage());
        }

        return response()->json([
            'success' => true,
            'message' => __('telunas.lean_api_claim_success', ['taker' => $taker]),
            'data'    => [
                'id'               => self::formatIssueCode($issue),
                'status'           => 'in_progress',
                'taker'            => $taker,
                'last_progress_at' => $issue->last_progress_at ? $issue->last_progress_at->toIso8601String() : null,
            ]
        ]);
    }

    /**
     * API: Resolve issue from WhatsApp Bot V2
     */
    public function apiResolve(Request $request, $idOrCode)
    {
        $issue = self::findIssueByIdOrCode($idOrCode);
        if (!$issue) {
            return response()->json(['success' => false, 'message' => __('telunas.lean_issue_not_found')], 404);
        }

        if ($issue->status === 'resolved') {
            return response()->json(['success' => false, 'message' => __('telunas.lean_resolve_already_err')], 422);
        }

        $botAuth = $this->authorizeBotDepartmentAction($request, $issue);
        if ($botAuth['error']) {
            return $botAuth['error'];
        }

        $validated = $request->validate([
            'solver'         => 'nullable|string|max:255',
            'fixDescription' => 'nullable|string|max:2000',
        ]);

        $matchedUser = $botAuth['actor_user'];
        $rawSolver = trim((string) ($validated['solver'] ?? ''));
        $solver = $rawSolver !== ''
            ? $rawSolver
            : ($matchedUser ? ($matchedUser->staff_name ?: $matchedUser->name) : 'Staf WhatsApp');
        $fixDesc = trim((string) ($validated['fixDescription'] ?? 'Diselesaikan via WhatsApp Bot V2')) ?: 'Diselesaikan via WhatsApp Bot V2';
        $targetDept = 'Resort';
        $errorResp = null;
        $apiResolveLogId = null;

        $issue = DB::transaction(function () use ($issue, $solver, $fixDesc, $matchedUser, &$targetDept, &$errorResp, &$apiResolveLogId) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'resolved') {
                $errorResp = response()->json(['success' => false, 'message' => __('telunas.lean_resolve_already_err')], 422);
                return $locked;
            }

            $targetDept = !empty($locked->target_departments) ? $locked->target_departments[0] : 'Resort';
            $finalWorkers = LeanIssue::normalizeWorkerList($solver) ?: [$solver];

            $locked->closeActivePendingWindow($solver, 'api_resolve');
            $locked->status = 'resolved';
            $locked->resolved_by_name = $solver;
            $locked->resolved_by_dept = $targetDept;
            $locked->resolved_at = Carbon::now(config('app.timezone'));
            $locked->resolution_note = $fixDesc;
            $locked->pending_reason = null;
            $locked->pending_since = null;
            $locked->active_workers = [];
            $locked->contributors = LeanIssue::mergeUniqueNames($locked->contributors, $finalWorkers);
            $apiResolveMeta = ['workers' => $finalWorkers];
            if ($matchedUser) {
                $apiResolveMeta['actor_user_id'] = $matchedUser->id;
            }
            $apiResolveLogId = $locked->addProgressLog('resolved', $solver, $targetDept, $fixDesc, $apiResolveMeta);
            $locked->save();

            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        // Dispatch automated WhatsApp completion notification to the reporting staff
        $this->notifyReporterResolved($issue, $solver, $targetDept, $fixDesc, $apiResolveLogId);
        $issue->refresh();

        try {
            app(GoogleSheetsSyncService::class)->syncIssue($issue);
            app(\App\Services\LeanSheetDirectService::class)->syncSingleIssue($issue);
        } catch (\Throwable $e) {
            Log::error('Sheets sync error on apiResolve: ' . $e->getMessage());
        }

        return response()->json([
            'success' => true,
            'message' => __('telunas.lean_api_resolve_success', ['solver' => $solver]),
            'data'    => [
                'id'     => self::formatIssueCode($issue),
                'status' => 'resolved',
                'solver' => $solver,
            ]
        ]);
    }

    /**
     * API: Transfer issue to another department from WhatsApp Bot V2
     */
    public function apiTransfer(Request $request, $idOrCode)
    {
        $issue = self::findIssueByIdOrCode($idOrCode);
        if (!$issue) {
            return response()->json(['success' => false, 'message' => __('telunas.lean_issue_not_found')], 404);
        }

        if ($issue->status === 'resolved') {
            return response()->json(['success' => false, 'message' => __('telunas.lean_transfer_resolved_err')], 422);
        }

        $botAuth = $this->authorizeBotDepartmentAction($request, $issue, ['transferred_by_phone']);
        if ($botAuth['error']) {
            return $botAuth['error'];
        }

        $request->validate([
            'to_department'  => 'required|string|max:100',
            'reason'         => 'required|string|max:1000',
            'transferred_by' => 'required|string|max:255',
        ]);

        $matchedUser = $botAuth['actor_user'];
        $newDept = self::normalizeDepartment($request->input('to_department')) ?: trim((string) $request->input('to_department'));
        $reason = trim($request->input('reason'));
        $transferredBy = trim($request->input('transferred_by'));
        $transferredByPhone = trim($request->input('transferred_by_phone', ''));
        $oldDept = 'General';
        $errorResp = null;
        $apiTransferLogId = '';

        $issue = DB::transaction(function () use ($issue, $newDept, $reason, $transferredBy, $transferredByPhone, $matchedUser, &$oldDept, &$errorResp, &$apiTransferLogId) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'resolved') {
                $errorResp = response()->json(['success' => false, 'message' => __('telunas.lean_transfer_resolved_err')], 422);
                return $locked;
            }

            if (!empty($locked->pending_transfer)) {
                $errorResp = response()->json(['success' => false, 'message' => 'Tiket ini sudah memiliki pengajuan pengalihan yang sedang menunggu ACC departemen tujuan.'], 422);
                return $locked;
            }

            $oldDepts = is_array($locked->target_departments) ? $locked->target_departments : [];
            $oldDept = $oldDepts[0] ?? 'General';

            if (count($oldDepts) === 1 && strcasecmp(self::normalizeDepartment((string) $oldDept), $newDept) === 0) {
                $errorResp = response()->json([
                    'success' => false,
                    'message' => __('telunas.lean_transfer_same_dept_msg', ['dept' => $newDept]),
                ], 422);
                return $locked;
            }

            $actorDept = $matchedUser ? (self::normalizeDepartment((string) $matchedUser->department) ?: $oldDept) : $oldDept;
            $result = $this->recordPendingTransferRequest(
                $locked,
                $newDept,
                $reason,
                $transferredBy,
                $actorDept,
                $transferredByPhone,
                $matchedUser?->id
            );
            $apiTransferLogId = $result['log_id'];

            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        // Dispatch centralized reporter DM notification (bot handles group replies directly)
        $this->notifyReporterTransferRequested($issue, $oldDept, $newDept, $transferredBy, $reason, $apiTransferLogId);
        $issue->refresh();

        $this->syncIssueToSheets($issue, 'apiTransfer_pending_acc');

        $code = self::formatIssueCode($issue);

        return response()->json([
            'success' => true,
            'message' => "Pengajuan pengalihan ke {$newDept} dikirim (Menunggu ACC departemen {$newDept}).",
            'data'    => [
                'id'               => $code,
                'title'            => $issue->title,
                'location'         => $issue->location,
                'description'      => $issue->description,
                'from_department'  => $oldDept,
                'to_department'    => $newDept,
                'transferred_by'   => $transferredBy,
                'reporter_phone'   => $issue->reporter_phone,
                'reason'           => $reason,
                'status'           => $issue->status,
                'pending_acc'      => true,
                'pending_transfer' => $issue->pending_transfer,
                'transfer_history' => $issue->transfer_history,
            ]
        ]);
    }

    /**
     * API: Mark issue as pending
     */
    public function apiPending(Request $request, $idOrCode)
    {
        $issue = self::findIssueByIdOrCode($idOrCode);
        if (!$issue) {
            return response()->json(['success' => false, 'message' => __('telunas.lean_issue_not_found')], 404);
        }

        if ($issue->status === 'resolved') {
            return response()->json(['success' => false, 'message' => __('telunas.lean_pending_resolved_err')], 422);
        }

        $botAuth = $this->authorizeBotDepartmentAction($request, $issue);
        if ($botAuth['error']) {
            return $botAuth['error'];
        }

        $validated = $request->validate([
            'reason'     => 'nullable|string|max:1000',
            'actor'      => 'nullable|string|max:255',
            'pending_by' => 'nullable|string|max:255',
        ]);

        $matchedUser = $botAuth['actor_user'];
        $reason = trim((string) ($validated['reason'] ?? 'Tertunda')) ?: 'Tertunda';
        $rawActor = trim((string) ($validated['actor'] ?? ($validated['pending_by'] ?? '')));
        $actor = $rawActor !== ''
            ? $rawActor
            : ($matchedUser ? ($matchedUser->staff_name ?: $matchedUser->name) : 'Staf WhatsApp');
        $dept = 'Umum';
        $wasPending = false;
        $errorResp = null;
        $apiPendingLogId = null;

        $issue = DB::transaction(function () use ($issue, $reason, $actor, $matchedUser, &$dept, &$wasPending, &$errorResp, &$apiPendingLogId) {
            $locked = LeanIssue::whereKey($issue->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === 'resolved') {
                $errorResp = response()->json(['success' => false, 'message' => __('telunas.lean_pending_resolved_err')], 422);
                return $locked;
            }

            $dept = !empty($locked->target_departments) ? $locked->target_departments[0] : 'Umum';
            $wasPending = $locked->status === 'pending';
            if ($wasPending) {
                $locked->closeActivePendingWindow($actor, 'api_pending_update');
                $locked->pending_since = Carbon::now(config('app.timezone'));
            }

            // Marking Pending pauses the automatic 1h/3h progress reminder timer
            $locked->status = 'pending';
            $locked->pending_reason = $reason;
            $locked->pending_since = $locked->pending_since ?: Carbon::now(config('app.timezone'));
            $locked->pending_reminded_at = null;
            $locked->resolution_note = "Pending: {$reason}";
            $locked->estimated_completion_at = null;
            $apiPendingMeta = ['pending_reason' => $reason];
            if ($matchedUser) {
                $apiPendingMeta['actor_user_id'] = $matchedUser->id;
            }
            $apiPendingLogId = $locked->addProgressLog('pending', $actor, $dept, "Ditunda (Pending): {$reason}", $apiPendingMeta);
            $locked->save();

            return $locked;
        });

        if ($errorResp) {
            return $errorResp;
        }

        // Dispatch centralized reporter DM notification (bot handles group replies directly)
        $this->notifyReporterPending($issue, $actor, $dept, $reason, $wasPending, $apiPendingLogId);
        $issue->refresh();

        try {
            app(GoogleSheetsSyncService::class)->syncIssue($issue);
            app(\App\Services\LeanSheetDirectService::class)->syncSingleIssue($issue);
        } catch (\Throwable $e) {
            Log::error('Sheets sync error on apiPending: ' . $e->getMessage());
        }

        return response()->json([
            'success' => true,
            'message' => __('telunas.lean_api_pending_success'),
            'data'    => [
                'id'     => self::formatIssueCode($issue),
                'status' => 'pending',
                'reason' => $reason,
            ]
        ]);
    }

    /**
     * Build optional map link line for WhatsApp message if the issue has map coordinates.
     */
    protected static function formatIssueMapUrl(LeanIssue $issue): string
    {
        if ($issue->map_x !== null && $issue->map_y !== null) {
            return TicketNotificationService::getTailscaleAppUrl("/lapangan/peta?focus_map={$issue->id}");
        }
        return '';
    }

    protected static function formatIssueMapLink(LeanIssue $issue, string $label = 'Lihat di Peta'): string
    {
        if ($issue->map_x !== null && $issue->map_y !== null) {
            $url = TicketNotificationService::getTailscaleAppUrl("/lapangan/peta?focus_map={$issue->id}");
            return "\n🗺️ *{$label}:* {$url}";
        }
        return '';
    }

    /**
     * Send reporter WhatsApp notification or persist into the FIFO pending outbox, synchronizing timeline log status.
     */
    protected function sendOrQueueReporterNotification(
        LeanIssue $issue,
        ?string $progressLogId,
        string $eventType,
        string $message
    ): bool {
        if (self::isSelfDepartmentReport($issue)) {
            return false;
        }

        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        try {
            $result = app(ReporterWhatsAppOutboxService::class)->dispatchOrQueue(
                $issue,
                $progressLogId,
                $eventType,
                $reporterPhone,
                $message,
                Carbon::now('Asia/Jakarta')
            );

            return (bool) ($result['sent'] ?? false);
        } catch (\Throwable $t) {
            Log::warning("Failed to dispatch/queue WhatsApp {$eventType} notice: " . $t->getMessage());
            return false;
        }
    }

    /**
     * API: Flush pending reporter WhatsApp notifications when bot reconnects.
     */
    public function apiFlushPendingNotifications(Request $request, ReporterWhatsAppOutboxService $outbox)
    {
        $limit = max(1, min((int) $request->input('limit', 50), 200));
        $result = $outbox->flushPending($limit);

        return response()->json([
            'success' => true,
            'data'    => $result,
        ]);
    }

    /**
     * Manually retry a single pending or failed reporter WhatsApp notification.
     */
    public function retryReporterNotification(
        Request $request,
        LeanIssue $issue,
        PendingWhatsappNotification $notification,
        ReporterWhatsAppOutboxService $outbox
    ) {
        $this->authorizeDepartmentAction($issue);

        if ((int) $notification->lean_issue_id !== (int) $issue->id) {
            abort(404, 'Notifikasi WhatsApp tidak ditemukan untuk isu ini.');
        }

        $result = $outbox->retrySingle($issue, $notification);
        $issue->refresh();

        $isEn = app()->getLocale() === 'en';
        if ($result['sent']) {
            $msg = !empty($result['already_sent'])
                ? ($isEn ? 'Reporter WhatsApp notification was already sent.' : 'Notifikasi WhatsApp pelapor sudah terkirim sebelumnya.')
                : ($isEn ? 'Reporter WhatsApp notification has been resent.' : 'Notifikasi WhatsApp pelapor berhasil dikirim ulang.');
            return $this->actionSuccessResponse($request, $issue, $msg);
        }

        $friendlyErr = TicketNotificationService::humanizeDeliveryError($result['error'] ?? null, null, $isEn);
        $msg = $isEn
            ? "Resend failed: {$friendlyErr}. Message stays in queue and will send automatically once the bot is online."
            : "Gagal mengirim ulang: {$friendlyErr}. Pesan tetap di antrean dan akan terkirim otomatis saat bot aktif.";

        if (!$request->header('X-Inertia') && ($request->wantsJson() || $request->ajax())) {
            return response()->json([
                'success' => false,
                'message' => $msg,
                'issue'   => $issue->fresh(),
            ], 200);
        }

        return redirect()->back()->with('warning', $msg);
    }

    /**
     * Dispatch WhatsApp notification to the reporting staff upon issue registration.
     */
    protected function notifyReporterCreated(LeanIssue $issue, string $receiverName, string $receiverDept, ?string $assignedWorkers = null, ?string $progressLogId = null): bool
    {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $targetDeptDisplay = !empty($issue->target_departments)
            ? self::formatDepartmentList($issue->target_departments)
            : self::formatDepartmentDisplay($receiverDept);
        $statusText = $issue->status === 'in_progress'
            ? "⚡ *Sedang Langsung Dikerjakan*"
            : "🕒 *Open (Menunggu Penanganan)*";

        $workerLine = !empty($assignedWorkers)
            ? "🔧 *Ditugaskan Kepada:* {$assignedWorkers}\n"
            : "";
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);

        $message = WhatsAppTemplateService::render('reporter_created', [
            'reporter_name'     => (string) $issue->reporter_name,
            'title'             => (string) $issue->title,
            'location'          => (string) $issue->location,
            'issue_code'        => $issueCode,
            'target_department' => $targetDeptDisplay,
            'assigned_workers'  => (string) ($assignedWorkers ?? ''),
            'status_text'       => $statusText,
            'link'              => $tailscaleLink,
            'map_link'          => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'created', $message);
    }

    /**
     * Dispatch WhatsApp notification to the reporting staff upon issue resolution.
     */
    protected function notifyReporterResolved(LeanIssue $issue, ?string $solverName, ?string $solverDept, ?string $note = null, ?string $progressLogId = null): bool
    {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $solverDisplay = $solverName ?: 'Tim Departemen';
        $deptDisplay = self::formatDepartmentDisplay($solverDept ?: 'Resort');

        $message = WhatsAppTemplateService::render('reporter_resolved', [
            'reporter_name' => (string) $issue->reporter_name,
            'title'         => (string) $issue->title,
            'location'      => (string) $issue->location,
            'issue_code'    => $issueCode,
            'solver_name'   => $solverDisplay,
            'department'    => $deptDisplay,
            'note'          => trim((string) ($note ?? '')),
            'link'          => $tailscaleLink,
            'map_link'      => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'resolved', $message);
    }

    /**
     * Dispatch WhatsApp notification when an issue is claimed / started (or resumed to Progress from pending).
     */
    protected function notifyReporterClaimed(LeanIssue $issue, string $workersStr, string $dept, bool $wasPending = false, string $note = '', ?string $progressLogId = null): bool
    {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $deptDisplay = self::formatDepartmentDisplay($dept);

        $message = WhatsAppTemplateService::render($wasPending ? 'reporter_resumed' : 'reporter_claimed', [
            'reporter_name' => (string) $issue->reporter_name,
            'title'         => (string) $issue->title,
            'location'      => (string) $issue->location,
            'issue_code'    => $issueCode,
            'department'    => $deptDisplay,
            'workers'       => $workersStr,
            'note'          => trim($note),
            'link'          => $tailscaleLink,
            'map_link'      => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, $wasPending ? 'progress' : 'claim', $message);
    }

    /**
     * Dispatch WhatsApp progress comment / team update to the reporting staff.
     */
    protected function notifyReporterProgress(
        LeanIssue $issue,
        string $actorName,
        string $dept,
        string $comment,
        array $activeWorkers,
        array $addedWorkers = [],
        array $removedWorkers = [],
        ?string $progressLogId = null
    ): bool {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $workersText = !empty($activeWorkers) ? implode(', ', $activeWorkers) : '-';
        $changeParts = [];
        if (!empty($addedWorkers)) {
            $changeParts[] = '+Ditambah: ' . implode(', ', $addedWorkers);
        }
        if (!empty($removedWorkers)) {
            $changeParts[] = '-Dikurangi: ' . implode(', ', $removedWorkers);
        }
        $teamChanges = !empty($changeParts) ? implode(' | ', $changeParts) : '';
        $deptDisplay = self::formatDepartmentDisplay($dept);

        $message = WhatsAppTemplateService::render('reporter_progress', [
            'reporter_name' => (string) $issue->reporter_name,
            'title'         => (string) $issue->title,
            'location'      => (string) $issue->location,
            'issue_code'    => $issueCode,
            'department'    => $deptDisplay,
            'workers'       => $workersText,
            'comment'       => trim($comment),
            'team_changes'  => $teamChanges,
            'actor_name'    => $actorName,
            'link'          => $tailscaleLink,
            'map_link'      => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'progress', $message);
    }

    /**
     * Dispatch WhatsApp notification when an issue is marked Pending.
     */
    protected function notifyReporterPending(LeanIssue $issue, string $actorName, string $dept, string $reason, bool $isUpdatePending = false, ?string $progressLogId = null): bool
    {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $deptDisplay = self::formatDepartmentDisplay($dept);

        $message = WhatsAppTemplateService::render($isUpdatePending ? 'reporter_pending_updated' : 'reporter_pending', [
            'reporter_name' => (string) $issue->reporter_name,
            'title'         => (string) $issue->title,
            'location'      => (string) $issue->location,
            'issue_code'    => $issueCode,
            'department'    => $deptDisplay,
            'reason'        => $reason,
            'actor_name'    => $actorName,
            'link'          => $tailscaleLink,
            'map_link'      => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'pending', $message);
    }

    /**
     * Dispatch WhatsApp notification to reporter when a transfer request is awaiting ACC.
     */
    protected function notifyReporterTransferRequested(
        LeanIssue $issue,
        string $fromDept,
        string $toDept,
        string $actorName,
        string $reason,
        ?string $progressLogId = null
    ): bool {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $fromDeptDisplay = self::formatDepartmentDisplay($fromDept);
        $toDeptDisplay = self::formatDepartmentDisplay($toDept);

        $message = WhatsAppTemplateService::render('reporter_transfer_requested', [
            'reporter_name'   => (string) $issue->reporter_name,
            'title'           => (string) $issue->title,
            'location'        => (string) $issue->location,
            'issue_code'      => $issueCode,
            'from_department' => $fromDeptDisplay,
            'to_department'   => $toDeptDisplay,
            'reason'          => $reason,
            'actor_name'      => $actorName,
            'link'            => $tailscaleLink,
            'map_link'        => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'transfer', $message);
    }

    /**
     * Dispatch WhatsApp notification when an issue transfer is officially accepted (ACC).
     */
    protected function notifyReporterTransferred(
        LeanIssue $issue,
        string $fromDept,
        string $toDept,
        string $actorName,
        string $reason,
        ?string $decidedBy = null,
        ?string $progressLogId = null
    ): bool {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $fromDeptDisplay = self::formatDepartmentDisplay($fromDept);
        $toDeptDisplay = self::formatDepartmentDisplay($toDept);

        $message = WhatsAppTemplateService::render('reporter_transferred', [
            'reporter_name'   => (string) $issue->reporter_name,
            'title'           => (string) $issue->title,
            'location'        => (string) $issue->location,
            'issue_code'      => $issueCode,
            'from_department' => $fromDeptDisplay,
            'to_department'   => $toDeptDisplay,
            'reason'          => $reason,
            'actor_name'      => $actorName,
            'decided_by'      => (string) ($decidedBy ?? ''),
            'link'            => $tailscaleLink,
            'map_link'        => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'transfer', $message);
    }

    /**
     * Dispatch WhatsApp notification to reporter when a destination department rejects a transfer.
     */
    protected function notifyReporterTransferRejected(
        LeanIssue $issue,
        string $fromDept,
        string $toDept,
        string $decidedBy,
        string $rejectionReason,
        ?string $progressLogId = null
    ): bool {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $fromDeptDisplay = self::formatDepartmentDisplay($fromDept);
        $toDeptDisplay = self::formatDepartmentDisplay($toDept);

        $message = WhatsAppTemplateService::render('reporter_transfer_rejected', [
            'reporter_name'    => (string) $issue->reporter_name,
            'title'            => (string) $issue->title,
            'location'         => (string) $issue->location,
            'issue_code'       => $issueCode,
            'from_department'  => $fromDeptDisplay,
            'to_department'    => $toDeptDisplay,
            'decided_by'       => $decidedBy,
            'rejection_reason' => $rejectionReason,
            'link'             => $tailscaleLink,
            'map_link'         => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'transfer', $message);
    }

    // ─── Group Notifications (Triggered ONLY on Dashboard /lapangan actions) ─

    protected function notifyGroupsCreated(LeanIssue $issue, string $receiverName, string $receiverDept, ?string $assignedWorkers = null): void
    {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $targetDepts = is_array($issue->target_departments) ? $issue->target_departments : [$receiverDept];
        $deptDisplay = self::formatDepartmentList($targetDepts, self::formatDepartmentDisplay($receiverDept));
        $reporterDeptDisplay = $issue->reporter_dept ? self::formatDepartmentDisplay($issue->reporter_dept) : '';
        $descText = trim((string) $issue->description) !== '' ? trim((string) $issue->description) : '-';
        $statusText = $issue->status === 'in_progress'
            ? "⚡ *Langsung Dikerjakan* oleh {$assignedWorkers}"
            : "🕒 *Open (Menunggu Penanganan)*";
        $recorderName = (trim($receiverName) !== '' && strcasecmp(trim($receiverName), trim((string) $issue->reporter_name)) !== 0)
            ? trim($receiverName)
            : '';

        $message = WhatsAppTemplateService::render('group_created', [
            'issue_code'        => $issueCode,
            'title'             => (string) $issue->title,
            'location'          => (string) $issue->location,
            'target_department' => $deptDisplay,
            'reporter_name'     => (string) $issue->reporter_name,
            'reporter_dept'     => $reporterDeptDisplay,
            'recorder_name'     => $recorderName,
            'status_text'       => $statusText,
            'description'       => $descText,
            'link'              => $tailscaleLink,
            'map_link'          => $mapUrl,
        ]);

        if ($message === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'         => $message,
                'imageUrl'        => $issue->image_url,
                'departments'     => $targetDepts,
                'location'        => $issue->location,
                'includeLocation' => true,
                'includeGeneral'  => true,
                'departmentOnly'  => false,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group creation notice: " . $t->getMessage());
        }
    }

    /**
     * Notify general/location group, reporter department group, and target department group
     * when the reporter edits an Open ticket (no reporter DM).
     */
    protected function notifyGroupsEdited(
        LeanIssue $issue,
        string $actorName,
        string $actorDept,
        int $editNumber,
        array $changes,
        bool $imageChanged = false
    ): void {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $targetDepts = is_array($issue->target_departments) ? $issue->target_departments : [];
        $deptDisplay = self::formatDepartmentList($targetDepts);
        $actorDeptDisplay = self::formatDepartmentDisplay($actorDept);
        $groupDepts = array_values(array_unique(array_filter(array_merge(
            $targetDepts,
            !empty($issue->reporter_dept) ? [$issue->reporter_dept] : [$actorDept]
        ))));

        $diffLines = [];
        foreach ($changes as $field => $diff) {
            $fromVal = mb_strimwidth(str_replace(["\r", "\n"], ' ', (string) ($diff['from'] ?? '-')), 0, 120, '...');
            $toVal = mb_strimwidth(str_replace(["\r", "\n"], ' ', (string) ($diff['to'] ?? '-')), 0, 120, '...');
            $diffLines[] = "  - *{$field}:* {$fromVal} ➔ *{$toVal}*";
        }
        $diffText = implode("\n", $diffLines);

        $message = WhatsAppTemplateService::render('group_edited', [
            'edit_number'       => (string) $editNumber,
            'max_edits'         => (string) LeanIssue::MAX_REPORTER_EDITS,
            'issue_code'        => $issueCode,
            'title'             => (string) $issue->title,
            'target_department' => $deptDisplay,
            'actor_name'        => $actorName,
            'actor_dept'        => $actorDeptDisplay,
            'changes_list'      => $diffText,
            'link'              => $tailscaleLink,
            'map_link'          => $mapUrl,
        ]);

        if ($message === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'         => $message,
                'imageUrl'        => $imageChanged ? $issue->image_url : null,
                'departments'     => $groupDepts,
                'location'        => $issue->location,
                'includeLocation' => true,
                'includeGeneral'  => true,
                'departmentOnly'  => false,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group edit notice: " . $t->getMessage());
        }
    }

    /**
     * Notify target department group and reporter department group when an Admin soft-deletes an issue.
     */
    protected function notifyGroupsDeleted(LeanIssue $issue, string $deletedBy, string $deletionReason, string $statusBefore): void
    {
        $issueCode = self::formatIssueCode($issue);
        $targetDepts = is_array($issue->target_departments) ? $issue->target_departments : [];
        $deptDisplay = self::formatDepartmentList($targetDepts);
        $reporterDeptDisplay = $issue->reporter_dept ? self::formatDepartmentDisplay($issue->reporter_dept) : '';
        $groupDepts = array_values(array_unique(array_filter(array_merge(
            $targetDepts,
            !empty($issue->reporter_dept) ? [$issue->reporter_dept] : []
        ))));
        $auditUrl = TicketNotificationService::getTailscaleAppUrl('/users');

        $message = WhatsAppTemplateService::render('group_deleted', [
            'issue_code'        => $issueCode,
            'title'             => (string) $issue->title,
            'location'          => (string) ($issue->location ?: '-'),
            'target_department' => $deptDisplay,
            'reporter_name'     => (string) $issue->reporter_name,
            'reporter_dept'     => $reporterDeptDisplay,
            'status_before'     => strtoupper($statusBefore),
            'deleted_by'        => $deletedBy,
            'deletion_reason'   => $deletionReason,
            'audit_url'         => $auditUrl,
        ]);

        if ($message === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'        => $message,
                'departments'    => $groupDepts,
                'departmentOnly' => true,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group delete notice: " . $t->getMessage());
        }
    }

    /**
     * Dispatch direct WhatsApp DM to reporter when Admin deletes a cross-department issue.
     */
    protected function notifyReporterDeleted(LeanIssue $issue, string $deletedBy, string $deletionReason, string $statusBefore, ?string $progressLogId = null): bool
    {
        $issueCode = self::formatIssueCode($issue);
        $targetDepts = is_array($issue->target_departments) ? $issue->target_departments : [];
        $deptDisplay = self::formatDepartmentList($targetDepts);

        $message = WhatsAppTemplateService::render('reporter_deleted', [
            'reporter_name'     => (string) $issue->reporter_name,
            'title'             => (string) $issue->title,
            'location'          => (string) ($issue->location ?: '-'),
            'issue_code'        => $issueCode,
            'target_department' => $deptDisplay,
            'status_before'     => strtoupper($statusBefore),
            'deleted_by'        => $deletedBy,
            'deletion_reason'   => $deletionReason,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'deleted', $message);
    }

    /**
     * Dispatch direct WhatsApp DM to reporter when a resolved ticket is reopened.
     */
    protected function notifyReporterReopened(
        LeanIssue $issue,
        string $actorName,
        string $actorDept,
        string $reason,
        int $reopenCount,
        ?string $progressLogId = null
    ): bool {
        $reporterPhone = $this->resolveIssueReporterPhone($issue);
        if (empty($reporterPhone)) {
            return false;
        }

        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $targetDepts = is_array($issue->target_departments) ? $issue->target_departments : [];
        $deptDisplay = self::formatDepartmentList($targetDepts);
        $actorDeptDisplay = self::formatDepartmentDisplay($actorDept);

        $message = WhatsAppTemplateService::render('reporter_reopened', [
            'reporter_name'     => (string) $issue->reporter_name,
            'title'             => (string) $issue->title,
            'location'          => (string) ($issue->location ?: '-'),
            'issue_code'        => $issueCode,
            'target_department' => $deptDisplay,
            'reopen_count'      => (string) $reopenCount,
            'actor_name'        => $actorName,
            'actor_dept'        => $actorDeptDisplay,
            'reason'            => $reason,
            'link'              => $tailscaleLink,
            'map_link'          => $mapUrl,
        ]);

        if ($message === null) {
            return false;
        }

        return $this->sendOrQueueReporterNotification($issue, $progressLogId, 'reopened', $message);
    }

    /**
     * Broadcast WhatsApp notification to General, Location, and assigned Dept groups when a ticket is reopened.
     */
    protected function notifyGroupsReopened(
        LeanIssue $issue,
        string $actorName,
        string $actorDept,
        string $reason,
        int $reopenCount
    ): void {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $targetDepts = is_array($issue->target_departments) ? $issue->target_departments : [];
        $deptDisplay = self::formatDepartmentList($targetDepts);
        $actorDeptDisplay = self::formatDepartmentDisplay($actorDept);
        $reporterDeptDisplay = $issue->reporter_dept ? self::formatDepartmentDisplay($issue->reporter_dept) : '';

        $message = WhatsAppTemplateService::render('group_reopened', [
            'issue_code'        => $issueCode,
            'title'             => (string) $issue->title,
            'location'          => (string) ($issue->location ?: '-'),
            'target_department' => $deptDisplay,
            'reporter_name'     => (string) $issue->reporter_name,
            'reporter_dept'     => $reporterDeptDisplay,
            'reopen_count'      => (string) $reopenCount,
            'actor_name'        => $actorName,
            'actor_dept'        => $actorDeptDisplay,
            'reason'            => $reason,
            'link'              => $tailscaleLink,
            'map_link'          => $mapUrl,
        ]);

        if ($message === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'         => $message,
                'departments'     => $targetDepts,
                'location'        => $issue->location,
                'includeLocation' => true,
                'includeGeneral'  => true,
                'departmentOnly'  => false,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group reopen notice: " . $t->getMessage());
        }
    }

    protected function notifyGroupsClaimed(LeanIssue $issue, string $workersStr, string $dept, bool $wasPending = false, string $note = ''): void
    {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $targetDepts = is_array($issue->target_departments) && !empty($issue->target_departments)
            ? $issue->target_departments
            : [$dept];
        $deptDisplay = self::formatDepartmentDisplay($dept);

        $message = WhatsAppTemplateService::render($wasPending ? 'group_resumed' : 'group_claimed', [
            'issue_code' => $issueCode,
            'title'      => (string) $issue->title,
            'location'   => (string) $issue->location,
            'workers'    => $workersStr,
            'department' => $deptDisplay,
            'note'       => trim($note),
            'link'       => $tailscaleLink,
            'map_link'   => $mapUrl,
        ]);

        if ($message === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'        => $message,
                'departments'    => $targetDepts,
                'departmentOnly' => true,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group claim notice: " . $t->getMessage());
        }
    }

    protected function notifyGroupsProgress(
        LeanIssue $issue,
        string $actorName,
        string $dept,
        string $comment,
        array $activeWorkers,
        array $addedWorkers = [],
        array $removedWorkers = []
    ): void {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $targetDepts = is_array($issue->target_departments) && !empty($issue->target_departments)
            ? $issue->target_departments
            : [$dept];
        $workersText = !empty($activeWorkers) ? implode(', ', $activeWorkers) : '-';
        $changeParts = [];
        if (!empty($addedWorkers)) {
            $changeParts[] = '+Ditambah: ' . implode(', ', $addedWorkers);
        }
        if (!empty($removedWorkers)) {
            $changeParts[] = '-Dikurangi: ' . implode(', ', $removedWorkers);
        }
        $teamChanges = !empty($changeParts) ? implode(' | ', $changeParts) : '';
        $deptDisplay = self::formatDepartmentDisplay($dept);

        $message = WhatsAppTemplateService::render('group_progress', [
            'issue_code'   => $issueCode,
            'title'        => (string) $issue->title,
            'location'     => (string) $issue->location,
            'department'   => $deptDisplay,
            'workers'      => $workersText,
            'comment'      => trim($comment),
            'team_changes' => $teamChanges,
            'actor_name'   => $actorName,
            'link'         => $tailscaleLink,
            'map_link'     => $mapUrl,
        ]);

        if ($message === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'        => $message,
                'departments'    => $targetDepts,
                'departmentOnly' => true,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group progress notice: " . $t->getMessage());
        }
    }

    protected function notifyGroupsPending(LeanIssue $issue, string $actorName, string $dept, string $reason, bool $isUpdatePending = false): void
    {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $targetDepts = is_array($issue->target_departments) && !empty($issue->target_departments)
            ? $issue->target_departments
            : [$dept];
        $deptDisplay = self::formatDepartmentDisplay($dept);

        $message = WhatsAppTemplateService::render($isUpdatePending ? 'group_pending_updated' : 'group_pending', [
            'issue_code' => $issueCode,
            'title'      => (string) $issue->title,
            'location'   => (string) $issue->location,
            'department' => $deptDisplay,
            'reason'     => $reason,
            'actor_name' => $actorName,
            'link'       => $tailscaleLink,
            'map_link'   => $mapUrl,
        ]);

        if ($message === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'        => $message,
                'departments'    => $targetDepts,
                'departmentOnly' => true,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group pending notice: " . $t->getMessage());
        }
    }

    protected function notifyGroupsResolved(LeanIssue $issue, ?string $solverName, ?string $solverDept, ?string $note = null): void
    {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $targetDepts = is_array($issue->target_departments) && !empty($issue->target_departments)
            ? $issue->target_departments
            : [$solverDept ?: 'Resort'];
        $solverDisplay = $solverName ?: 'Tim Departemen';
        $deptDisplay = self::formatDepartmentDisplay($solverDept ?: 'Resort');
        $contributorsList = is_array($issue->contributors) && !empty($issue->contributors)
            ? implode(', ', $issue->contributors)
            : $solverDisplay;

        $message = WhatsAppTemplateService::render('group_resolved', [
            'issue_code'   => $issueCode,
            'title'        => (string) $issue->title,
            'location'     => (string) $issue->location,
            'department'   => $deptDisplay,
            'solver_name'  => $solverDisplay,
            'contributors' => $contributorsList,
            'note'         => trim((string) ($note ?? '')),
            'link'         => $tailscaleLink,
            'map_link'     => $mapUrl,
        ]);

        if ($message === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'         => $message,
                'imageUrl'        => $issue->resolution_image_url,
                'departments'     => $targetDepts,
                'location'        => $issue->location,
                'includeLocation' => true,
                'includeGeneral'  => true,
                'departmentOnly'  => false,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group resolution notice: " . $t->getMessage());
        }
    }

    protected function notifyGroupsTransferred(
        LeanIssue $issue,
        array $oldDepts,
        string $oldDept,
        string $newDept,
        string $actorName,
        string $reason
    ): void {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);

        $filteredOldDepts = array_values(array_filter($oldDepts, function ($d) use ($newDept) {
            return strcasecmp(self::normalizeDepartment((string) $d), $newDept) !== 0;
        }));
        if (empty($filteredOldDepts) && strcasecmp(self::normalizeDepartment($oldDept), $newDept) !== 0) {
            $filteredOldDepts = [$oldDept];
        }

        $oldDeptDisplay = self::formatDepartmentDisplay($oldDept);
        $newDeptDisplay = self::formatDepartmentDisplay($newDept);

        // 1. Notify old department group(s): ticket released
        if (!empty($filteredOldDepts)) {
            $oldDeptMsg = WhatsAppTemplateService::render('group_transfer_old_dept', [
                'issue_code'      => $issueCode,
                'title'           => (string) $issue->title,
                'location'        => (string) $issue->location,
                'from_department' => $oldDeptDisplay,
                'to_department'   => $newDeptDisplay,
                'actor_name'      => $actorName,
                'reason'          => $reason,
                'link'            => $tailscaleLink,
                'map_link'        => $mapUrl,
            ]);

            if ($oldDeptMsg !== null) {
                try {
                    TicketNotificationService::sendWhatsAppGroup([
                        'message'        => $oldDeptMsg,
                        'departments'    => $filteredOldDepts,
                        'departmentOnly' => true,
                    ]);
                } catch (\Throwable $t) {
                    Log::warning("Failed to send WhatsApp group transfer notice (old dept): " . $t->getMessage());
                }
            }
        }

        // 2. Notify new target department group: incoming ticket (with photo if available)
        $descText = trim((string) $issue->description) !== '' ? trim((string) $issue->description) : '-';
        $newDeptMsg = WhatsAppTemplateService::render('group_transfer_new_dept', [
            'issue_code'      => $issueCode,
            'title'           => (string) $issue->title,
            'location'        => (string) $issue->location,
            'from_department' => $oldDeptDisplay,
            'to_department'   => $newDeptDisplay,
            'actor_name'      => $actorName,
            'reason'          => $reason,
            'description'     => $descText,
            'link'            => $tailscaleLink,
            'map_link'        => $mapUrl,
        ]);

        if ($newDeptMsg !== null) {
            try {
                TicketNotificationService::sendWhatsAppGroup([
                    'message'        => $newDeptMsg,
                    'imageUrl'       => $issue->image_url,
                    'departments'    => [$newDept],
                    'departmentOnly' => true,
                ]);
            } catch (\Throwable $t) {
                Log::warning("Failed to send WhatsApp group transfer notice (new dept): " . $t->getMessage());
            }
        }

        // 3. Notify main operational group (Grup Utama)
        $generalMsg = WhatsAppTemplateService::render('group_transfer_general', [
            'issue_code'      => $issueCode,
            'title'           => (string) $issue->title,
            'location'        => (string) $issue->location,
            'from_department' => $oldDeptDisplay,
            'to_department'   => $newDeptDisplay,
            'actor_name'      => $actorName,
            'reason'          => $reason,
            'link'            => $tailscaleLink,
            'map_link'        => $mapUrl,
        ]);

        if ($generalMsg !== null) {
            try {
                TicketNotificationService::sendWhatsAppGroup([
                    'message'     => $generalMsg,
                    'imageUrl'    => $issue->image_url,
                    'generalOnly' => true,
                ]);
            } catch (\Throwable $t) {
                Log::warning("Failed to send WhatsApp general group transfer notice: " . $t->getMessage());
            }
        }
    }

    /**
     * Notify destination department group when a transfer request awaits their ACC or Rejection.
     */
    protected function notifyGroupTransferRequested(
        LeanIssue $issue,
        string $fromDept,
        string $toDept,
        string $actorName,
        string $reason
    ): void {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $fromDeptDisplay = self::formatDepartmentDisplay($fromDept);
        $toDeptDisplay = self::formatDepartmentDisplay($toDept);

        $msg = WhatsAppTemplateService::render('group_transfer_requested', [
            'issue_code'      => $issueCode,
            'title'           => (string) $issue->title,
            'location'        => (string) $issue->location,
            'from_department' => $fromDeptDisplay,
            'to_department'   => $toDeptDisplay,
            'actor_name'      => $actorName,
            'reason'          => $reason,
            'link'            => $tailscaleLink,
            'map_link'        => $mapUrl,
        ]);

        if ($msg === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'        => $msg,
                'imageUrl'       => $issue->image_url,
                'departments'    => [$toDept],
                'departmentOnly' => true,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp group transfer request notice: " . $t->getMessage());
        }
    }

    /**
     * Notify ONLY source department group(s) when destination department rejects a transfer (no General Group spam).
     */
    protected function notifySourceGroupTransferRejected(
        LeanIssue $issue,
        array $oldDepts,
        string $oldDept,
        string $toDept,
        string $decidedBy,
        string $rejectionReason
    ): void {
        $issueCode = self::formatIssueCode($issue);
        $tailscaleLink = TicketNotificationService::getTailscaleAppUrl("/lapangan?focus={$issueCode}");
        $mapUrl = self::formatIssueMapUrl($issue);
        $sourceDepts = !empty($oldDepts) ? $oldDepts : [$oldDept];
        $oldDeptDisplay = self::formatDepartmentDisplay($oldDept);
        $toDeptDisplay = self::formatDepartmentDisplay($toDept);

        $msg = WhatsAppTemplateService::render('group_transfer_rejected', [
            'issue_code'       => $issueCode,
            'title'            => (string) $issue->title,
            'location'         => (string) $issue->location,
            'from_department'  => $oldDeptDisplay,
            'to_department'    => $toDeptDisplay,
            'decided_by'       => $decidedBy,
            'rejection_reason' => $rejectionReason,
            'link'             => $tailscaleLink,
            'map_link'         => $mapUrl,
        ]);

        if ($msg === null) {
            return;
        }

        try {
            TicketNotificationService::sendWhatsAppGroup([
                'message'        => $msg,
                'departments'    => $sourceDepts,
                'departmentOnly' => true,
            ]);
        } catch (\Throwable $t) {
            Log::warning("Failed to send WhatsApp source group transfer rejection notice: " . $t->getMessage());
        }
    }
}

