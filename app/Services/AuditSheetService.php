<?php

namespace App\Services;

use App\Models\UserAuditLog;
use Carbon\Carbon;
use Google\Client;
use Google\Service\Sheets;
use Google\Service\Sheets\BatchUpdateSpreadsheetRequest;
use Google\Service\Sheets\ClearValuesRequest;
use Google\Service\Sheets\Request;
use Google\Service\Sheets\ValueRange;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class AuditSheetService
{
    private ?Sheets $sheets = null;
    private string $spreadsheetId;
    private string $sheetName = 'Sheet1';

    public function __construct()
    {
        $this->spreadsheetId = (string) (config('services.google.audit_spreadsheet_id') 
            ?: env('GOOGLE_AUDIT_SPREADSHEET_ID', '11FJllelJdd37tR9dUnCawgU1iycm6bQOLMgHM2t-z84'));
    }

    private function getSheetsService(): Sheets
    {
        if ($this->sheets === null) {
            $client = new Client();
            $credentialsPath = storage_path(config('services.google.credentials_path', 'app/google-credentials.json'));
            $client->setAuthConfig($credentialsPath);
            $client->addScope([Sheets::SPREADSHEETS]);
            $this->sheets = new Sheets($client);
        }

        return $this->sheets;
    }

    public function getSpreadsheetId(): string
    {
        return $this->spreadsheetId;
    }

    public function getSpreadsheetUrl(): string
    {
        return "https://docs.google.com/spreadsheets/d/{$this->spreadsheetId}/edit?usp=sharing";
    }

    public static function getHeaders(): array
    {
        return [
            'ID Log',
            'Waktu Kejadian (WIB)',
            'Tipe Aksi',
            'Admin Pelaksana',
            'Target Akun / Pengguna',
            'Keterangan & Rincian Perubahan',
            'Alamat IP',
        ];
    }

    public static function formatActionLabel(?string $action, ?array $changes = null): string
    {
        if ($action === 'PASSWORD_UPDATED_VIA_SHEET_SYNC' && $changes !== null) {
            $info = self::extractUpdateDiffs($changes);
            return $info['has_other'] ? 'Data & Password (Sync Sheet)' : 'Ganti Password (Sync Sheet)';
        }

        if ($action === 'USER_UPDATED' && $changes !== null) {
            $info = self::extractUpdateDiffs($changes);
            if ($info['has_password'] && $info['has_other']) {
                return 'Data & Password Diperbarui';
            }
            if ($info['has_password']) {
                return 'Ganti Password Akun';
            }
            return 'Profil / Izin Diperbarui';
        }

        return match ($action) {
            'USER_CREATED'                    => 'Akun Baru Dibuat',
            'USER_CREATED_VIA_SHEET_SYNC'     => 'User Baru (Sync Sheet)',
            'USER_UPDATED'                    => 'Profil / Izin Diperbarui',
            'USER_UPDATED_VIA_SHEET_SYNC'     => 'Data Diperbarui (Sync Sheet)',
            'PERMISSIONS_UPDATED'             => 'Izin Akun Diperbarui',
            'USER_ARCHIVED'                   => 'Di-Archive (Soft Delete)',
            'USER_RESTORED'                   => 'Akun Dipulihkan',
            'PASSWORD_RESET'                  => 'Reset Password Akun',
            'PASSWORD_UPDATED_VIA_SHEET_SYNC' => 'Ganti Password (Sync Sheet)',
            'BATCH_PERMISSIONS_UPDATED',
            'USER_PERMISSIONS_BATCH_UPDATED'  => 'Update Wewenang Massal',
            'BATCH_USERS_ARCHIVED'            => 'Hapus Massal (Soft Delete)',
            'BATCH_USERS_RESTORED'            => 'Pemulihan Massal',
            'BATCH_USERS_SYNCED_FROM_SHEET'   => 'Sync Karyawan dari Spreadsheet',
            'EMPLOYEES_EXPORTED_TO_SHEET'     => 'Ekspor Karyawan ke Sheet',
            'USER_PROMOTED_HOD'               => 'Diangkat Menjadi HOD',
            'USER_DEMOTED_HOD'                => 'Status HOD Dicabut',
            'ISSUE_DELETED'                   => 'Tiket Dihapus (Soft Delete)',
            'ISSUE_REOPENED'                  => 'Tiket Dibuka Kembali (Reopen)',
            'SPREADSHEET_CONNECTED'           => 'Spreadsheet Tahunan Dihubungkan',
            'SHEETS_FULL_SYNC'                => 'Sinkronisasi Penuh Google Sheets',
            default                           => (string) $action,
        };
    }

    /**
     * Extract synchronized before/after field, permission, and password diffs for Audit Sheet rows & labels.
     *
     * @return array{diffs: array<int, string>, has_password: bool, has_other: bool}
     */
    private static function extractUpdateDiffs(array $changes): array
    {
        if (empty($changes['before']) || empty($changes['after']) || !is_array($changes['before']) || !is_array($changes['after'])) {
            return ['diffs' => [], 'has_password' => false, 'has_other' => false];
        }

        $before = $changes['before'];
        $after = $changes['after'];
        $diffs = [];
        $hasPassword = false;
        $hasOther = false;

        $fieldLabels = [
            'name'            => 'Nama Akun',
            'staff_name'      => 'Nama Staf',
            'email'           => 'Email',
            'role'            => 'Peran',
            'department'      => 'Departemen',
            'subdivision'     => 'Subdivisi',
            'whatsapp_number' => 'No WA',
            'is_hod'          => 'Status HOD',
            'hod_title'       => 'Gelar HOD',
            'is_active'       => 'Status Akun',
        ];
        $permLabels = [
            'can_view_all_departments' => 'Lihat Semua Departemen',
            'can_manage_issues'        => 'Penanganan Isu',
            'can_delete_issues'        => 'Hapus Isu',
            'can_access_analytics'     => 'Akses Analytics',
            'can_access_calendar'      => 'Akses Kalender Operasional',
            'can_sync_google_calendar' => 'Sinkronisasi Google Calendar',
            'can_export_reports'       => 'Export Laporan',
            'can_manage_categories'    => 'Kelola Kategori Isu',
        ];

        $nameChangedToSame = isset($before['name'], $after['name'], $before['staff_name'], $after['staff_name'])
            && trim((string) $before['name']) !== trim((string) $after['name'])
            && trim((string) $before['name']) === trim((string) $before['staff_name'])
            && trim((string) $after['name']) === trim((string) $after['staff_name']);

        foreach ($after as $key => $newVal) {
            if ($key === 'updated_at' || $key === 'is_supervisor') {
                continue;
            }
            $oldVal = $before[$key] ?? null;

            if ($key === 'staff_name' && $nameChangedToSame) {
                continue;
            }
            if ($key === 'email' && strcasecmp(trim((string) $oldVal), trim((string) $newVal)) === 0) {
                continue;
            }
            if ($key === 'password_reset') {
                if ($newVal === true) {
                    $diffs[] = 'Password Akun: Diubah';
                    $hasPassword = true;
                }
                continue;
            }
            if ($key === 'permissions' && (is_array($newVal) || is_array($oldVal))) {
                $oldPerm = is_array($oldVal) ? $oldVal : [];
                $newPerm = is_array($newVal) ? $newVal : [];
                $allKeys = array_unique(array_merge(array_keys($oldPerm), array_keys($newPerm)));
                foreach ($allKeys as $permKey) {
                    $oldB = (bool) ($oldPerm[$permKey] ?? false);
                    $newB = (bool) ($newPerm[$permKey] ?? false);
                    if ($oldB !== $newB) {
                        $pLbl = $permLabels[$permKey] ?? $permKey;
                        $diffs[] = "Izin {$pLbl}: " . ($oldB ? 'Aktif' : 'Nonaktif') . ' -> ' . ($newB ? 'Aktif' : 'Nonaktif');
                        $hasOther = true;
                    }
                }
                continue;
            }
            if ($key === 'is_active') {
                $oldActive = !($oldVal === false || $oldVal === 0 || $oldVal === 'false');
                $newActive = !($newVal === false || $newVal === 0 || $newVal === 'false');
                if ($oldActive !== $newActive) {
                    $diffs[] = 'Status Akun: ' . ($oldActive ? 'Aktif' : 'Nonaktif') . ' -> ' . ($newActive ? 'Aktif' : 'Nonaktif');
                    $hasOther = true;
                }
                continue;
            }
            if ($key === 'is_hod') {
                $oldBool = (bool) $oldVal;
                $newBool = (bool) $newVal;
                if ($oldBool !== $newBool) {
                    $diffs[] = 'Status HOD: ' . ($oldBool ? 'Ya' : 'Tidak') . ' -> ' . ($newBool ? 'Ya' : 'Tidak');
                    $hasOther = true;
                }
                continue;
            }
            if ($key === 'role') {
                if (trim((string) $oldVal) !== trim((string) $newVal)) {
                    $diffs[] = 'Peran: ' . self::formatHumanRole((string) $oldVal) . ' -> ' . self::formatHumanRole((string) $newVal);
                    $hasOther = true;
                }
                continue;
            }

            $oldTrim = trim((string) ($oldVal ?? ''));
            $newTrim = trim((string) ($newVal ?? ''));
            if ($oldTrim !== $newTrim) {
                $label = $fieldLabels[$key] ?? ucfirst(str_replace('_', ' ', $key));
                $oldStr = is_bool($oldVal) ? ($oldVal ? 'Ya' : 'Tidak') : ($oldTrim !== '' ? $oldTrim : '(Kosong)');
                $newStr = is_bool($newVal) ? ($newVal ? 'Ya' : 'Tidak') : ($newTrim !== '' ? $newTrim : '(Kosong)');
                $diffs[] = "{$label}: {$oldStr} -> {$newStr}";
                $hasOther = true;
            }
        }

        return [
            'diffs'        => $diffs,
            'has_password' => $hasPassword,
            'has_other'    => $hasOther,
        ];
    }

    private static function formatHumanRole(?string $role): string
    {
        $r = strtolower(trim((string) $role));
        return match ($r) {
            'admin'      => 'Administrator',
            'department' => 'Departemen',
            'staff', ''  => 'Staff',
            default      => ucfirst($r),
        };
    }

    public static function formatChangesSummary(?array $changes): string
    {
        if (empty($changes)) {
            return '-';
        }

        // Case 1: Batch Action
        if (!empty($changes['batch'])) {
            if (isset($changes['created_count']) || isset($changes['hashed_passwords'])) {
                $c = (int) ($changes['created_count'] ?? 0);
                $u = (int) ($changes['updated_count'] ?? 0);
                $s = $changes['skipped_count'] ?? null;
                $pwUpd = $changes['password_updated_count'] ?? null;
                $pwNew = $changes['new_account_passwords'] ?? null;
                $h = (int) ($changes['hashed_passwords'] ?? 0);
                $err = (int) ($changes['errors_count'] ?? 0);

                if ($pwUpd !== null || $pwNew !== null) {
                    $pwParts = [];
                    if ((int) $pwUpd > 0) {
                        $pwParts[] = "{$pwUpd} ganti password";
                    }
                    if ((int) $pwNew > 0) {
                        $pwParts[] = "{$pwNew} password akun baru";
                    }
                    $pwText = !empty($pwParts) ? implode(', ', $pwParts) : '0 password di-hash';
                } else {
                    $pwText = "{$h} password di-hash";
                }

                $skippedText = $s !== null ? ", {$s} tetap" : '';
                $summary = "Sync Spreadsheet Karyawan: {$c} baru, {$u} diperbarui ({$pwText}){$skippedText}" . ($err > 0 ? ", {$err} gagal." : ".");

                if (!empty($changes['applied_changes']) && is_array($changes['applied_changes'])) {
                    $details = [];
                    $allItems = $changes['applied_changes'];
                    $shownItems = array_slice($allItems, 0, 15);
                    foreach ($shownItems as $item) {
                        $rowNum = $item['row'] ?? '-';
                        $name = $item['name'] ?? 'Akun';
                        $act = $item['action'] ?? '';
                        if ($act === 'created') {
                            $dept = $item['department'] ?? '-';
                            $roleLbl = self::formatHumanRole($item['role'] ?? 'staff');
                            $details[] = "[Baru #{$rowNum}] {$name} ({$dept}, {$roleLbl})";
                        } else {
                            $labels = [];
                            if (!empty($item['diffs']) && is_array($item['diffs'])) {
                                foreach ($item['diffs'] as $d) {
                                    $lbl = $d['label'] ?? ($d['field'] ?? 'Data');
                                    $bVal = $d['before'] ?? null;
                                    $aVal = $d['after'] ?? null;
                                    if ($bVal !== null && $bVal !== '' && $aVal !== null && $aVal !== '') {
                                        if (($d['field'] ?? '') === 'password') {
                                            $labels[] = 'Password: Diubah';
                                        } else {
                                            $labels[] = "{$lbl}: {$bVal} -> {$aVal}";
                                        }
                                    } elseif ($aVal !== null && $aVal !== '') {
                                        $labels[] = "{$lbl}: {$aVal}";
                                    } else {
                                        $labels[] = $lbl;
                                    }
                                }
                            }
                            $labelText = !empty($labels) ? implode(', ', $labels) : 'Data';
                            $details[] = "[Diubah #{$rowNum}] {$name} ({$labelText})";
                        }
                    }
                    $extra = count($allItems) - count($shownItems);
                    if ($extra > 0) {
                        $details[] = "+{$extra} lainnya";
                    }
                    if (!empty($details)) {
                        $summary .= ' Rincian: ' . implode('; ', $details);
                    }
                }

                return $summary;
            }
            $count = $changes['account_count'] ?? 0;
            $action = $changes['action_applied'] ?? 'Aksi Massal';
            $names = [];
            if (!empty($changes['accounts']) && is_array($changes['accounts'])) {
                foreach ($changes['accounts'] as $acc) {
                    $names[] = ($acc['name'] ?? 'Akun') . (!empty($acc['department']) ? " ({$acc['department']})" : '');
                }
            }
            $skipped = !empty($changes['skipped_accounts']) ? " | Dilewati: " . implode(', ', $changes['skipped_accounts']) : '';
            return "Total {$count} Akun [Aksi: {$action}]. Rincian: " . implode('; ', $names) . $skipped;
        }

        // Case 1b: Employee Sheet Export
        if (isset($changes['count']) && isset($changes['spreadsheet_id']) && !isset($changes['total_issues'])) {
            return "Ekspor {$changes['count']} akun karyawan ke Google Spreadsheet (ID: {$changes['spreadsheet_id']}).";
        }

        // Case 2: Password Reset (masked in external Audit Spreadsheet for security)
        if (!empty($changes['reset_to'])) {
            return 'Password akun direset oleh Administrator (sandi disembunyikan demi keamanan; lihat Web Audit).';
        }

        // Case 3: User Created
        if (!empty($changes['created_user'])) {
            $u = $changes['created_user'];
            $prefix = !empty($changes['row']) ? "[Spreadsheet Baris #{$changes['row']}] " : '';
            $parts = [
                'Nama: ' . ($u['name'] ?? '-'),
                'Email: ' . ($u['email'] ?? '-'),
                'Role: ' . self::formatHumanRole($u['role'] ?? 'staff'),
            ];
            if (!empty($u['department'])) {
                $parts[] = 'Dept: ' . $u['department'];
            }
            if (!empty($u['subdivision'])) {
                $parts[] = 'Subdivisi: ' . $u['subdivision'];
            }
            if (!empty($u['whatsapp_number'])) {
                $parts[] = 'No WA: ' . $u['whatsapp_number'];
            }
            if (array_key_exists('is_active', $u) && !$u['is_active']) {
                $parts[] = 'Status: Nonaktif';
            }
            if (!empty($u['password_mode'])) {
                if ($u['password_mode'] === 'hash_plain') {
                    $parts[] = 'Password: Password baru di-hash';
                } elseif ($u['password_mode'] === 'generate_default') {
                    $parts[] = 'Password: Password default di-hash';
                }
            }
            if (!empty($u['is_hod'])) {
                $parts[] = 'HOD';
            }
            return $prefix . implode(', ', $parts);
        }

        // Case 4: User Archived / Restored
        if (!empty($changes['archived_user'])) {
            $u = $changes['archived_user'];
            return "Akun di-archive (Soft Delete): {$u['name']} ({$u['email']})";
        }
        if (!empty($changes['restored_user'])) {
            $u = $changes['restored_user'];
            return "Akun dipulihkan kembali: {$u['name']} ({$u['email']})";
        }

        // Case 5: Standard User Update (Before -> After)
        if (!empty($changes['before']) && !empty($changes['after'])) {
            $extracted = self::extractUpdateDiffs($changes);
            $diffs = $extracted['diffs'];

            $prefix = !empty($changes['row']) ? "[Spreadsheet Baris #{$changes['row']}] " : '';
            return count($diffs) > 0 ? $prefix . implode(' | ', $diffs) : $prefix . 'Tidak ada perubahan data';
        }

        // Case 6: HOD toggle
        if (isset($changes['is_hod'])) {
            $status = $changes['is_hod'] ? 'Diangkat HOD' : 'Dicabut dari HOD';
            $title = !empty($changes['hod_title']) ? " (Gelar: {$changes['hod_title']})" : '';
            return "{$status}{$title}";
        }

        // Case 7: Ticket Soft Delete
        if (!empty($changes['deletion_reason'])) {
            $code = $changes['issue_code'] ?? '-';
            $depts = is_array($changes['target_departments'] ?? null)
                ? implode(', ', $changes['target_departments'])
                : ($changes['target_departments'] ?? '-');
            $status = $changes['status_at_deletion'] ?? '-';
            $age = $changes['age_minutes'] ?? 0;
            return "Tiket #{$code} ({$depts}, status: {$status}, usia: {$age}m) dihapus. Alasan: {$changes['deletion_reason']}";
        }

        // Case 7b: Ticket Reopened
        if (isset($changes['reopen_count'])) {
            $code = $changes['issue_code'] ?? '-';
            $cnt = $changes['reopen_count'] ?? 1;
            $reason = $changes['reason'] ?? '-';
            return "Tiket #{$code} dibuka kembali (Reopen #{$cnt}). Alasan: {$reason}";
        }

        // Case 8: Yearly Spreadsheet Connected
        if (isset($changes['year']) && isset($changes['spreadsheet_id'])) {
            return "Spreadsheet Tahun {$changes['year']} dihubungkan (ID: {$changes['spreadsheet_id']})";
        }

        // Case 9: Full Lean Sheet Sync
        if (array_key_exists('total_issues', $changes)) {
            $total = $changes['total_issues'] ?? '-';
            $status = !empty($changes['success']) ? 'Berhasil' : 'Gagal';
            return "Sinkronisasi penuh Google Sheets {$status} ({$total} tiket).";
        }

        return json_encode($changes, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    public static function formatRow(UserAuditLog $log): array
    {
        $wibTime = $log->created_at 
            ? Carbon::parse($log->created_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i:s') . ' WIB'
            : '-';

        return [
            (string) $log->id,
            $wibTime,
            self::formatActionLabel($log->action, $log->changes),
            $log->admin_name ?: ($log->admin?->staff_name ?: ($log->admin?->name ?: 'System')),
            $log->target_user_name ?: ($log->targetUser?->staff_name ?: ($log->targetUser?->name ?: 'Multi Akun')),
            self::formatChangesSummary($log->changes),
            ($log->ip_address === '::1' ? '127.0.0.1' : ($log->ip_address ?: '-')),
        ];
    }

    private array $sheetCache = [];

    /**
     * Map Carbon/string date to Indonesian abbreviated month name tab (e.g. "Okt 2026").
     */
    public static function getSheetTitleForDate(?string $dateString = null): string
    {
        $carbon = $dateString 
            ? Carbon::parse($dateString)->setTimezone('Asia/Jakarta') 
            : Carbon::now('Asia/Jakarta');

        $monthNum = (int) $carbon->format('n');
        $year = $carbon->format('Y');

        $months = [
            1 => 'Jan', 2 => 'Feb', 3 => 'Mar', 4 => 'Apr', 5 => 'Mei', 6 => 'Jun',
            7 => 'Jul', 8 => 'Agu', 9 => 'Sep', 10 => 'Okt', 11 => 'Nov', 12 => 'Des'
        ];

        $mName = $months[$monthNum] ?? $carbon->format('M');
        return "{$mName} {$year}";
    }

    /**
     * Retrieve and cache current sheet titles and IDs from the spreadsheet.
     *
     * @return array<string, int> [sheetTitle => sheetId]
     */
    private function getSpreadsheetSheets(): array
    {
        try {
            $service = $this->getSheetsService();
            $spreadsheet = $service->spreadsheets->get($this->spreadsheetId);
            $sheetsMap = [];

            foreach ($spreadsheet->getSheets() as $sheet) {
                $props = $sheet->getProperties();
                if ($props) {
                    $sheetsMap[$props->getTitle()] = (int) $props->getSheetId();
                }
            }

            $this->sheetCache = $sheetsMap;
            return $sheetsMap;
        } catch (\Throwable $e) {
            Log::warning('AuditSheetService: failed to get sheets metadata: ' . $e->getMessage());
            return $this->sheetCache;
        }
    }

    /**
     * Ensure a specific monthly tab exists in the spreadsheet.
     * If 'Sheet1' is present, rename it to $sheetTitle. Otherwise, create a new sheet tab.
     */
    public function ensureSheetExists(string $sheetTitle): int
    {
        $cacheKey = "audit_sheet_tab:{$this->spreadsheetId}:{$sheetTitle}";
        $cachedSheetId = Cache::get($cacheKey);
        if ($cachedSheetId !== null) {
            $this->sheetCache[$sheetTitle] = (int) $cachedSheetId;
            return (int) $cachedSheetId;
        }

        if (empty($this->sheetCache)) {
            $this->getSpreadsheetSheets();
        }

        // 1. If tab already exists, cache and return its sheetId
        if (isset($this->sheetCache[$sheetTitle])) {
            Cache::put($cacheKey, (int) $this->sheetCache[$sheetTitle], now()->addHours(12));
            return $this->sheetCache[$sheetTitle];
        }

        $service = $this->getSheetsService();

        // 2. If default 'Sheet1' exists, rename it to the target monthly title
        if (isset($this->sheetCache['Sheet1'])) {
            try {
                $sheet1Id = $this->sheetCache['Sheet1'];
                $renameRequest = new Request([
                    'updateSheetProperties' => [
                        'properties' => [
                            'sheetId' => $sheet1Id,
                            'title'   => $sheetTitle,
                        ],
                        'fields' => 'title',
                    ],
                ]);

                $batchUpdate = new BatchUpdateSpreadsheetRequest(['requests' => [$renameRequest]]);
                $service->spreadsheets->batchUpdate($this->spreadsheetId, $batchUpdate);

                unset($this->sheetCache['Sheet1']);
                $this->sheetCache[$sheetTitle] = $sheet1Id;

                $this->ensureHeaderAndStyling($sheet1Id, $sheetTitle);
                return $sheet1Id;
            } catch (\Throwable $e) {
                Log::warning("AuditSheetService: failed to rename Sheet1 to '{$sheetTitle}': " . $e->getMessage());
            }
        }

        // 3. Otherwise, create a new sheet tab with $sheetTitle
        try {
            $addSheetRequest = new Request([
                'addSheet' => [
                    'properties' => [
                        'title' => $sheetTitle,
                    ],
                ],
            ]);

            $batchUpdate = new BatchUpdateSpreadsheetRequest(['requests' => [$addSheetRequest]]);
            $response = $service->spreadsheets->batchUpdate($this->spreadsheetId, $batchUpdate);

            $newSheetId = (int) $response->getReplies()[0]->getAddSheet()->getProperties()->getSheetId();
            $this->sheetCache[$sheetTitle] = $newSheetId;

            $this->ensureHeaderAndStyling($newSheetId, $sheetTitle);
            return $newSheetId;
        } catch (\Throwable $e) {
            Log::warning("AuditSheetService: failed to add sheet '{$sheetTitle}': " . $e->getMessage());
            return $this->sheetCache[$sheetTitle] ?? 0;
        }
    }

    /**
     * Ensure headers and styling on the specific monthly sheet tab.
     */
    public function ensureHeaderAndStyling(?int $sheetId = null, ?string $sheetTitle = null): void
    {
        try {
            $service = $this->getSheetsService();

            if ($sheetTitle === null) {
                $sheetTitle = self::getSheetTitleForDate();
            }

            if ($sheetId === null) {
                if (empty($this->sheetCache)) {
                    $this->getSpreadsheetSheets();
                }
                $sheetId = $this->sheetCache[$sheetTitle] ?? 0;
            }

            // 1. Write Header row values: 'Okt 2026'!A1:G1
            $headerRange = "'{$sheetTitle}'!A1:G1";
            $valueRange = new ValueRange([
                'values' => [self::getHeaders()],
            ]);
            $service->spreadsheets_values->update($this->spreadsheetId, $headerRange, $valueRange, [
                'valueInputOption' => 'RAW',
            ]);

            // 2. Style headers: Charcoal background #1C1B0E, Gold text #C9AA71, Bold, Freeze Row 1
            $requests = [
                // Freeze row 1
                new Request([
                    'updateSheetProperties' => [
                        'properties' => [
                            'sheetId' => $sheetId,
                            'gridProperties' => [
                                'frozenRowCount' => 1,
                            ],
                        ],
                        'fields' => 'gridProperties.frozenRowCount',
                    ],
                ]),
                // Style Header Row 1
                new Request([
                    'repeatCell' => [
                        'range' => [
                            'sheetId'          => $sheetId,
                            'startRowIndex'    => 0,
                            'endRowIndex'      => 1,
                            'startColumnIndex' => 0,
                            'endColumnIndex'   => 7,
                        ],
                        'cell' => [
                            'userEnteredFormat' => [
                                'backgroundColor' => [
                                    'red'   => 0.110,
                                    'green' => 0.106,
                                    'blue'  => 0.055,
                                ],
                                'textFormat' => [
                                    'foregroundColor' => [
                                        'red'   => 0.788,
                                        'green' => 0.667,
                                        'blue'  => 0.443,
                                    ],
                                    'fontSize' => 10,
                                    'bold'     => true,
                                ],
                                'horizontalAlignment' => 'CENTER',
                                'verticalAlignment'   => 'MIDDLE',
                                'wrapStrategy'        => 'WRAP',
                            ],
                        ],
                        'fields' => 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment,wrapStrategy)',
                    ],
                ]),
                // Set Column Widths
                new Request([
                    'updateDimensionProperties' => [
                        'range' => [
                            'sheetId'    => $sheetId,
                            'dimension'  => 'COLUMNS',
                            'startIndex' => 0,
                            'endIndex'   => 1,
                        ],
                        'properties' => ['pixelSize' => 80], // ID
                        'fields'     => 'pixelSize',
                    ],
                ]),
                new Request([
                    'updateDimensionProperties' => [
                        'range' => [
                            'sheetId'    => $sheetId,
                            'dimension'  => 'COLUMNS',
                            'startIndex' => 1,
                            'endIndex'   => 2,
                        ],
                        'properties' => ['pixelSize' => 180], // Waktu
                        'fields'     => 'pixelSize',
                    ],
                ]),
                new Request([
                    'updateDimensionProperties' => [
                        'range' => [
                            'sheetId'    => $sheetId,
                            'dimension'  => 'COLUMNS',
                            'startIndex' => 2,
                            'endIndex'   => 3,
                        ],
                        'properties' => ['pixelSize' => 180], // Tipe Aksi
                        'fields'     => 'pixelSize',
                    ],
                ]),
                new Request([
                    'updateDimensionProperties' => [
                        'range' => [
                            'sheetId'    => $sheetId,
                            'dimension'  => 'COLUMNS',
                            'startIndex' => 3,
                            'endIndex'   => 4,
                        ],
                        'properties' => ['pixelSize' => 160], // Admin
                        'fields'     => 'pixelSize',
                    ],
                ]),
                new Request([
                    'updateDimensionProperties' => [
                        'range' => [
                            'sheetId'    => $sheetId,
                            'dimension'  => 'COLUMNS',
                            'startIndex' => 4,
                            'endIndex'   => 5,
                        ],
                        'properties' => ['pixelSize' => 220], // Target
                        'fields'     => 'pixelSize',
                    ],
                ]),
                new Request([
                    'updateDimensionProperties' => [
                        'range' => [
                            'sheetId'    => $sheetId,
                            'dimension'  => 'COLUMNS',
                            'startIndex' => 5,
                            'endIndex'   => 6,
                        ],
                        'properties' => ['pixelSize' => 400], // Keterangan
                        'fields'     => 'pixelSize',
                    ],
                ]),
                new Request([
                    'updateDimensionProperties' => [
                        'range' => [
                            'sheetId'    => $sheetId,
                            'dimension'  => 'COLUMNS',
                            'startIndex' => 6,
                            'endIndex'   => 7,
                        ],
                        'properties' => ['pixelSize' => 130], // IP
                        'fields'     => 'pixelSize',
                    ],
                ]),
            ];

            $batchUpdate = new BatchUpdateSpreadsheetRequest(['requests' => $requests]);
            $service->spreadsheets->batchUpdate($this->spreadsheetId, $batchUpdate);
        } catch (\Throwable $e) {
            Log::warning('AuditSheetService: failed to ensure header/styling: ' . $e->getMessage());
        }
    }

    /**
     * Format a decorative monthly divider row (kept for utility/backward compatibility).
     */
    public static function formatMonthSeparator(string $monthKey): array
    {
        $carbon = Carbon::createFromFormat('Y-m', $monthKey)->locale('id');
        $monthName = strtoupper($carbon->translatedFormat('F Y'));

        return [
            "📅 {$monthName}",
            "=== AWAL PERIODE BULAN {$monthName} ===",
            "---",
            "---",
            "---",
            "---",
            "---",
        ];
    }

    /**
     * Real-time append single log to its respective monthly sheet tab. Non-blocking & silent on failure.
     */
    public function appendLog(UserAuditLog $log): bool
    {
        try {
            $service = $this->getSheetsService();
            $sheetTitle = self::getSheetTitleForDate($log->created_at ? (string) $log->created_at : null);

            // Ensure the monthly sheet exists and is styled
            $this->ensureSheetExists($sheetTitle);

            $rowsToAppend = [self::formatRow($log)];

            $valueRange = new ValueRange(['values' => $rowsToAppend]);
            $service->spreadsheets_values->append($this->spreadsheetId, "'{$sheetTitle}'!A:G", $valueRange, [
                'valueInputOption' => 'RAW',
                'insertDataOption' => 'INSERT_ROWS',
            ]);

            return true;
        } catch (\Throwable $e) {
            Log::warning("AuditSheetService: failed to append log #{$log->id} to '{$sheetTitle}': " . $e->getMessage());
            return false;
        }
    }

    /**
     * Batch append multiple audit logs in a single Google Sheets API call per monthly tab.
     *
     * @param array<int, UserAuditLog> $logs
     */
    public function appendLogsBatch(array $logs): bool
    {
        if (empty($logs)) {
            return true;
        }

        try {
            $service = $this->getSheetsService();
            $groupedRows = [];

            foreach ($logs as $log) {
                if (!$log instanceof UserAuditLog) {
                    continue;
                }
                $sheetTitle = self::getSheetTitleForDate($log->created_at ? (string) $log->created_at : null);
                $groupedRows[$sheetTitle][] = self::formatRow($log);
            }

            foreach ($groupedRows as $sheetTitle => $rowsToAppend) {
                $this->ensureSheetExists($sheetTitle);
                $valueRange = new ValueRange(['values' => $rowsToAppend]);
                $service->spreadsheets_values->append($this->spreadsheetId, "'{$sheetTitle}'!A:G", $valueRange, [
                    'valueInputOption' => 'RAW',
                    'insertDataOption' => 'INSERT_ROWS',
                ]);
            }

            return true;
        } catch (\Throwable $e) {
            Log::warning('AuditSheetService: failed to batch append ' . count($logs) . ' audit logs: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Full synchronization: rewrite all logs cleanly distributed into their respective monthly sheets.
     */
    public function syncAllLogs(): array
    {
        $service = $this->getSheetsService();

        // 1. Fetch all logs ordered chronologically
        $logs = UserAuditLog::with(['admin', 'targetUser'])->orderBy('id', 'asc')->get();

        // 2. Group logs by monthly tab title (e.g. "Okt 2026")
        $grouped = $logs->groupBy(function ($log) {
            return self::getSheetTitleForDate($log->created_at ? (string) $log->created_at : null);
        });

        // If no logs, ensure at least current month sheet exists
        if ($grouped->isEmpty()) {
            $currentTitle = self::getSheetTitleForDate();
            $sheetId = $this->ensureSheetExists($currentTitle);
            $this->ensureHeaderAndStyling($sheetId, $currentTitle);

            return [
                'success'   => true,
                'count'     => 0,
                'sheet_url' => $this->getSpreadsheetUrl(),
                'message'   => 'Belum ada data riwayat audit untuk disinkronkan.',
            ];
        }

        $totalRowsSynced = 0;
        $syncedSheets = [];

        foreach ($grouped as $sheetTitle => $monthLogs) {
            // Ensure monthly sheet tab exists and is formatted
            $sheetId = $this->ensureSheetExists($sheetTitle);

            // Clear previous records in this sheet (from row 2 downwards)
            try {
                $service->spreadsheets_values->clear(
                    $this->spreadsheetId,
                    "'{$sheetTitle}'!A2:Z",
                    new ClearValuesRequest()
                );
            } catch (\Throwable $e) {
                Log::warning("AuditSheetService: error clearing '{$sheetTitle}': " . $e->getMessage());
            }

            // Ensure header row is intact
            $this->ensureHeaderAndStyling($sheetId, $sheetTitle);

            // Build rows
            $rows = [];
            foreach ($monthLogs as $log) {
                $rows[] = self::formatRow($log);
            }

            if (!empty($rows)) {
                $range = "'{$sheetTitle}'!A2:G" . (count($rows) + 1);
                $valueRange = new ValueRange(['values' => $rows]);
                $service->spreadsheets_values->update($this->spreadsheetId, $range, $valueRange, [
                    'valueInputOption' => 'RAW',
                ]);

                $totalRowsSynced += count($rows);
                $syncedSheets[] = $sheetTitle;
            }
        }

        $sheetsListStr = implode(', ', $syncedSheets);

        return [
            'success'   => true,
            'count'     => $totalRowsSynced,
            'sheet_url' => $this->getSpreadsheetUrl(),
            'message'   => "Berhasil menyinkronkan {$totalRowsSynced} data audit ke dalam " . count($syncedSheets) . " tab bulanan ({$sheetsListStr}) di Google Spreadsheet.",
        ];
    }
}
