<?php

namespace App\Http\Controllers;

use App\Models\DashboardNotification;
use App\Models\LeanIssue;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\TicketNotificationService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;

class UserController extends Controller
{
    private const ISSUE_AUDIT_SCOPE_ACTIONS = [
        'ISSUE_UPDATED',
        'ISSUE_REOPENED',
        'ISSUE_DELETED',
        'ISSUE_DELETE_REQUESTED',
        'ISSUE_DELETE_REQUEST_REJECTED',
        'SPREADSHEET_CONNECTED',
        'SHEETS_FULL_SYNC',
    ];

    /**
     * Trigger real-time staff roster reload in WhatsApp Bot V2 (non-blocking).
     */
    private function syncStaffWithBot(): void
    {
        try {
            $port = (int) config('services.bot.port', 3000);
            if ($port <= 0 || $port > 65535) {
                $port = 3000;
            }

            Http::withHeaders([
                'X-Bot-Key' => config('services.bot.api_key'),
            ])->timeout(1)->post("http://127.0.0.1:{$port}/sync-staff");
        } catch (\Throwable $e) {
            Log::info('Bot V2 staff sync skipped (bot offline / unreachable): ' . $e->getMessage());
        }
    }

    /**
     * Ensure only Administrators can access user management.
     */
    private function ensureAdmin()
    {
        $user = auth()->user();
        if (!$user || !$user->isAdmin()) {
            abort(403, 'Unauthorized. Hanya Administrator yang dapat mengakses manajemen akun.');
        }
    }

    /**
     * Default permission presets by role.
     */
    public static function getDefaultPermissions(string $role): array
    {
        if ($role === 'admin') {
            return [
                'can_view_all_departments' => true,
                'can_manage_issues'        => true,
                'can_export_reports'       => true,
            ];
        }

        // Department user default
        return [
            'can_view_all_departments' => false,
            'can_manage_issues'        => true,
            'can_export_reports'       => true,
        ];
    }


    /**
     * Build the filtered users payload for /users Inertia defer and /api/users JSON responses.
     */
    private function buildUsersListPayload(Request $request)
    {
        $query = User::query();

        // Exclude rejected accounts from the main CRUD table so they do not clutter user management
        $query->where(function ($q) {
            $q->whereNull('approval_status')
              ->orWhere('approval_status', '!=', 'rejected');
        });

        // Status filter: active (default), archived, all
        $status = $request->query('status', 'active');
        if ($status === 'archived') {
            $query->onlyTrashed();
        } elseif ($status === 'all') {
            $query->withTrashed();
        }

        // Search query
        if ($search = trim($request->query('q', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('staff_name', 'like', "%{$search}%")
                  ->orWhere('email', 'like', "%{$search}%")
                  ->orWhere('whatsapp_number', 'like', "%{$search}%")
                  ->orWhere('department', 'like', "%{$search}%")
                  ->orWhere('subdivision', 'like', "%{$search}%");
            });
        }

        // Role filter (treat both 'department' and 'staff' as non-admin User Biasa / Staf)
        if ($role = $request->query('role')) {
            if ($role === 'hod') {
                $query->where('is_hod', true);
            } elseif (in_array($role, ['department', 'staff'], true)) {
                $query->where(function ($q) {
                    $q->where('role', '!=', 'admin')
                      ->orWhereNull('role');
                });
            } else {
                $query->where('role', $role);
            }
        }

        // Dedicated HOD filter
        if ($request->has('is_hod')) {
            $query->where('is_hod', $request->boolean('is_hod'));
        }

        // Department filter
        if ($dept = $request->query('department')) {
            $query->where('department', $dept);
        }

        $userModels = $query->orderBy('name')->get();
        $pendingUserIds = $userModels->filter(fn(User $u) => ($u->approval_status ?? 'approved') !== 'approved')->pluck('id');

        $pendingTickets = \App\Models\ApprovalTicket::whereIn('user_id', $pendingUserIds)
            ->whereIn('status', ['pending_hod', 'pending_admin'])
            ->latest('id')
            ->get()
            ->unique('user_id')
            ->keyBy('user_id');

        return $userModels->map(function (User $user) use ($pendingTickets) {
            $ticket = $pendingTickets->get($user->id);
            return [
                'id'                    => $user->id,
                'name'                  => $user->name,
                'staff_name'            => $user->staff_name,
                'email'                 => $user->email,
                'role'                  => $user->role,
                'department'            => $user->department,
                'subdivision'           => $user->subdivision,
                'whatsapp_number'       => $user->whatsapp_number,
                'is_supervisor'         => (bool) $user->is_hod,
                'is_hod'                => (bool) $user->is_hod,
                'hod_title'             => $user->hod_title,
                'approval_status'       => 'approved',
                'pending_ticket_number' => null,
                'pending_ticket_id'     => null,
                'is_active'             => (bool) ($user->is_active ?? true),
                'rejection_reason'      => null,
                'permissions'           => $user->permissions ?? self::getDefaultPermissions($user->role),
                'avatar'                => $user->avatar,
                'avatar_url'            => $user->avatar_url,
                'is_archived'           => $user->trashed(),
                'deleted_at'            => $user->deleted_at?->toIso8601String(),
                'created_at'            => $user->created_at?->toIso8601String(),
            ];
        });
    }

    /**
     * Build the summary statistics payload for /users.
     */
    private function buildUsersStatsPayload(): array
    {
        $aggregate = User::query()
            ->where(function ($q) {
                $q->whereNull('approval_status')
                  ->orWhere('approval_status', '!=', 'rejected');
            })
            ->selectRaw("
                COUNT(*) as total_users,
                SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) as total_admins,
                SUM(CASE WHEN role != 'admin' OR role IS NULL THEN 1 ELSE 0 END) as total_departments,
                SUM(CASE WHEN is_hod = 1 AND is_active = 1 THEN 1 ELSE 0 END) as total_supervisors,
                SUM(CASE WHEN is_hod = 1 AND is_active = 1 THEN 1 ELSE 0 END) as total_hod,
                SUM(CASE WHEN whatsapp_number IS NOT NULL AND whatsapp_number != '' THEN 1 ELSE 0 END) as total_whatsapp
            ")
            ->first();

        return [
            'total_users'       => (int) ($aggregate->total_users ?? 0),
            'total_admins'      => (int) ($aggregate->total_admins ?? 0),
            'total_departments' => (int) ($aggregate->total_departments ?? 0),
            'total_hod'         => (int) ($aggregate->total_hod ?? 0),
            'total_whatsapp'    => (int) ($aggregate->total_whatsapp ?? 0),
            'total_archived'    => User::onlyTrashed()->count(),
        ];
    }

    /**
     * List users (Web view & API).
     */
    public function index(Request $request)
    {
        $this->ensureAdmin();

        if ($request->wantsJson() || $request->is('api/*')) {
            return response()->json([
                'success' => true,
                'data'    => $this->buildUsersListPayload($request),
                'stats'   => $this->buildUsersStatsPayload(),
            ]);
        }

        return Inertia::render('Users', [
            'initialUsers' => Inertia::defer(fn () => $this->buildUsersListPayload($request), 'users'),
            'initialStats' => Inertia::defer(fn () => $this->buildUsersStatsPayload(), 'users'),
        ]);
    }

