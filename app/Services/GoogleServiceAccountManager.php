<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserAuditLog;
use Carbon\Carbon;
use Google\Client;
use Google\Service\Exception as GoogleServiceException;
use Google\Service\Sheets;
use Google\Service\Sheets\BatchUpdateSpreadsheetRequest;
use Google\Service\Sheets\Request as GoogleRequest;
use GuzzleHttp\Client as GuzzleClient;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;

class GoogleServiceAccountManager
{
    public const ACCESS_CACHE_KEY = 'google_sheet_access_summary_v1';
    public const ACCESS_CACHE_TTL_SECONDS = 600;

    public function getCredentialsPath(): string
    {
        return storage_path((string) config('services.google.credentials_path', 'app/google-credentials.json'));
    }

    public function getBackupPath(): string
    {
        return storage_path('app/google-credentials.backup.json');
    }

    private function getRelativeStoragePath(string $absolutePath): string
    {
        $storageRoot = str_replace('\\', '/', storage_path());
        $normalized = str_replace('\\', '/', $absolutePath);
        if (str_starts_with($normalized, $storageRoot)) {
            return 'storage' . substr($normalized, strlen($storageRoot));
        }
        return basename($absolutePath);
    }

    /**
     * Read safe metadata from a Service Account JSON file without ever exposing private keys.
     *
     * @return array{exists: bool, valid: bool, client_email: string, project_id: string, updated_at: ?string}
     */
    private function readSafeFileMeta(string $path): array
    {
        if (!is_file($path)) {
            return [
                'exists'       => false,
                'valid'        => false,
                'client_email' => '',
                'project_id'   => '',
                'updated_at'   => null,
            ];
        }

        $updatedAt = null;
        $mtime = @filemtime($path);
        if ($mtime !== false) {
            $updatedAt = Carbon::createFromTimestamp($mtime)->setTimezone('Asia/Jakarta')->toIso8601String();
        }

        $raw = @file_get_contents($path);
        if ($raw === false) {
            return [
                'exists'       => true,
                'valid'        => false,
                'client_email' => '',
                'project_id'   => '',
                'updated_at'   => $updatedAt,
            ];
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return [
                'exists'       => true,
                'valid'        => false,
                'client_email' => '',
                'project_id'   => '',
                'updated_at'   => $updatedAt,
            ];
        }

        $email = trim((string) ($decoded['client_email'] ?? ''));
        $projectId = trim((string) ($decoded['project_id'] ?? ''));
        $isValid = ($decoded['type'] ?? '') === 'service_account'
            && filter_var($email, FILTER_VALIDATE_EMAIL) !== false
            && !empty($decoded['private_key']);

        return [
            'exists'       => true,
            'valid'        => $isValid,
            'client_email' => $email,
            'project_id'   => $projectId,
            'updated_at'   => $updatedAt,
        ];
    }

    /**
     * Safe metadata summary for the Admin UI (NEVER includes private_key or private_key_id).
     *
     * @return array<string, mixed>
     */
    public function getCredentialsSummary(): array
    {
        $activePath = $this->getCredentialsPath();
        $backupPath = $this->getBackupPath();

        $active = $this->readSafeFileMeta($activePath);
        $backup = $this->readSafeFileMeta($backupPath);

        return [
            'exists'            => $active['exists'],
            'valid'             => $active['valid'],
            'client_email'      => $active['client_email'],
            'project_id'        => $active['project_id'],
            'updated_at'        => $active['updated_at'],
            'has_backup'        => $backup['exists'] && $backup['valid'],
            'backup_email'      => $backup['valid'] ? $backup['client_email'] : '',
            'backup_project_id' => $backup['valid'] ? $backup['project_id'] : '',
            'backup_updated_at' => $backup['valid'] ? $backup['updated_at'] : null,
            'sync_enabled'      => (bool) config('telunas.google_sheets.sync_enabled', true),
            'credentials_path'  => $this->getRelativeStoragePath($activePath),
        ];
    }

