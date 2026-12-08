<?php

namespace App\Services;

use App\Http\Controllers\LeanController;
use App\Http\Controllers\UserController;
use App\Models\User;
use App\Models\UserAuditLog;
use Carbon\Carbon;
use Google\Client;
use Google\Service\Sheets;
use Google\Service\Sheets\BatchUpdateSpreadsheetRequest;
use Google\Service\Sheets\BatchUpdateValuesRequest;
use Google\Service\Sheets\Request;
use Google\Service\Sheets\ValueRange;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class EmployeeSheetService
{
    public const SHEET_TAB_NAME = 'Data Karyawan';

    private ?Sheets $sheets = null;
    private ?string $spreadsheetId = null;
    private string $configPath;

    public function __construct()
    {
        $this->configPath = storage_path('app/employee_spreadsheet_config.json');
        $this->spreadsheetId = $this->loadConfiguredSpreadsheetId();
    }

    /**
     * Determine whether Google Sheets synchronization is enabled.
     */
    protected function isSyncEnabled(): bool
    {
        return (bool) config('telunas.google_sheets.sync_enabled', true);
    }

    /**
     * Load spreadsheet ID from persistent storage or config fallback.
     */
    private function loadConfiguredSpreadsheetId(): ?string
    {
        if (File::exists($this->configPath)) {
            try {
                $content = json_decode(File::get($this->configPath), true);
                if (!empty($content['spreadsheet_id'])) {
                    return trim($content['spreadsheet_id']);
                }
            } catch (\Throwable $e) {
                Log::warning('EmployeeSheetService: Failed parsing employee_spreadsheet_config.json: ' . $e->getMessage());
            }
        }

        $fromConfig = config('services.google.employee_spreadsheet_id') ?: env('GOOGLE_EMPLOYEE_SPREADSHEET_ID');
        return !empty($fromConfig) ? trim($fromConfig) : null;
    }

    /**
     * Save/update spreadsheet ID or URL into local config.
     */
    public function setSpreadsheetId(string $urlOrId): ?string
    {
        $id = self::extractSpreadsheetId($urlOrId);
        if (!$id) {
            return null;
        }

        $this->spreadsheetId = $id;
        File::ensureDirectoryExists(dirname($this->configPath));
        File::put($this->configPath, json_encode([
            'spreadsheet_id' => $id,
            'updated_at'     => Carbon::now('Asia/Jakarta')->toIso8601String(),
        ], JSON_PRETTY_PRINT));

        return $id;
    }

    /**
     * Extract spreadsheet ID from URL or raw ID.
     */
    public static function extractSpreadsheetId(?string $input): ?string
    {
        if (empty($input)) {
            return null;
        }
        $input = trim($input);
        if (preg_match('/spreadsheets\/d\/([a-zA-Z0-9-_]+)/', $input, $matches)) {
            return $matches[1];
        }
        if (preg_match('/^[a-zA-Z0-9-_]{20,}$/', $input)) {
            return $input;
        }
        return null;
    }

    public function getSpreadsheetId(): ?string
    {
        return $this->spreadsheetId;
    }

    public function getSpreadsheetUrl(): ?string
    {
        if (!$this->spreadsheetId) {
            return null;
        }
        return "https://docs.google.com/spreadsheets/d/{$this->spreadsheetId}/edit?usp=sharing";
    }

    /**
     * Obtain Google Sheets service client.
     */
    private function getSheetsService(): Sheets
    {
        if ($this->sheets === null) {
            $client = new Client();
            $credentialsPath = storage_path(config('services.google.credentials_path', 'app/google-credentials.json'));
            if (!File::exists($credentialsPath)) {
                throw new \RuntimeException("Google credentials file not found at: {$credentialsPath}");
            }
            $client->setAuthConfig($credentialsPath);
            $client->addScope([Sheets::SPREADSHEETS]);
            $this->sheets = new Sheets($client);
        }

        return $this->sheets;
    }

    /**
     * Standard 11-column headers for Employee Master Spreadsheet (A-K).
     */
    public static function getHeaders(): array
    {
        return [
            'Nama Lengkap',
            'Departemen',
            'Nomor WhatsApp',
            'Email',
            'Password',
            'Role',
            'Subdivisi',
            'Status Akun',
            'Status Sinkronisasi',
            'Tanggal Dibuat',
            'Dibuat Oleh',
        ];
    }

    /**
     * Format user creation timestamp in WIB (dd/mm/YYYY HH:ii WIB).
     */
    public static function formatCreatedAtWib($createdAt): string
    {
        if (empty($createdAt)) {
            return '-';
        }
        try {
            return Carbon::parse($createdAt)->timezone('Asia/Jakarta')->format('d/m/Y H:i') . ' WIB';
        } catch (\Throwable $e) {
            Log::warning('EmployeeSheetService: Failed formatting created_at timestamp: ' . $e->getMessage());
            return '-';
        }
    }

    /**
     * Batch-resolve account creator names from UserAuditLog in 1 DB query (no N+1).
     *
     * @param  array<int>  $userIds
     * @return array<int, string>
     */
    public static function resolveCreatorsMap(array $userIds = []): array
    {
        $query = UserAuditLog::whereIn('action', ['USER_CREATED', 'USER_CREATED_VIA_SHEET_SYNC'])
            ->whereNotNull('target_user_id')
            ->orderBy('id', 'asc');

        if (!empty($userIds)) {
            $query->whereIn('target_user_id', $userIds);
        }

        $logs = $query->get(['target_user_id', 'admin_name']);
        $map = [];
        foreach ($logs as $log) {
            $uid = (int) $log->target_user_id;
            if (!isset($map[$uid]) && !empty($log->admin_name)) {
                $map[$uid] = trim((string) $log->admin_name);
            }
        }

        return $map;
    }

    /**
     * Resolve creator name for a single user from UserAuditLog with safe fallback.
     */
    public static function resolveCreatorNameForUser(User $user, ?string $fallbackActor = null): string
    {
        $map = self::resolveCreatorsMap([(int) $user->id]);
        if (!empty($map[(int) $user->id])) {
            return $map[(int) $user->id];
        }

        if (!empty($fallbackActor)) {
            return trim($fallbackActor);
        }

        return 'Sistem / Data Awal';
    }

    /**
     * Ensure the target tab exists and headers are styled (cached 24h per spreadsheet ID to avoid 3 extra API calls per sync/edit).
     */
    public function ensureSheetAndHeaders(bool $forceRefresh = false): string
    {
        if (!$this->spreadsheetId) {
            throw new \RuntimeException('Spreadsheet ID belum dikonfigurasi. Hubungkan spreadsheet terlebih dahulu.');
        }

        $cacheKey = "employee_sheet_header_ready_v4:{$this->spreadsheetId}";
        if (!$forceRefresh) {
            $cachedTitle = Cache::get($cacheKey);
            if (is_string($cachedTitle) && $cachedTitle !== '') {
                return $cachedTitle;
            }
        }

        $service = $this->getSheetsService();
        $meta = $service->spreadsheets->get($this->spreadsheetId);
        $sheets = $meta->getSheets();

        $targetTitle = null;
        $targetGid = null;

        // Check if tab "Data Karyawan" already exists
        foreach ($sheets as $s) {
            $prop = $s->getProperties();
            if (strcasecmp($prop->getTitle(), self::SHEET_TAB_NAME) === 0) {
                $targetTitle = $prop->getTitle();
                $targetGid = (int) $prop->getSheetId();
                break;
            }
        }

        // If tab doesn't exist, check first tab or add a new sheet
        if (!$targetTitle && !empty($sheets)) {
            $firstSheet = $sheets[0]->getProperties();
            $firstTitle = $firstSheet->getTitle();
            if (strcasecmp($firstTitle, 'Sheet1') === 0 || count($sheets) === 1) {
                // Rename Sheet1 to Data Karyawan
                $targetTitle = self::SHEET_TAB_NAME;
                $targetGid = (int) $firstSheet->getSheetId();
                $renameReq = new Request([
                    'updateSheetProperties' => [
                        'properties' => [
                            'sheetId' => $targetGid,
                            'title'   => self::SHEET_TAB_NAME,
                        ],
                        'fields' => 'title',
                    ],
                ]);
                $service->spreadsheets->batchUpdate($this->spreadsheetId, new BatchUpdateSpreadsheetRequest([
                    'requests' => [$renameReq],
                ]));
            } else {
                // Add new sheet tab
                $addReq = new Request([
                    'addSheet' => [
                        'properties' => [
                            'title' => self::SHEET_TAB_NAME,
                        ],
                    ],
                ]);
                $resp = $service->spreadsheets->batchUpdate($this->spreadsheetId, new BatchUpdateSpreadsheetRequest([
                    'requests' => [$addReq],
                ]));
                $newSheet = $resp->getReplies()[0]->getAddSheet();
                $targetTitle = self::SHEET_TAB_NAME;
                $targetGid = (int) $newSheet->getProperties()->getSheetId();
            }
        }

        // Write header row A1:K1
        $headerValues = [self::getHeaders()];
        $body = new ValueRange(['values' => $headerValues]);
        $service->spreadsheets_values->update(
            $this->spreadsheetId,
            "{$targetTitle}!A1:K1",
            $body,
            ['valueInputOption' => 'USER_ENTERED']
        );

        // Format Header: Emerald Green (#065f46), bold white text, centered
        $formatReq = new Request([
            'repeatCell' => [
                'range' => [
                    'sheetId'          => $targetGid,
                    'startRowIndex'    => 0,
                    'endRowIndex'      => 1,
                    'startColumnIndex' => 0,
                    'endColumnIndex'   => 11,
                ],
                'cell' => [
                    'userEnteredFormat' => [
                        'backgroundColor' => [
                            'red'   => 0.024, // #065f46
                            'green' => 0.373,
                            'blue'  => 0.275,
                        ],
                        'textFormat' => [
                            'bold'            => true,
                            'foregroundColor' => ['red' => 1.0, 'green' => 1.0, 'blue' => 1.0],
                            'fontSize'        => 10,
                        ],
                        'horizontalAlignment' => 'CENTER',
                        'verticalAlignment'   => 'MIDDLE',
                    ],
                ],
                'fields' => 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
            ],
        ]);

        // Enforce strict dropdown validation ('staff' / 'admin') on Column F (Role) from Row 2 onward
        $roleValidationReq = new Request([
            'setDataValidation' => [
                'range' => [
                    'sheetId'          => $targetGid,
                    'startRowIndex'    => 1, // Row 2 onward
                    'startColumnIndex' => 5, // Column F (0-indexed)
                    'endColumnIndex'   => 6,
                ],
                'rule' => [
                    'condition' => [
                        'type'   => 'ONE_OF_LIST',
                        'values' => [
                            ['userEnteredValue' => 'staff'],
                            ['userEnteredValue' => 'admin'],
                        ],
                    ],
                    'inputMessage' => 'Pilih peran akun: staff atau admin',
                    'strict'       => true,
                    'showCustomUi' => true,
                ],
            ],
        ]);

        // Enforce strict dropdown validation ('Aktif' / 'Nonaktif') on Column H (Status Akun) from Row 2 onward
        $statusValidationReq = new Request([
            'setDataValidation' => [
                'range' => [
                    'sheetId'          => $targetGid,
                    'startRowIndex'    => 1, // Row 2 onward
                    'startColumnIndex' => 7, // Column H (0-indexed)
                    'endColumnIndex'   => 8,
                ],
                'rule' => [
                    'condition' => [
                        'type'   => 'ONE_OF_LIST',
                        'values' => [
                            ['userEnteredValue' => 'Aktif'],
                            ['userEnteredValue' => 'Nonaktif'],
                        ],
                    ],
                    'inputMessage' => 'Pilih status akun: Aktif atau Nonaktif',
                    'strict'       => true,
                    'showCustomUi' => true,
                ],
            ],
        ]);

        try {
            $service->spreadsheets->batchUpdate($this->spreadsheetId, new BatchUpdateSpreadsheetRequest([
                'requests' => [$formatReq, $roleValidationReq, $statusValidationReq],
            ]));
        } catch (\Throwable $e) {
            Log::warning('EmployeeSheetService header format & column validations warning: ' . $e->getMessage());
        }

        Cache::put($cacheKey, $targetTitle, now()->addHours(24));

        return $targetTitle;
    }

    /**
     * Normalize WhatsApp phone number into standard Telunas 628... format.
     */
    public static function normalizePhoneNumber(?string $phone): ?string
    {
        if (empty($phone)) {
            return null;
        }
        $clean = preg_replace('/[^\d]/', '', (string) $phone);
        if (empty($clean)) {
            return null;
        }
        if (str_starts_with($clean, '0')) {
            $clean = '62' . substr($clean, 1);
        } elseif (str_starts_with($clean, '8')) {
            $clean = '628' . substr($clean, 1);
        }
        return $clean;
    }

    /**
     * Check if a string is already a valid Bcrypt hash.
     */
    public static function isBcryptHash(?string $value): bool
    {
        if (empty($value)) {
            return false;
        }
        $val = trim((string) $value);
        // Standard Bcrypt pattern: $2y$10$..., $2a$..., $2b$... (60 chars)
        return (bool) preg_match('/^\$2[ayb]\$\d{2}\$[A-Za-z0-9\.\/]{53}$/', $val);
    }

    /**
     * Normalize internal DB role ('admin' | 'department' | 'staff') into Google Sheet Column F value ('admin' | 'staff').
     */
    public static function toSheetRole(?string $role): string
    {
        return strtolower(trim((string) $role)) === 'admin' ? 'admin' : 'staff';
    }

    /**
     * Format role code into human-readable Indonesian label.
     */
    private static function formatRoleLabel(?string $role): string
    {
        $r = strtolower(trim((string) $role));
        if ($r === 'admin') {
            return 'Administrator';
        }
        if ($r === 'department' || $r === 'staff' || $r === '') {
            return 'Staff';
        }
        return ucfirst($r);
    }

    /**
     * Sync staff members from the Google Spreadsheet (Option B: Bcrypt hash written back).
     *
     * Supports two-step Dry-Run Preview ($dryRun = true) and anti-tamper hash verification
     * ($expectedPreviewHash) so admins can inspect every change—especially role escalations
     * to Administrator—before writing to the database.
     */
    public function syncEmployeesFromSheet(
        ?User $actingAdmin = null,
        bool $dryRun = false,
        ?string $expectedPreviewHash = null
    ): array {
        if (!$this->isSyncEnabled()) {
            return [
                'success' => false,
                'skipped' => true,
                'message' => 'Google Sheets sync is disabled (GOOGLE_SHEETS_SYNC_ENABLED=false).',
            ];
        }

        $tabName = $this->ensureSheetAndHeaders();
        $service = $this->getSheetsService();

        // Read all rows from A2 to I
        $range = "{$tabName}!A2:I";
        $response = $service->spreadsheets_values->get($this->spreadsheetId, $range);
        $rows = $response->getValues() ?: [];

        $plannedCreated = 0;
        $plannedUpdated = 0;
        $plannedHashed = 0;
        $plannedPasswordUpdates = 0;
        $plannedNewAccountPasswords = 0;
        $skipped = 0;
        $errors = [];
        $updatesToSheet = []; // Array of ['range' => '...', 'values' => [[...]]]
        $pendingAuditLogs = []; // Collected for a single non-blocking batch append to Audit Sheet
        $changes = [];
        $securityAlerts = [];
        $plannedOps = [];
        $hashEntries = [];

        // Preload all users in 1 DB query to eliminate N+1 per-row queries
        $allUsers = User::withTrashed()->get();
        $usersByEmail = [];
        $usersByPhone = [];
        $usersByName = [];
        foreach ($allUsers as $u) {
            if (!empty($u->email)) {
                $usersByEmail[strtolower(trim((string) $u->email))] = $u;
            }
            $uPhone = self::normalizePhoneNumber($u->whatsapp_number);
            if ($uPhone) {
                $usersByPhone[$uPhone] = $u;
            }
            $uName = strtolower(trim((string) ($u->staff_name ?: $u->name)));
            if ($uName !== '') {
                $usersByName[$uName] = $u;
            }
        }

        $nowStr = Carbon::now('Asia/Jakarta')->format('d/m/Y H:i');

        // =====================================================================
        // PHASE 1: PURE ANALYSIS (No DB writes, no Bcrypt cost, no Sheet writes)
        // =====================================================================
        foreach ($rows as $index => $row) {
            $rowNumber = $index + 2; // 1-indexed, starting after header

            $rawName        = trim($row[0] ?? '');
            $rawDept        = trim($row[1] ?? '');
            $rawPhone       = trim($row[2] ?? '');
            $rawEmail       = trim($row[3] ?? '');
            $rawPassword    = trim($row[4] ?? '');
            $rawRole        = strtolower(trim($row[5] ?? 'staff'));
            $rawSubdivision = trim($row[6] ?? '');
            $rawStatus      = strtolower(trim($row[7] ?? 'aktif'));
            $rawSyncStatus  = trim($row[8] ?? '');

            // Empty row check
            if ($rawName === '' && $rawPhone === '' && $rawEmail === '') {
                $skipped++;
                continue;
            }

            // Name is mandatory
            if ($rawName === '') {
                $errMsg = "Baris {$rowNumber}: Nama Lengkap wajib diisi.";
                $errors[] = $errMsg;
                $updatesToSheet[] = [
                    'range'  => "{$tabName}!I{$rowNumber}",
                    'values' => [["Gagal: Nama Kosong ({$nowStr})"]],
                ];
                continue;
            }

            // Phone normalization (treat placeholder "-" as empty)
            $normalizedPhone = self::normalizePhoneNumber($rawPhone);
            if ($rawPhone !== '' && $rawPhone !== '-' && !$normalizedPhone) {
                $errMsg = "Baris {$rowNumber} ({$rawName}): Nomor WhatsApp tidak valid.";
                $errors[] = $errMsg;
                $updatesToSheet[] = [
                    'range'  => "{$tabName}!I{$rowNumber}",
                    'values' => [["Gagal: No WA Tidak Valid ({$nowStr})"]],
                ];
                continue;
            }

            // Role resolution
            $role = in_array($rawRole, ['admin', 'administrator', 'spv', 'supervisor'], true) ? 'admin' : 'staff';

            // Department resolution (default to 'Admin' for Administrator accounts when blank/Umum)
            if ($role === 'admin' && ($rawDept === '' || strcasecmp($rawDept, 'Umum') === 0)) {
                $normalizedDept = 'Admin';
            } else {
                $normalizedDept = LeanController::normalizeDepartment($rawDept) ?: ($rawDept ?: 'Umum');
            }

            // Active / Archive state
            $isInactive = in_array($rawStatus, ['nonaktif', 'inactive', '0', 'false', 'non-aktif', 'keluar', 'resign'], true);

            // Email resolution
            $email = $rawEmail;
            if ($email === '') {
                $safeNameSlug = strtolower(preg_replace('/[^a-zA-Z0-9]/', '', $rawName));
                if ($safeNameSlug === '') {
                    $safeNameSlug = 'staff_' . ($normalizedPhone ?: $rowNumber);
                }
                $email = "{$safeNameSlug}@telunas.internal";
            }

            // Locate existing user from preloaded in-memory maps (O(1) lookup, 0 DB queries)
            $existingUser = null;
            if (!empty($rawEmail)) {
                $existingUser = $usersByEmail[strtolower($rawEmail)] ?? null;
            }
            if (!$existingUser && !empty($normalizedPhone)) {
                $existingUser = $usersByPhone[$normalizedPhone] ?? null;
            }
            if (!$existingUser) {
                $existingUser = $usersByName[strtolower($rawName)] ?? null;
            }

            // Password analysis (defer actual Hash::make until Phase 2 so dry-run stays instant)
            $passwordAction = 'keep'; // 'keep' | 'use_existing_hash' | 'hash_plain' | 'generate_default'
            $willHashPassword = false;

            if (self::isBcryptHash($rawPassword)) {
                if (!$existingUser) {
                    $passwordAction = 'use_existing_hash';
                }
            } elseif ($rawPassword !== '') {
                $passwordAction = 'hash_plain';
                $willHashPassword = true;
            } else {
                if (!$existingUser) {
                    $passwordAction = 'generate_default';
                    $willHashPassword = true;
                }
            }

            if ($existingUser) {
                $before = [
                    'name'            => $existingUser->name,
                    'staff_name'      => $existingUser->staff_name,
                    'email'           => $existingUser->email,
                    'role'            => $existingUser->role,
                    'department'      => $existingUser->department,
                    'subdivision'     => $existingUser->subdivision,
                    'whatsapp_number' => $existingUser->whatsapp_number,
                    'is_active'       => (bool) $existingUser->is_active,
                ];
                $passwordChanged = ($passwordAction === 'hash_plain');

                $targetSubdivision = $rawSubdivision !== '' ? $rawSubdivision : $existingUser->subdivision;
                $targetPhone = $normalizedPhone ?: $existingUser->whatsapp_number;
                $targetEmail = !empty($rawEmail) ? $rawEmail : $existingUser->email;
                $targetActive = !$isInactive;
                $trashChanged = ($isInactive && !$existingUser->trashed()) || (!$isInactive && $existingUser->trashed());

                $phoneChanged = self::normalizePhoneNumber($before['whatsapp_number']) !== self::normalizePhoneNumber($targetPhone);
                $emailChanged = strtolower((string) $before['email']) !== strtolower((string) $targetEmail);
                $nameChanged = ($before['name'] !== $rawName || $before['staff_name'] !== $rawName);
                $deptChanged = ($before['department'] !== $normalizedDept);
                $subdivChanged = ((string) ($before['subdivision'] ?? '') !== (string) ($targetSubdivision ?? ''));
                $roleChanged = (self::toSheetRole($before['role']) !== $role);
                $activeChanged = ($before['is_active'] !== $targetActive || $trashChanged);

                $hasDataChanges = $passwordChanged
                    || $nameChanged
                    || $deptChanged
                    || $subdivChanged
                    || $phoneChanged
                    || $emailChanged
                    || $roleChanged
                    || $activeChanged;

                // Smart Dirty Check: Skip DB save, audit log, and sheet write-back for unchanged rows!
                if (!$hasDataChanges && !$willHashPassword) {
                    if (!str_starts_with($rawSyncStatus, 'Tersinkron')) {
                        $updatesToSheet[] = [
                            'range'  => "{$tabName}!I{$rowNumber}",
                            'values' => [["Tersinkron ({$nowStr})"]],
                        ];
                    }
                    $skipped++;
                    continue;
                }

                $diffs = [];
                $sensitiveTags = [];

                if ($roleChanged) {
                    $isPromotedToAdmin = ($before['role'] !== 'admin' && $role === 'admin');
                    $isDemotedFromAdmin = ($before['role'] === 'admin' && $role !== 'admin');
                    $diffs[] = [
                        'field'     => 'role',
                        'label'     => 'Peran (Role)',
                        'before'    => self::formatRoleLabel($before['role']),
                        'after'     => self::formatRoleLabel($role),
                        'sensitive' => true,
                    ];
                    if ($isPromotedToAdmin) {
                        $sensitiveTags[] = 'PROMOTED_TO_ADMIN';
                        $securityAlerts[] = [
                            'severity' => 'critical',
                            'tag'      => 'PROMOTED_TO_ADMIN',
                            'row'      => $rowNumber,
                            'name'     => $rawName,
                            'email'    => $targetEmail,
                            'message'  => "{$rawName} (Baris {$rowNumber}): Peran diubah dari " . self::formatRoleLabel($before['role']) . " menjadi Administrator.",
                        ];
                    } elseif ($isDemotedFromAdmin) {
                        $sensitiveTags[] = 'DEMOTED_FROM_ADMIN';
                        $securityAlerts[] = [
                            'severity' => 'warning',
                            'tag'      => 'DEMOTED_FROM_ADMIN',
                            'row'      => $rowNumber,
                            'name'     => $rawName,
                            'email'    => $targetEmail,
                            'message'  => "{$rawName} (Baris {$rowNumber}): Peran diturunkan dari Administrator menjadi " . self::formatRoleLabel($role) . ".",
                        ];
                    }
                }

                if ($passwordChanged) {
                    $diffs[] = [
                        'field'     => 'password',
                        'label'     => 'Password',
                        'before'    => '••••••••',
                        'after'     => 'Password baru (di-hash Bcrypt)',
                        'sensitive' => true,
                    ];
                    $sensitiveTags[] = 'PASSWORD_CHANGED';
                    $securityAlerts[] = [
                        'severity' => 'warning',
                        'tag'      => 'PASSWORD_CHANGED',
                        'row'      => $rowNumber,
                        'name'     => $rawName,
                        'email'    => $targetEmail,
                        'message'  => "{$rawName} (Baris {$rowNumber}): Password akun akan diperbarui dari Spreadsheet.",
                    ];
                }

                if ($activeChanged) {
                    $wasActive = $before['is_active'] && !$existingUser->trashed();
                    $diffs[] = [
                        'field'     => 'is_active',
                        'label'     => 'Status Akun',
                        'before'    => $wasActive ? 'Aktif' : 'Nonaktif',
                        'after'     => $targetActive ? 'Aktif' : 'Nonaktif (Diarsipkan)',
                        'sensitive' => !$targetActive,
                    ];
                    if (!$targetActive) {
                        $sensitiveTags[] = 'ACCOUNT_DEACTIVATED';
                        $securityAlerts[] = [
                            'severity' => 'warning',
                            'tag'      => 'ACCOUNT_DEACTIVATED',
                            'row'      => $rowNumber,
                            'name'     => $rawName,
                            'email'    => $targetEmail,
                            'message'  => "{$rawName} (Baris {$rowNumber}): Akun akan dinonaktifkan / diarsipkan.",
                        ];
                    }
                }

                if ($nameChanged) {
                    $diffs[] = [
                        'field'     => 'name',
                        'label'     => 'Nama',
                        'before'    => $before['staff_name'] ?: $before['name'] ?: '(Kosong)',
                        'after'     => $rawName,
                        'sensitive' => false,
                    ];
                }
                if ($deptChanged) {
                    $diffs[] = [
                        'field'     => 'department',
                        'label'     => 'Departemen',
                        'before'    => $before['department'] ?: '(Kosong)',
                        'after'     => $normalizedDept,
                        'sensitive' => false,
                    ];
                }
                if ($subdivChanged) {
                    $diffs[] = [
                        'field'     => 'subdivision',
                        'label'     => 'Subdivisi',
                        'before'    => $before['subdivision'] ?: '(Kosong)',
                        'after'     => $targetSubdivision ?: '(Kosong)',
                        'sensitive' => false,
                    ];
                }
                if ($phoneChanged) {
                    $diffs[] = [
                        'field'     => 'whatsapp_number',
                        'label'     => 'WhatsApp',
                        'before'    => $before['whatsapp_number'] ?: '(Kosong)',
                        'after'     => $targetPhone ?: '(Kosong)',
                        'sensitive' => false,
                    ];
                }
                if ($emailChanged) {
                    $diffs[] = [
                        'field'     => 'email',
                        'label'     => 'Email',
                        'before'    => $before['email'] ?: '(Kosong)',
                        'after'     => $targetEmail ?: '(Kosong)',
                        'sensitive' => false,
                    ];
                }

                $plannedUpdated++;
                if ($willHashPassword) {
                    $plannedHashed++;
                    $plannedPasswordUpdates++;
                }

                $changes[] = [
                    'row'            => $rowNumber,
                    'action'         => 'updated',
                    'user_id'        => $existingUser->id,
                    'name'           => $rawName,
                    'email'          => $targetEmail,
                    'department'     => $normalizedDept,
                    'role'           => $role,
                    'sensitive'      => !empty($sensitiveTags),
                    'sensitive_tags' => $sensitiveTags,
                    'diffs'          => $diffs,
                ];

                $hashEntries[] = [
                    'row'          => $rowNumber,
                    'action'       => 'updated',
                    'user_id'      => $existingUser->id,
                    'name'         => $rawName,
                    'email'        => strtolower((string) $targetEmail),
                    'department'   => $normalizedDept,
                    'subdivision'  => (string) ($targetSubdivision ?? ''),
                    'phone'        => (string) ($targetPhone ?? ''),
                    'role'         => $role,
                    'active'       => $targetActive,
                    'pass_fp'      => $passwordChanged ? hash('sha256', $rawPassword) : '',
                ];

                $plannedOps[] = [
                    'action'            => 'updated',
                    'row'               => $rowNumber,
                    'existing_user'     => $existingUser,
                    'before'            => $before,
                    'raw_name'          => $rawName,
                    'normalized_dept'   => $normalizedDept,
                    'target_subdiv'     => $targetSubdivision,
                    'target_phone'      => $targetPhone,
                    'target_email'      => $targetEmail,
                    'role'              => $roleChanged ? $role : $before['role'],
                    'target_active'     => $targetActive,
                    'is_inactive'       => $isInactive,
                    'password_action'   => $passwordAction,
                    'raw_password'      => $rawPassword,
                    'normalized_phone'  => $normalizedPhone,
                ];
            } else {
                // Planned new user creation
                $sensitiveTags = [];
                $diffs = [
                    ['field' => 'role', 'label' => 'Peran (Role)', 'before' => null, 'after' => self::formatRoleLabel($role), 'sensitive' => $role === 'admin'],
                    ['field' => 'department', 'label' => 'Departemen', 'before' => null, 'after' => $normalizedDept, 'sensitive' => false],
                ];
                if ($rawSubdivision !== '') {
                    $diffs[] = ['field' => 'subdivision', 'label' => 'Subdivisi', 'before' => null, 'after' => $rawSubdivision, 'sensitive' => false];
                }
                if ($normalizedPhone) {
                    $diffs[] = ['field' => 'whatsapp_number', 'label' => 'WhatsApp', 'before' => null, 'after' => $normalizedPhone, 'sensitive' => false];
                }
                if ($willHashPassword) {
                    $diffs[] = [
                        'field'     => 'password',
                        'label'     => 'Password',
                        'before'    => null,
                        'after'     => $passwordAction === 'hash_plain'
                            ? 'Password baru (di-hash Bcrypt)'
                            : 'Password default otomatis (di-hash Bcrypt)',
                        'sensitive' => false,
                    ];
                }

                if ($role === 'admin') {
                    $sensitiveTags[] = 'NEW_ADMIN';
                    $securityAlerts[] = [
                        'severity' => 'critical',
                        'tag'      => 'NEW_ADMIN',
                        'row'      => $rowNumber,
                        'name'     => $rawName,
                        'email'    => $email,
                        'message'  => "{$rawName} (Baris {$rowNumber}): Akun BARU akan dibuat dengan hak akses Administrator.",
                    ];
                }

                $plannedCreated++;
                if ($willHashPassword) {
                    $plannedHashed++;
                    $plannedNewAccountPasswords++;
                }

                $changes[] = [
                    'row'            => $rowNumber,
                    'action'         => 'created',
                    'user_id'        => null,
                    'name'           => $rawName,
                    'email'          => $email,
                    'department'     => $normalizedDept,
                    'role'           => $role,
                    'sensitive'      => !empty($sensitiveTags),
                    'sensitive_tags' => $sensitiveTags,
                    'diffs'          => $diffs,
                ];

                $hashEntries[] = [
                    'row'          => $rowNumber,
                    'action'       => 'created',
                    'name'         => $rawName,
                    'email'        => strtolower((string) $email),
                    'department'   => $normalizedDept,
                    'subdivision'  => $rawSubdivision,
                    'phone'        => (string) ($normalizedPhone ?? ''),
                    'role'         => $role,
                    'active'       => !$isInactive,
                    'pass_fp'      => $rawPassword !== '' ? hash('sha256', $rawPassword) : 'auto',
                ];

                $plannedOps[] = [
                    'action'            => 'created',
                    'row'               => $rowNumber,
                    'raw_name'          => $rawName,
                    'normalized_dept'   => $normalizedDept,
                    'target_subdiv'     => $rawSubdivision ?: null,
                    'target_phone'      => $normalizedPhone,
                    'target_email'      => $email,
                    'role'              => $role,
                    'target_active'     => !$isInactive,
                    'is_inactive'       => $isInactive,
                    'password_action'   => $passwordAction,
                    'raw_password'      => $rawPassword,
                    'normalized_phone'  => $normalizedPhone,
                ];
            }
        }

        // Deterministic hash of planned changes for anti-tamper (TOCTOU) verification
        $previewHash = hash('sha256', json_encode([
            'spreadsheet_id' => $this->spreadsheetId,
            'entries'        => $hashEntries,
            'errors_count'   => count($errors),
        ], JSON_UNESCAPED_UNICODE));

        $previewPwParts = [];
        if ($plannedPasswordUpdates > 0) {
            $previewPwParts[] = "{$plannedPasswordUpdates} ganti password";
        }
        if ($plannedNewAccountPasswords > 0) {
            $previewPwParts[] = "{$plannedNewAccountPasswords} password akun baru";
        }
        $previewPwText = !empty($previewPwParts) ? implode(', ', $previewPwParts) : "{$plannedHashed} password akan di-hash";

        // DRY-RUN RESPONSE: Return preview without modifying DB, Sheet, or Audit Logs
        if ($dryRun) {
            if ($plannedCreated === 0 && $plannedUpdated === 0 && $plannedHashed === 0 && $skipped === 0 && count($errors) > 0) {
                $previewMsg = 'Pratinjau menemukan ' . count($errors) . ' baris bermasalah. Contoh: ' . $errors[0];
            } elseif ($plannedCreated === 0 && $plannedUpdated === 0 && $plannedHashed === 0 && count($errors) === 0) {
                $previewMsg = "Seluruh {$skipped} data karyawan sudah sesuai (tidak ada perubahan).";
            } else {
                $previewMsg = "Pratinjau: {$plannedCreated} akun baru, {$plannedUpdated} akun diperbarui ({$previewPwText})" . ($skipped > 0 ? ", {$skipped} tidak berubah." : ".");
            }

            return [
                'success'                => count($errors) === 0 || ($plannedCreated > 0 || $plannedUpdated > 0 || $skipped > 0),
                'dry_run'                => true,
                'stale_preview'          => false,
                'preview_hash'           => $previewHash,
                'created'                => $plannedCreated,
                'updated'                => $plannedUpdated,
                'hashed_passwords'       => $plannedHashed,
                'password_updated_count' => $plannedPasswordUpdates,
                'new_account_passwords'  => $plannedNewAccountPasswords,
                'skipped'                => $skipped,
                'errors'                 => $errors,
                'changes'                => $changes,
                'security_alerts'        => $securityAlerts,
                'spreadsheet_url'        => $this->getSpreadsheetUrl(),
                'message'                => $previewMsg,
            ];
        }

        // ANTI-TAMPER CHECK (TOCTOU): Ensure sheet didn't change between preview and confirm
        if ($expectedPreviewHash !== null && $expectedPreviewHash !== '' && !hash_equals($previewHash, $expectedPreviewHash)) {
            Log::warning("EmployeeSheetService: Preview hash mismatch detected during sync for spreadsheet {$this->spreadsheetId}. Aborting write and returning fresh preview.");

            return [
                'success'                => false,
                'dry_run'                => true,
                'stale_preview'          => true,
                'preview_hash'           => $previewHash,
                'created'                => $plannedCreated,
                'updated'                => $plannedUpdated,
                'hashed_passwords'       => $plannedHashed,
                'password_updated_count' => $plannedPasswordUpdates,
                'new_account_passwords'  => $plannedNewAccountPasswords,
                'skipped'                => $skipped,
                'errors'                 => $errors,
                'changes'                => $changes,
                'security_alerts'        => $securityAlerts,
                'spreadsheet_url'        => $this->getSpreadsheetUrl(),
                'message'                => 'Isi Google Spreadsheet berubah sejak pratinjau terakhir. Harap periksa ulang rincian perubahan terbaru sebelum menerapkan.',
            ];
        }

        // =====================================================================
        // PHASE 2: EXECUTE PLANNED OPERATIONS (DB writes, Bcrypt, Sheet write-back)
        // =====================================================================
        $created = 0;
        $updated = 0;
        $hashedCount = 0;
        $newAccountPasswords = 0;
        $passwordUpdatedCount = 0;
        $appliedChanges = [];
        $pendingAdminAlerts = [];

        // Snapshot active admins BEFORE any DB mutation so revoked/deactivated admins
        // and all active admins before sync are guaranteed to be notified using pre-change contacts
        $adminSnapshotBeforeSync = TicketNotificationService::snapshotActiveAdmins();
        $actingAdminName = $actingAdmin ? ($actingAdmin->staff_name ?: $actingAdmin->name) : 'Administrator';
        $actorIp = request()?->ip() ?: '-';
        $alertTimestamp = Carbon::now('Asia/Jakarta')->format('d M Y, H:i') . ' WIB';

        foreach ($plannedOps as $idx => $op) {
            $rowNumber = $op['row'];
            $rawName = $op['raw_name'];

            try {
                // Compute Bcrypt hash only now during real execution
                $passwordForDb = null;
                $newHashToWriteBack = null;

                if ($op['password_action'] === 'use_existing_hash') {
                    $passwordForDb = $op['raw_password'];
                } elseif ($op['password_action'] === 'hash_plain') {
                    $passwordForDb = Hash::make($op['raw_password']);
                    $newHashToWriteBack = $passwordForDb;
                    $hashedCount++;
                    if ($op['action'] === 'created') {
                        $newAccountPasswords++;
                    } else {
                        $passwordUpdatedCount++;
                    }
                } elseif ($op['password_action'] === 'generate_default') {
                    $defaultPass = 'Telunas#' . substr($op['normalized_phone'] ?: (string) rand(1000, 9999), -4);
                    $passwordForDb = Hash::make($defaultPass);
                    $newHashToWriteBack = $passwordForDb;
                    $hashedCount++;
                    $newAccountPasswords++;
                }

                if ($op['action'] === 'updated') {
                    /** @var User $existingUser */
                    $existingUser = $op['existing_user'];
                    $before = $op['before'];
                    $passwordChanged = ($op['password_action'] === 'hash_plain');

                    $wasAdmin = ($before['role'] === 'admin');
                    $wasActive = (bool) $before['is_active'] && !$existingUser->trashed();
                    $isNowAdmin = ($op['role'] === 'admin');
                    $isNowActive = (bool) $op['target_active'];

                    $rowAdminEvent = null;
                    $alreadyNotifiedAdminId = null;

                    if ($wasAdmin && !$isNowAdmin) {
                        $newRoleLabel = self::formatRoleLabel($op['role']);
                        $rowAdminEvent = [
                            'type'              => 'DEMOTED_FROM_ADMIN',
                            'target_name'       => $before['staff_name'] ?: $before['name'],
                            'target_email'      => $before['email'],
                            'target_department' => $op['normalized_dept'] ?: ($before['department'] ?: 'Umum'),
                            'change_detail'     => "Administrator → {$newRoleLabel}" . (!$isNowActive ? ' (sekaligus dinonaktifkan)' : ''),
                            'actor_name'        => $actingAdminName,
                            'actor_ip'          => $actorIp,
                            'source'            => "Sync Google Spreadsheet (Baris #{$rowNumber})",
                            'timestamp'         => $alertTimestamp,
                        ];
                    } elseif ($wasAdmin && $wasActive && !$isNowActive) {
                        $rowAdminEvent = [
                            'type'              => 'ADMIN_DEACTIVATED',
                            'target_name'       => $before['staff_name'] ?: $before['name'],
                            'target_email'      => $before['email'],
                            'target_department' => $op['normalized_dept'] ?: ($before['department'] ?: 'Umum'),
                            'change_detail'     => 'Status Administrator: Aktif → Nonaktif (Diarsipkan)',
                            'actor_name'        => $actingAdminName,
                            'actor_ip'          => $actorIp,
                            'source'            => "Sync Google Spreadsheet (Baris #{$rowNumber})",
                            'timestamp'         => $alertTimestamp,
                        ];
                    } elseif (!$wasAdmin && $isNowAdmin) {
                        $oldRoleLabel = self::formatRoleLabel($before['role']);
                        $rowAdminEvent = [
                            'type'              => 'PROMOTED_TO_ADMIN',
                            'target_name'       => $rawName,
                            'target_email'      => $op['target_email'],
                            'target_department' => $op['normalized_dept'] ?: ($before['department'] ?: 'Umum'),
                            'change_detail'     => "{$oldRoleLabel} → Administrator",
                            'actor_name'        => $actingAdminName,
                            'actor_ip'          => $actorIp,
                            'source'            => "Sync Google Spreadsheet (Baris #{$rowNumber})",
                            'timestamp'         => $alertTimestamp,
                        ];
                    }

                    // Notify demoted/deactivated Admin BEFORE mutating their role/status in DB (using original pre-change contacts!)
                    if ($rowAdminEvent !== null && in_array($rowAdminEvent['type'], ['DEMOTED_FROM_ADMIN', 'ADMIN_DEACTIVATED'], true)) {
                        try {
                            TicketNotificationService::notifyTargetAdminBeforeRevocation($rowAdminEvent, [
                                'id'              => (int) $existingUser->id,
                                'name'            => (string) ($before['staff_name'] ?: $before['name']),
                                'whatsapp_number' => $before['whatsapp_number'] ?? null,
                                'email'           => $before['email'] ?? null,
                            ]);
                            $alreadyNotifiedAdminId = (int) $existingUser->id;
                        } catch (\Throwable $preEx) {
                            Log::warning("EmployeeSheetService: Pre-revocation admin alert failed for user #{$existingUser->id}: " . $preEx->getMessage());
                        }
                    }

                    if ($rowAdminEvent !== null) {
                        $pendingAdminAlerts[] = [
                            'event'               => $rowAdminEvent,
                            'already_notified_id' => $alreadyNotifiedAdminId,
                        ];
                    }

                    $existingUser->name = $rawName;
                    $existingUser->staff_name = $rawName;
                    $existingUser->department = $op['normalized_dept'];
                    $existingUser->subdivision = $op['target_subdiv'];
                    $existingUser->whatsapp_number = $op['target_phone'];
                    $existingUser->email = $op['target_email'];
                    if ($passwordForDb) {
                        $existingUser->password = $passwordForDb;
                    }
                    $existingUser->role = $op['role'];
                    $existingUser->is_active = $op['target_active'];

                    if ($op['is_inactive'] && !$existingUser->trashed()) {
                        $existingUser->delete();
                    } elseif (!$op['is_inactive'] && $existingUser->trashed()) {
                        $existingUser->restore();
                    }

                    $existingUser->save();
                    $updated++;

                    if (isset($changes[$idx])) {
                        $appliedChanges[] = $changes[$idx];
                    }

                    $after = [
                        'name'            => $existingUser->name,
                        'staff_name'      => $existingUser->staff_name,
                        'email'           => $existingUser->email,
                        'role'            => $existingUser->role,
                        'department'      => $existingUser->department,
                        'subdivision'     => $existingUser->subdivision,
                        'whatsapp_number' => $existingUser->whatsapp_number,
                        'is_active'       => (bool) $existingUser->is_active,
                        'password_reset'  => $passwordChanged,
                    ];

                    if ($actingAdmin) {
                        try {
                            $pendingAuditLogs[] = UserAuditLog::record(
                                $actingAdmin,
                                $existingUser,
                                $passwordChanged ? 'PASSWORD_UPDATED_VIA_SHEET_SYNC' : 'USER_UPDATED_VIA_SHEET_SYNC',
                                [
                                    'source'         => 'Google Spreadsheet (Data Karyawan)',
                                    'spreadsheet_id' => $this->spreadsheetId,
                                    'row'            => $rowNumber,
                                    'before'         => $before,
                                    'after'          => $after,
                                ],
                                null,
                                null,
                                null,
                                false
                            );
                        } catch (\Throwable $logEx) {
                            Log::warning("EmployeeSheetService: Failed recording audit log for updated user {$existingUser->id}: " . $logEx->getMessage());
                        }
                    }
                } else {
                    // Create new user
                    $newUser = new User([
                        'name'            => $rawName,
                        'staff_name'      => $rawName,
                        'email'           => $op['target_email'],
                        'whatsapp_number' => $op['target_phone'],
                        'department'      => $op['normalized_dept'],
                        'subdivision'     => $op['target_subdiv'],
                        'role'            => $op['role'],
                        'password'        => $passwordForDb,
                        'is_active'       => $op['target_active'],
                        'approval_status' => 'approved',
                        'permissions'     => UserController::getDefaultPermissions($op['role']),
                    ]);
                    $newUser->save();
                    $created++;

                    if ($op['role'] === 'admin') {
                        $pendingAdminAlerts[] = [
                            'event'               => [
                                'type'              => 'NEW_ADMIN',
                                'target_name'       => $newUser->staff_name ?: $newUser->name,
                                'target_email'      => $newUser->email,
                                'target_department' => $newUser->department ?: 'Umum',
                                'change_detail'     => 'Akun baru dibuat dengan peran Administrator',
                                'actor_name'        => $actingAdminName,
                                'actor_ip'          => $actorIp,
                                'source'            => "Sync Google Spreadsheet (Baris #{$rowNumber})",
                                'timestamp'         => $alertTimestamp,
                            ],
                            'already_notified_id' => null,
                        ];
                    }

                    if (isset($changes[$idx])) {
                        $changeItem = $changes[$idx];
                        $changeItem['user_id'] = $newUser->id;
                        $appliedChanges[] = $changeItem;
                    }

                    if ($actingAdmin) {
                        try {
                            $pendingAuditLogs[] = UserAuditLog::record(
                                $actingAdmin,
                                $newUser,
                                'USER_CREATED_VIA_SHEET_SYNC',
                                [
                                    'source'         => 'Google Spreadsheet (Data Karyawan)',
                                    'spreadsheet_id' => $this->spreadsheetId,
                                    'row'            => $rowNumber,
                                    'created_user'   => [
                                        'name'            => $newUser->name,
                                        'email'           => $newUser->email,
                                        'role'            => $newUser->role,
                                        'department'      => $newUser->department,
                                        'subdivision'     => $newUser->subdivision,
                                        'whatsapp_number' => $newUser->whatsapp_number,
                                        'is_active'       => (bool) $newUser->is_active,
                                        'password_mode'   => $op['password_action'],
                                        'permissions'     => $newUser->permissions,
                                    ],
                                ],
                                null,
                                null,
                                null,
                                false
                            );
                        } catch (\Throwable $logEx) {
                            Log::warning("EmployeeSheetService: Failed recording audit log for new user {$newUser->id}: " . $logEx->getMessage());
                        }
                    }
                    // Write creation timestamp (Col J) and creator name (Col K) back to sheet for newly created user
                    $updatesToSheet[] = [
                        'range'  => "{$tabName}!J{$rowNumber}:K{$rowNumber}",
                        'values' => [[self::formatCreatedAtWib($newUser->created_at), $actingAdminName]],
                    ];
                }

                // If password was hashed or updated, write Bcrypt hash back to Column E
                if ($newHashToWriteBack) {
                    $updatesToSheet[] = [
                        'range'  => "{$tabName}!E{$rowNumber}",
                        'values' => [[$newHashToWriteBack]],
                    ];
                }

                // Write success status to Column I
                $updatesToSheet[] = [
                    'range'  => "{$tabName}!I{$rowNumber}",
                    'values' => [["Tersinkron ({$nowStr})"]],
                ];
            } catch (\Throwable $e) {
                Log::error("EmployeeSheetService: Error processing row {$rowNumber}: " . $e->getMessage());
                $errors[] = "Baris {$rowNumber} ({$rawName}): " . $e->getMessage();
                $updatesToSheet[] = [
                    'range'  => "{$tabName}!I{$rowNumber}",
                    'values' => [["Gagal: " . substr($e->getMessage(), 0, 40)]],
                ];
            }
        }

        // Batch update Google Spreadsheet (only modified/new/errored rows: Column E and Column I)
        if (!empty($updatesToSheet)) {
            try {
                $batchData = [];
                foreach ($updatesToSheet as $u) {
                    $batchData[] = new ValueRange([
                        'range'  => $u['range'],
                        'values' => $u['values'],
                    ]);
                }
                $batchBody = new BatchUpdateValuesRequest([
                    'valueInputOption' => 'RAW',
                    'data'             => $batchData,
                ]);
                $service->spreadsheets_values->batchUpdate($this->spreadsheetId, $batchBody);
            } catch (\Throwable $e) {
                Log::error('EmployeeSheetService: Batch write-back to spreadsheet failed: ' . $e->getMessage());
                $errors[] = 'Gagal menulis balik status/hash ke Google Spreadsheet: ' . $e->getMessage();
            }
        }

        // Record batch summary UserAuditLog entry (without blocking Google Sheets)
        if ($actingAdmin) {
            try {
                $pendingAuditLogs[] = UserAuditLog::record(
                    $actingAdmin,
                    null,
                    'BATCH_USERS_SYNCED_FROM_SHEET',
                    [
                        'batch'                  => true,
                        'created_count'          => $created,
                        'updated_count'          => $updated,
                        'skipped_count'          => $skipped,
                        'hashed_passwords'       => $hashedCount,
                        'password_updated_count' => $passwordUpdatedCount,
                        'new_account_passwords'  => $newAccountPasswords,
                        'errors_count'           => count($errors),
                        'spreadsheet_id'         => $this->spreadsheetId,
                        'applied_changes'        => $appliedChanges,
                    ],
                    null,
                    null,
                    "Seluruh Karyawan (Baru: {$created}, Diubah: {$updated}, Tetap: {$skipped})",
                    false
                );
            } catch (\Throwable $e) {
                Log::warning('Failed recording UserAuditLog for employee sync: ' . $e->getMessage());
            }
        }

        // Run Audit Sheet batch append, Admin security broadcast, & WhatsApp bot roster refresh on app termination
        $hasRosterChanges = ($created > 0 || $updated > 0);
        app()->terminating(static function () use ($pendingAuditLogs, $hasRosterChanges, $pendingAdminAlerts, $adminSnapshotBeforeSync) {
            if (!empty($pendingAdminAlerts) && !empty($adminSnapshotBeforeSync)) {
                foreach ($pendingAdminAlerts as $alertItem) {
                    try {
                        TicketNotificationService::notifyActiveAdminsOfPrivilegeChange(
                            $alertItem['event'],
                            $adminSnapshotBeforeSync,
                            $alertItem['already_notified_id'] ?? null
                        );
                    } catch (\Throwable $secEx) {
                        Log::warning('EmployeeSheetService: Background admin security alert failed: ' . $secEx->getMessage());
                    }
                }
            }
            if (!empty($pendingAuditLogs)) {
                try {
                    app(AuditSheetService::class)->appendLogsBatch($pendingAuditLogs);
                } catch (\Throwable $e) {
                    Log::warning('EmployeeSheetService: Background batch audit sheet append failed: ' . $e->getMessage());
                }
            }
            if ($hasRosterChanges) {
                self::syncStaffWithBot();
            }
        });

        $donePwParts = [];
        if ($passwordUpdatedCount > 0) {
            $donePwParts[] = "{$passwordUpdatedCount} ganti password";
        }
        if ($newAccountPasswords > 0) {
            $donePwParts[] = "{$newAccountPasswords} password akun baru";
        }
        $donePwText = !empty($donePwParts) ? implode(', ', $donePwParts) : "{$hashedCount} password di-hash";

        if ($created === 0 && $updated === 0 && $hashedCount === 0 && $skipped === 0 && count($errors) > 0) {
            $summaryMessage = 'Sinkronisasi gagal: ' . count($errors) . ' baris bermasalah. Contoh: ' . $errors[0];
        } elseif ($created === 0 && $updated === 0 && $hashedCount === 0 && count($errors) === 0) {
            $summaryMessage = "Sinkronisasi selesai: seluruh {$skipped} data karyawan sudah sesuai (tidak ada perubahan).";
        } else {
            $summaryMessage = "Sinkronisasi selesai: {$created} akun baru dibuat, {$updated} diperbarui ({$donePwText})" . ($skipped > 0 ? ", {$skipped} tidak berubah." : ".");
        }

        return [
            'success'                => count($errors) === 0 || ($created > 0 || $updated > 0 || $skipped > 0),
            'dry_run'                => false,
            'stale_preview'          => false,
            'preview_hash'           => $previewHash,
            'created'                => $created,
            'updated'                => $updated,
            'hashed_passwords'       => $hashedCount,
            'password_updated_count' => $passwordUpdatedCount,
            'new_account_passwords'  => $newAccountPasswords,
            'skipped'                => $skipped,
            'errors'                 => $errors,
            'changes'                => $appliedChanges,
            'security_alerts'        => $securityAlerts,
            'spreadsheet_url'        => $this->getSpreadsheetUrl(),
            'message'                => $summaryMessage,
        ];
    }

    /**
     * Export all existing employees/users from database into the Google Spreadsheet.
     */
    public function exportAllEmployeesToSheet(): array
    {
        if (!$this->isSyncEnabled()) {
            return [
                'success'         => false,
                'skipped'         => true,
                'count'           => 0,
                'spreadsheet_url' => $this->getSpreadsheetUrl(),
                'message'         => 'Google Sheets sync is disabled (GOOGLE_SHEETS_SYNC_ENABLED=false).',
            ];
        }

        $tabName = $this->ensureSheetAndHeaders(true);
        $service = $this->getSheetsService();

        $users = User::withTrashed()
            ->where(function ($q) {
                $q->whereNull('approval_status')
                  ->orWhere('approval_status', '!=', 'rejected');
            })
            ->orderBy('name')
            ->get();

        $nowStr = Carbon::now('Asia/Jakarta')->format('d/m/Y H:i');
        $creatorsByUserId = self::resolveCreatorsMap($users->pluck('id')->all());
        $rows = [];

        foreach ($users as $user) {
            $name = $user->staff_name ?: $user->name;
            $dept = ($user->role === 'admin' && (empty($user->department) || strcasecmp((string) $user->department, 'Umum') === 0))
                ? 'Admin'
                : ($user->department ?: 'Umum');
            $phone = $user->whatsapp_number ?: '';
            $email = $user->email ?: '';
            $password = $user->password ?: ''; // Bcrypt hash string ($2y$...)
            $role = self::toSheetRole($user->role);
            $subdiv = $user->subdivision ?: '';
            $status = ($user->trashed() || !$user->is_active) ? 'Nonaktif' : 'Aktif';
            $syncStatus = "Tersinkron ({$nowStr})";
            $createdAtStr = self::formatCreatedAtWib($user->created_at);
            $createdByStr = $creatorsByUserId[(int) $user->id] ?? 'Sistem / Data Awal';

            $rows[] = [
                $name,
                $dept,
                $phone,
                $email,
                $password,
                $role,
                $subdiv,
                $status,
                $syncStatus,
                $createdAtStr,
                $createdByStr,
            ];
        }

        // Clear existing data from A2:K
        try {
            $clearReq = new \Google\Service\Sheets\ClearValuesRequest();
            $service->spreadsheets_values->clear($this->spreadsheetId, "{$tabName}!A2:K", $clearReq);
        } catch (\Throwable $e) {
            Log::warning('EmployeeSheetService: clear values warning: ' . $e->getMessage());
        }

        if (!empty($rows)) {
            $body = new ValueRange(['values' => $rows]);
            $service->spreadsheets_values->update(
                $this->spreadsheetId,
                "{$tabName}!A2:K" . (count($rows) + 1),
                $body,
                ['valueInputOption' => 'RAW']
            );
        }

        // Record UserAuditLog entry for export
        $admin = auth()->user();
        if ($admin) {
            try {
                UserAuditLog::record(
                    $admin,
                    null,
                    'EMPLOYEES_EXPORTED_TO_SHEET',
                    [
                        'count'          => count($rows),
                        'spreadsheet_id' => $this->spreadsheetId,
                    ],
                    null,
                    null,
                    'Seluruh Karyawan (' . count($rows) . ' akun)'
                );
            } catch (\Throwable $e) {
                Log::warning('EmployeeSheetService: Failed recording export audit log: ' . $e->getMessage());
            }
        }

        return [
            'success'         => true,
            'count'           => count($rows),
            'spreadsheet_url' => $this->getSpreadsheetUrl(),
            'message'         => "Berhasil meletakkan " . count($rows) . " data karyawan ke Google Spreadsheet.",
        ];
    }

    /**
     * Sync a single user/employee to the Google Spreadsheet in real-time.
     */
    public function syncSingleEmployeeToSheet(User $user): bool
    {
        if (!$this->isSyncEnabled()) {
            Log::info("EmployeeSheetService: syncSingleEmployeeToSheet skipped for user #{$user->id} (GOOGLE_SHEETS_SYNC_ENABLED=false).");
            return false;
        }

        if (!$this->spreadsheetId) {
            return false;
        }

        try {
            $tabName = $this->ensureSheetAndHeaders();
            $service = $this->getSheetsService();

            $range = "{$tabName}!A2:K";
            $response = $service->spreadsheets_values->get($this->spreadsheetId, $range);
            $rows = $response->getValues() ?: [];

            $targetRowIndex = null;
            $userEmail = strtolower(trim((string) $user->email));
            $userPhone = self::normalizePhoneNumber($user->whatsapp_number);
            $userName = strtolower(trim((string) ($user->staff_name ?: $user->name)));

            foreach ($rows as $index => $r) {
                $rowName = strtolower(trim($r[0] ?? ''));
                $rowPhone = self::normalizePhoneNumber($r[2] ?? '');
                $rowEmail = strtolower(trim($r[3] ?? ''));

                if (($userEmail !== '' && $userEmail === $rowEmail) ||
                    ($userPhone !== null && $userPhone === $rowPhone) ||
                    ($userName !== '' && $userName === $rowName)) {
                    $targetRowIndex = $index + 2;
                    break;
                }
            }

            $nowStr = Carbon::now('Asia/Jakarta')->format('d/m/Y H:i');
            $createdAtStr = self::formatCreatedAtWib($user->created_at);
            $createdByStr = self::resolveCreatorNameForUser($user);
            $rowData = [
                $user->staff_name ?: $user->name,
                ($user->role === 'admin' && (empty($user->department) || strcasecmp((string) $user->department, 'Umum') === 0))
                    ? 'Admin'
                    : ($user->department ?: 'Umum'),
                $user->whatsapp_number ?: '',
                $user->email ?: '',
                $user->password ?: '', // Bcrypt hash string ($2y$...)
                self::toSheetRole($user->role),
                $user->subdivision ?: '',
                ($user->trashed() || !$user->is_active) ? 'Nonaktif' : 'Aktif',
                "Tersinkron ({$nowStr})",
                $createdAtStr,
                $createdByStr,
            ];

            if ($targetRowIndex !== null) {
                // Update existing row
                $body = new ValueRange(['values' => [$rowData]]);
                $service->spreadsheets_values->update(
                    $this->spreadsheetId,
                    "{$tabName}!A{$targetRowIndex}:K{$targetRowIndex}",
                    $body,
                    ['valueInputOption' => 'RAW']
                );
            } else {
                // Append as new row
                $body = new ValueRange(['values' => [$rowData]]);
                $service->spreadsheets_values->append(
                    $this->spreadsheetId,
                    "{$tabName}!A:K",
                    $body,
                    ['valueInputOption' => 'RAW']
                );
            }

            return true;
        } catch (\Throwable $e) {
            Log::warning("EmployeeSheetService: Failed syncing user #{$user->id} to sheet: " . $e->getMessage());
            return false;
        }
    }

    /**
     * Trigger real-time staff roster reload in WhatsApp Bot V2.
     */
    public static function syncStaffWithBot(): void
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
            Log::info('Bot V2 staff sync skipped from EmployeeSheetService: ' . $e->getMessage());
        }
    }
}
