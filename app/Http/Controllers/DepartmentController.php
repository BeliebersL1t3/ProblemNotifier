<?php

namespace App\Http\Controllers;

use App\Models\Department;
use App\Models\LeanIssue;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\DepartmentService;
use App\Services\TicketNotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

class DepartmentController extends Controller
{
    private function ensureAdmin(Request $request): ?User
    {
        $user = $request->user();
        if (!$user || $user->is_active === false || !$user->isAdmin()) {
            return null;
        }
        return $user;
    }

    /**
     * Build usage counts (users, subdivisions, issues) for a department.
     *
     * @return array{users_count: int, active_users_count: int, issues_count: int, subdivision_counts: array<string, int>}
     */
    private function computeDepartmentStats(string $deptName, array $subdivisions): array
    {
        $deptLower = mb_strtolower(trim($deptName));

        $users = User::withTrashed()
            ->whereRaw('LOWER(department) = ?', [$deptLower])
            ->get(['id', 'subdivision', 'is_active', 'deleted_at']);

        $activeUsers = $users->filter(static fn ($u) => $u->deleted_at === null && $u->is_active !== false);

        $subCounts = [];
        foreach ($subdivisions as $sub) {
            $subCounts[$sub] = 0;
        }
        foreach ($activeUsers as $u) {
            $uSub = trim((string) ($u->subdivision ?? ''));
            if ($uSub === '') {
                continue;
            }
            $matchedKey = null;
            foreach ($subdivisions as $sub) {
                if (strcasecmp($sub, $uSub) === 0) {
                    $matchedKey = $sub;
                    break;
                }
            }
            if ($matchedKey !== null) {
                $subCounts[$matchedKey] = ($subCounts[$matchedKey] ?? 0) + 1;
            } else {
                $subCounts[$uSub] = ($subCounts[$uSub] ?? 0) + 1;
            }
        }

        $issuesCount = LeanIssue::withTrashed()
            ->whereJsonContains('target_departments', $deptName)
            ->count();

        return [
            'users_count'        => $users->count(),
            'active_users_count' => $activeUsers->count(),
            'issues_count'       => $issuesCount,
            'subdivision_counts' => $subCounts,
        ];
    }

    /**
     * Batch-compute usage counts for all departments in just 2 aggregate queries (eliminates N+1 in index).
     *
     * @param iterable<int, Department> $departments
     * @return array<string, array{users_count: int, active_users_count: int, issues_count: int, subdivision_counts: array<string, int>}>
     */
    private function computeBatchDepartmentStats(iterable $departments): array
    {
        $statsMap = [];
        $subsByDept = [];

        foreach ($departments as $d) {
            $deptKey = mb_strtolower(trim((string) $d->name));
            $subs = is_array($d->subdivisions)
                ? array_values(array_filter(array_map(static fn ($s) => trim((string) $s), $d->subdivisions), static fn ($s) => $s !== ''))
                : [];
            if (empty($subs)) {
                $subs = [(string) $d->name];
            }
            $subsByDept[$deptKey] = $subs;

            $subCounts = [];
            foreach ($subs as $sub) {
                $subCounts[$sub] = 0;
            }
            $statsMap[$deptKey] = [
                'users_count'        => 0,
                'active_users_count' => 0,
                'issues_count'       => 0,
                'subdivision_counts' => $subCounts,
            ];
        }

        // Query 1: single query across all users
        $users = User::withTrashed()
            ->whereNotNull('department')
            ->get(['department', 'subdivision', 'is_active', 'deleted_at']);

        foreach ($users as $u) {
            $deptKey = mb_strtolower(trim((string) $u->department));
            if (!isset($statsMap[$deptKey])) {
                continue;
            }
            $statsMap[$deptKey]['users_count']++;
            $isActive = ($u->deleted_at === null && $u->is_active !== false);
            if (!$isActive) {
                continue;
            }
            $statsMap[$deptKey]['active_users_count']++;

            $uSub = trim((string) ($u->subdivision ?? ''));
            if ($uSub === '') {
                continue;
            }
            $matchedKey = null;
            foreach ($subsByDept[$deptKey] as $sub) {
                if (strcasecmp($sub, $uSub) === 0) {
                    $matchedKey = $sub;
                    break;
                }
            }
            if ($matchedKey !== null) {
                $statsMap[$deptKey]['subdivision_counts'][$matchedKey] = ($statsMap[$deptKey]['subdivision_counts'][$matchedKey] ?? 0) + 1;
            } else {
                $statsMap[$deptKey]['subdivision_counts'][$uSub] = ($statsMap[$deptKey]['subdivision_counts'][$uSub] ?? 0) + 1;
            }
        }

        // Query 2: single query across all issues' target_departments JSON column
        $issueTargets = LeanIssue::withTrashed()->pluck('target_departments');
        foreach ($issueTargets as $targets) {
            $list = is_array($targets)
                ? $targets
                : (is_string($targets) ? (json_decode($targets, true) ?: []) : []);
            if (!is_array($list)) {
                continue;
            }
            $seenInIssue = [];
            foreach ($list as $rawDept) {
                $deptKey = mb_strtolower(trim((string) $rawDept));
                if ($deptKey !== '' && isset($statsMap[$deptKey]) && !isset($seenInIssue[$deptKey])) {
                    $seenInIssue[$deptKey] = true;
                    $statsMap[$deptKey]['issues_count']++;
                }
            }
        }

        return $statsMap;
    }