    /**
     * Validate a raw Google Service Account JSON payload strictly.
     *
     * @return array{valid: bool, message?: string, data?: array<string, mixed>, client_email?: string, project_id?: string}
     */
    public function validateCredentialsPayload(string $rawJson): array
    {
        $trimmed = trim($rawJson);
        if ($trimmed === '') {
            return ['valid' => false, 'message' => 'File atau teks JSON Service Account tidak boleh kosong.'];
        }

        $decoded = json_decode($trimmed, true);
        if (!is_array($decoded) || json_last_error() !== JSON_ERROR_NONE) {
            return ['valid' => false, 'message' => 'Format JSON tidak valid. Pastikan file merupakan kunci JSON asli dari Google Cloud Console.'];
        }

        if (($decoded['type'] ?? '') !== 'service_account') {
            return ['valid' => false, 'message' => 'Tipe kredensial harus "service_account" (bukan OAuth Client atau API Key).'];
        }

        $email = trim((string) ($decoded['client_email'] ?? ''));
        if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            return ['valid' => false, 'message' => 'Kolom "client_email" tidak ditemukan atau bukan alamat email yang valid.'];
        }

        $projectId = trim((string) ($decoded['project_id'] ?? ''));
        if ($projectId === '') {
            return ['valid' => false, 'message' => 'Kolom "project_id" tidak ditemukan pada file JSON.'];
        }

        $privateKey = (string) ($decoded['private_key'] ?? '');
        if (!str_contains($privateKey, '-----BEGIN PRIVATE KEY-----') || !str_contains($privateKey, '-----END PRIVATE KEY-----')) {
            return ['valid' => false, 'message' => 'Kolom "private_key" tidak valid atau tidak lengkap.'];
        }

        if (function_exists('openssl_pkey_get_private')) {
            $parsedKey = @openssl_pkey_get_private($privateKey);
            if ($parsedKey === false) {
                return ['valid' => false, 'message' => 'Isi "private_key" gagal diverifikasi oleh OpenSSL. Pastikan tidak ada baris yang terpotong saat copy-paste.'];
            }
        }