    /**
     * Create a new user.
     */
    public function store(Request $request)
    {
        $this->ensureAdmin();

        $validated = $request->validate([
            'name'            => 'required|string|max:255',
            'staff_name'      => 'nullable|string|max:255',
            'email'           => 'required|email|max:255|unique:users,email',
            'password'        => 'required|string|min:6',
            'role'            => 'required|in:admin,department',
            'department'      => 'nullable|string|max:100',
            'subdivision'     => 'nullable|string|max:100',
            'whatsapp_number' => 'required|string|max:30',
            'is_hod'          => 'nullable|boolean',
            'hod_title'       => 'nullable|string|max:100',
            'permissions'     => 'nullable|array',
        ]);

        $role = $validated['role'];
        $permissions = array_merge(self::getDefaultPermissions($role), $validated['permissions'] ?? []);
        $department = $role === 'admin' ? 'Admin' : ($validated['department'] ?? null);
        $subdivision = $role === 'admin' ? null : ($validated['subdivision'] ?? null);

        if ($role !== 'admin' && !empty($department)) {
            $availableSubs = User::getSubdivisionsForDepartment($department);
            if (count($availableSubs) > 1 && empty($subdivision)) {
                return back()->withErrors([
                    'subdivision' => "Staf di departemen {$department} wajib memilih salah satu unit kerja / subdivisi spesifik."
                ]);
            }
            if (count($availableSubs) === 1 && empty($subdivision)) {
                $subdivision = $availableSubs[0];
            }
        }

        // Normalize WhatsApp phone to 08...
        $cleanPhone = !empty($validated['whatsapp_number']) 
            ? preg_replace('/[^0-9]/', '', $validated['whatsapp_number']) 
            : null;
        if (!empty($cleanPhone)) {
            if (str_starts_with($cleanPhone, '62')) {
                $cleanPhone = '0' . substr($cleanPhone, 2);
            } elseif (str_starts_with($cleanPhone, '8')) {
                $cleanPhone = '0' . $cleanPhone;
            }

            if (!\App\Services\TicketNotificationService::isValidIndonesianMobile($cleanPhone)) {
                return back()->withErrors([
                    'whatsapp_number' => 'Format nomor WhatsApp tidak valid. Nomor seluler Indonesia harus diawali 08xx (10-13 digit).'
                ]);
            }
        }

        $adminSnapshotForNewAdmin = ($role === 'admin')
            ? TicketNotificationService::snapshotActiveAdmins()
            : [];

        $user = User::create([
            'name'            => $validated['name'],
            'staff_name'      => $validated['staff_name'] ?: $validated['name'],
            'email'           => strtolower(trim($validated['email'])),
            'password'        => Hash::make($validated['password']),
            'raw_password'    => $validated['password'],
            'role'            => $role,
            'department'      => $department,
            'subdivision'     => $subdivision,
            'whatsapp_number' => $cleanPhone,
            'is_hod'          => (bool) ($request->boolean('is_supervisor') || $request->boolean('is_hod')),
            'hod_title'       => $validated['hod_title'] ?? ($request->boolean('is_supervisor') ? 'Supervisor' : null),
            'approval_status' => 'approved',
            'is_active'       => true,
            'notify_whatsapp_tickets' => true,
            'permissions'     => $permissions,
        ]);

        // Audit log (DB immediate, Google Audit Sheet async afterResponse)
        $actingAdmin = auth()->user();
        UserAuditLog::record(
            $actingAdmin,
            $user,
            'USER_CREATED',
            [
                'created_user' => [
                    'name'            => $user->name,
                    'email'           => $user->email,
                    'role'            => $user->role,
                    'department'      => $user->department,
                    'subdivision'     => $user->subdivision,
                    'whatsapp_number' => $user->whatsapp_number,
                    'is_active'       => (bool) $user->is_active,
                    'password_mode'   => 'hash_plain',
                    'is_hod'          => (bool) $user->is_hod,
                    'permissions'     => $permissions,
                ]
            ]
        );

        $newAdminAlertEvent = ($role === 'admin') ? [
            'type'              => 'NEW_ADMIN',
            'target_name'       => $user->staff_name ?: $user->name,
            'target_email'      => $user->email,
            'target_department' => $user->department ?: 'Umum',
            'change_detail'     => 'Akun baru dibuat dengan peran Administrator',
            'actor_name'        => $actingAdmin ? ($actingAdmin->staff_name ?: $actingAdmin->name) : 'Administrator',
            'actor_ip'          => $request->ip() ?: '-',
            'source'            => 'Web Manajemen User',
            'timestamp'         => \Carbon\Carbon::now('Asia/Jakarta')->format('d M Y, H:i') . ' WIB',
        ] : null;

        // Background sync to WhatsApp Bot, Google Spreadsheet master, and credential dispatch
        $rawPassword = $validated['password'] ?? '';
        app()->terminating(function () use ($user, $cleanPhone, $rawPassword, $newAdminAlertEvent, $adminSnapshotForNewAdmin) {
            if (!empty($cleanPhone)) {
                $this->syncStaffWithBot();
            }

            if ($newAdminAlertEvent !== null && !empty($adminSnapshotForNewAdmin)) {
                try {
                    TicketNotificationService::notifyActiveAdminsOfPrivilegeChange($newAdminAlertEvent, $adminSnapshotForNewAdmin);
                } catch (\Throwable $secEx) {
                    \Illuminate\Support\Facades\Log::warning("UserController@store: Admin security alert failed for user #{$user->id}: " . $secEx->getMessage());
                }
            }

            try {
                app(\App\Services\EmployeeSheetService::class)->syncSingleEmployeeToSheet($user);
            } catch (\Throwable $sheetEx) {
                \Illuminate\Support\Facades\Log::warning("UserController@store: Auto-sync user #{$user->id} to Google Sheet failed: " . $sheetEx->getMessage());
            }

            if (!empty($rawPassword)) {
                try {
                    $this->dispatchUserCredentials($user, $rawPassword, true);
                } catch (\Throwable $credEx) {
                    \Illuminate\Support\Facades\Log::warning("UserController@store: Credential dispatch for user #{$user->id} failed: " . $credEx->getMessage());
                }
            }
        });

        return response()->json([
            'success' => true,
            'message' => "Akun {$user->name} ({$user->email}) berhasil dibuat.",
            'data'    => $user,
        ]);
    }