    /**
     * Format a Department model with live usage counts for the Admin UI.
     *
     * @param array{users_count: int, active_users_count: int, issues_count: int, subdivision_counts: array<string, int>}|null $precomputedStats
     * @return array<string, mixed>
     */
    private function formatDepartmentForAdmin(Department $dept, ?array $precomputedStats = null): array
    {
        $subs = is_array($dept->subdivisions)
            ? array_values(array_filter(array_map(static fn ($s) => trim((string) $s), $dept->subdivisions), static fn ($s) => $s !== ''))
            : [];
        if (empty($subs)) {
            $subs = [$dept->name];
        }

        $aliases = is_array($dept->aliases)
            ? array_values(array_filter(array_map(static fn ($a) => trim((string) $a), $dept->aliases), static fn ($a) => $a !== ''))
            : [];

        $stats = $precomputedStats ?? $this->computeDepartmentStats($dept->name, $subs);

        return [
            'id'                 => (int) $dept->id,
            'name'               => (string) $dept->name,
            'display_label'      => trim((string) $dept->display_label) !== '' ? (string) $dept->display_label : (string) $dept->name,
            'short_code'         => strtoupper(trim((string) $dept->short_code)) ?: DepartmentService::deriveShortCode((string) $dept->name),
            'color_bg'           => (string) ($dept->color_bg ?: '#607D8B'),
            'color_text'         => (string) ($dept->color_text ?: DepartmentService::computeAutoContrastText((string) ($dept->color_bg ?: '#607D8B'))),
            'subdivisions'       => $subs,
            'aliases'            => $aliases,
            'sort_order'         => (int) ($dept->sort_order ?? 100),
            'is_active'          => (bool) $dept->is_active,
            'users_count'        => $stats['users_count'],
            'active_users_count' => $stats['active_users_count'],
            'issues_count'       => $stats['issues_count'],
            'subdivision_counts' => $stats['subdivision_counts'],
            'updated_at'         => $dept->updated_at?->toIso8601String(),
        ];
    }

    private function flushCaches(): void
    {
        DepartmentService::clearCache();
        Cache::forget('active_staff_roster');
        Cache::forget('archived_staff_names');
        Cache::forget('lean_staff_directory_payload');

        if (!app()->runningUnitTests()) {
            app()->terminating(static function () {
                TicketNotificationService::triggerBotDepartmentSync();
            });
        }
    }

