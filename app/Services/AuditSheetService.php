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
    private const MONTHLY_TAB_PATTERN = '/^(Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)\s+\d{4}$/i';
    private ?Sheets $sheets = null;
    private string $spreadsheetId;
    private string $sheetName = 'Sheet1';

    public function __construct()
    {
        $this->spreadsheetId = trim((string) config('services.google.audit_spreadsheet_id', ''));
    }

    /**
     * Determine whether Google Sheets synchronization is enabled.
     */
    protected function isSyncEnabled(): bool
    {
        return (bool) config('telunas.google_sheets.sync_enabled', true);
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
        return $this->spreadsheetId !== ''
            ? "https://docs.google.com/spreadsheets/d/{$this->spreadsheetId}/edit?usp=sharing"
            : '';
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

        if ($action === 'ISSUE_UPDATED' && $changes !== null) {
            $source = strtolower((string) ($changes['source'] ?? ''));
            $restored = is_array($changes['restored_locked_columns'] ?? null) ? $changes['restored_locked_columns'] : [];
            $allowed = is_array($changes['changes'] ?? null) ? $changes['changes'] : [];
            $isFromSheet = str_contains($source, 'google sheet') || !empty($restored);

            if ($isFromSheet && !empty($allowed) && !empty($restored)) {
                return 'Tarik & Restore Sheet';
            }
            if ($isFromSheet && !empty($restored)) {
                return 'Restore Sheet Isu';
            }
            if ($isFromSheet && !empty($allowed)) {
                return 'Tarik Edit Sheet';
            }
            return 'Tiket Isu Diperbarui';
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
            'PASSWORD_SELF_RESET'             => 'Ganti Password Mandiri',
            'PASSWORD_UPDATED_VIA_SHEET_SYNC' => 'Ganti Password (Sync Sheet)',
            'BATCH_PERMISSIONS_UPDATED',
            'USER_PERMISSIONS_BATCH_UPDATED'  => 'Update Wewenang Massal',
            'BATCH_USERS_ARCHIVED'            => 'Hapus Massal (Soft Delete)',
            'BATCH_USERS_RESTORED'            => 'Pemulihan Massal',
            'BATCH_USERS_SYNCED_FROM_SHEET'   => 'Sync Karyawan dari Spreadsheet',
            'EMPLOYEES_EXPORTED_TO_SHEET'     => 'Ekspor Karyawan ke Sheet',
            'USER_PROMOTED_HOD'               => 'Diangkat Menjadi HOD',
            'USER_DEMOTED_HOD'                => 'Status HOD Dicabut',
            'ISSUE_UPDATED'                   => 'Tiket Isu Diperbarui',
            'ISSUE_DELETED'                   => 'Tiket Dihapus (Soft Delete)',
            'ISSUE_REOPENED'                  => 'Tiket Dibuka Kembali (Reopen)',
            'ISSUE_DELETE_REQUESTED'          => 'Pengajuan Hapus Tiket',
            'ISSUE_DELETE_REQUEST_REJECTED'   => 'Pengajuan Hapus Tiket Ditolak',
            'SPREADSHEET_CONNECTED'           => 'Spreadsheet Tahunan Dihubungkan',
            'SHEETS_FULL_SYNC'                => 'Sinkronisasi Penuh Google Sheets',
            'wa_template_updated'             => 'Template WA Diperbarui',
            'wa_template_toggled'             => 'Status Template WA Diubah',
            'wa_template_reset'               => 'Template WA Direset',
            'wa_templates_reset_all'          => 'Semua Template WA Direset',
            'department_created'              => 'Departemen Baru Ditambahkan',
            'department_updated'              => 'Departemen Diperbarui',
            'department_deleted'              => 'Departemen Dihapus',
            'subdivision_added'               => 'Subdivisi Ditambahkan',
            'subdivision_renamed'             => 'Subdivisi Diubah Nama',
            'subdivision_removed'             => 'Subdivisi Dihapus',
            default                           => (string) $action,
        };
    }

    /**
     * Extract structured before/after field, permission, and password diffs for Audit Sheet & Web reconstruction.
     *
     * @return array<int, array{field: string, label: string, before: ?string, after: string, sensitive: bool}>
     */
    private static function extractStructuredDiffs(array $changes): array
    {
        if (empty($changes['before']) || empty($changes['after']) || !is_array($changes['before']) || !is_array($changes['after'])) {
            return [];
        }

        $before = $changes['before'];
        $after = $changes['after'];
        $diffs = [];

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
                    $diffs[] = [
                        'field'     => 'password',
                        'label'     => 'Password Akun',
                        'before'    => '••••••••',
                        'after'     => 'Password baru (di-hash Bcrypt)',
                        'sensitive' => true,
                    ];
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
                        $diffs[] = [
                            'field'     => "perm_{$permKey}",
                            'label'     => "Izin {$pLbl}",
                            'before'    => $oldB ? 'Aktif' : 'Nonaktif',
                            'after'     => $newB ? 'Aktif' : 'Nonaktif',
                            'sensitive' => false,
                        ];
                    }
                }
                continue;
            }
            if ($key === 'is_active') {
                $oldActive = !($oldVal === false || $oldVal === 0 || $oldVal === 'false');
                $newActive = !($newVal === false || $newVal === 0 || $newVal === 'false');
                if ($oldActive !== $newActive) {
                    $diffs[] = [
                        'field'     => 'is_active',
                        'label'     => 'Status Akun',
                        'before'    => $oldActive ? 'Aktif' : 'Nonaktif',
                        'after'     => $newActive ? 'Aktif' : 'Nonaktif',
                        'sensitive' => !$newActive,
                    ];
                }
                continue;
            }
            if ($key === 'is_hod') {
                $oldBool = (bool) $oldVal;
                $newBool = (bool) $newVal;
                if ($oldBool !== $newBool) {
                    $diffs[] = [
                        'field'     => 'is_hod',
                        'label'     => 'Status HOD',
                        'before'    => $oldBool ? 'Ya' : 'Tidak',
                        'after'     => $newBool ? 'Ya' : 'Tidak',
                        'sensitive' => false,
                    ];
                }
                continue;
            }
            if ($key === 'role') {
                if (trim((string) $oldVal) !== trim((string) $newVal)) {
                    $diffs[] = [
                        'field'     => 'role',
                        'label'     => 'Peran',
                        'before'    => self::formatHumanRole((string) $oldVal),
                        'after'     => self::formatHumanRole((string) $newVal),
                        'sensitive' => true,
                    ];
                }
                continue;
            }

            $oldTrim = trim((string) ($oldVal ?? ''));
            $newTrim = trim((string) ($newVal ?? ''));
            if ($oldTrim !== $newTrim) {
                $label = $fieldLabels[$key] ?? ucfirst(str_replace('_', ' ', $key));
                $oldStr = is_bool($oldVal) ? ($oldVal ? 'Ya' : 'Tidak') : ($oldTrim !== '' ? $oldTrim : '(Kosong)');
                $newStr = is_bool($newVal) ? ($newVal ? 'Ya' : 'Tidak') : ($newTrim !== '' ? $newTrim : '(Kosong)');
                $diffs[] = [
                    'field'     => $key,
                    'label'     => $label,
                    'before'    => $oldStr,
                    'after'     => $newStr,
                    'sensitive' => false,
                ];
            }
        }

        return $diffs;
    }

    /**
     * Extract synchronized before/after field, permission, and password diffs for Audit Sheet rows & labels.
     *
     * @return array{diffs: array<int, string>, has_password: bool, has_other: bool}
     */
    private static function extractUpdateDiffs(array $changes): array
    {
        $structured = self::extractStructuredDiffs($changes);
        $diffs = [];
        $hasPassword = false;
        $hasOther = false;

        foreach ($structured as $item) {
            if ($item['field'] === 'password') {
                $diffs[] = 'Password Akun: Diubah';
                $hasPassword = true;
            } else {
                $diffs[] = "{$item['label']}: {$item['before']} -> {$item['after']}";
                $hasOther = true;
            }
        }

        return [
            'diffs'        => $diffs,
            'has_password' => $hasPassword,
            'has_other'    => $hasOther,
        ];
    }

    /**
     * Enrich legacy BATCH_USERS_SYNCED_FROM_SHEET logs in-memory (read-only) using their sibling individual logs
     * so historical Web Audit & Audit Sheet entries show exact password math and per-account changes without mutating DB.
     *
     * @param iterable<int, UserAuditLog> $logs
     */
    public static function enrichBatchSyncLogs(iterable $logs): void
    {
        $targets = [];
        foreach ($logs as $log) {
            if (!$log instanceof UserAuditLog || $log->action !== 'BATCH_USERS_SYNCED_FROM_SHEET') {
                continue;
            }
            $c = is_array($log->changes) ? $log->changes : [];
            $hasApplied = !empty($c['applied_changes']) && is_array($c['applied_changes']);
            $totalAffected = (int) ($c['created_count'] ?? 0) + (int) ($c['updated_count'] ?? 0);
            if (!$hasApplied && $totalAffected > 0) {
                $targets[] = $log;
            }
        }

        if (empty($targets)) {
            return;
        }

        $allBatchIds = UserAuditLog::where('action', 'BATCH_USERS_SYNCED_FROM_SHEET')
            ->orderBy('id', 'asc')
            ->pluck('id')
            ->all();

        $minTs = null;
        $maxTs = null;
        foreach ($targets as $t) {
            $ts = $t->created_at ? Carbon::parse($t->created_at)->getTimestamp() : null;
            if ($ts === null) {
                continue;
            }
            $minTs = $minTs === null ? $ts : min($minTs, $ts);
            $maxTs = $maxTs === null ? $ts : max($maxTs, $ts);
        }

        if ($minTs === null || $maxTs === null) {
            return;
        }

        $candidates = UserAuditLog::whereIn('action', [
                'USER_CREATED_VIA_SHEET_SYNC',
                'USER_UPDATED_VIA_SHEET_SYNC',
                'PASSWORD_UPDATED_VIA_SHEET_SYNC',
            ])
            ->whereBetween('created_at', [
                Carbon::createFromTimestamp($minTs - 30),
                Carbon::createFromTimestamp($maxTs + 2),
            ])
            ->orderBy('id', 'asc')
            ->get();

        if ($candidates->isEmpty()) {
            return;
        }

        foreach ($targets as $batchLog) {
            $batchTs = Carbon::parse($batchLog->created_at)->getTimestamp();
            $batchChanges = is_array($batchLog->changes) ? $batchLog->changes : [];
            $batchSheetId = $batchChanges['spreadsheet_id'] ?? null;

            $prevBatchId = 0;
            foreach ($allBatchIds as $bId) {
                if ((int) $bId < (int) $batchLog->id) {
                    $prevBatchId = (int) $bId;
                } else {
                    break;
                }
            }

            $matched = [];
            foreach ($candidates as $sib) {
                if ((int) $sib->id <= $prevBatchId || (int) $sib->id >= (int) $batchLog->id) {
                    continue;
                }
                $sibTs = $sib->created_at ? Carbon::parse($sib->created_at)->getTimestamp() : null;
                if ($sibTs === null || $sibTs < ($batchTs - 30) || $sibTs > ($batchTs + 2)) {
                    continue;
                }
                if ($batchLog->admin_id !== null && $sib->admin_id !== null && (int) $sib->admin_id !== (int) $batchLog->admin_id) {
                    continue;
                }
                $sibChanges = is_array($sib->changes) ? $sib->changes : [];
                $sibSheetId = $sibChanges['spreadsheet_id'] ?? null;
                if (!empty($batchSheetId) && !empty($sibSheetId) && $batchSheetId !== $sibSheetId) {
                    continue;
                }
                $matched[] = $sib;
            }

            if (empty($matched)) {
                continue;
            }

            $appliedItems = [];
            $pwUpdatedCount = 0;
            $explicitPwNewCount = 0;
            $createdNoModeIndices = [];

            foreach ($matched as $sib) {
                $sc = is_array($sib->changes) ? $sib->changes : [];
                if ($sib->action === 'USER_CREATED_VIA_SHEET_SYNC') {
                    $u = is_array($sc['created_user'] ?? null) ? $sc['created_user'] : [];
                    $role = $u['role'] ?? 'staff';
                    $diffs = [
                        ['field' => 'role', 'label' => 'Peran (Role)', 'before' => null, 'after' => self::formatHumanRole($role), 'sensitive' => $role === 'admin'],
                    ];
                    if (!empty($u['department'])) {
                        $diffs[] = ['field' => 'department', 'label' => 'Departemen', 'before' => null, 'after' => (string) $u['department'], 'sensitive' => false];
                    }
                    if (!empty($u['subdivision'])) {
                        $diffs[] = ['field' => 'subdivision', 'label' => 'Subdivisi', 'before' => null, 'after' => (string) $u['subdivision'], 'sensitive' => false];
                    }
                    if (!empty($u['whatsapp_number'])) {
                        $diffs[] = ['field' => 'whatsapp_number', 'label' => 'WhatsApp', 'before' => null, 'after' => (string) $u['whatsapp_number'], 'sensitive' => false];
                    }
                    if (array_key_exists('is_active', $u) && !$u['is_active']) {
                        $diffs[] = ['field' => 'is_active', 'label' => 'Status Akun', 'before' => null, 'after' => 'Nonaktif', 'sensitive' => true];
                    }

                    $pwMode = $u['password_mode'] ?? null;
                    if ($pwMode === 'hash_plain' || $pwMode === 'generate_default') {
                        $explicitPwNewCount++;
                        $diffs[] = [
                            'field'     => 'password',
                            'label'     => 'Password',
                            'before'    => null,
                            'after'     => $pwMode === 'hash_plain'
                                ? 'Password baru (di-hash Bcrypt)'
                                : 'Password default otomatis (di-hash Bcrypt)',
                            'sensitive' => false,
                        ];
                    } elseif ($pwMode === null) {
                        $createdNoModeIndices[] = count($appliedItems);
                    }

                    $appliedItems[] = [
                        'row'            => $sc['row'] ?? null,
                        'action'         => 'created',
                        'user_id'        => $sib->target_user_id,
                        'name'           => $u['name'] ?? $sib->target_user_name ?? 'Akun Baru',
                        'email'          => $u['email'] ?? null,
                        'department'     => $u['department'] ?? null,
                        'subdivision'    => $u['subdivision'] ?? null,
                        'role'           => $role,
                        'sensitive'      => $role === 'admin',
                        'sensitive_tags' => $role === 'admin' ? ['NEW_ADMIN'] : [],
                        'diffs'          => $diffs,
                    ];
                } else {
                    $before = is_array($sc['before'] ?? null) ? $sc['before'] : [];
                    $after = is_array($sc['after'] ?? null) ? $sc['after'] : [];
                    $structDiffs = self::extractStructuredDiffs($sc);
                    $hasPasswordDiff = ($sib->action === 'PASSWORD_UPDATED_VIA_SHEET_SYNC') || !empty($after['password_reset']);

                    if ($hasPasswordDiff) {
                        $pwUpdatedCount++;
                        $alreadyHasPwDiff = false;
                        foreach ($structDiffs as $sd) {
                            if ($sd['field'] === 'password') {
                                $alreadyHasPwDiff = true;
                                break;
                            }
                        }
                        if (!$alreadyHasPwDiff) {
                            $structDiffs[] = [
                                'field'     => 'password',
                                'label'     => 'Password',
                                'before'    => '••••••••',
                                'after'     => 'Password baru (di-hash Bcrypt)',
                                'sensitive' => true,
                            ];
                        }
                    }

                    $sensitiveTags = [];
                    if (!empty($after['role']) && !empty($before['role']) && $before['role'] !== $after['role']) {
                        if ($after['role'] === 'admin') {
                            $sensitiveTags[] = 'PROMOTED_TO_ADMIN';
                        } elseif ($before['role'] === 'admin') {
                            $sensitiveTags[] = 'DEMOTED_FROM_ADMIN';
                        }
                    }
                    if ($hasPasswordDiff) {
                        $sensitiveTags[] = 'PASSWORD_CHANGED';
                    }
                    if (array_key_exists('is_active', $after) && $after['is_active'] === false) {
                        $sensitiveTags[] = 'ACCOUNT_DEACTIVATED';
                    }

                    $appliedItems[] = [
                        'row'            => $sc['row'] ?? null,
                        'action'         => 'updated',
                        'user_id'        => $sib->target_user_id,
                        'name'           => $sib->target_user_name ?: ($after['staff_name'] ?? $after['name'] ?? 'Akun'),
                        'email'          => $after['email'] ?? ($before['email'] ?? null),
                        'department'     => $after['department'] ?? ($before['department'] ?? null),
                        'role'           => $after['role'] ?? ($before['role'] ?? 'staff'),
                        'sensitive'      => !empty($sensitiveTags),
                        'sensitive_tags' => $sensitiveTags,
                        'diffs'          => $structDiffs,
                    ];
                }
            }

            $hashedTotal = (int) ($batchChanges['hashed_passwords'] ?? 0);
            $inferredPwNew = max(0, min(count($createdNoModeIndices), $hashedTotal - $pwUpdatedCount - $explicitPwNewCount));
            for ($i = 0; $i < $inferredPwNew; $i++) {
                $targetIdx = $createdNoModeIndices[$i];
                $appliedItems[$targetIdx]['diffs'][] = [
                    'field'     => 'password',
                    'label'     => 'Password',
                    'before'    => null,
                    'after'     => 'Password awal (di-hash Bcrypt)',
                    'sensitive' => false,
                ];
            }

            $batchChanges['password_updated_count'] = $batchChanges['password_updated_count'] ?? $pwUpdatedCount;
            $batchChanges['new_account_passwords'] = $batchChanges['new_account_passwords'] ?? ($explicitPwNewCount + $inferredPwNew);
            $batchChanges['applied_changes'] = $appliedItems;
            $batchChanges['reconstructed_from_logs'] = true;

            // Assign enriched attributes strictly in-memory so DB remains immutable
            $batchLog->changes = $batchChanges;
            $batchLog->syncOriginalAttribute('changes');
        }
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

    private static function truncateReadable(mixed $text, int $maxLen = 90): string
    {
        $clean = trim((string) preg_replace('/\s+/', ' ', str_replace(["\r\n", "\r", "\n"], ' / ', (string) ($text ?? ''))));
        if ($clean === '') {
            return '(Kosong)';
        }
        if (mb_strlen($clean) <= $maxLen) {
            return $clean;
        }
        return rtrim(mb_substr($clean, 0, max(1, $maxLen - 3))) . '...';
    }

    public static function formatChangesSummary(?array $changes, ?string $action = null): string
    {
        if (empty($changes)) {
            return '-';
        }

        // Case 0a: Issue updated (Dashboard edit / Google Sheet pull / Locked-column restore)
        $isIssueUpdated = $action === 'ISSUE_UPDATED'
            || (isset($changes['issue_code']) && (array_key_exists('changes', $changes) || array_key_exists('restored_locked_columns', $changes)));
        if ($isIssueUpdated) {
            $parts = [];
            $source = (string) ($changes['source'] ?? '');
            $allowed = is_array($changes['changes'] ?? null) ? $changes['changes'] : [];
            $restored = is_array($changes['restored_locked_columns'] ?? null) ? $changes['restored_locked_columns'] : [];
            $isFromSheet = str_contains(strtolower($source), 'google sheet') || !empty($restored);

            if ($source !== '') {
                $parts[] = "Sumber: {$source}";
            }
            if (!empty($changes['edit_number'])) {
                $parts[] = "Edit #{$changes['edit_number']}";
            }
            if (!empty($allowed)) {
                $allowedList = [];
                foreach ($allowed as $field => $diff) {
                    if (is_array($diff)) {
                        $fromVal = self::truncateReadable($diff['from'] ?? '(Kosong)', 80);
                        $toVal = self::truncateReadable($diff['to'] ?? '(Kosong)', 80);
                        $allowedList[] = "{$field}: \"{$fromVal}\" -> \"{$toVal}\"";
                    } else {
                        $allowedList[] = "{$field}: \"" . self::truncateReadable($diff, 80) . '"';
                    }
                }
                $prefix = $isFromSheet ? 'Teks ditarik: ' : 'Diubah: ';
                $parts[] = $prefix . implode('; ', $allowedList);
            }
            if (!empty($restored)) {
                $restoredList = [];
                foreach ($restored as $col => $diff) {
                    if (is_array($diff)) {
                        $sheetVal = self::truncateReadable($diff['sheet'] ?? '(Kosong)', 80);
                        $restoreVal = self::truncateReadable($diff['restore_to'] ?? '(Kosong)', 80);
                        $restoredList[] = "{$col} (Sheet: \"{$sheetVal}\" -> Dashboard: \"{$restoreVal}\")";
                    } else {
                        $restoredList[] = "{$col} (dipulihkan)";
                    }
                }
                $parts[] = 'Dipulihkan di Sheet: ' . implode('; ', $restoredList);
            }

            if (!empty($parts)) {
                return implode(' | ', $parts);
            }
            $code = $changes['issue_code'] ?? '-';
            return "Tiket #{$code} diperbarui.";
        }

        // Case 0b: Issue delete requested / rejected
        if ($action === 'ISSUE_DELETE_REQUESTED') {
            $code = $changes['issue_code'] ?? '-';
            $meta = [];
            if (!empty($changes['status'])) {
                $meta[] = "status: {$changes['status']}";
            }
            if (!empty($changes['location'])) {
                $meta[] = "lokasi: {$changes['location']}";
            }
            $metaText = !empty($meta) ? ' (' . implode(', ', $meta) . ')' : '';
            $reason = self::truncateReadable($changes['reason'] ?? '-', 140);
            return "Pengajuan hapus tiket #{$code}{$metaText}. Alasan: {$reason}";
        }
        if ($action === 'ISSUE_DELETE_REQUEST_REJECTED') {
            $code = $changes['issue_code'] ?? '-';
            $requester = $changes['rejected_requester'] ?? '-';
            $reason = self::truncateReadable($changes['rejection_reason'] ?? '-', 140);
            return "Pengajuan hapus tiket #{$code} oleh {$requester} ditolak. Alasan: {$reason}";
        }

        // Case 0c: WhatsApp template configuration logs
        if ($action === 'wa_template_updated' || (isset($changes['body']) && is_array($changes['body']))) {
            $parts = [];
            if (isset($changes['body']) && is_array($changes['body'])) {
                $fromBody = self::truncateReadable($changes['body']['from'] ?? '(Kosong)', 70);
                $toBody = self::truncateReadable($changes['body']['to'] ?? '(Kosong)', 70);
                $parts[] = "Isi pesan diubah: \"{$fromBody}\" -> \"{$toBody}\"";
            }
            if (isset($changes['is_enabled']) && is_array($changes['is_enabled'])) {
                $fromSt = $changes['is_enabled']['from'] ?? '-';
                $toSt = $changes['is_enabled']['to'] ?? '-';
                $parts[] = "Status: {$fromSt} -> {$toSt}";
            }
            if (!empty($parts)) {
                return implode(' | ', $parts);
            }
            $key = $changes['key'] ?? '-';
            return "Template WA ({$key}) disimpan.";
        }
        if ($action === 'wa_template_toggled' || (isset($changes['is_enabled']) && is_array($changes['is_enabled']) && count($changes) === 1)) {
            $fromSt = $changes['is_enabled']['from'] ?? '-';
            $toSt = $changes['is_enabled']['to'] ?? '-';
            return "Status template diubah: {$fromSt} -> {$toSt}";
        }
        if ($action === 'wa_template_reset' || ($changes['action'] ?? null) === 'reset_to_default') {
            return 'Template dikembalikan ke format bawaan sistem.';
        }
        if ($action === 'wa_templates_reset_all' || isset($changes['reset_count'])) {
            $cnt = (int) ($changes['reset_count'] ?? 0);
            return "Seluruh template WA dikembalikan ke bawaan ({$cnt} template direset).";
        }

        // Case 0d: Department & Subdivision configuration logs (must precede generic user before/after check)
        if ($action === 'department_created') {
            $label = $changes['display_label'] ?? ($changes['name'] ?? '-');
            $shortCode = $changes['short_code'] ?? '-';
            $subCount = is_array($changes['subdivisions'] ?? null) ? count($changes['subdivisions']) : 0;
            return "Departemen baru: {$label} (Kode: {$shortCode}, {$subCount} subdivisi)";
        }
        if ($action === 'department_updated') {
            $before = is_array($changes['before'] ?? null) ? $changes['before'] : [];
            $after = is_array($changes['after'] ?? null) ? $changes['after'] : [];
            $diffs = [];
            $deptFields = [
                'display_label' => 'Nama Tampilan',
                'short_code'    => 'Kode',
                'color_bg'      => 'Warna',
            ];
            foreach ($deptFields as $k => $lbl) {
                if (array_key_exists($k, $after) && ($before[$k] ?? null) !== $after[$k]) {
                    $b = $before[$k] ?? '(Kosong)';
                    $a = $after[$k] ?? '(Kosong)';
                    $diffs[] = "{$lbl}: {$b} -> {$a}";
                }
            }
            if (array_key_exists('is_active', $after) && array_key_exists('is_active', $before) && (bool) $before['is_active'] !== (bool) $after['is_active']) {
                $diffs[] = 'Status: ' . ($before['is_active'] ? 'Aktif' : 'Nonaktif') . ' -> ' . ($after['is_active'] ? 'Aktif' : 'Nonaktif');
            }
            if (isset($after['subdivisions']) && is_array($after['subdivisions']) && ($before['subdivisions'] ?? null) !== $after['subdivisions']) {
                $diffs[] = 'Subdivisi: ' . (implode(', ', $after['subdivisions']) ?: '(Kosong)');
            }
            $summary = !empty($diffs) ? implode(' | ', $diffs) : 'Konfigurasi departemen diperbarui';
            $synced = (int) ($changes['synced_users'] ?? 0);
            if ($synced > 0) {
                $summary .= " ({$synced} staf disinkronkan)";
            }
            return $summary;
        }
        if ($action === 'department_deleted') {
            $label = $changes['display_label'] ?? ($changes['name'] ?? '-');
            return "Departemen \"{$label}\" dihapus permanen.";
        }
        if ($action === 'subdivision_added') {
            $sub = $changes['subdivision'] ?? '-';
            $dept = $changes['department'] ?? '-';
            return "Subdivisi \"{$sub}\" ditambahkan ke departemen {$dept}.";
        }
        if ($action === 'subdivision_renamed') {
            $dept = $changes['department'] ?? '-';
            $from = $changes['from'] ?? '-';
            $to = $changes['to'] ?? '-';
            $synced = (int) ($changes['synced_users'] ?? 0);
            return "Subdivisi di {$dept} diubah nama: \"{$from}\" -> \"{$to}\"" . ($synced > 0 ? " ({$synced} staf disinkronkan)" : '');
        }
        if ($action === 'subdivision_removed') {
            $sub = $changes['subdivision'] ?? '-';
            $dept = $changes['department'] ?? '-';
            $affected = (int) ($changes['affected_users'] ?? 0);
            return "Subdivisi \"{$sub}\" dihapus dari departemen {$dept}" . ($affected > 0 ? " ({$affected} staf terdampak)" : '');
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
                        $pwParts[] = "{$pwUpd} ganti password akun lama";
                    }
                    if ((int) $pwNew > 0) {
                        $pwParts[] = "{$pwNew} password awal akun baru";
                    }
                    $totalDisplay = $h > 0 ? $h : ((int) $pwUpd + (int) $pwNew);
                    $pwText = !empty($pwParts)
                        ? "Total {$totalDisplay} password di-hash (" . implode(' + ', $pwParts) . ')'
                        : '0 password di-hash';
                } else {
                    $pwText = "{$h} password di-hash";
                }

                $skippedText = $s !== null ? ", {$s} tetap" : '';
                $summary = "Sync Spreadsheet Karyawan: {$c} akun baru, {$u} akun diperbarui — {$pwText}{$skippedText}" . ($err > 0 ? ", {$err} gagal." : ".");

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
                            $subdiv = $item['subdivision'] ?? null;
                            $hasInitPwDiff = false;
                            if (!empty($item['diffs']) && is_array($item['diffs'])) {
                                foreach ($item['diffs'] as $d) {
                                    if (($d['field'] ?? '') === 'subdivision' && !$subdiv) {
                                        $subdiv = $d['after'] ?? null;
                                    }
                                    if (($d['field'] ?? '') === 'password') {
                                        $hasInitPwDiff = true;
                                    }
                                }
                            }
                            $roleLbl = self::formatHumanRole($item['role'] ?? 'staff');
                            $metaParts = ["Dept: {$dept}"];
                            if ($subdiv) {
                                $metaParts[] = "Subdivisi: {$subdiv}";
                            }
                            $metaParts[] = "Role: {$roleLbl}";
                            if ($hasInitPwDiff) {
                                $metaParts[] = 'Password awal di-hash';
                            }
                            $details[] = "[Baru #{$rowNum}] {$name} (" . implode(', ', $metaParts) . ')';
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
            if (!empty($changes['source'])) {
                $sourceLabel = match ($changes['source']) {
                    'profile_update' => 'Profil',
                    'whatsapp_bot'   => 'Bot WhatsApp',
                    'reset_link'     => 'Reset Email',
                    default          => (string) $changes['source'],
                };
                $prefix .= "[Reset Mandiri: {$sourceLabel}] ";
            }
            $suffix = isset($changes['sheet_synced'])
                ? ($changes['sheet_synced'] ? ' [Sheet Karyawan: Tersinkron]' : ' [Sheet Karyawan: Gagal Sync]')
                : '';

            return (count($diffs) > 0 ? $prefix . implode(' | ', $diffs) : $prefix . 'Tidak ada perubahan data') . $suffix;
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
            self::formatChangesSummary($log->changes, $log->action),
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
        if (!$this->isSyncEnabled()) {
            Log::info("AuditSheetService: appendLog skipped for log #{$log->id} (GOOGLE_SHEETS_SYNC_ENABLED=false).");
            return false;
        }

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
        if (!$this->isSyncEnabled()) {
            Log::info('AuditSheetService: appendLogsBatch skipped (GOOGLE_SHEETS_SYNC_ENABLED=false).');
            return false;
        }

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
     * Two-way deletion sync (Google Audit Spreadsheet -> Web DB Soft-Delete).
     * Inspects valid monthly tabs in the Audit Sheet; any active DB log belonging to one of those tabs
     * whose ID Log is no longer present in the sheet (and older than $graceSeconds) is soft-deleted.
     */
    public function reconcileDeletionsFromSheet(bool $allowWipeAll = false, int $graceSeconds = 20): array
    {
        if (!$this->isSyncEnabled()) {
            return [
                'success'       => false,
                'skipped'       => true,
                'wipe_blocked'  => false,
                'deleted_count' => 0,
                'deleted_ids'   => [],
                'valid_tabs'    => [],
                'message'       => 'Google Sheets sync is disabled.',
            ];
        }

        $sheetsMap = $this->getSpreadsheetSheets();
        if (empty($sheetsMap)) {
            return [
                'success'       => false,
                'wipe_blocked'  => false,
                'deleted_count' => 0,
                'deleted_ids'   => [],
                'valid_tabs'    => [],
                'message'       => 'Gagal membaca daftar tab dari Google Audit Spreadsheet.',
            ];
        }

        $monthlyTabs = array_values(array_filter(
            array_keys($sheetsMap),
            fn (string $title) => preg_match(self::MONTHLY_TAB_PATTERN, trim($title)) === 1
        ));

        if (empty($monthlyTabs)) {
            return [
                'success'       => true,
                'wipe_blocked'  => false,
                'deleted_count' => 0,
                'deleted_ids'   => [],
                'valid_tabs'    => [],
                'message'       => 'Belum ada tab audit bulanan di Spreadsheet.',
            ];
        }

        $service = $this->getSheetsService();
        $ranges = array_map(fn (string $tab) => "'{$tab}'!A1:B", $monthlyTabs);

        try {
            $batchResp = $service->spreadsheets_values->batchGet($this->spreadsheetId, [
                'ranges' => $ranges,
            ]);
        } catch (\Throwable $e) {
            Log::warning('[AuditSheetService] batchGet failed during sheet deletion reconciliation: ' . $e->getMessage());
            return [
                'success'       => false,
                'wipe_blocked'  => false,
                'deleted_count' => 0,
                'deleted_ids'   => [],
                'valid_tabs'    => [],
                'message'       => 'Gagal membaca data baris dari Google Audit Spreadsheet: ' . $e->getMessage(),
            ];
        }

        $valueRanges = $batchResp->getValueRanges() ?: [];
        $validTabs = [];
        $allSheetIds = [];

        foreach ($valueRanges as $idx => $vr) {
            $tabTitle = $monthlyTabs[$idx] ?? null;
            $rawRange = method_exists($vr, 'getRange') ? (string) $vr->getRange() : '';
            if ($rawRange !== '' && str_contains($rawRange, '!')) {
                $rangeTab = trim(explode('!', $rawRange, 2)[0], " '\"");
                if ($rangeTab !== '') {
                    $tabTitle = $rangeTab;
                }
            }
            if (!$tabTitle) {
                continue;
            }

            $values = $vr->getValues() ?: [];
            $headerCell = trim((string) ($values[0][0] ?? ''));
            if (strcasecmp($headerCell, 'ID Log') !== 0) {
                continue;
            }

            $validTabs[] = $tabTitle;
            $rowCount = count($values);
            for ($r = 1; $r < $rowCount; $r++) {
                $rawId = trim((string) ($values[$r][0] ?? ''));
                if ($rawId !== '' && ctype_digit($rawId) && (int) $rawId > 0) {
                    $allSheetIds[(int) $rawId] = true;
                }
            }
        }

        $validTabs = array_values(array_unique($validTabs));
        if (empty($validTabs)) {
            return [
                'success'       => true,
                'wipe_blocked'  => false,
                'deleted_count' => 0,
                'deleted_ids'   => [],
                'valid_tabs'    => [],
                'message'       => 'Tidak ada tab audit valid dengan header ID Log.',
            ];
        }

        $activeLogs = UserAuditLog::query()->get(['id', 'created_at']);
        $cutoff = $graceSeconds > 0 ? Carbon::now()->subSeconds($graceSeconds) : null;

        $dbInValidTabsCount = 0;
        $missingIds = [];

        foreach ($activeLogs as $dbLog) {
            $tabTitle = self::getSheetTitleForDate($dbLog->created_at ? (string) $dbLog->created_at : null);
            if (!in_array($tabTitle, $validTabs, true)) {
                continue;
            }

            $dbInValidTabsCount++;

            if ($cutoff !== null && $dbLog->created_at && Carbon::parse($dbLog->created_at)->greaterThan($cutoff)) {
                continue;
            }

            if (!isset($allSheetIds[(int) $dbLog->id])) {
                $missingIds[] = (int) $dbLog->id;
            }
        }

        // Anti-wipe guard: prevent accidental loss if all valid monthly tabs appear blank at once
        if (!$allowWipeAll && empty($allSheetIds) && $dbInValidTabsCount >= 5 && count($missingIds) === $dbInValidTabsCount) {
            Log::warning('[AuditSheetService] Blocked automatic full wipe of audit logs because spreadsheet appears empty.', [
                'candidate_count' => count($missingIds),
                'valid_tabs'      => $validTabs,
                'actor_id'        => auth()->id(),
            ]);

            return [
                'success'         => false,
                'wipe_blocked'    => true,
                'deleted_count'   => 0,
                'deleted_ids'     => [],
                'candidate_count' => count($missingIds),
                'valid_tabs'      => $validTabs,
                'message'         => 'Penghapusan massal dibatalkan otomatis karena seluruh tab Google Audit Spreadsheet terlihat kosong (' . count($missingIds) . ' log akan terhapus). Konfirmasi ulang jika Anda memang ingin mengosongkan seluruh riwayat audit.',
            ];
        }

        if (!empty($missingIds)) {
            UserAuditLog::whereIn('id', $missingIds)->delete();
            Log::warning('[AuditSheetService] Soft-deleted audit logs removed from Google Audit Spreadsheet.', [
                'deleted_count' => count($missingIds),
                'deleted_ids'   => $missingIds,
                'actor_id'      => auth()->id(),
                'actor_name'    => auth()->user()?->staff_name ?: auth()->user()?->name,
            ]);
        }

        $delCount = count($missingIds);
        return [
            'success'       => true,
            'wipe_blocked'  => false,
            'deleted_count' => $delCount,
            'deleted_ids'   => $missingIds,
            'valid_tabs'    => $validTabs,
            'message'       => $delCount > 0
                ? "{$delCount} log yang dihapus di Google Audit Spreadsheet ikut dihapus dari Web."
                : 'Tidak ada log yang terhapus di Spreadsheet.',
        ];
    }

    /**
     * Full synchronization: reconcile deletions from Spreadsheet first, then rewrite active logs into monthly tabs.
     */
    public function syncAllLogs(bool $reconcileDeletions = true, bool $allowWipeAll = false): array
    {
        if (!$this->isSyncEnabled()) {
            return [
                'success'       => false,
                'skipped'       => true,
                'deleted_count' => 0,
                'deleted_ids'   => [],
                'synced_count'  => 0,
                'message'       => 'Google Sheets sync is disabled.',
            ];
        }

        $service = $this->getSheetsService();

        $deletedCount = 0;
        $deletedIds = [];
        $validTabsBefore = [];

        if ($reconcileDeletions) {
            $reconcile = $this->reconcileDeletionsFromSheet($allowWipeAll, 5);
            if (empty($reconcile['success'])) {
                return $reconcile;
            }
            $deletedCount = (int) ($reconcile['deleted_count'] ?? 0);
            $deletedIds = $reconcile['deleted_ids'] ?? [];
            $validTabsBefore = $reconcile['valid_tabs'] ?? [];
        }

        // 1. Fetch all active logs ordered chronologically & enrich legacy batch sync logs read-only
        $logs = UserAuditLog::with(['admin', 'targetUser'])->orderBy('id', 'asc')->get();
        self::enrichBatchSyncLogs($logs);

        // 2. Group logs by monthly tab title (e.g. "Okt 2026")
        $grouped = $logs->groupBy(function ($log) {
            return self::getSheetTitleForDate($log->created_at ? (string) $log->created_at : null);
        });

        // If no active logs remain, clear previously populated valid tabs and ensure current month header exists
        if ($grouped->isEmpty()) {
            foreach ($validTabsBefore as $staleTab) {
                try {
                    $service->spreadsheets_values->clear(
                        $this->spreadsheetId,
                        "'{$staleTab}'!A2:Z",
                        new ClearValuesRequest()
                    );
                } catch (\Throwable $e) {
                    Log::warning("AuditSheetService: error clearing empty tab '{$staleTab}': " . $e->getMessage());
                }
            }

            $currentTitle = self::getSheetTitleForDate();
            $sheetId = $this->ensureSheetExists($currentTitle);
            $this->ensureHeaderAndStyling($sheetId, $currentTitle);

            return [
                'success'       => true,
                'wipe_blocked'  => false,
                'count'         => 0,
                'deleted_count' => $deletedCount,
                'deleted_ids'   => $deletedIds,
                'sheet_url'     => $this->getSpreadsheetUrl(),
                'message'       => $deletedCount > 0
                    ? "{$deletedCount} log yang dihapus di Spreadsheet ikut dihapus dari Web (0 log aktif tersisa)."
                    : 'Belum ada data riwayat audit untuk disinkronkan.',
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

        // Clear any monthly tab that had rows before but now has 0 active logs
        foreach ($validTabsBefore as $oldTab) {
            if (!$grouped->has($oldTab)) {
                try {
                    $service->spreadsheets_values->clear(
                        $this->spreadsheetId,
                        "'{$oldTab}'!A2:Z",
                        new ClearValuesRequest()
                    );
                } catch (\Throwable $e) {
                    Log::warning("AuditSheetService: error clearing emptied tab '{$oldTab}': " . $e->getMessage());
                }
            }
        }

        $sheetsListStr = implode(', ', $syncedSheets);
        $msg = "Berhasil menyinkronkan {$totalRowsSynced} data audit ke dalam " . count($syncedSheets) . " tab bulanan ({$sheetsListStr}) di Google Spreadsheet.";
        if ($deletedCount > 0) {
            $msg .= " ({$deletedCount} log yang dihapus di Spreadsheet ikut dihapus dari Web.)";
        }

        return [
            'success'       => true,
            'wipe_blocked'  => false,
            'count'         => $totalRowsSynced,
            'deleted_count' => $deletedCount,
            'deleted_ids'   => $deletedIds,
            'sheet_url'     => $this->getSpreadsheetUrl(),
            'message'       => $msg,
        ];
    }
}