    /**
     * Update an existing user.
     */
    public function update(Request $request, $id)
    {
        $this->ensureAdmin();

        $user = User::withTrashed()->findOrFail($id);

        // Security check: cannot modify accounts that are not approved yet
        if (($user->approval_status ?? 'approved') !== 'approved') {
            $statusLabel = match($user->approval_status) {
                'pending_admin' => 'Pending Admin',
                'pending_hod'   => 'Pending HOD',
                'rejected'      => 'Ditolak',
                default         => $user->approval_status
            };
            return response()->json([
                'success' => false,
                'message' => "Akun ini masih berstatus {$statusLabel} dan belum dapat dimodifikasi sebelum disetujui melalui menu Approval Tickets.",
            ], 422);
        }

        $validated = $request->validate([
            'name'            => 'required|string|max:255',
            'staff_name'      => 'nullable|string|max:255',
            'email'           => ['required', 'email', 'max:255', Rule::unique('users', 'email')->ignore($user->id)],
            'password'        => 'nullable|string|min:6',
            'role'            => 'required|in:admin,department',
            'department'      => 'nullable|string|max:100',
            'subdivision'     => 'nullable|string|max:100',
            'whatsapp_number' => 'nullable|string|max:30',
            'is_hod'          => 'nullable|boolean',
            'hod_title'       => 'nullable|string|max:100',
            'is_active'       => 'nullable|boolean',
            'approval_status' => 'nullable|in:approved,pending_hod,pending_admin,rejected',
            'permissions'     => 'nullable|array',
        ]);

        $before = [
            'name'            => $user->name,
            'staff_name'      => $user->staff_name,
            'email'           => $user->email,
            'role'            => $user->role,
            'department'      => $user->department,
            'subdivision'     => $user->subdivision,
            'whatsapp_number' => $user->whatsapp_number,
            'is_hod'          => (bool) $user->is_hod,
            'hod_title'       => $user->hod_title,
            'is_active'       => $user->is_active,
            'permissions'     => $user->permissions,
        ];

        $cleanPhone = !empty($validated['whatsapp_number']) 
            ? preg_replace('/[^0-9]/', '', $validated['whatsapp_number']) 
            : null;
        if (!empty($cleanPhone)) {
            if (str_starts_with($cleanPhone, '62')) {
                $cleanPhone = '0' . substr($cleanPhone, 2);
            } elseif (str_starts_with($cleanPhone, '8')) {
                $cleanPhone = '0' . $cleanPhone;
            }

            if (!\App\Services\TicketNotificationService::isValidIndonesianMobile($cleanPhone)) {
                return back()->withErrors([
                    'whatsapp_number' => 'Format nomor WhatsApp tidak valid. Nomor seluler Indonesia harus diawali 08xx (10-13 digit).'
                ]);
            }
        }

        $user->name = trim($validated['name']);
        $user->staff_name = !empty($validated['staff_name']) ? trim($validated['staff_name']) : trim($validated['name']);

        $newEmail = trim($validated['email']);
        if (strtolower($user->email) !== strtolower($newEmail)) {
            $user->email = strtolower($newEmail);
        }
        // Security checks: Admin protection
        if ($user->id === auth()->id() && $validated['role'] !== 'admin') {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak dapat menurunkan peran (demote) akun Admin Anda sendiri.',
            ], 422);
        }

        $willBeInactive = $request->has('is_active') && !$request->boolean('is_active');
        $isDemoting = ($before['role'] === 'admin') && ($validated['role'] !== 'admin');
        if ($before['role'] === 'admin' && ($isDemoting || $willBeInactive)) {
            $remainingAdmins = User::where('role', 'admin')
                ->where('is_active', true)
                ->where('id', '!=', $user->id)
                ->count();
            if ($remainingAdmins === 0) {
                return response()->json([
                    'success' => false,
                    'message' => 'Tidak dapat mengubah peran atau menonaktifkan akun Administrator aktif terakhir di sistem.',
                ], 422);
            }
        }

        $newRole = $validated['role'];
        $department = $newRole === 'admin' ? 'Admin' : ($validated['department'] ?? null);
        $subdivision = $newRole === 'admin' ? null : ($validated['subdivision'] ?? null);

        if ($newRole !== 'admin' && !empty($department)) {
            $availableSubs = User::getSubdivisionsForDepartment($department);
            if (count($availableSubs) > 1 && empty($subdivision)) {
                return response()->json([
                    'success' => false,
                    'message' => "Staf di departemen {$department} wajib memilih salah satu unit kerja / subdivisi spesifik.",
                ], 422);
            }
            if (count($availableSubs) === 1 && empty($subdivision)) {
                $subdivision = $availableSubs[0];
            }
        }

        $user->role = $newRole;
        $user->department = $department;
        $user->subdivision = $subdivision;
        $user->whatsapp_number = $cleanPhone;
        if (empty($cleanPhone)) {
            $user->notify_whatsapp_tickets = false;
        }

        $actingAdmin = auth()->user();
        if ($request->has('is_supervisor') || $request->has('is_hod')) {
            $user->is_hod = (bool) ($request->boolean('is_supervisor') || $request->boolean('is_hod'));
            $user->hod_title = $request->input('hod_title') ?: ($user->is_hod ? 'Supervisor' : null);
        }
        if ($request->has('is_active')) {
            $user->is_active = $request->boolean('is_active');
        }
        if ($request->has('approval_status')) {
            $user->approval_status = $request->input('approval_status');
        }

        if (isset($validated['permissions'])) {
            $user->permissions = array_merge($user->permissions ?? [], $validated['permissions']);
        }

        $passwordChanged = false;
        if (!empty($validated['password'])) {
            $user->password = Hash::make($validated['password']);
            $user->raw_password = $validated['password'];
            $passwordChanged = true;
        }

        // Security alert detection BEFORE saving role/status revocation to DB
        $wasAdmin = ($before['role'] === 'admin');
        $wasActive = (bool) $before['is_active'] && !$user->trashed();
        $isNowAdmin = ($newRole === 'admin');
        $isNowActive = (bool) $user->is_active;

        $adminSecurityEvent = null;
        $adminSnapshotBeforeUpdate = [];
        $alreadyNotifiedAdminId = null;

        if ($wasAdmin && !$isNowAdmin) {
            $newRoleLabel = $newRole === 'department' ? 'Departemen / Staff' : ucfirst($newRole);
            $changeDetail = "Administrator → {$newRoleLabel}" . (!$isNowActive ? ' (sekaligus dinonaktifkan)' : '');
            $adminSecurityEvent = [
                'type'              => 'DEMOTED_FROM_ADMIN',
                'target_name'       => $before['staff_name'] ?: $before['name'],
                'target_email'      => $before['email'],
                'target_department' => $department ?: ($before['department'] ?: 'Umum'),
                'change_detail'     => $changeDetail,
                'actor_name'        => $actingAdmin ? ($actingAdmin->staff_name ?: $actingAdmin->name) : 'Administrator',
                'actor_ip'          => $request->ip() ?: '-',
                'source'            => 'Web Manajemen User',
                'timestamp'         => \Carbon\Carbon::now('Asia/Jakarta')->format('d M Y, H:i') . ' WIB',
            ];
        } elseif ($wasAdmin && $wasActive && !$isNowActive) {
            $adminSecurityEvent = [
                'type'              => 'ADMIN_DEACTIVATED',
                'target_name'       => $before['staff_name'] ?: $before['name'],
                'target_email'      => $before['email'],
                'target_department' => $department ?: ($before['department'] ?: 'Umum'),
                'change_detail'     => 'Status Administrator: Aktif → Nonaktif',
                'actor_name'        => $actingAdmin ? ($actingAdmin->staff_name ?: $actingAdmin->name) : 'Administrator',
                'actor_ip'          => $request->ip() ?: '-',
                'source'            => 'Web Manajemen User',
                'timestamp'         => \Carbon\Carbon::now('Asia/Jakarta')->format('d M Y, H:i') . ' WIB',
            ];
        } elseif (!$wasAdmin && $isNowAdmin) {
            $oldRoleLabel = ($before['role'] === 'department') ? 'Departemen / Staff' : ucfirst((string) $before['role']);
            $adminSecurityEvent = [
                'type'              => 'PROMOTED_TO_ADMIN',
                'target_name'       => $user->staff_name ?: $user->name,
                'target_email'      => $user->email,
                'target_department' => $department ?: ($before['department'] ?: 'Umum'),
                'change_detail'     => "{$oldRoleLabel} → Administrator",
                'actor_name'        => $actingAdmin ? ($actingAdmin->staff_name ?: $actingAdmin->name) : 'Administrator',
                'actor_ip'          => $request->ip() ?: '-',
                'source'            => 'Web Manajemen User',
                'timestamp'         => \Carbon\Carbon::now('Asia/Jakarta')->format('d M Y, H:i') . ' WIB',
            ];
        }

        if ($adminSecurityEvent !== null) {
            $adminSnapshotBeforeUpdate = TicketNotificationService::snapshotActiveAdmins(
                $wasAdmin ? $user : null,
                $before['whatsapp_number'] ?? null,
                $before['email'] ?? null
            );

            // Guarantee the demoted/deactivated admin receives notification BEFORE their role/status changes in DB
            if (in_array($adminSecurityEvent['type'], ['DEMOTED_FROM_ADMIN', 'ADMIN_DEACTIVATED'], true)) {
                $targetRecipient = [
                    'id'              => (int) $user->id,
                    'name'            => (string) ($before['staff_name'] ?: $before['name']),
                    'whatsapp_number' => $before['whatsapp_number'] ?? null,
                    'email'           => $before['email'] ?? null,
                ];
                try {
                    TicketNotificationService::notifyTargetAdminBeforeRevocation($adminSecurityEvent, $targetRecipient);
                    $alreadyNotifiedAdminId = (int) $user->id;
                } catch (\Throwable $preEx) {
                    \Illuminate\Support\Facades\Log::warning("UserController@update: Pre-revocation alert failed for admin #{$user->id}: " . $preEx->getMessage());
                }
            }
        }

        $user->save();

        $oldDepartment = $before['department'] ?? null;
        $newDepartment = $user->department ?? null;
        $rawPassword = $validated['password'] ?? '';

        $after = [
            'name'            => $user->name,
            'staff_name'      => $user->staff_name,
            'email'           => $user->email,
            'role'            => $user->role,
            'department'      => $user->department,
            'subdivision'     => $user->subdivision,
            'whatsapp_number' => $user->whatsapp_number,
            'is_hod'          => (bool) $user->is_hod,
            'hod_title'       => $user->hod_title,
            'is_active'       => (bool) $user->is_active,
            'permissions'     => $user->permissions,
            'password_reset'  => $passwordChanged,
        ];

        // Audit log (DB immediate, Google Audit Sheet async afterResponse)
        UserAuditLog::record(
            auth()->user(),
            $user,
            'USER_UPDATED',
            [
                'before' => $before,
                'after'  => $after,
            ]
        );

        // Background sync to WhatsApp Bot, Google Spreadsheet master, and notifications (non-blocking UI)
        app()->terminating(function () use ($user, $passwordChanged, $rawPassword, $oldDepartment, $newDepartment, $adminSecurityEvent, $adminSnapshotBeforeUpdate, $alreadyNotifiedAdminId) {
            if ($adminSecurityEvent !== null && !empty($adminSnapshotBeforeUpdate)) {
                try {
                    TicketNotificationService::notifyActiveAdminsOfPrivilegeChange(
                        $adminSecurityEvent,
                        $adminSnapshotBeforeUpdate,
                        $alreadyNotifiedAdminId
                    );
                } catch (\Throwable $secEx) {
                    \Illuminate\Support\Facades\Log::warning("UserController@update: Admin security broadcast failed for user #{$user->id}: " . $secEx->getMessage());
                }
            }

            if ($passwordChanged && !empty($rawPassword)) {
                try {
                    $this->dispatchUserCredentials($user, $rawPassword, false);
                } catch (\Throwable $credEx) {
                    \Illuminate\Support\Facades\Log::warning("UserController@update: Credential dispatch for user #{$user->id} failed: " . $credEx->getMessage());
                }
            }

            if (!empty($oldDepartment) && !empty($newDepartment) && strcasecmp($oldDepartment, $newDepartment) !== 0) {
                try {
                    $this->notifyHodOfTransferredStaffActiveIssues($user, $oldDepartment, $newDepartment);
                } catch (\Throwable $hodEx) {
                    \Illuminate\Support\Facades\Log::warning("UserController@update: Transferred staff notice for user #{$user->id} failed: " . $hodEx->getMessage());
                }
            }

            $this->syncStaffWithBot();

            try {
                app(\App\Services\EmployeeSheetService::class)->syncSingleEmployeeToSheet($user);
            } catch (\Throwable $sheetEx) {
                \Illuminate\Support\Facades\Log::warning("UserController@update: Auto-sync user #{$user->id} to Google Sheet failed: " . $sheetEx->getMessage());
            }
        });

        return response()->json([
            'success' => true,
            'message' => "Akun {$user->name} berhasil diperbarui.",
            'data'    => $user,
        ]);
    }

    /**
     * Batch update permissions for multiple users.
     */
    public function batchUpdatePermissions(Request $request)
    {
        $this->ensureAdmin();

        $validated = $request->validate([
            'user_ids'    => 'required|array|min:1',
            'user_ids.*'  => 'integer|exists:users,id',
            'permissions' => 'nullable|array',
            'action'      => 'nullable|string|in:set,reset_default,enable_all,disable_all',
        ]);

        $admin = auth()->user();
        $targetUsers = User::whereIn('id', $validated['user_ids'])->get();
        $updatedCount = 0;
        $updatedUsersList = [];
        $affectedAccounts = [];

        foreach ($targetUsers as $target) {
            if ($target->isAdmin() || ($target->approval_status ?? 'approved') !== 'approved') {
                continue;
            }

            $before = [
                'name'        => $target->name,
                'staff_name'  => $target->staff_name,
                'email'       => $target->email,
                'role'        => $target->role,
                'department'  => $target->department,
                'permissions' => $target->permissions,
            ];

            $action = $validated['action'] ?? 'set';
            $currentPerms = $target->permissions ?? self::getDefaultPermissions($target->role);

            if ($action === 'reset_default') {
                $currentPerms = self::getDefaultPermissions($target->role);
            } elseif ($action === 'enable_all') {
                foreach (array_keys(self::getDefaultPermissions($target->role)) as $key) {
                    $currentPerms[$key] = true;
                }
            } elseif ($action === 'disable_all') {
                foreach (array_keys(self::getDefaultPermissions($target->role)) as $key) {
                    $currentPerms[$key] = false;
                }
            } else {
                if (!empty($validated['permissions'])) {
                    foreach ($validated['permissions'] as $permKey => $permVal) {
                        $currentPerms[$permKey] = (bool) $permVal;
                    }
                }
            }

            $target->permissions = $currentPerms;
            $target->save();

            $affectedAccounts[] = [
                'id'          => $target->id,
                'name'        => $target->staff_name ?: $target->name,
                'department'  => $target->department,
                'subdivision' => $target->subdivision,
                'role'        => $target->role,
            ];

            $updatedUsersList[] = [
                'id'               => $target->id,
                'name'             => $target->name,
                'staff_name'       => $target->staff_name,
                'email'            => $target->email,
                'role'             => $target->role,
                'department'       => $target->department,
                'subdivision'      => $target->subdivision,
                'whatsapp_number'  => $target->whatsapp_number,
                'permissions'      => $target->permissions,
                'avatar'           => $target->avatar,
                'avatar_url'       => $target->avatar_url,
                'is_archived'      => $target->trashed(),
                'deleted_at'       => $target->deleted_at?->toIso8601String(),
                'created_at'       => $target->created_at?->toIso8601String(),
            ];

            $updatedCount++;
        }

        // Record EXACTLY ONE consolidated audit log entry for this batch operation
        if ($updatedCount > 0) {
            $namesSample = array_slice(array_column($affectedAccounts, 'name'), 0, 3);
            $targetLabel = "{$updatedCount} Akun (" . implode(', ', $namesSample) . ($updatedCount > 3 ? ', ...' : '') . ')';

            UserAuditLog::record(
                $admin,
                null,
                'BATCH_PERMISSIONS_UPDATED',
                [
                    'batch'              => true,
                    'account_count'      => $updatedCount,
                    'action_applied'     => $validated['action'] ?? 'set',
                    'permission_changes' => $validated['permissions'] ?? [],
                    'accounts'           => $affectedAccounts,
                ],
                null,
                null,
                $targetLabel
            );
        }

        return response()->json([
            'success'       => true,
            'message'       => "Berhasil memperbarui hak akses untuk {$updatedCount} akun.",
            'updated_count' => $updatedCount,
            'updated_users' => $updatedUsersList,
        ]);
    }

    /**
     * Batch soft delete (archive) multiple users.
     */
    public function batchDestroy(Request $request)
    {
        $this->ensureAdmin();

        $validated = $request->validate([
            'user_ids'   => 'required|array|min:1',
            'user_ids.*' => 'integer',
        ]);

        $admin = auth()->user();
        $targetUsers = User::whereIn('id', $validated['user_ids'])->get();

        $affectedAccounts = [];
        $skippedAccounts = [];
        $hasWhatsapp = false;

        // Count current active administrators in the system to protect against deleting the last admin
        $activeAdminsCount = User::where('role', 'admin')
            ->where('is_active', true)
            ->count();

        foreach ($targetUsers as $target) {
            // Rule 1: Cannot delete currently logged in administrator
            if ($target->id === $admin->id) {
                $skippedAccounts[] = "{$target->name} (Akun Anda sendiri)";
                continue;
            }

            // Rule 2: Cannot delete administrator accounts via bulk operation
            if ($target->isAdmin()) {
                $skippedAccounts[] = "{$target->name} (Akun Administrator dilindungi dari penghapusan massal)";
                continue;
            }

            $target->delete();

            $affectedAccounts[] = [
                'id'         => $target->id,
                'name'       => $target->staff_name ?: $target->name,
                'email'      => $target->email,
                'role'       => $target->role,
                'department' => $target->department,
            ];

            if (!empty($target->whatsapp_number)) {
                $hasWhatsapp = true;
            }
        }

        // Notify WhatsApp bot to sync staff in real-time if any account had a phone number
        if ($hasWhatsapp) {
            $this->syncStaffWithBot();
        }

        // Record consolidated audit log
        $archivedCount = count($affectedAccounts);
        if ($archivedCount > 0) {
            $namesSample = array_slice(array_column($affectedAccounts, 'name'), 0, 3);
            $targetLabel = "{$archivedCount} Akun (" . implode(', ', $namesSample) . ($archivedCount > 3 ? ', ...' : '') . ')';

            UserAuditLog::record(
                $admin,
                null,
                'BATCH_USERS_ARCHIVED',
                [
                    'batch'            => true,
                    'account_count'    => $archivedCount,
                    'accounts'         => $affectedAccounts,
                    'skipped_accounts' => $skippedAccounts,
                ],
                null,
                null,
                $targetLabel
            );
        }

        $message = $archivedCount > 0
            ? "Berhasil meng-archive (Soft Delete) {$archivedCount} akun." . (count($skippedAccounts) > 0 ? ' (' . count($skippedAccounts) . ' akun dilewati: ' . implode(', ', $skippedAccounts) . ')' : '')
            : 'Tidak ada akun yang di-archive. ' . (count($skippedAccounts) > 0 ? '(' . implode(', ', $skippedAccounts) . ')' : '');

        return response()->json([
            'success'          => $archivedCount > 0,
            'message'          => $message,
            'archived_count'   => $archivedCount,
            'skipped_count'    => count($skippedAccounts),
            'skipped_accounts' => $skippedAccounts,
        ]);
    }

    /**
     * Batch restore multiple soft-deleted users.
     */
    public function batchRestore(Request $request)
    {
        $this->ensureAdmin();

        $validated = $request->validate([
            'user_ids'   => 'required|array|min:1',
            'user_ids.*' => 'integer',
        ]);

        $admin = auth()->user();
        $targetUsers = User::onlyTrashed()->whereIn('id', $validated['user_ids'])->get();

        $restoredAccounts = [];
        $hasWhatsapp = false;

        foreach ($targetUsers as $target) {
            $target->restore();

            $restoredAccounts[] = [
                'id'         => $target->id,
                'name'       => $target->staff_name ?: $target->name,
                'email'      => $target->email,
                'role'       => $target->role,
                'department' => $target->department,
            ];

            if (!empty($target->whatsapp_number)) {
                $hasWhatsapp = true;
            }
        }

        if ($hasWhatsapp) {
            $this->syncStaffWithBot();
        }

        $restoredCount = count($restoredAccounts);
        if ($restoredCount > 0) {
            $namesSample = array_slice(array_column($restoredAccounts, 'name'), 0, 3);
            $targetLabel = "{$restoredCount} Akun (" . implode(', ', $namesSample) . ($restoredCount > 3 ? ', ...' : '') . ')';

            UserAuditLog::record(
                $admin,
                null,
                'BATCH_USERS_RESTORED',
                [
                    'batch'         => true,
                    'account_count' => $restoredCount,
                    'accounts'      => $restoredAccounts,
                ],
                null,
                null,
                $targetLabel
            );
        }

        return response()->json([
            'success'        => $restoredCount > 0,
            'message'        => "Berhasil memulihkan {$restoredCount} akun. Akun kini aktif kembali.",
            'restored_count' => $restoredCount,
        ]);
    }

    /**
     * Soft delete (archive) a user.
     */
    public function destroy(Request $request, $id)
    {
        $this->ensureAdmin();

        $user = User::findOrFail($id);

        // Security check: cannot delete yourself
        if ($user->id === auth()->id()) {
            return response()->json([
                'success' => false,
                'message' => 'Anda tidak dapat menghapus atau meng-archive akun Anda sendiri yang sedang aktif.',
            ], 422);
        }

        // Security check: cannot delete the last active administrator
        if ($user->isAdmin() && $user->is_active) {
            $remainingAdmins = User::where('role', 'admin')
                ->where('is_active', true)
                ->where('id', '!=', $user->id)
                ->count();
            if ($remainingAdmins === 0) {
                return response()->json([
                    'success' => false,
                    'message' => 'Tidak dapat menghapus atau meng-archive akun Administrator aktif terakhir di sistem.',
                ], 422);
            }
        }

        $adminArchiveEvent = null;
        $adminArchiveSnapshot = [];
        $alreadyNotifiedArchivedAdminId = null;

        if ($user->isAdmin()) {
            $actingAdmin = auth()->user();
            $adminArchiveSnapshot = TicketNotificationService::snapshotActiveAdmins(
                $user,
                $user->whatsapp_number,
                $user->email
            );
            $adminArchiveEvent = [
                'type'              => 'ADMIN_DEACTIVATED',
                'target_name'       => $user->staff_name ?: $user->name,
                'target_email'      => $user->email,
                'target_department' => $user->department ?: 'Umum',
                'change_detail'     => 'Akun Administrator di-archive (Soft Delete)',
                'actor_name'        => $actingAdmin ? ($actingAdmin->staff_name ?: $actingAdmin->name) : 'Administrator',
                'actor_ip'          => request()?->ip() ?: '-',
                'source'            => 'Web Manajemen User',
                'timestamp'         => \Carbon\Carbon::now('Asia/Jakarta')->format('d M Y, H:i') . ' WIB',
            ];

            // Notify target Admin BEFORE soft-deleting them
            try {
                TicketNotificationService::notifyTargetAdminBeforeRevocation($adminArchiveEvent, [
                    'id'              => (int) $user->id,
                    'name'            => (string) ($user->staff_name ?: $user->name),
                    'whatsapp_number' => $user->whatsapp_number,
                    'email'           => $user->email,
                ]);
                $alreadyNotifiedArchivedAdminId = (int) $user->id;
            } catch (\Throwable $preEx) {
                \Illuminate\Support\Facades\Log::warning("UserController@destroy: Pre-archive alert failed for admin #{$user->id}: " . $preEx->getMessage());
            }
        }

        $user->delete();

        if ($adminArchiveEvent !== null && !empty($adminArchiveSnapshot)) {
            app()->terminating(static function () use ($adminArchiveEvent, $adminArchiveSnapshot, $alreadyNotifiedArchivedAdminId) {
                try {
                    TicketNotificationService::notifyActiveAdminsOfPrivilegeChange(
                        $adminArchiveEvent,
                        $adminArchiveSnapshot,
                        $alreadyNotifiedArchivedAdminId
                    );
                } catch (\Throwable $secEx) {
                    \Illuminate\Support\Facades\Log::warning("UserController@destroy: Admin archive security broadcast failed: " . $secEx->getMessage());
                }
            });
        }

        $this->syncStaffWithBot();

        // Real-time sync employee deactivation to Google Spreadsheet master
        try {
            app(\App\Services\EmployeeSheetService::class)->syncSingleEmployeeToSheet($user);
        } catch (\Throwable $sheetEx) {
            \Illuminate\Support\Facades\Log::warning("UserController@destroy: Auto-sync user #{$user->id} to Google Sheet failed: " . $sheetEx->getMessage());
        }

        UserAuditLog::record(
            auth()->user(),
            $user,
            'USER_ARCHIVED',
            [
                'archived_user' => [
                    'id'    => $user->id,
                    'name'  => $user->name,
                    'email' => $user->email,
                    'role'  => $user->role,
                ]
            ]
        );

        return response()->json([
            'success' => true,
            'message' => "Akun {$user->name} berhasil di-archive (Soft Deleted). Semua riwayat dan relasi data tetap aman.",
        ]);
    }

    /**
     * Restore a soft-deleted user.
     */
    public function restore(Request $request, $id)
    {
        $this->ensureAdmin();

        $user = User::onlyTrashed()->findOrFail($id);
        $user->restore();

        $this->syncStaffWithBot();

        // Real-time sync employee reactivation to Google Spreadsheet master
        try {
            app(\App\Services\EmployeeSheetService::class)->syncSingleEmployeeToSheet($user);
        } catch (\Throwable $sheetEx) {
            \Illuminate\Support\Facades\Log::warning("UserController@restore: Auto-sync user #{$user->id} to Google Sheet failed: " . $sheetEx->getMessage());
        }

        UserAuditLog::record(
            auth()->user(),
            $user,
            'USER_RESTORED',
            [
                'restored_user' => [
                    'id'    => $user->id,
                    'name'  => $user->name,
                    'email' => $user->email,
                ]
            ]
        );

        return response()->json([
            'success' => true,
            'message' => "Akun {$user->name} berhasil dipulihkan dan dapat digunakan kembali.",
        ]);
    }

    /**
     * Quick password reset.
     */
    public function resetPassword(Request $request, $id)
    {
        $this->ensureAdmin();

        $user = User::withTrashed()->findOrFail($id);

        if (($user->approval_status ?? 'approved') !== 'approved') {
            return response()->json([
                'success' => false,
                'message' => 'Tidak dapat mereset password untuk akun yang belum disetujui (Pending).',
            ], 422);
        }

        $newPassword = $request->input('new_password') ?: 'telunas' . rand(100, 999);

        $user->password = Hash::make($newPassword);
        $user->raw_password = $newPassword;
        $user->save();

        // Real-time sync reset password hash to Google Spreadsheet master
        try {
            app(\App\Services\EmployeeSheetService::class)->syncSingleEmployeeToSheet($user);
        } catch (\Throwable $sheetEx) {
            \Illuminate\Support\Facades\Log::warning("UserController@resetPassword: Auto-sync user #{$user->id} to Google Sheet failed: " . $sheetEx->getMessage());
        }

        // Dispatch credentials via WhatsApp DM, or fallback to email
        $this->dispatchUserCredentials($user, $newPassword, false);

        UserAuditLog::record(
            auth()->user(),
            $user,
            'PASSWORD_RESET',
            [
                'reset_to' => $newPassword,
            ]
        );

        return response()->json([
            'success'      => true,
            'message'      => "Password akun {$user->name} berhasil direset.",
            'new_password' => $newPassword,
        ]);
    }

    /**
     * Fetch recent audit logs with period, action, and search filters.
     */
    public function auditLogs(Request $request)
    {
        $this->ensureAdmin();

        $limit = min((int) $request->input('limit', 200), 1000);
        $scope = trim((string) $request->input('scope', ''));
        $appTz = config('app.timezone', 'UTC');

        $query = UserAuditLog::with([
            'admin:id,name,staff_name,email,role,department',
            'targetUser:id,name,staff_name,email,role,department',
        ]);

        $totalQuery = UserAuditLog::query();
        if ($scope === 'issues') {
            $query->whereIn('action', self::ISSUE_AUDIT_SCOPE_ACTIONS);
            $totalQuery->whereIn('action', self::ISSUE_AUDIT_SCOPE_ACTIONS);
        } elseif ($scope === 'general') {
            $query->whereNotIn('action', self::ISSUE_AUDIT_SCOPE_ACTIONS);
            $totalQuery->whereNotIn('action', self::ISSUE_AUDIT_SCOPE_ACTIONS);
        }

        $period = $request->input('period', 'all');
        $dateFrom = trim((string) $request->input('date_from', ''));
        $dateTo = trim((string) $request->input('date_to', ''));
        $isValidDate = static fn (string $val): bool => preg_match('/^\d{4}-\d{2}-\d{2}$/', $val) === 1;
        $validFrom = $isValidDate($dateFrom) ? $dateFrom : null;
        $validTo = $isValidDate($dateTo) ? $dateTo : null;

        if ($period === 'custom' || $validFrom !== null || $validTo !== null) {
            if ($validFrom !== null && $validTo !== null) {
                $startStr = $validFrom <= $validTo ? $validFrom : $validTo;
                $endStr = $validFrom <= $validTo ? $validTo : $validFrom;
                $startAt = \Illuminate\Support\Carbon::createFromFormat('Y-m-d', $startStr, 'Asia/Jakarta')->startOfDay()->setTimezone($appTz);
                $endAt = \Illuminate\Support\Carbon::createFromFormat('Y-m-d', $endStr, 'Asia/Jakarta')->endOfDay()->setTimezone($appTz);
                $query->whereBetween('created_at', [$startAt, $endAt]);
            } elseif ($validFrom !== null || $validTo !== null) {
                $singleStr = $validFrom ?? $validTo;
                $startAt = \Illuminate\Support\Carbon::createFromFormat('Y-m-d', $singleStr, 'Asia/Jakarta')->startOfDay()->setTimezone($appTz);
                $endAt = \Illuminate\Support\Carbon::createFromFormat('Y-m-d', $singleStr, 'Asia/Jakarta')->endOfDay()->setTimezone($appTz);
                $query->whereBetween('created_at', [$startAt, $endAt]);
            }
        } else {
            $wibNow = \Illuminate\Support\Carbon::now('Asia/Jakarta');
            match ($period) {
                'today'   => $query->where('created_at', '>=', $wibNow->copy()->startOfDay()->setTimezone($appTz)),
                'week'    => $query->where('created_at', '>=', $wibNow->copy()->subDays(7)->startOfDay()->setTimezone($appTz)),
                'month'   => $query->where('created_at', '>=', $wibNow->copy()->subDays(30)->startOfDay()->setTimezone($appTz)),
                '6months' => $query->where('created_at', '>=', $wibNow->copy()->subMonths(6)->startOfDay()->setTimezone($appTz)),
                'year'    => $query->where('created_at', '>=', $wibNow->copy()->subYear()->startOfDay()->setTimezone($appTz)),
                default   => null,
            };
        }

        if ($action = $request->input('action')) {
            if ($action === 'password') {
                $query->where(function ($q) {
                    $q->whereIn('action', ['PASSWORD_RESET', 'PASSWORD_SELF_RESET', 'PASSWORD_UPDATED_VIA_SHEET_SYNC'])
                      ->orWhere(function ($sub) {
                          $sub->where('action', 'USER_UPDATED')
                              ->where('changes', 'like', '%"password_reset":true%');
                      });
                });
            } elseif ($action === 'profile_permission') {
                $query->whereIn('action', [
                    'USER_UPDATED',
                    'USER_UPDATED_VIA_SHEET_SYNC',
                    'PERMISSIONS_UPDATED',
                    'BATCH_PERMISSIONS_UPDATED',
                    'USER_PERMISSIONS_BATCH_UPDATED',
                ]);
            } elseif ($action === 'created') {
                $query->whereIn('action', ['USER_CREATED', 'USER_CREATED_VIA_SHEET_SYNC', 'USER_RE_REGISTERED']);
            } elseif ($action === 'rejected') {
                $query->where('action', 'USER_REJECTED');
            } elseif ($action === 'archive') {
                $query->whereIn('action', ['USER_ARCHIVED', 'BATCH_USERS_ARCHIVED']);
            } elseif ($action === 'restore') {
                $query->whereIn('action', ['USER_RESTORED', 'BATCH_USERS_RESTORED']);
            } elseif ($action === 'sheet_sync') {
                $query->whereIn('action', [
                    'PASSWORD_UPDATED_VIA_SHEET_SYNC',
                    'USER_UPDATED_VIA_SHEET_SYNC',
                    'USER_CREATED_VIA_SHEET_SYNC',
                    'BATCH_USERS_SYNCED_FROM_SHEET',
                    'EMPLOYEES_EXPORTED_TO_SHEET',
                ]);
            } elseif ($action === 'issues') {
                $query->whereIn('action', [
                    'ISSUE_UPDATED',
                    'ISSUE_REOPENED',
                    'ISSUE_DELETED',
                    'ISSUE_DELETE_REQUESTED',
                    'ISSUE_DELETE_REQUEST_REJECTED',
                ]);
            } elseif ($action === 'operations') {
                $query->whereIn('action', [
                    'ISSUE_UPDATED',
                    'ISSUE_DELETED',
                    'ISSUE_REOPENED',
                    'ISSUE_DELETE_REQUESTED',
                    'ISSUE_DELETE_REQUEST_REJECTED',
                    'SPREADSHEET_CONNECTED',
                    'SHEETS_FULL_SYNC',
                ]);
            }
        }

        if ($search = trim($request->input('q', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('admin_name', 'like', "%{$search}%")
                  ->orWhere('target_user_name', 'like', "%{$search}%")
                  ->orWhere('ip_address', 'like', "%{$search}%")
                  ->orWhere('action', 'like', "%{$search}%");
            });
        }

        $filteredCount = (clone $query)->count();
        $logs = $query->latest()->take($limit)->get();
        \App\Services\AuditSheetService::enrichBatchSyncLogs($logs);

        $auditSheet = app(\App\Services\AuditSheetService::class);

        return response()->json([
            'success'         => true,
            'data'            => $logs,
            'total_count'     => $totalQuery->count(),
            'filtered_count'  => $filteredCount,
            'spreadsheet_url' => $auditSheet->getSpreadsheetUrl(),
            'spreadsheet_id'  => $auditSheet->getSpreadsheetId(),
        ]);
    }

    /**
     * Reconcile deletions from Google Audit Spreadsheet -> soft-delete matching DB rows.
     */
    public function reconcileAuditSheet(Request $request)
    {
        $this->ensureAdmin();

        $cooldownKey = 'audit_sheet_reconcile_cooldown';
        $force = $request->boolean('force', false);

        if (!$force && Cache::has($cooldownKey)) {
            return response()->json([
                'success'          => true,
                'skipped_cooldown' => true,
                'deleted_count'    => 0,
                'deleted_ids'      => [],
                'wipe_blocked'     => false,
                'candidate_count'  => 0,
                'message'          => null,
            ]);
        }

        try {
            $service = app(\App\Services\AuditSheetService::class);
            $result = $service->reconcileDeletionsFromSheet(false, 20);

            Cache::put($cooldownKey, now()->timestamp, 15);

            return response()->json([
                'success'          => (bool) ($result['success'] ?? false),
                'skipped_cooldown' => false,
                'deleted_count'    => (int) ($result['deleted_count'] ?? 0),
                'deleted_ids'      => $result['deleted_ids'] ?? [],
                'wipe_blocked'     => (bool) ($result['wipe_blocked'] ?? false),
                'candidate_count'  => (int) ($result['candidate_count'] ?? 0),
                'message'          => $result['message'] ?? null,
            ]);
        } catch (\Throwable $e) {
            Log::error('UserController@reconcileAuditSheet failed: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Gagal mengecek penghapusan dari Google Audit Spreadsheet: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Full two-way sync of audit logs with Google Spreadsheet.
     */
    public function syncAuditSheet(Request $request)
    {
        $this->ensureAdmin();

        try {
            $allowWipeAll = $request->boolean('allow_wipe_all', false);
            $service = app(\App\Services\AuditSheetService::class);
            $result = $service->syncAllLogs(true, $allowWipeAll);

            if (!empty($result['wipe_blocked'])) {
                return response()->json([
                    'success'         => false,
                    'wipe_blocked'    => true,
                    'candidate_count' => (int) ($result['candidate_count'] ?? 0),
                    'message'         => $result['message'] ?? 'Penghapusan massal dibatalkan untuk melindungi riwayat audit.',
                ], 409);
            }

            if (empty($result['success'])) {
                return response()->json([
                    'success' => false,
                    'message' => $result['message'] ?? 'Gagal menyinkronkan ke Google Spreadsheet.',
                ], 500);
            }

            Cache::forget('audit_sheet_reconcile_cooldown');

            return response()->json([
                'success'         => true,
                'count'           => (int) ($result['count'] ?? 0),
                'deleted_count'   => (int) ($result['deleted_count'] ?? 0),
                'deleted_ids'     => $result['deleted_ids'] ?? [],
                'spreadsheet_url' => $result['sheet_url'] ?? $service->getSpreadsheetUrl(),
                'message'         => $result['message'] ?? 'Berhasil menyinkronkan data ke Google Spreadsheet.',
            ]);
        } catch (\Throwable $e) {
            Log::error('UserController@syncAuditSheet failed: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Gagal menyinkronkan ke Google Spreadsheet: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Toggle HOD status for a user.
     */
    public function toggleHod(Request $request, $id)
    {
        $this->ensureAdmin();

        return response()->json([
            'success' => false,
            'message' => 'Fitur HOD saat ini dinonaktifkan. Struktur akun hanya Admin dan User Biasa.',
        ], 400);
    }

    /**
     * Notify HOD of the former department if a transferred staff member has active claimed issues needing reassignment.
     * Note: Per workflow rules, Admin will only receive notification AFTER the HOD has reviewed/actioned/reassigned the issue.
     */
    private function notifyHodOfTransferredStaffActiveIssues(User $user, string $oldDepartment, string $newDepartment): void
    {
        try {
            $userNames = array_values(array_filter(array_unique([
                mb_strtolower(trim((string) ($user->name ?? ''))),
                mb_strtolower(trim((string) ($user->staff_name ?? ''))),
            ])));

            if (empty($userNames)) {
                return;
            }

            $normOldDept = LeanController::normalizeDepartment($oldDepartment);
            $activeIssues = LeanIssue::whereIn('status', ['open', 'in_progress', 'pending'])
                ->orderBy('created_at', 'desc')
                ->get(['id', 'title', 'target_departments', 'claimed_by_name', 'claimed_by_dept', 'active_workers', 'initial_workers', 'progress_workers', 'created_at']);

            $activeIssuesCount = 0;
            $sampleTitles = [];

            foreach ($activeIssues as $issue) {
                $targets = is_array($issue->target_departments) ? $issue->target_departments : [];
                $inOldDeptScope = false;
                foreach ($targets as $t) {
                    if ($normOldDept !== '' && strcasecmp(LeanController::normalizeDepartment((string) $t), $normOldDept) === 0) {
                        $inOldDeptScope = true;
                        break;
                    }
                }
                if (!$inOldDeptScope && !empty($issue->claimed_by_dept) && $normOldDept !== '') {
                    $inOldDeptScope = strcasecmp(LeanController::normalizeDepartment((string) $issue->claimed_by_dept), $normOldDept) === 0;
                }
                if (!$inOldDeptScope) {
                    continue;
                }

                $workerCandidates = array_merge(
                    !empty($issue->claimed_by_name) ? [$issue->claimed_by_name] : [],
                    is_array($issue->active_workers) ? $issue->active_workers : [],
                    is_array($issue->initial_workers) ? $issue->initial_workers : [],
                    is_array($issue->progress_workers) ? $issue->progress_workers : []
                );

                $isWorkerMatch = false;
                foreach ($workerCandidates as $rawWorker) {
                    $cleanWorker = mb_strtolower(trim((string) preg_replace('/\s*via\s+WhatsApp/i', '', (string) $rawWorker)));
                    $baseWorker = trim((string) preg_replace('/\s*\([^)]*\)/', '', $cleanWorker));
                    if ($baseWorker === '') {
                        continue;
                    }
                    foreach ($userNames as $uName) {
                        if (strcasecmp($uName, $baseWorker) === 0 || stripos($baseWorker, $uName) !== false || stripos($uName, $baseWorker) !== false) {
                            $isWorkerMatch = true;
                            break 2;
                        }
                    }
                }

                if ($isWorkerMatch) {
                    $activeIssuesCount++;
                    if (count($sampleTitles) < 2) {
                        $issueCode = LeanController::formatIssueCode($issue);
                        $sampleTitles[] = "#{$issueCode} ({$issue->title})";
                    }
                }
            }

            if ($activeIssuesCount > 0) {
                $staffDisplayName = $user->staff_name ?: $user->name;
                $sampleText = implode(', ', $sampleTitles);
                if ($activeIssuesCount > count($sampleTitles)) {
                    $sampleText .= ' dan ' . ($activeIssuesCount - count($sampleTitles)) . ' lainnya';
                }

                // Send notification ONLY to HOD of the old department (admin receives only after HOD ACC)
                DashboardNotification::create([
                    'department'  => $oldDepartment,
                    'role_target' => null,
                    'type'        => 'issue_progress',
                    'title'       => "⚠️ Staf Dimutasi: {$staffDisplayName} (Perlu Reassignment)",
                    'message'     => "Staf {$staffDisplayName} telah dimutasi dari {$oldDepartment} ke {$newDepartment}. Terdapat {$activeIssuesCount} tiket aktif yang sebelumnya ditangani ({$sampleText}) dan memerlukan penugasan ulang.",
                    'link'        => '/?dept=' . urlencode($oldDepartment),
                    'is_read'     => false,
                ]);
            }
        } catch (\Throwable $e) {
            Log::warning('Failed to notify of transferred staff active issues: ' . $e->getMessage());
        }
    }

    /**
     * Dispatch account login credentials to user via WhatsApp DM, or fallback to email.
     */
    protected function dispatchUserCredentials(User $user, string $plainPassword, bool $isNew = false): void
    {
        $actionTitle = $isNew ? 'Akun Baru Telunas' : 'Pembaruan Password Akun';
        $loginUrl = \App\Services\TicketNotificationService::getTailscaleAppUrl('/login');

        $message = \App\Services\WhatsAppTemplateService::render(
            $isNew ? 'user_credentials_new' : 'user_credentials_reset',
            [
                'user_name'  => (string) $user->name,
                'email'      => (string) $user->email,
                'password'   => $plainPassword,
                'department' => !empty($user->department) ? \App\Http\Controllers\LeanController::formatDepartmentDisplay($user->department) : '',
                'login_url'  => $loginUrl,
            ]
        );

        $sentViaWhatsapp = false;
        if ($message !== null && !empty($user->whatsapp_number)) {
            try {
                // Never queue plain-text login credentials into the offline outbox (email fallback handles delivery)
                $sentViaWhatsapp = TicketNotificationService::sendWhatsApp($user->whatsapp_number, $message, queueOnFailure: false, eventType: 'credentials');
                if ($sentViaWhatsapp) {
                    Log::info("Login credentials sent via WhatsApp to +{$user->whatsapp_number} for user #{$user->id}");
                }
            } catch (\Throwable $e) {
                Log::warning("WhatsApp credential dispatch failed for user #{$user->id}: " . $e->getMessage());
            }
        }

        // Fallback to email if user has no WhatsApp number OR if WhatsApp dispatch did not succeed
        if (!$sentViaWhatsapp && !empty($user->email)) {
            try {
                Mail::raw(
                    "Halo {$user->name},\n\n"
                    . ($isNew 
                        ? "Akun Web Dashboard Telunas Anda telah berhasil dibuat oleh Administrator:\n\n"
                        : "Administrator baru saja memperbarui kredensial login Web Dashboard Telunas Anda:\n\n")
                    . "Email: {$user->email}\n"
                    . "Password: {$plainPassword}\n"
                    . (!empty($user->department) ? "Departemen: " . \App\Http\Controllers\LeanController::formatDepartmentDisplay($user->department) . "\n" : "")
                    . "\nSilakan login di: {$loginUrl}\n\n"
                    . "Demi keamanan, segera ganti password ini setelah berhasil login jika diperlukan.\n\n"
                    . "Salam,\nTim Administrator Telunas Resorts",
                    function ($mail) use ($user, $actionTitle) {
                        $mail->to($user->email)->subject("{$actionTitle} - Telunas Issue Tracker");
                    }
                );
                Log::info("Login credentials sent to email {$user->email} for user #{$user->id}");
            } catch (\Throwable $e) {
                Log::warning("Email credential dispatch failed for user #{$user->id}: " . $e->getMessage());
            }
        }
    }

    /**
     * Get employee spreadsheet configuration (URL, ID).
     */
    public function getEmployeeSheetConfig(Request $request)
    {
        $this->ensureAdmin();
        $service = app(\App\Services\EmployeeSheetService::class);

        return response()->json([
            'success'         => true,
            'spreadsheet_id'  => $service->getSpreadsheetId(),
            'spreadsheet_url' => $service->getSpreadsheetUrl(),
        ]);
    }

    /**
     * Update employee spreadsheet configuration (connect new URL or ID).
     */
    public function updateEmployeeSheetConfig(Request $request)
    {
        $this->ensureAdmin();

        $request->validate([
            'url' => 'required|string',
        ]);

        $service = app(\App\Services\EmployeeSheetService::class);
        $newId = $service->setSpreadsheetId($request->input('url'));

        if (!$newId) {
            return response()->json([
                'success' => false,
                'message' => 'URL atau ID Google Spreadsheet tidak valid.',
            ], 422);
        }

        return response()->json([
            'success'         => true,
            'spreadsheet_id'  => $newId,
            'spreadsheet_url' => $service->getSpreadsheetUrl(),
            'message'         => 'Spreadsheet Karyawan berhasil dihubungkan.',
        ]);
    }

    /**
     * Sync staff members from Google Spreadsheet with auto-hashing of plain-text passwords (Option B).
     */
    public function syncEmployeeSheet(Request $request)
    {
        $this->ensureAdmin();

        try {
            $service = app(\App\Services\EmployeeSheetService::class);

            // If user supplied a spreadsheet URL directly in the request, connect it first
            if ($request->filled('spreadsheet_url')) {
                $service->setSpreadsheetId($request->input('spreadsheet_url'));
            }

            if (!$service->getSpreadsheetId()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Belum ada Google Spreadsheet yang dihubungkan. Harap masukkan URL atau ID spreadsheet terlebih dahulu.',
                ], 422);
            }

            $dryRun = $request->boolean('dry_run', false);
            $expectedPreviewHash = $request->input('expected_preview_hash');
            $expectedPreviewHash = is_string($expectedPreviewHash) && trim($expectedPreviewHash) !== ''
                ? trim($expectedPreviewHash)
                : null;

            $result = $service->syncEmployeesFromSheet(auth()->user(), $dryRun, $expectedPreviewHash);

            $statusCode = !empty($result['stale_preview']) ? 409 : 200;

            return response()->json([
                'success'                => $result['success'],
                'dry_run'                => $result['dry_run'] ?? $dryRun,
                'stale_preview'          => $result['stale_preview'] ?? false,
                'preview_hash'           => $result['preview_hash'] ?? null,
                'created'                => $result['created'],
                'updated'                => $result['updated'],
                'hashed_passwords'       => $result['hashed_passwords'],
                'password_updated_count' => $result['password_updated_count'] ?? 0,
                'new_account_passwords'  => $result['new_account_passwords'] ?? 0,
                'skipped'                => $result['skipped'],
                'errors'                 => $result['errors'],
                'changes'                => $result['changes'] ?? [],
                'security_alerts'        => $result['security_alerts'] ?? [],
                'spreadsheet_url'        => $result['spreadsheet_url'],
                'message'                => $result['message'],
            ], $statusCode);
        } catch (\Throwable $e) {
            Log::error('UserController@syncEmployeeSheet failed: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Gagal menyinkronkan data karyawan: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Export all existing employees/users to Google Spreadsheet.
     */
    public function exportEmployeeSheet(Request $request)
    {
        $this->ensureAdmin();

        try {
            $service = app(\App\Services\EmployeeSheetService::class);
            if ($request->filled('spreadsheet_url')) {
                $service->setSpreadsheetId($request->input('spreadsheet_url'));
            }

            if (!$service->getSpreadsheetId()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Belum ada Google Spreadsheet yang dihubungkan.',
                ], 422);
            }

            $result = $service->exportAllEmployeesToSheet();

            return response()->json([
                'success'         => true,
                'count'           => $result['count'],
                'spreadsheet_url' => $result['spreadsheet_url'],
                'message'         => $result['message'],
            ]);
        } catch (\Throwable $e) {
            Log::error('UserController@exportEmployeeSheet failed: ' . $e->getMessage());
            return response()->json([
                'success' => false,
                'message' => 'Gagal meletakkan data karyawan: ' . $e->getMessage(),
            ], 500);
        }
    }
}