    /**
     * GET /api/departments
     */
    public function index(Request $request): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang berhak mengelola departemen & subdivisi.',
            ], 403);
        }

        $models = Department::query()
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        $statsMap = $this->computeBatchDepartmentStats($models);

        $departments = $models
            ->map(fn (Department $d) => $this->formatDepartmentForAdmin($d, $statsMap[mb_strtolower(trim($d->name))] ?? null))
            ->values()
            ->all();

        return response()->json([
            'success'     => true,
            'departments' => $departments,
            'catalog'     => DepartmentService::catalogForFrontend(),
        ]);
    }

    /**
     * POST /api/departments
     */
    public function store(Request $request): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $validated = $request->validate([
            'name'           => 'required|string|max:60',
            'display_label'  => 'nullable|string|max:120',
            'short_code'     => 'nullable|string|max:6',
            'color_bg'       => ['nullable', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'color_text'     => ['nullable', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'subdivisions'   => 'nullable|array',
            'subdivisions.*' => 'string|max:60',
            'aliases'        => 'nullable|array',
            'aliases.*'      => 'string|max:60',
            'sort_order'     => 'nullable|integer|min:0|max:9999',
            'is_active'      => 'nullable|boolean',
        ]);

        $name = preg_replace('/\s+/', ' ', trim((string) $validated['name'])) ?? trim((string) $validated['name']);
        if ($name === '') {
            return response()->json(['success' => false, 'message' => 'Nama departemen tidak boleh kosong.'], 422);
        }
        if (strcasecmp($name, 'Admin') === 0 || strcasecmp($name, 'Administrator') === 0) {
            return response()->json(['success' => false, 'message' => 'Nama "Admin" dicadangkan oleh sistem.'], 422);
        }

        $rawLabel = preg_replace('/\s+/', ' ', trim((string) ($validated['display_label'] ?? ''))) ?? trim((string) ($validated['display_label'] ?? ''));
        $displayLabel = $rawLabel !== '' ? $rawLabel : $name;

        $conflictMsg = $this->findConflictingDepartment($name, $displayLabel);
        if ($conflictMsg !== null) {
            return response()->json(['success' => false, 'message' => $conflictMsg], 422);
        }

        $rawCode = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) ($validated['short_code'] ?? '')) ?: '');
        $shortCode = $rawCode !== '' ? substr($rawCode, 0, 5) : DepartmentService::deriveShortCode($name);

        $colorBg = strtoupper((string) ($validated['color_bg'] ?? '#607D8B'));
        $colorText = !empty($validated['color_text'])
            ? strtoupper((string) $validated['color_text'])
            : DepartmentService::computeAutoContrastText($colorBg);

        $subs = $this->normalizeUniqueList($validated['subdivisions'] ?? []);
        if (empty($subs)) {
            $subs = [$name];
        }

        $aliases = $this->normalizeUniqueList($validated['aliases'] ?? [], true);
        $nextOrder = array_key_exists('sort_order', $validated) && $validated['sort_order'] !== null
            ? (int) $validated['sort_order']
            : ((int) (Department::max('sort_order') ?? 100) + 10);

        $dept = Department::create([
            'name'          => $name,
            'display_label' => $displayLabel,
            'short_code'    => $shortCode,
            'color_bg'      => $colorBg,
            'color_text'    => $colorText,
            'subdivisions'  => $subs,
            'aliases'       => $aliases,
            'sort_order'    => $nextOrder,
            'is_active'     => array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : true,
        ]);

        $this->flushCaches();

        UserAuditLog::record(
            $admin,
            null,
            'department_created',
            [
                'name'          => $dept->name,
                'display_label' => $dept->display_label,
                'short_code'    => $dept->short_code,
                'subdivisions'  => $dept->subdivisions,
            ],
            customTargetName: "Departemen: {$dept->name}"
        );

        return response()->json([
            'success'    => true,
            'message'    => "Departemen \"{$dept->display_label}\" berhasil ditambahkan.",
            'department' => $this->formatDepartmentForAdmin($dept),
            'catalog'    => DepartmentService::catalogForFrontend(),
        ], 201);
    }

    /**
     * PUT /api/departments/{department}
     */
    public function update(Request $request, Department $department): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $validated = $request->validate([
            'display_label'       => 'sometimes|string|max:120',
            'short_code'          => 'sometimes|string|max:6',
            'color_bg'            => ['sometimes', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'color_text'          => ['nullable', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'subdivisions'        => 'sometimes|array|min:1',
            'subdivisions.*'      => 'string|max:60',
            'subdivision_renames' => 'nullable|array',
            'aliases'             => 'sometimes|array',
            'aliases.*'           => 'string|max:60',
            'sort_order'          => 'sometimes|integer|min:0|max:9999',
            'is_active'           => 'sometimes|boolean',
        ]);

        $candidateLabel = null;
        if (array_key_exists('display_label', $validated)) {
            $rawLabel = preg_replace('/\s+/', ' ', trim((string) $validated['display_label'])) ?? trim((string) $validated['display_label']);
            $candidateLabel = $rawLabel !== '' ? $rawLabel : $department->name;

            $conflictMsg = $this->findConflictingDepartment(null, $candidateLabel, (int) $department->id);
            if ($conflictMsg !== null) {
                return response()->json(['success' => false, 'message' => $conflictMsg], 422);
            }
        }

        $before = [
            'display_label' => $department->display_label,
            'short_code'    => $department->short_code,
            'color_bg'      => $department->color_bg,
            'subdivisions'  => $department->subdivisions ?? [],
            'is_active'     => (bool) $department->is_active,
        ];

        $syncedUsersCount = 0;

        DB::transaction(function () use ($validated, $department, $candidateLabel, &$syncedUsersCount) {
            if ($candidateLabel !== null) {
                $department->display_label = $candidateLabel;
            }
            if (array_key_exists('short_code', $validated)) {
                $code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) $validated['short_code']) ?: '');
                if ($code !== '') {
                    $department->short_code = substr($code, 0, 5);
                }
            }
            if (array_key_exists('color_bg', $validated)) {
                $department->color_bg = strtoupper((string) $validated['color_bg']);
                $department->color_text = !empty($validated['color_text'])
                    ? strtoupper((string) $validated['color_text'])
                    : DepartmentService::computeAutoContrastText($department->color_bg);
            } elseif (!empty($validated['color_text'])) {
                $department->color_text = strtoupper((string) $validated['color_text']);
            }
            if (array_key_exists('subdivisions', $validated)) {
                $subs = $this->normalizeUniqueList($validated['subdivisions']);
                $department->subdivisions = !empty($subs) ? $subs : [$department->name];
            }
            if (array_key_exists('aliases', $validated)) {
                $department->aliases = $this->normalizeUniqueList($validated['aliases'], true);
            }
            if (array_key_exists('sort_order', $validated)) {
                $department->sort_order = (int) $validated['sort_order'];
            }
            if (array_key_exists('is_active', $validated)) {
                $department->is_active = (bool) $validated['is_active'];
            }

            $department->save();

            // Opsi 1: auto-sync users.subdivision when subdivisions were renamed
            $renames = is_array($validated['subdivision_renames'] ?? null) ? $validated['subdivision_renames'] : [];
            foreach ($renames as $oldName => $newName) {
                $oldClean = trim((string) $oldName);
                $newClean = trim((string) $newName);
                if ($oldClean === '' || $newClean === '' || $oldClean === $newClean) {
                    continue;
                }
                $affected = User::withTrashed()
                    ->whereRaw('LOWER(department) = ?', [mb_strtolower($department->name)])
                    ->whereRaw('LOWER(subdivision) = ?', [mb_strtolower($oldClean)])
                    ->update(['subdivision' => $newClean]);
                $syncedUsersCount += $affected;
            }
        });

        $this->flushCaches();

        UserAuditLog::record(
            $admin,
            null,
            'department_updated',
            [
                'before'       => $before,
                'after'        => [
                    'display_label' => $department->display_label,
                    'short_code'    => $department->short_code,
                    'color_bg'      => $department->color_bg,
                    'subdivisions'  => $department->subdivisions ?? [],
                    'is_active'     => (bool) $department->is_active,
                ],
                'synced_users' => $syncedUsersCount,
            ],
            customTargetName: "Departemen: {$department->name}"
        );

        $msg = $syncedUsersCount > 0
            ? "Departemen \"{$department->display_label}\" diperbarui & {$syncedUsersCount} akun staf ikut disinkronkan."
            : "Departemen \"{$department->display_label}\" berhasil diperbarui.";

        return response()->json([
            'success'            => true,
            'message'            => $msg,
            'synced_users_count' => $syncedUsersCount,
            'department'         => $this->formatDepartmentForAdmin($department->fresh()),
            'catalog'            => DepartmentService::catalogForFrontend(),
        ]);
    }

    /**
     * POST /api/departments/{department}/subdivisions
     */
    public function addSubdivision(Request $request, Department $department): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:60',
        ]);

        $newSub = trim((string) $validated['name']);
        if ($newSub === '') {
            return response()->json(['success' => false, 'message' => 'Nama subdivisi tidak boleh kosong.'], 422);
        }

        $subs = is_array($department->subdivisions) ? array_values($department->subdivisions) : [];
        foreach ($subs as $existing) {
            if (strcasecmp(trim((string) $existing), $newSub) === 0) {
                return response()->json([
                    'success' => false,
                    'message' => "Subdivisi \"{$newSub}\" sudah ada di departemen {$department->name}.",
                ], 422);
            }
        }

        $subs[] = $newSub;
        $department->subdivisions = $subs;
        $department->save();

        $this->flushCaches();

        UserAuditLog::record(
            $admin,
            null,
            'subdivision_added',
            ['department' => $department->name, 'subdivision' => $newSub],
            customTargetName: "Subdivisi: {$department->name} / {$newSub}"
        );

        return response()->json([
            'success'     => true,
            'message'     => "Subdivisi \"{$newSub}\" ditambahkan ke {$department->display_label}.",
            'subdivision' => $newSub,
            'department'  => $this->formatDepartmentForAdmin($department->fresh()),
            'catalog'     => DepartmentService::catalogForFrontend(),
        ], 201);
    }

    /**
     * PATCH /api/departments/{department}/subdivisions
     */
    public function renameSubdivision(Request $request, Department $department): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $validated = $request->validate([
            'old_name' => 'required|string|max:60',
            'new_name' => 'required|string|max:60',
        ]);

        $oldName = trim((string) $validated['old_name']);
        $newName = trim((string) $validated['new_name']);

        if ($oldName === '' || $newName === '') {
            return response()->json(['success' => false, 'message' => 'Nama subdivisi lama dan baru wajib diisi.'], 422);
        }

        $subs = is_array($department->subdivisions) ? array_values($department->subdivisions) : [];
        $targetIndex = null;
        foreach ($subs as $idx => $existing) {
            if (strcasecmp(trim((string) $existing), $oldName) === 0) {
                $targetIndex = $idx;
                break;
            }
        }

        if ($targetIndex === null) {
            return response()->json(['success' => false, 'message' => "Subdivisi \"{$oldName}\" tidak ditemukan."], 404);
        }

        foreach ($subs as $idx => $existing) {
            if ($idx !== $targetIndex && strcasecmp(trim((string) $existing), $newName) === 0) {
                return response()->json(['success' => false, 'message' => "Subdivisi \"{$newName}\" sudah digunakan."], 422);
            }
        }

        $originalStored = (string) $subs[$targetIndex];
        $syncedCount = 0;

        DB::transaction(function () use ($department, $subs, $targetIndex, $originalStored, $newName, &$syncedCount) {
            $subs[$targetIndex] = $newName;
            $department->subdivisions = array_values($subs);
            $department->save();

            // Opsi 1: auto-sync users.subdivision for accounts in this department
            $syncedCount = User::withTrashed()
                ->whereRaw('LOWER(department) = ?', [mb_strtolower($department->name)])
                ->whereRaw('LOWER(subdivision) = ?', [mb_strtolower($originalStored)])
                ->update(['subdivision' => $newName]);
        });

        $this->flushCaches();

        UserAuditLog::record(
            $admin,
            null,
            'subdivision_renamed',
            [
                'department'   => $department->name,
                'from'         => $originalStored,
                'to'           => $newName,
                'synced_users' => $syncedCount,
            ],
            customTargetName: "Subdivisi: {$department->name} ({$originalStored} → {$newName})"
        );

        $msg = $syncedCount > 0
            ? "Subdivisi diubah menjadi \"{$newName}\" & {$syncedCount} akun staf ikut diperbarui."
            : "Subdivisi diubah dari \"{$originalStored}\" menjadi \"{$newName}\".";

        return response()->json([
            'success'            => true,
            'message'            => $msg,
            'synced_users_count' => $syncedCount,
            'department'         => $this->formatDepartmentForAdmin($department->fresh()),
            'catalog'            => DepartmentService::catalogForFrontend(),
        ]);
    }

    /**
     * DELETE /api/departments/{department}/subdivisions
     */
    public function removeSubdivision(Request $request, Department $department): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:60',
        ]);

        $targetName = trim((string) $validated['name']);
        $subs = is_array($department->subdivisions) ? array_values($department->subdivisions) : [];

        if (count($subs) <= 1) {
            return response()->json([
                'success' => false,
                'message' => 'Setiap departemen minimal harus memiliki 1 subdivisi.',
            ], 422);
        }

        $filtered = array_values(array_filter(
            $subs,
            static fn ($s) => strcasecmp(trim((string) $s), $targetName) !== 0
        ));

        if (count($filtered) === count($subs)) {
            return response()->json(['success' => false, 'message' => "Subdivisi \"{$targetName}\" tidak ditemukan."], 404);
        }

        $affectedUsers = User::where('is_active', true)
            ->whereRaw('LOWER(department) = ?', [mb_strtolower($department->name)])
            ->whereRaw('LOWER(subdivision) = ?', [mb_strtolower($targetName)])
            ->count();

        $department->subdivisions = $filtered;
        $department->save();

        $this->flushCaches();

        UserAuditLog::record(
            $admin,
            null,
            'subdivision_removed',
            [
                'department'     => $department->name,
                'subdivision'    => $targetName,
                'affected_users' => $affectedUsers,
            ],
            customTargetName: "Subdivisi: {$department->name} / {$targetName}"
        );

        return response()->json([
            'success'              => true,
            'message'              => "Subdivisi \"{$targetName}\" dihapus dari {$department->display_label}.",
            'affected_users_count' => $affectedUsers,
            'department'           => $this->formatDepartmentForAdmin($department->fresh()),
            'catalog'              => DepartmentService::catalogForFrontend(),
        ]);
    }

    /**
     * DELETE /api/departments/{department}
     */
    public function destroy(Request $request, Department $department): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $deptName = $department->name;
        $deptLower = mb_strtolower($deptName);

        $usersCount = User::withTrashed()->whereRaw('LOWER(department) = ?', [$deptLower])->count();
        $issuesCount = LeanIssue::withTrashed()->whereJsonContains('target_departments', $deptName)->count();

        if ($usersCount > 0 || $issuesCount > 0) {
            return response()->json([
                'success' => false,
                'message' => "Departemen \"{$department->display_label}\" masih digunakan oleh {$usersCount} akun dan {$issuesCount} tiket. Nonaktifkan saja agar data historis tetap aman.",
            ], 422);
        }

        $deletedLabel = $department->display_label;
        $department->delete();

        $this->flushCaches();

        UserAuditLog::record(
            $admin,
            null,
            'department_deleted',
            ['name' => $deptName, 'display_label' => $deletedLabel],
            customTargetName: "Departemen: {$deptName}"
        );

        return response()->json([
            'success' => true,
            'message' => "Departemen \"{$deletedLabel}\" berhasil dihapus permanen.",
            'catalog' => DepartmentService::catalogForFrontend(),
        ]);
    }

    /**
     * GET /api/bot/departments (Bot-only via X-Bot-Key)
     */
    public function botCatalog(): JsonResponse
    {
        return response()->json([
            'success'     => true,
            'departments' => DepartmentService::catalogForBot(),
        ]);
    }

    private function normalizeDeptComparisonKey(string $value): string
    {
        $collapsed = preg_replace('/\s+/', ' ', trim($value)) ?? trim($value);
        return mb_strtolower($collapsed);
    }

    private function findConflictingDepartment(?string $name, ?string $displayLabel, ?int $ignoreId = null): ?string
    {
        $normName = $name !== null ? $this->normalizeDeptComparisonKey($name) : '';
        $normLabel = $displayLabel !== null ? $this->normalizeDeptComparisonKey($displayLabel) : '';

        if ($normName === '' && $normLabel === '') {
            return null;
        }

        $existingDepartments = Department::query()
            ->when($ignoreId !== null, static fn ($q) => $q->where('id', '!=', $ignoreId))
            ->get(['id', 'name', 'display_label', 'aliases', 'is_active']);

        foreach ($existingDepartments as $existing) {
            $exName = $this->normalizeDeptComparisonKey((string) $existing->name);
            $exDisplayRaw = trim((string) $existing->display_label) !== '' ? (string) $existing->display_label : (string) $existing->name;
            $exLabel = $this->normalizeDeptComparisonKey($exDisplayRaw);
            $exAliases = is_array($existing->aliases)
                ? array_values(array_filter(array_map(fn ($a) => $this->normalizeDeptComparisonKey((string) $a), $existing->aliases), static fn ($a) => $a !== ''))
                : [];
            $inactiveHint = !$existing->is_active ? ' (saat ini nonaktif — aktifkan kembali dari daftar)' : '';

            if ($normName !== '') {
                if ($normName === $exName) {
                    return "Departemen \"{$existing->name}\" sudah ada{$inactiveHint}.";
                }
                if ($normName === $exLabel) {
                    return "Nama departemen bentrok dengan nama tampilan \"{$exDisplayRaw}\" milik departemen {$existing->name}{$inactiveHint}.";
                }
                if (in_array($normName, $exAliases, true)) {
                    return "Nama \"{$name}\" sudah terdaftar sebagai alias departemen {$exDisplayRaw}{$inactiveHint}.";
                }
            }

            if ($normLabel !== '') {
                if ($normLabel === $exName || $normLabel === $exLabel) {
                    return "Nama tampilan \"{$displayLabel}\" sudah digunakan oleh departemen {$exDisplayRaw}{$inactiveHint}.";
                }
            }
        }

        return null;
    }

    /**
     * @param array<int, mixed> $items
     * @return array<int, string>
     */
    private function normalizeUniqueList(array $items, bool $lowercase = false): array
    {
        $seen = [];
        $result = [];
        foreach ($items as $item) {
            $clean = trim((string) $item);
            if ($clean === '') {
                continue;
            }
            $value = $lowercase ? mb_strtolower($clean) : $clean;
            $key = mb_strtolower($value);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $result[] = $value;
        }
        return $result;
    }
}