        return [
            'valid'        => true,
            'data'         => $decoded,
            'client_email' => $email,
            'project_id'   => $projectId,
        ];
    }

    private function applySslOptions(Client $client): void
    {
        $verifySsl = (bool) config('services.google.verify_ssl', true);
        if (!$verifySsl) {
            $client->setHttpClient(new GuzzleClient(['verify' => false, 'timeout' => 15]));
        } else {
            $client->setHttpClient(new GuzzleClient(['timeout' => 15]));
        }
    }

    /**
     * Perform a live OAuth token assertion against Google before persisting a new JSON key.
     *
     * @param array<string, mixed> $credentialsData
     * @return array{ok: bool, message?: string}
     */
    protected function verifyTokenWithGoogle(array $credentialsData): array
    {
        try {
            $client = new Client();
            $this->applySslOptions($client);
            $client->setAuthConfig($credentialsData);
            $client->addScope([Sheets::SPREADSHEETS]);

            $token = $client->fetchAccessTokenWithAssertion();
            if (is_array($token) && !empty($token['access_token'])) {
                return ['ok' => true];
            }

            $errDesc = is_array($token)
                ? (string) ($token['error_description'] ?? $token['error'] ?? 'Token kosong.')
                : 'Respons token tidak valid.';
            Log::warning('GoogleServiceAccountManager: OAuth assertion returned empty token: ' . $errDesc);
            return [
                'ok'      => false,
                'message' => 'Google menolak autentikasi Service Account ini: ' . $errDesc,
            ];
        } catch (\Throwable $e) {
            Log::warning('GoogleServiceAccountManager: OAuth verification failed: ' . $e->getMessage());
            return [
                'ok'      => false,
                'message' => 'Gagal memverifikasi kunci JSON ke Google: ' . $e->getMessage(),
            ];
        }
    }

    /**
     * Build a Sheets API client from a credentials JSON file path.
     */
    protected function buildSheetsClientFromFile(string $credentialsPath): Sheets
    {
        $client = new Client();
        $this->applySslOptions($client);
        $client->setAuthConfig($credentialsPath);
        $client->addScope([Sheets::SPREADSHEETS]);
        return new Sheets($client);
    }

    /**
     * Collect every spreadsheet actively configured in the application.
     *
     * @return array<int, array<string, mixed>>
     */
    public function collectConfiguredSheets(): array
    {
        $sheets = [];

        // 1. Master Employee Spreadsheet
        $employeeService = app(EmployeeSheetService::class);
        $empId = trim((string) ($employeeService->getSpreadsheetId() ?? ''));
        $sheets[] = [
            'key'              => 'employee_master',
            'category'         => 'employee',
            'year'             => null,
            'is_default'       => true,
            'label'            => 'Master Data Karyawan',
            'label_en'         => 'Master Employee Sheet',
            'configured_title' => 'Data Karyawan',
            'spreadsheet_id'   => $empId,
            'url'              => $empId !== '' ? "https://docs.google.com/spreadsheets/d/{$empId}/edit" : '',
        ];

        // 2. Security & Operations Audit Spreadsheet
        $auditService = app(AuditSheetService::class);
        $auditId = trim($auditService->getSpreadsheetId());
        $sheets[] = [
            'key'              => 'audit_trail',
            'category'         => 'audit',
            'year'             => null,
            'is_default'       => true,
            'label'            => 'Audit Trail Keamanan & Operasional',
            'label_en'         => 'Security & Operations Audit Sheet',
            'configured_title' => 'Audit Trail',
            'spreadsheet_id'   => $auditId,
            'url'              => $auditId !== '' ? "https://docs.google.com/spreadsheets/d/{$auditId}/edit" : '',
        ];

        // 3. Yearly Issues Spreadsheets (newest year first)
        $leanService = app(LeanSheetDirectService::class);
        $yearlyConfigs = $leanService->getYearlySpreadsheets();
        krsort($yearlyConfigs);

        $hasAnyYearly = false;
        foreach ($yearlyConfigs as $yearKey => $cfg) {
            $id = trim((string) ($cfg['spreadsheet_id'] ?? ''));
            $yearNum = (int) ($cfg['year'] ?? $yearKey);
            $hasAnyYearly = true;
            $sheets[] = [
                'key'              => "issues_{$yearNum}",
                'category'         => 'issues',
                'year'             => $yearNum,
                'is_default'       => (bool) ($cfg['is_default'] ?? false),
                'label'            => "Sheet Isu Tahunan ({$yearNum})",
                'label_en'         => "Yearly Issues Sheet ({$yearNum})",
                'configured_title' => (string) ($cfg['title'] ?? "Issues {$yearNum}"),
                'spreadsheet_id'   => $id,
                'url'              => $id !== '' ? "https://docs.google.com/spreadsheets/d/{$id}/edit" : '',
            ];
        }

        if (!$hasAnyYearly) {
            $sheets[] = [
                'key'              => 'issues_default',
                'category'         => 'issues',
                'year'             => (int) date('Y'),
                'is_default'       => true,
                'label'            => 'Sheet Isu Tahunan',
                'label_en'         => 'Yearly Issues Sheet',
                'configured_title' => 'Issues',
                'spreadsheet_id'   => '',
                'url'              => '',
            ];
        }

        // 4. Optional Approval Tickets Spreadsheet (only when feature flag enabled)
        if ((bool) config('telunas.approval_tickets_enabled', false)) {
            $ticketsId = trim((string) config('services.google.tickets_spreadsheet_id', ''));
            $sheets[] = [
                'key'              => 'approval_tickets',
                'category'         => 'tickets',
                'year'             => null,
                'is_default'       => false,
                'label'            => 'Sheet Approval Tickets',
                'label_en'         => 'Approval Tickets Sheet',
                'configured_title' => 'Approval Tickets',
                'spreadsheet_id'   => $ticketsId,
                'url'              => $ticketsId !== '' ? "https://docs.google.com/spreadsheets/d/{$ticketsId}/edit" : '',
            ];
        }

        return $sheets;
    }

    /**
     * Extract HTTP status code and readable message from a Google API exception.
     *
     * @return array{code: int, message: string}
     */
    private function extractGoogleError(\Throwable $e): array
    {
        $code = (int) $e->getCode();
        $msg = $e->getMessage();

        if ($e instanceof GoogleServiceException) {
            $errors = $e->getErrors();
            if (is_array($errors) && !empty($errors[0]['message'])) {
                $msg = (string) $errors[0]['message'];
            } else {
                $decoded = json_decode($e->getMessage(), true);
                if (is_array($decoded) && !empty($decoded['error']['message'])) {
                    $msg = (string) $decoded['error']['message'];
                    $code = (int) ($decoded['error']['code'] ?? $code);
                }
            }
        }

        return ['code' => $code, 'message' => $msg];
    }

    /**
     * Zero-impact Editor Permission Probe:
     * 1) Reads spreadsheet title (checks Viewer/Reader access).
     * 2) Calls updateSpreadsheetProperties with the EXACT same title (checks Editor access without altering any cell).
     *
     * @return array{status: string, can_read: bool, can_edit: bool, http_code: int, live_title: string, message: string}
     */
    protected function probeSpreadsheetAccess(Sheets $sheetsService, string $spreadsheetId): array
    {
        // Step 1: Read probe
        try {
            $meta = $sheetsService->spreadsheets->get($spreadsheetId, [
                'fields' => 'properties.title',
            ]);
            $liveTitle = (string) ($meta->getProperties()?->getTitle() ?? '');
        } catch (\Throwable $e) {
            $err = $this->extractGoogleError($e);
            if ($err['code'] === 403) {
                return [
                    'status'     => 'denied',
                    'can_read'   => false,
                    'can_edit'   => false,
                    'http_code'  => 403,
                    'live_title' => '',
                    'message'    => 'Email Service Account belum ditambahkan di menu Share spreadsheet ini.',
                ];
            }
            if ($err['code'] === 404) {
                return [
                    'status'     => 'not_found',
                    'can_read'   => false,
                    'can_edit'   => false,
                    'http_code'  => 404,
                    'live_title' => '',
                    'message'    => 'Spreadsheet tidak ditemukan atau ID salah / sudah dihapus.',
                ];
            }
            return [
                'status'     => 'error',
                'can_read'   => false,
                'can_edit'   => false,
                'http_code'  => $err['code'],
                'live_title' => '',
                'message'    => 'Gagal memeriksa akses baca: ' . $err['message'],
            ];
        }

        // Step 2: Zero-impact Editor probe (same title, zero cell changes)
        try {
            $noOp = new BatchUpdateSpreadsheetRequest([
                'requests' => [
                    new GoogleRequest([
                        'updateSpreadsheetProperties' => [
                            'properties' => [
                                'title' => $liveTitle,
                            ],
                            'fields' => 'title',
                        ],
                    ]),
                ],
            ]);
            $sheetsService->spreadsheets->batchUpdate($spreadsheetId, $noOp);

            return [
                'status'     => 'editable',
                'can_read'   => true,
                'can_edit'   => true,
                'http_code'  => 200,
                'live_title' => $liveTitle,
                'message'    => 'Akses Editor aktif — siap baca & tulis otomatis.',
            ];
        } catch (\Throwable $e) {
            $err = $this->extractGoogleError($e);
            if ($err['code'] === 403) {
                return [
                    'status'     => 'read_only',
                    'can_read'   => true,
                    'can_edit'   => false,
                    'http_code'  => 403,
                    'live_title' => $liveTitle,
                    'message'    => 'Hanya bisa membaca (Viewer). Ubah izin email Service Account menjadi Editor di menu Share.',
                ];
            }
            return [
                'status'     => 'error',
                'can_read'   => true,
                'can_edit'   => false,
                'http_code'  => $err['code'],
                'live_title' => $liveTitle,
                'message'    => 'Gagal memverifikasi izin edit: ' . $err['message'],
            ];
        }
    }

    /**
     * Retrieve the last cached permission report without calling Google APIs.
     *
     * @return array<string, mixed>|null
     */
    public function getCachedAccessReport(): ?array
    {
        $cached = Cache::get(self::ACCESS_CACHE_KEY);
        return is_array($cached) ? $cached : null;
    }

    /**
     * Probe every configured Google Spreadsheet with the active Service Account credentials.
     *
     * @return array<string, mixed>
     */
    public function checkAllSheetsAccess(): array
    {
        $credSummary = $this->getCredentialsSummary();
        $configured = $this->collectConfiguredSheets();
        $checkedAt = Carbon::now('Asia/Jakarta')->toIso8601String();

        $counts = [
            'total'           => count($configured),
            'editable'        => 0,
            'read_only'       => 0,
            'denied'          => 0,
            'not_found'       => 0,
            'unconfigured'    => 0,
            'error'           => 0,
            'needs_attention' => 0,
        ];

        $results = [];

        if (!$credSummary['exists'] || !$credSummary['valid']) {
            foreach ($configured as $item) {
                $status = $item['spreadsheet_id'] === '' ? 'unconfigured' : 'error';
                $counts[$status]++;
                if ($status !== 'unconfigured') {
                    $counts['needs_attention']++;
                }
                $results[] = array_merge($item, [
                    'status'     => $status,
                    'can_read'   => false,
                    'can_edit'   => false,
                    'http_code'  => 0,
                    'live_title' => '',
                    'message'    => $item['spreadsheet_id'] === ''
                        ? 'Spreadsheet belum dikonfigurasi.'
                        : 'Kredensial Google Service Account belum tersedia atau tidak valid.',
                ]);
            }

            $report = [
                'success'           => false,
                'credentials_valid' => false,
                'client_email'      => $credSummary['client_email'],
                'checked_at'        => $checkedAt,
                'sheets'            => $results,
                'summary'           => $counts,
            ];
            Cache::put(self::ACCESS_CACHE_KEY, $report, self::ACCESS_CACHE_TTL_SECONDS);
            return $report;
        }

        try {
            $sheetsService = $this->buildSheetsClientFromFile($this->getCredentialsPath());
        } catch (\Throwable $e) {
            Log::warning('GoogleServiceAccountManager: Failed initializing Google Sheets client: ' . $e->getMessage());
            foreach ($configured as $item) {
                $status = $item['spreadsheet_id'] === '' ? 'unconfigured' : 'error';
                $counts[$status]++;
                if ($status !== 'unconfigured') {
                    $counts['needs_attention']++;
                }
                $results[] = array_merge($item, [
                    'status'     => $status,
                    'can_read'   => false,
                    'can_edit'   => false,
                    'http_code'  => 0,
                    'live_title' => '',
                    'message'    => $item['spreadsheet_id'] === ''
                        ? 'Spreadsheet belum dikonfigurasi.'
                        : 'Gagal memuat klien Google Sheets: ' . $e->getMessage(),
                ]);
            }

            $report = [
                'success'           => false,
                'credentials_valid' => false,
                'client_email'      => $credSummary['client_email'],
                'checked_at'        => $checkedAt,
                'sheets'            => $results,
                'summary'           => $counts,
            ];
            Cache::put(self::ACCESS_CACHE_KEY, $report, self::ACCESS_CACHE_TTL_SECONDS);
            return $report;
        }

        foreach ($configured as $item) {
            if ($item['spreadsheet_id'] === '') {
                $counts['unconfigured']++;
                $results[] = array_merge($item, [
                    'status'     => 'unconfigured',
                    'can_read'   => false,
                    'can_edit'   => false,
                    'http_code'  => 0,
                    'live_title' => '',
                    'message'    => 'Spreadsheet belum dikonfigurasi di .env atau pengaturan.',
                ]);
                continue;
            }

            $probe = $this->probeSpreadsheetAccess($sheetsService, $item['spreadsheet_id']);
            $status = $probe['status'];
            $counts[$status] = ($counts[$status] ?? 0) + 1;
            if ($status !== 'editable') {
                $counts['needs_attention']++;
            }

            $results[] = array_merge($item, $probe);
        }

        $report = [
            'success'           => true,
            'credentials_valid' => true,
            'client_email'      => $credSummary['client_email'],
            'checked_at'        => $checkedAt,
            'sheets'            => $results,
            'summary'           => $counts,
        ];

        Cache::put(self::ACCESS_CACHE_KEY, $report, self::ACCESS_CACHE_TTL_SECONDS);
        return $report;
    }

    /**
     * Validate, live-verify OAuth, back up existing JSON, persist new JSON, log audit (no private key),
     * and immediately check Editor permissions across every connected spreadsheet.
     *
     * @return array<string, mixed>
     */
    public function replaceCredentials(string $rawJson, User $admin): array
    {
        $validation = $this->validateCredentialsPayload($rawJson);
        if (!$validation['valid']) {
            return [
                'success' => false,
                'message' => $validation['message'] ?? 'Format JSON tidak valid.',
            ];
        }

        /** @var array<string, mixed> $newData */
        $newData = $validation['data'];
        $newEmail = (string) $validation['client_email'];
        $newProjectId = (string) $validation['project_id'];

        $tokenCheck = $this->verifyTokenWithGoogle($newData);
        if (!$tokenCheck['ok']) {
            return [
                'success' => false,
                'message' => $tokenCheck['message'] ?? 'Autentikasi Google gagal.',
            ];
        }

        $activePath = $this->getCredentialsPath();
        $backupPath = $this->getBackupPath();
        $previousMeta = $this->readSafeFileMeta($activePath);

        File::ensureDirectoryExists(dirname($activePath));
        File::ensureDirectoryExists(dirname($backupPath));

        if ($previousMeta['exists']) {
            @copy($activePath, $backupPath);
            @chmod($backupPath, 0600);
        }

        $encoded = json_encode($newData, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        if ($encoded === false) {
            return [
                'success' => false,
                'message' => 'Gagal memformat ulang file JSON kredensial.',
            ];
        }

        File::put($activePath, $encoded . PHP_EOL);
        @chmod($activePath, 0600);

        Cache::forget(self::ACCESS_CACHE_KEY);
        Cache::forget('lean_sheet_drift_status_v1');

        UserAuditLog::record(
            $admin,
            null,
            'google_credentials_updated',
            [
                'before' => [
                    'client_email' => $previousMeta['client_email'] !== '' ? $previousMeta['client_email'] : '(Belum Ada)',
                    'project_id'   => $previousMeta['project_id'] !== '' ? $previousMeta['project_id'] : '(Belum Ada)',
                ],
                'after' => [
                    'client_email' => $newEmail,
                    'project_id'   => $newProjectId,
                ],
            ],
            customTargetName: 'Google Service Account'
        );

        $report = $this->checkAllSheetsAccess();
        $needsAttention = (int) ($report['summary']['needs_attention'] ?? 0);

        $message = $needsAttention > 0
            ? "Service Account diperbarui ke {$newEmail}. Perhatian: {$needsAttention} spreadsheet belum memberi izin Editor."
            : "Service Account diperbarui ke {$newEmail}. Semua spreadsheet memiliki izin Editor.";

        return [
            'success'       => true,
            'message'       => $message,
            'credentials'   => $this->getCredentialsSummary(),
            'access_report' => $report,
        ];
    }

    /**
     * Swap the previous backup credentials JSON back into the active path (reversible).
     *
     * @return array<string, mixed>
     */
    public function rollbackCredentials(User $admin): array
    {
        $activePath = $this->getCredentialsPath();
        $backupPath = $this->getBackupPath();

        if (!is_file($backupPath)) {
            return [
                'success' => false,
                'message' => 'Tidak ada file backup kredensial sebelumnya untuk dikembalikan.',
            ];
        }

        $backupRaw = @file_get_contents($backupPath);
        if ($backupRaw === false) {
            return [
                'success' => false,
                'message' => 'Gagal membaca file backup kredensial.',
            ];
        }

        $validation = $this->validateCredentialsPayload($backupRaw);
        if (!$validation['valid']) {
            return [
                'success' => false,
                'message' => 'File backup kredensial tidak valid: ' . ($validation['message'] ?? ''),
            ];
        }

        $previousMeta = $this->readSafeFileMeta($activePath);
        $restoredEmail = (string) $validation['client_email'];
        $restoredProject = (string) $validation['project_id'];

        $currentRaw = is_file($activePath) ? @file_get_contents($activePath) : false;

        File::put($activePath, $backupRaw);
        @chmod($activePath, 0600);

        if ($currentRaw !== false && $currentRaw !== '') {
            File::put($backupPath, $currentRaw);
            @chmod($backupPath, 0600);
        }

        Cache::forget(self::ACCESS_CACHE_KEY);
        Cache::forget('lean_sheet_drift_status_v1');

        UserAuditLog::record(
            $admin,
            null,
            'google_credentials_rolled_back',
            [
                'before' => [
                    'client_email' => $previousMeta['client_email'] !== '' ? $previousMeta['client_email'] : '(Belum Ada)',
                    'project_id'   => $previousMeta['project_id'] !== '' ? $previousMeta['project_id'] : '(Belum Ada)',
                ],
                'after' => [
                    'client_email' => $restoredEmail,
                    'project_id'   => $restoredProject,
                ],
            ],
            customTargetName: 'Google Service Account'
        );

        $report = $this->checkAllSheetsAccess();

        return [
            'success'       => true,
            'message'       => "Kredensial Google berhasil dikembalikan ke {$restoredEmail}.",
            'credentials'   => $this->getCredentialsSummary(),
            'access_report' => $report,
        ];
    }
}
