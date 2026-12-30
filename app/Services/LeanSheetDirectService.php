<?php

namespace App\Services;

use App\Models\LeanIssue;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Observers\LeanIssueObserver;
use Google\Client;
use Google\Service\Sheets;
use Google\Service\Sheets\BatchUpdateSpreadsheetRequest;
use Google\Service\Sheets\BatchUpdateValuesRequest;
use Google\Service\Sheets\ValueRange;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class LeanSheetDirectService
{
    private ?Sheets $sheets = null;
    private string $spreadsheetId;

    public const MONTH_NAMES = [
        1 => 'Januari',
        2 => 'Februari',
        3 => 'Maret',
        4 => 'April',
        5 => 'Mei',
        6 => 'Juni',
        7 => 'Juli',
        8 => 'Agustus',
        9 => 'September',
        10 => 'Oktober',
        11 => 'November',
        12 => 'Desember',
    ];

    public function __construct()
    {
        $this->spreadsheetId = trim((string) config('services.google.lean_spreadsheet_id', ''));
    }

    /**
     * Resolve Google Service Account email dynamically from credentials JSON, falling back to config.
     */
    public static function getServiceAccountEmail(): string
    {
        $credentialsPath = storage_path((string) config('services.google.credentials_path', 'app/google-credentials.json'));
        if (is_file($credentialsPath)) {
            $raw = @file_get_contents($credentialsPath);
            if ($raw !== false) {
                $decoded = json_decode($raw, true);
                if (is_array($decoded) && !empty($decoded['client_email'])) {
                    return trim((string) $decoded['client_email']);
                }
            }
        }

        return trim((string) config('services.google.service_account_email', ''));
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

    public static function extractSpreadsheetId(string $input): ?string
    {
        $input = trim($input);
        if (empty($input)) return null;

        if (preg_match('/spreadsheets\/d\/([a-zA-Z0-9-_]+)/', $input, $matches)) {
            return $matches[1];
        }

        if (preg_match('/^[a-zA-Z0-9-_]{20,}$/', $input)) {
            return $input;
        }

        return null;
    }

    public function getYearlySpreadsheetsConfigPath(): string
    {
        return storage_path('app/yearly_spreadsheets.json');
    }

    public function getYearlySpreadsheets(): array
    {
        $path = $this->getYearlySpreadsheetsConfigPath();
        $configs = [];

        if (file_exists($path)) {
            $content = file_get_contents($path);
            $decoded = json_decode($content, true);
            if (is_array($decoded)) {
                $configs = $decoded;
            }
        }

        if (!isset($configs['2026']) && $this->spreadsheetId !== '') {
            $configs['2026'] = [
                'year' => 2026,
                'spreadsheet_id' => $this->spreadsheetId,
                'url' => "https://docs.google.com/spreadsheets/d/{$this->spreadsheetId}/edit?usp=sharing",
                'title' => 'Telunas Lean Issues - 2026',
                'is_default' => true,
                'updated_at' => '2026-11-17 12:00:00',
            ];
        }

        return $configs;
    }

    public function getSpreadsheetIdForYear(?int $year = null): ?string
    {
        $year = $year ?: (int) date('Y');
        $configs = $this->getYearlySpreadsheets();
        if (!empty($configs[(string) $year]['spreadsheet_id'])) {
            return $configs[(string) $year]['spreadsheet_id'];
        }
        if ($year === 2026 && $this->spreadsheetId !== '') {
            return $this->spreadsheetId;
        }
        return null;
    }

    public function getSpreadsheetUrlForYear(?int $year = null): ?string
    {
        $id = $this->getSpreadsheetIdForYear($year);
        return $id ? "https://docs.google.com/spreadsheets/d/{$id}/edit?usp=sharing" : null;
    }

    /**
     * Check which years have issues in the database but no connected spreadsheet configured.
     * Returns array like: ['2027' => 5]
     */
    public function getUnconnectedYearsWithPendingIssues(): array
    {
        $configs = $this->getYearlySpreadsheets();
        $connectedYears = array_keys($configs);
        if (!in_array('2026', $connectedYears)) {
            $connectedYears[] = '2026';
        }

        $driver = \Illuminate\Support\Facades\DB::connection()->getDriverName();
        $yearExpr = $driver === 'sqlite'
            ? "strftime('%Y', created_at) as yr"
            : "YEAR(created_at) as yr";

        $yearsInDb = LeanIssue::withTrashed()
            ->selectRaw("{$yearExpr}, count(*) as total")
            ->groupBy('yr')
            ->get();

        $unconnected = [];
        foreach ($yearsInDb as $row) {
            $yr = (string) $row->yr;
            if (!empty($yr) && !in_array($yr, $connectedYears)) {
                $unconnected[$yr] = (int) $row->total;
            }
        }

        return $unconnected;
    }

    public function connectYearlySpreadsheet(int $year, string $inputUrlOrId): array
    {
        $sheetId = self::extractSpreadsheetId($inputUrlOrId);
        if (!$sheetId) {
            return [
                'success' => false,
                'message' => 'Format URL atau Spreadsheet ID tidak valid. Pastikan tautan berasal dari Google Sheets.',
            ];
        }

        try {
            $service = $this->getSheetsService();
            $meta = $service->spreadsheets->get($sheetId);
            $sheetTitle = $meta->getProperties()->getTitle() ?: "Telunas Lean Issues - {$year}";
        } catch (\Throwable $e) {
            Log::error("Failed to access Google Spreadsheet {$sheetId}: " . $e->getMessage());
            $botEmail = self::getServiceAccountEmail();
            $emailHint = $botEmail !== ''
                ? "email bot: {$botEmail}"
                : 'email Service Account di storage/app/google-credentials.json';
            return [
                'success' => false,
                'message' => "Gagal mengakses Google Spreadsheet. Pastikan file telah di-share ke {$emailHint} sebagai Editor.",
                'error_detail' => $e->getMessage(),
            ];
        }

        try {
            $this->setupYearlySpreadsheetStructure($sheetId);
            $syncResult = $this->syncIssuesForYear($year, $sheetId);

            $configs = $this->getYearlySpreadsheets();
            $configs[(string) $year] = [
                'year' => $year,
                'spreadsheet_id' => $sheetId,
                'url' => "https://docs.google.com/spreadsheets/d/{$sheetId}/edit?usp=sharing",
                'title' => $sheetTitle,
                'is_default' => ($year === 2026),
                'synced_issues_count' => $syncResult['total_synced'] ?? 0,
                'updated_at' => Carbon::now('Asia/Jakarta')->toDateTimeString(),
            ];

            file_put_contents($this->getYearlySpreadsheetsConfigPath(), json_encode($configs, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));

            return [
                'success' => true,
                'message' => "Spreadsheet untuk tahun {$year} berhasil terhubung, 12 tab bulanan diformat, dan {$syncResult['total_synced']} tiket disinkronkan.",
                'data' => $configs[(string) $year],
            ];
        } catch (\Throwable $e) {
            Log::error("Failed to setup yearly spreadsheet {$sheetId}: " . $e->getMessage());
            return [
                'success' => false,
                'message' => 'Berhasil mengakses file, namun gagal memformat tab atau menyinkronkan data: ' . $e->getMessage(),
            ];
        }
    }

    public function setupYearlySpreadsheetStructure(string $sheetId): void
    {
        $service = $this->getSheetsService();
        $meta = $service->spreadsheets->get($sheetId);
        $existingTabs = [];
        $columnCounts = [];
        foreach ($meta->getSheets() as $s) {
            $p = $s->getProperties();
            $title = $p->getTitle();
            $existingTabs[$title] = (int) $p->getSheetId();
            $gridProps = $p->getGridProperties();
            $columnCounts[$title] = $gridProps ? (int) $gridProps->getColumnCount() : 21;
        }

        $addRequests = [];
        foreach (self::MONTH_NAMES as $monthName) {
            if (!isset($existingTabs[$monthName])) {
                $addRequests[] = new \Google\Service\Sheets\Request([
                    'addSheet' => [
                        'properties' => [
                            'title' => $monthName,
                            'gridProperties' => [
                                'rowCount' => 1000,
                                'columnCount' => 21,
                            ],
                        ],
                    ],
                ]);
            }
        }

        if (!empty($addRequests)) {
            $batch = new \Google\Service\Sheets\BatchUpdateSpreadsheetRequest(['requests' => $addRequests]);
            $service->spreadsheets->batchUpdate($sheetId, $batch);

            $meta = $service->spreadsheets->get($sheetId);
            $existingTabs = [];
            $columnCounts = [];
            foreach ($meta->getSheets() as $s) {
                $p = $s->getProperties();
                $title = $p->getTitle();
                $existingTabs[$title] = (int) $p->getSheetId();
                $gridProps = $p->getGridProperties();
                $columnCounts[$title] = $gridProps ? (int) $gridProps->getColumnCount() : 21;
            }
        }

        $this->setupHeadersAndFormattingForTargetSheet($sheetId, $existingTabs, $columnCounts);
    }

    public function setupHeadersAndFormattingForTargetSheet(string $sheetId, array $gids, array $columnCounts = []): void
    {
        $service = $this->getSheetsService();
        $headers = [self::getHeaders()];
        $headerRequests = [];

        foreach (self::MONTH_NAMES as $monthName) {
            if (!isset($gids[$monthName])) {
                continue;
            }
            $tabGid = $gids[$monthName];

            $body = new ValueRange(['values' => $headers]);
            $service->spreadsheets_values->update(
                $sheetId,
                "{$monthName}!A1:U1",
                $body,
                ['valueInputOption' => 'USER_ENTERED']
            );

            $headerRequests[] = new \Google\Service\Sheets\Request([
                'repeatCell' => [
                    'range' => [
                        'sheetId' => $tabGid,
                        'startRowIndex' => 0,
                        'endRowIndex' => 1,
                        'startColumnIndex' => 0,
                        'endColumnIndex' => 21,
                    ],
                    'cell' => [
                        'userEnteredFormat' => [
                            'backgroundColor' => [
                                'red'   => 0.075,
                                'green' => 0.306,
                                'blue'  => 0.290,
                            ],
                            'textFormat' => [
                                'bold' => true,
                                'foregroundColor' => [
                                    'red' => 1.0,
                                    'green' => 1.0,
                                    'blue' => 1.0,
                                ],
                                'fontSize' => 10,
                            ],
                            'horizontalAlignment' => 'CENTER',
                            'verticalAlignment'   => 'MIDDLE',
                        ],
                    ],
                    'fields' => 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
                ],
            ]);

            // Clear stale values & formatting from legacy Column V/W if present
            $sheetColCount = $columnCounts[$monthName] ?? 21;
            if ($sheetColCount > 21) {
                $headerRequests[] = new \Google\Service\Sheets\Request([
                    'repeatCell' => [
                        'range' => [
                            'sheetId'          => $tabGid,
                            'startRowIndex'    => 0,
                            'startColumnIndex' => 21,
                            'endColumnIndex'   => min($sheetColCount, 23),
                        ],
                        'cell'   => new \Google\Service\Sheets\CellData(),
                        'fields' => 'userEnteredValue,userEnteredFormat',
                    ],
                ]);
            }

            $headerRequests[] = new \Google\Service\Sheets\Request([
                'updateDimensionProperties' => [
                    'range' => [
                        'sheetId' => $tabGid,
                        'dimension' => 'ROWS',
                        'startIndex' => 0,
                        'endIndex' => 1,
                    ],
                    'properties' => [
                        'pixelSize' => 34,
                    ],
                    'fields' => 'pixelSize',
                ],
            ]);
        }

        if (!empty($headerRequests)) {
            $batch = new BatchUpdateSpreadsheetRequest(['requests' => $headerRequests]);
            $service->spreadsheets->batchUpdate($sheetId, $batch);
        }
    }

    public function syncIssuesForYear(int $year, ?string $targetSheetId = null): array
    {
        if (!$this->isSyncEnabled()) {
            Log::info('LeanSheetDirectService: Google Sheets sync disabled via GOOGLE_SHEETS_SYNC_ENABLED=false.');
            return [
                'success'        => false,
                'skipped'        => true,
                'year'           => $year,
                'total_synced'   => 0,
                'spreadsheet_id' => $targetSheetId,
                'message'        => 'Google Sheets sync is disabled.',
            ];
        }

        $targetSheetId = $targetSheetId ?: $this->getSpreadsheetIdForYear($year);
        $service = $this->getSheetsService();
        $meta = $service->spreadsheets->get($targetSheetId);
        $gids = [];
        foreach ($meta->getSheets() as $s) {
            $p = $s->getProperties();
            $gids[$p->getTitle()] = (int) $p->getSheetId();
        }

        $issues = LeanIssue::withTrashed()
            ->whereYear('created_at', $year)
            ->orderBy('id', 'asc')
            ->get();

        $byMonth = [];
        foreach (self::MONTH_NAMES as $monthName) {
            $byMonth[$monthName] = [];
        }

        foreach ($issues as $issue) {
            $monthName = self::getMonthNameForDate($issue->created_at);
            if (!isset($byMonth[$monthName])) {
                $byMonth[$monthName] = [];
            }
            $byMonth[$monthName][] = $this->formatIssueRow($issue);
        }

        $totalSynced = 0;
        foreach ($byMonth as $monthName => $rows) {
            if (!isset($gids[$monthName])) {
                continue;
            }

            $service->spreadsheets_values->clear(
                $targetSheetId,
                "{$monthName}!A2:V1000",
                new \Google\Service\Sheets\ClearValuesRequest()
            );

            if (!empty($rows)) {
                $endRow = count($rows) + 1;
                $body = new ValueRange(['values' => $rows]);
                $service->spreadsheets_values->update(
                    $targetSheetId,
                    "{$monthName}!A2:U{$endRow}",
                    $body,
                    ['valueInputOption' => 'RAW']
                );
                $totalSynced += count($rows);
            }
        }

        $configs = $this->getYearlySpreadsheets();
        if (isset($configs[(string) $year])) {
            $configs[(string) $year]['synced_issues_count'] = $totalSynced;
            $configs[(string) $year]['updated_at'] = Carbon::now('Asia/Jakarta')->toDateTimeString();
            file_put_contents($this->getYearlySpreadsheetsConfigPath(), json_encode($configs, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES));
        }

        LeanIssue::withTrashed()
            ->whereYear('created_at', $year)
            ->update([
                'needs_sheets_sync' => false,
                'sheets_synced_at'  => now(),
                'sheets_sync_error' => null,
            ]);

        return [
            'success' => true,
            'year' => $year,
            'total_synced' => $totalSynced,
            'spreadsheet_id' => $targetSheetId,
        ];
    }

    public static function getHeaders(): array
    {
        return [
            'Kode Tiket',
            'Waktu Lapor',
            'Pelapor',
            'Dept Pelapor',
            'Lokasi',
            'Judul Masalah',
            'Deskripsi Awal',
            'Departemen Dituju',
            'Status',
            'Alasan Pending',
            'Diambil Oleh (Pekerja Awal)',
            'Waktu Diambil',
            'Pekerja Selama Progress',
            'Diselesaikan Oleh',
            'Waktu Selesai',
            'Catatan Penyelesaian',
            'Seluruh Kontributor (Evaluasi)',
            'Riwayat Pengalihan Dept',
            'Aktif di Dashboard',
            'Dihapus Oleh',
            'Waktu Dihapus',
        ];
    }

    /**
     * Map a Carbon/date to Indonesian month name (e.g. "Oktober").
     */
    public static function getMonthNameForDate($date = null): string
    {
        $carbon = $date ? Carbon::parse($date)->setTimezone('Asia/Jakarta') : Carbon::now('Asia/Jakarta');
        $m = (int) $carbon->format('n');
        return self::MONTH_NAMES[$m] ?? 'Januari';
    }

    /**
     * Get associative array of [monthTitle => sheetId (gid)].
     */
    public function getMonthGids(?string $targetSheetId = null, bool $refresh = false): array
    {
        if (!$this->isSyncEnabled()) {
            return [];
        }

        $targetSheetId = $targetSheetId ?: $this->spreadsheetId;
        $cacheKey = "lean_sheet_gids_{$targetSheetId}";
        if (!$refresh && Cache::has($cacheKey)) {
            return Cache::get($cacheKey);
        }

        try {
            $service = $this->getSheetsService();
            $meta = $service->spreadsheets->get($targetSheetId);
            $gids = [];
            foreach ($meta->getSheets() as $s) {
                $p = $s->getProperties();
                $gids[$p->getTitle()] = (int) $p->getSheetId();
            }
            Cache::put($cacheKey, $gids, 86400); // 24 hours
            return $gids;
        } catch (\Throwable $e) {
            Log::error("Failed to fetch Lean Sheet GIDs for {$targetSheetId}: " . $e->getMessage());
            return [];
        }
    }

    /**
     * Format a LeanIssue model into a 21-column array matching the Option 4B header (no manual ETA column).
     */
    public function formatIssueRow(LeanIssue $issue): array
    {
        $code = \App\Services\GoogleSheetsSyncService::formatIssueCode($issue);

        // Target departments
        $targetDepts = $issue->target_departments;
        if (is_array($targetDepts)) {
            $targetDeptsStr = implode(', ', $targetDepts);
        } elseif (is_string($targetDepts)) {
            $decoded = json_decode($targetDepts, true);
            $targetDeptsStr = is_array($decoded) ? implode(', ', $decoded) : $targetDepts;
        } else {
            $targetDeptsStr = 'Umum';
        }

        // Status label
        $statusLabels = [
            'open'        => 'Open',
            'in_progress' => 'In Progress',
            'pending'     => 'Pending',
            'resolved'    => 'Resolved',
        ];
        $statusStr = $statusLabels[strtolower($issue->status)] ?? ucfirst($issue->status ?: 'Open');
        if (!empty($issue->pending_transfer['to_department'])) {
            $statusStr = "Menunggu ACC Pengalihan (ke {$issue->pending_transfer['to_department']})";
        }

        $pendingReason = $issue->pending_reason ?: '';
        if ($pendingReason === '' && $issue->status === 'pending') {
            $pendingReason = preg_replace('/^Pending:\s*/i', '', $issue->resolution_note ?? '');
        }

        $initialWorkersList = !empty($issue->initial_workers)
            ? $issue->initial_workers
            : LeanIssue::normalizeWorkerList($issue->claimed_by_name);
        $initialWorkersStr = implode(', ', $initialWorkersList);

        $progressWorkersList = !empty($issue->progress_workers)
            ? $issue->progress_workers
            : (!empty($issue->active_workers) ? $issue->active_workers : $initialWorkersList);
        $progressWorkersStr = implode(', ', $progressWorkersList);

        $allContributorsList = !empty($issue->contributors)
            ? $issue->contributors
            : LeanIssue::mergeUniqueNames(
                $initialWorkersList,
                array_merge($progressWorkersList, LeanIssue::normalizeWorkerList($issue->resolved_by_name))
            );
        $allContributorsStr = implode(', ', $allContributorsList);

        // Transfer history summary (with status tags: [MENUNGGU ACC], [DITOLAK], [DITERIMA], [DIBATALKAN])
        $historyList = is_array($issue->transfer_history) ? $issue->transfer_history : [];
        $transferHistoryStr = self::formatTransferHistorySummary($historyList);

        $isActive = $issue->trashed() ? 0 : 1;
        $deletedBy = $issue->trashed() ? ($issue->deleted_by_name ?: 'Supervisor') : '';
        $deletedAt = ($issue->trashed() && $issue->deleted_at)
            ? Carbon::parse($issue->deleted_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i')
            : '';

        $rawTitle = $issue->title ?: '-';
        $formattedTitle = $rawTitle;
        if (!empty($historyList)) {
            $lastAcceptedTransfer = null;
            for ($i = count($historyList) - 1; $i >= 0; $i--) {
                $entry = $historyList[$i];
                if (is_array($entry) && (($entry['status'] ?? 'accepted') === 'accepted') && !empty($entry['from_department'])) {
                    $lastAcceptedTransfer = $entry;
                    break;
                }
            }
            if ($lastAcceptedTransfer !== null) {
                $oldDeptCode = \App\Http\Controllers\LeanController::formatIssueCodeWithDept($issue, $lastAcceptedTransfer['from_department']);
                $cleanTitle = preg_replace('/^\[Limpahan dari [^\]]+\]\s*/i', '', $rawTitle);
                $formattedTitle = "[Limpahan dari {$oldDeptCode}] {$cleanTitle}";
            }
        }

        return self::sanitizeSheetRow([
            $code,
            $issue->created_at ? $issue->created_at->copy()->setTimezone('Asia/Jakarta')->format('Y-m-d H:i') : '',
            $issue->reporter_name ?: '-',
            $issue->reporter_dept ?: '-',
            $issue->location ?: '-',
            $formattedTitle,
            $issue->description ?: '-',
            $targetDeptsStr,
            $statusStr,
            $pendingReason,
            $initialWorkersStr,
            $issue->claimed_at ? Carbon::parse($issue->claimed_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i') : '',
            $progressWorkersStr,
            $issue->resolved_by_name ?: '',
            $issue->resolved_at ? Carbon::parse($issue->resolved_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i') : '',
            $issue->resolution_note ?: '',
            $allContributorsStr,
            $transferHistoryStr,
            $isActive,
            $deletedBy,
            $deletedAt,
        ]);
    }

    /**
     * Reconstruct historical "Dialihkan (ke ...)" rows from transfer_history so full sheet syncs
     * preserve prior department work alongside the current active row.
     *
     * @return array<int, array<int, mixed>>
     */
    public function formatTransferHistoryRows(LeanIssue $issue, ?string $activeRowCode = null): array
    {
        $history = is_array($issue->transfer_history) ? $issue->transfer_history : [];
        if (empty($history)) {
            return [];
        }

        $acceptedHistory = array_values(array_filter(
            $history,
            fn ($tr) => is_array($tr) && (($tr['status'] ?? 'accepted') === 'accepted')
        ));
        if (empty($acceptedHistory)) {
            return [];
        }

        $activeCode = $activeRowCode ?: \App\Services\GoogleSheetsSyncService::formatIssueCode($issue);
        $createdWib = $issue->created_at ? $issue->created_at->copy()->setTimezone('Asia/Jakarta')->format('Y-m-d H:i') : '';
        $reporterName = $issue->reporter_name ?: '-';
        $reporterDept = $issue->reporter_dept ?: '-';
        $location = $issue->location ?: '-';
        $cleanTitle = preg_replace('/^\[Limpahan dari [^\]]+\]\s*/i', '', (string) ($issue->title ?: '-'));
        $description = $issue->description ?: '-';

        $transferHistoryStr = self::formatTransferHistorySummary($history);

        $deletedBy = $issue->trashed() ? ($issue->deleted_by_name ?: 'Supervisor') : '';
        $deletedAt = '';
        if ($issue->trashed() && $issue->deleted_at) {
            try {
                $deletedAt = Carbon::parse($issue->deleted_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i');
            } catch (\Throwable $e) {
                Log::warning("Failed parsing deleted_at for issue #{$issue->id} transfer row: " . $e->getMessage());
            }
        }

        $rows = [];
        $usedCodes = [$activeCode => true];
        $prevRowCode = null;

        foreach ($acceptedHistory as $idx => $tr) {
            $fromRaw = trim((string) ($tr['from_department'] ?? 'Umum')) ?: 'Umum';
            $fromPrimary = trim(explode(',', $fromRaw)[0]) ?: $fromRaw;
            $toDept = trim((string) ($tr['to_department'] ?? 'Umum')) ?: 'Umum';
            $by = trim((string) ($tr['transferred_by'] ?? 'Supervisor')) ?: 'Supervisor';
            $reason = trim((string) ($tr['reason'] ?? '-')) ?: '-';

            $rowCode = \App\Http\Controllers\LeanController::formatIssueCodeWithDept($issue, $fromPrimary);
            if (isset($usedCodes[$rowCode])) {
                $rowCode = "{$rowCode} (H" . ($idx + 1) . ')';
            }
            $usedCodes[$rowCode] = true;

            $rowTitle = $prevRowCode !== null
                ? "[Limpahan dari {$prevRowCode}] {$cleanTitle}"
                : $cleanTitle;
            $prevRowCode = $rowCode;

            $prevPending = (string) ($tr['previous_pending_reason'] ?? '');
            $prevWorkers = is_array($tr['previous_workers'] ?? null)
                ? LeanIssue::normalizeWorkerList($tr['previous_workers'])
                : [];
            $prevInitial = (is_array($tr['previous_initial_workers'] ?? null) && !empty($tr['previous_initial_workers']))
                ? LeanIssue::normalizeWorkerList($tr['previous_initial_workers'])
                : $prevWorkers;
            $prevProgress = (is_array($tr['previous_progress_workers'] ?? null) && !empty($tr['previous_progress_workers']))
                ? LeanIssue::normalizeWorkerList($tr['previous_progress_workers'])
                : $prevWorkers;

            $prevClaimedAt = '';
            if (!empty($tr['previous_claimed_at'])) {
                try {
                    $prevClaimedAt = Carbon::parse($tr['previous_claimed_at'])->setTimezone('Asia/Jakarta')->format('Y-m-d H:i');
                } catch (\Throwable $e) {
                    Log::warning("Failed parsing previous_claimed_at for issue #{$issue->id}: " . $e->getMessage());
                }
            }

            $transferredWib = '';
            $tsRaw = $tr['decided_at'] ?? ($tr['transferred_at'] ?? null);
            if (!empty($tsRaw)) {
                try {
                    $transferredWib = Carbon::parse($tsRaw)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i');
                } catch (\Throwable $e) {
                    Log::warning("Failed parsing transferred_at for issue #{$issue->id}: " . $e->getMessage());
                }
            }

            $rowContributors = LeanIssue::mergeUniqueNames(
                $prevInitial,
                array_merge($prevProgress, $prevWorkers, [$by])
            );
            $contributorsStr = implode(', ', $rowContributors) ?: $by;

            $rows[] = self::sanitizeSheetRow([
                $rowCode,
                $createdWib,
                $reporterName,
                $reporterDept,
                $location,
                $rowTitle,
                $description,
                $fromRaw,
                "Dialihkan (ke {$toDept})",
                $prevPending,
                implode(', ', $prevInitial),
                $prevClaimedAt,
                implode(', ', $prevProgress),
                "{$by} (Pengalihan)",
                $transferredWib,
                "[Dialihkan ke {$toDept} oleh {$by}]: {$reason}",
                $contributorsStr,
                $transferHistoryStr,
                0, // S: Transferred historical row is always inactive in spreadsheet
                $deletedBy,
                $deletedAt,
            ]);
        }

        return $rows;
    }

    /**
     * Neutralize spreadsheet formula-injection prefixes (=, +, -, @, tab, CR) on user-supplied strings.
     */
    public static function sanitizeSheetCell(mixed $value): mixed
    {
        if (!is_string($value)) {
            return $value;
        }
        $trimmedLeft = ltrim($value, " \t\r\n");
        if ($trimmedLeft === '' || $trimmedLeft === '-') {
            return $value;
        }
        $firstChar = $trimmedLeft[0];
        if (in_array($firstChar, ['=', '+', '-', '@'], true) || preg_match('/^[\t\r]/', $value)) {
            return "'" . $value;
        }
        return $value;
    }

    /**
     * Sanitize every cell in a spreadsheet row.
     */
    public static function sanitizeSheetRow(array $row): array
    {
        return array_map([self::class, 'sanitizeSheetCell'], $row);
    }

    /**
     * Ensure headers and styling on all 12 monthly tabs.
     */
    public function setupHeadersAndFormatting(): void
    {
        $service = $this->getSheetsService();
        $meta = $service->spreadsheets->get($this->spreadsheetId);
        $gids = [];
        $columnCounts = [];
        foreach ($meta->getSheets() as $s) {
            $p = $s->getProperties();
            $title = $p->getTitle();
            $gids[$title] = (int) $p->getSheetId();
            $gridProps = $p->getGridProperties();
            $columnCounts[$title] = $gridProps ? (int) $gridProps->getColumnCount() : 26;
        }
        Cache::put("lean_sheet_gids_{$this->spreadsheetId}", $gids, 86400);

        $headers = [self::getHeaders()];

        $headerRequests = [];
        foreach (self::MONTH_NAMES as $monthName) {
            if (!isset($gids[$monthName])) {
                continue;
            }
            $sheetId = $gids[$monthName];

            // 1. Update header values A1:U1 (21 columns)
            $body = new ValueRange(['values' => $headers]);
            $service->spreadsheets_values->update(
                $this->spreadsheetId,
                "{$monthName}!A1:U1",
                $body,
                ['valueInputOption' => 'USER_ENTERED']
            );

            // 2. Format Header Row (Teal #134e4a, White bold text, Center aligned)
            $headerRequests[] = new \Google\Service\Sheets\Request([
                'repeatCell' => [
                    'range' => [
                        'sheetId' => $sheetId,
                        'startRowIndex' => 0,
                        'endRowIndex' => 1,
                        'startColumnIndex' => 0,
                        'endColumnIndex' => 21,
                    ],
                    'cell' => [
                        'userEnteredFormat' => [
                            'backgroundColor' => [
                                'red'   => 0.075, // #134e4a
                                'green' => 0.306,
                                'blue'  => 0.290,
                            ],
                            'textFormat' => [
                                'bold' => true,
                                'foregroundColor' => [
                                    'red' => 1.0,
                                    'green' => 1.0,
                                    'blue' => 1.0,
                                ],
                                'fontSize' => 10,
                            ],
                            'horizontalAlignment' => 'CENTER',
                            'verticalAlignment'   => 'MIDDLE',
                        ],
                    ],
                    'fields' => 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
                ],
            ]);

            // Clear stale values & formatting from legacy Columns V & W if present
            $sheetColCount = $columnCounts[$monthName] ?? 21;
            if ($sheetColCount > 21) {
                $headerRequests[] = new \Google\Service\Sheets\Request([
                    'repeatCell' => [
                        'range' => [
                            'sheetId'          => $sheetId,
                            'startRowIndex'    => 0,
                            'startColumnIndex' => 21,
                            'endColumnIndex'   => min($sheetColCount, 23),
                        ],
                        'cell'   => new \Google\Service\Sheets\CellData(),
                        'fields' => 'userEnteredValue,userEnteredFormat',
                    ],
                ]);
            }

            // Set Row 1 height to 34px
            $headerRequests[] = new \Google\Service\Sheets\Request([
                'updateDimensionProperties' => [
                    'range' => [
                        'sheetId' => $sheetId,
                        'dimension' => 'ROWS',
                        'startIndex' => 0,
                        'endIndex' => 1,
                    ],
                    'properties' => [
                        'pixelSize' => 34,
                    ],
                    'fields' => 'pixelSize',
                ],
            ]);
        }

        if (!empty($headerRequests)) {
            $batch = new BatchUpdateSpreadsheetRequest(['requests' => $headerRequests]);
            $service->spreadsheets->batchUpdate($this->spreadsheetId, $batch);
        }
    }

    /**
     * Synchronize all issues from database into their respective month tabs.
     */
    public function syncAllIssues(?int $year = null): array
    {
        if (!$this->isSyncEnabled()) {
            Log::info('LeanSheetDirectService: Google Sheets sync disabled via GOOGLE_SHEETS_SYNC_ENABLED=false.');
            return [
                'success'         => false,
                'skipped'         => true,
                'total_issues'    => 0,
                'by_month'        => [],
                'spreadsheet_url' => $this->getSpreadsheetUrl(),
                'message'         => 'Google Sheets sync is disabled.',
            ];
        }

        $year = $year ?: (int) Carbon::now('Asia/Jakarta')->format('Y');
        $targetSpreadsheetId = $this->getSpreadsheetIdForYear($year);
        $service = $this->getSheetsService();
        $gids = $this->getMonthGids($targetSpreadsheetId);
        $this->setupHeadersAndFormattingForTargetSheet($targetSpreadsheetId, $gids);

        if (empty($gids)) {
            throw new \RuntimeException("Gagal mengambil daftar tab Google Sheets untuk tahun {$year} (koneksi atau kredensial bermasalah).");
        }

        $allIssues = LeanIssue::withTrashed()
            ->whereYear('created_at', $year)
            ->orderBy('id', 'asc')
            ->get();

        // Group issues by month
        $byMonth = [];
        foreach (self::MONTH_NAMES as $num => $monthName) {
            $byMonth[$monthName] = [];
        }

        foreach ($allIssues as $issue) {
            $monthName = self::getMonthNameForDate($issue->created_at);
            if (!isset($byMonth[$monthName])) {
                $byMonth[$monthName] = [];
            }
            $activeRow = $this->formatIssueRow($issue);
            $activeCode = (string) ($activeRow[0] ?? '');
            foreach ($this->formatTransferHistoryRows($issue, $activeCode) as $histRow) {
                $byMonth[$monthName][] = $histRow;
            }
            $byMonth[$monthName][] = $activeRow;
        }

        $syncedCounts = [];

        foreach ($byMonth as $monthName => $rows) {
            if (!isset($gids[$monthName])) {
                continue;
            }

            // Clear existing rows below header without hardcoded 1,000-row cap
            $service->spreadsheets_values->clear(
                $targetSpreadsheetId,
                "{$monthName}!A2:U",
                new \Google\Service\Sheets\ClearValuesRequest()
            );

            if (!empty($rows)) {
                $endRow = count($rows) + 1;
                $body = new ValueRange(['values' => $rows]);
                $service->spreadsheets_values->update(
                    $targetSpreadsheetId,
                    "{$monthName}!A2:U{$endRow}",
                    $body,
                    ['valueInputOption' => 'RAW']
                );

                $rowTextMap = [];
                foreach ($rows as $rowOffset => $rowData) {
                    $colR = (string) ($rowData[17] ?? '');
                    if ($colR !== '') {
                        $rowTextMap[$rowOffset + 2] = $colR;
                    }
                }
                if (!empty($rowTextMap)) {
                    $this->applyTransferHistoryRichText($service, $targetSpreadsheetId, (int) $gids[$monthName], $rowTextMap);
                }
            }

            $syncedCounts[$monthName] = count($rows);
        }

        $now = now();
        LeanIssue::withTrashed()
            ->whereYear('created_at', $year)
            ->update([
                'needs_sheets_sync' => false,
                'sheets_synced_at'  => $now,
                'sheets_sync_error' => null,
            ]);
        Cache::forget('lean_sheets_pending_clear');

        return [
            'success' => true,
            'total_issues' => $allIssues->count(),
            'by_month' => $syncedCounts,
            'spreadsheet_url' => $this->getSpreadsheetUrl(),
        ];
    }

    /**
     * Handover sync for issue transfer (Concept 1: Multi-Row Handover):
     * 1. Updates old department row to status 'Dialihkan (ke {newDept})' with transfer notes and timestamp.
     * 2. Creates a new row for new department with '[Limpahan dari {oldCode}]' title tag and status 'Open'.
     */
    public function syncIssueTransfer(LeanIssue $issue, string $oldDept, string $newDept, string $actorName, string $reason): bool
    {
        if (!$this->isSyncEnabled()) {
            Log::info("LeanSheetDirectService: transfer sync skipped for issue #{$issue->id} (GOOGLE_SHEETS_SYNC_ENABLED=false).");
            return false;
        }

        try {
            $monthName = self::getMonthNameForDate($issue->created_at);
            $year = $issue->created_at ? (int) $issue->created_at->format('Y') : (int) date('Y');
            $targetSpreadsheetId = $this->getSpreadsheetIdForYear($year);
            if (!$targetSpreadsheetId) {
                $issue->markSheetsSyncFailed("Spreadsheet untuk tahun {$year} belum terhubung di sistem.");
                Log::info("Issue #{$issue->id} holding sync: Spreadsheet for year {$year} is not connected yet.");
                return false;
            }

            $service = $this->getSheetsService();

            $oldCode = \App\Http\Controllers\LeanController::formatIssueCodeWithDept($issue, $oldDept);
            $newCode = \App\Http\Controllers\LeanController::formatIssueCodeWithDept($issue, $newDept);
            $oldLegacyCode = \App\Http\Controllers\LeanController::formatLegacyIssueCodeWithDept($issue, $oldDept);
            $newLegacyCode = \App\Http\Controllers\LeanController::formatLegacyIssueCodeWithDept($issue, $newDept);

            $existing = $service->spreadsheets_values->get($targetSpreadsheetId, "{$monthName}!A:A");
            $values = $existing->getValues() ?: [];

            // Compile formatted transfer history string with status tags
            $transferHistoryStr = self::formatTransferHistorySummary($issue->transfer_history ?? []);
            $transferredWib = Carbon::now('Asia/Jakarta')->format('Y-m-d H:i');

            $richTextRows = [];

            // 1. Locate and finalize the OLD department row
            $oldRowIndex = null;
            $matchedOldViaLegacy = false;
            foreach ($values as $idx => $r) {
                if (!empty($r[0]) && self::matchesIssueCode((string) $r[0], $oldCode, $oldLegacyCode)) {
                    $oldRowIndex = $idx + 1; // 1-based index
                    $matchedOldViaLegacy = trim((string) $r[0]) !== $oldCode;
                    break;
                }
            }

            $historyList = is_array($issue->transfer_history) ? $issue->transfer_history : [];
            $latestTransfer = count($historyList) > 0 ? end($historyList) : null;
            $prevWorkers = (is_array($latestTransfer) && is_array($latestTransfer['previous_workers'] ?? null))
                ? $latestTransfer['previous_workers']
                : [];

            if ($oldRowIndex !== null) {
                if ($matchedOldViaLegacy) {
                    $bodyOldCode = new ValueRange(['values' => [self::sanitizeSheetRow([$oldCode])]]);
                    $service->spreadsheets_values->update(
                        $targetSpreadsheetId,
                        "{$monthName}!A{$oldRowIndex}",
                        $bodyOldCode,
                        ['valueInputOption' => 'RAW']
                    );
                }
                // Merge pre-transfer workers, historical issue contributors, and transfer actor for Column Q
                $mergedOldContributors = LeanIssue::mergeUniqueNames(
                    $prevWorkers,
                    array_merge(
                        is_array($issue->contributors) ? $issue->contributors : [],
                        [$actorName]
                    )
                );
                $oldContributorsStr = implode(', ', $mergedOldContributors) ?: $actorName;

                // Preserve Columns J-M (Pending Reason, Initial Workers, Claimed At, Progress Workers)
                // by updating Column I (Status), Columns N-R (Outcome & Transfer History), and Column S (Aktif = 0).
                $bodyOldStatus = new ValueRange(['values' => [self::sanitizeSheetRow(["Dialihkan (ke {$newDept})"])]]);
                $service->spreadsheets_values->update(
                    $targetSpreadsheetId,
                    "{$monthName}!I{$oldRowIndex}",
                    $bodyOldStatus,
                    ['valueInputOption' => 'RAW']
                );

                $oldOutcomeCols = [
                    "{$actorName} (Pengalihan)",                           // N: Diselesaikan Oleh
                    $transferredWib,                                       // O: Waktu Selesai
                    "[Dialihkan ke {$newDept} oleh {$actorName}]: {$reason}", // P: Catatan Penyelesaian
                    $oldContributorsStr,                                   // Q: Seluruh Kontributor
                    $transferHistoryStr,                                   // R: Riwayat Pengalihan Dept
                    0,                                                     // S: Aktif di Spreadsheet = 0
                ];
                $bodyOldOutcome = new ValueRange(['values' => [self::sanitizeSheetRow($oldOutcomeCols)]]);
                $service->spreadsheets_values->update(
                    $targetSpreadsheetId,
                    "{$monthName}!N{$oldRowIndex}:S{$oldRowIndex}",
                    $bodyOldOutcome,
                    ['valueInputOption' => 'RAW']
                );

                if ($transferHistoryStr !== '') {
                    $richTextRows[$oldRowIndex] = $transferHistoryStr;
                }
            }

            // 2. Prepare the NEW department row carrying forward all contributors
            $cleanTitle = preg_replace('/^\[Limpahan dari [^\]]+\]\s*/i', '', $issue->title ?: '-');
            $newTitle = "[Limpahan dari {$oldCode}] {$cleanTitle}";
            $newDesc = ($issue->description ?: '-') . "\n[Catatan Pengalihan dari {$oldDept}]: {$reason} (oleh {$actorName})";

            $newRowContributors = LeanIssue::mergeUniqueNames(
                is_array($issue->contributors) ? $issue->contributors : [],
                array_merge($prevWorkers, [$actorName])
            );
            $newContributorsStr = !empty($issue->contributors)
                ? implode(', ', LeanIssue::mergeUniqueNames($issue->contributors, $prevWorkers))
                : implode(', ', $newRowContributors);

            $newRow = [
                $newCode,                                                                             // A: Kode Tiket
                $issue->created_at ? $issue->created_at->copy()->setTimezone('Asia/Jakarta')->format('Y-m-d H:i') : $transferredWib, // B: Waktu Lapor
                $issue->reporter_name ?: '-',                                                         // C: Pelapor
                $issue->reporter_dept ?: '-',                                                         // D: Dept Pelapor
                $issue->location ?: '-',                                                              // E: Lokasi
                $newTitle,                                                                            // F: Judul Masalah
                $newDesc,                                                                             // G: Deskripsi
                $newDept,                                                                             // H: Departemen Penangan
                'Open',                                                                               // I: Status Awal
                '',                                                                                   // J: Alasan Pending
                '',                                                                                   // K: Pekerja Awal
                '',                                                                                   // L: Waktu Ambil
                '',                                                                                   // M: Pekerja Progres
                '',                                                                                   // N: Diselesaikan Oleh
                '',                                                                                   // O: Waktu Selesai
                '',                                                                                   // P: Catatan Penyelesaian
                $newContributorsStr,                                                                  // Q: Seluruh Kontributor (diikutkan)
                $transferHistoryStr,                                                                  // R: Riwayat Pengalihan Dept
                1,                                                                                    // S: Aktif di Dashboard = 1
                '',                                                                                   // T: Dihapus Oleh
                '',                                                                                   // U: Waktu Dihapus
            ];

            // Check if $newCode already exists in sheet (avoid duplicate appends if re-syncing)
            $newRowIndex = null;
            foreach ($values as $idx => $r) {
                if (!empty($r[0]) && self::matchesIssueCode((string) $r[0], $newCode, $newLegacyCode)) {
                    $newRowIndex = $idx + 1;
                    break;
                }
            }

            $sanitizedNewRow = self::sanitizeSheetRow($newRow);
            $resolvedNewRowIdx = null;
            if ($newRowIndex !== null) {
                // Update existing new row
                $bodyNew = new ValueRange(['values' => [$sanitizedNewRow]]);
                $service->spreadsheets_values->update(
                    $targetSpreadsheetId,
                    "{$monthName}!A{$newRowIndex}:U{$newRowIndex}",
                    $bodyNew,
                    ['valueInputOption' => 'RAW']
                );
                $resolvedNewRowIdx = $newRowIndex;
            } else {
                // Append new row
                $bodyNew = new ValueRange(['values' => [$sanitizedNewRow]]);
                $appendRes = $service->spreadsheets_values->append(
                    $targetSpreadsheetId,
                    "{$monthName}!A:U",
                    $bodyNew,
                    ['valueInputOption' => 'RAW']
                );
                $updatedRange = (string) ($appendRes->getUpdates()?->getUpdatedRange() ?? '');
                if (preg_match('/!(?:[A-Z]+)(\d+):/i', $updatedRange, $m)) {
                    $resolvedNewRowIdx = (int) $m[1];
                }
            }

            if ($resolvedNewRowIdx !== null && $transferHistoryStr !== '') {
                $richTextRows[$resolvedNewRowIdx] = $transferHistoryStr;
            }

            if (!empty($richTextRows) && isset($service->spreadsheets)) {
                $gids = $this->getMonthGids($targetSpreadsheetId);
                if (isset($gids[$monthName])) {
                    $this->applyTransferHistoryRichText($service, $targetSpreadsheetId, (int) $gids[$monthName], $richTextRows);
                }
            }

            $issue->markSheetsSynced();
            return true;
        } catch (\Throwable $e) {
            $issue->markSheetsSyncFailed($e->getMessage());
            Log::error("Failed to sync issue transfer #{$issue->id} to Lean Sheet: " . $e->getMessage());
            return false;
        }
    }

    /**
     * Sync single issue when created or updated.
     */
    public function syncSingleIssue(LeanIssue $issue): bool
    {
        if (!$this->isSyncEnabled()) {
            Log::info("LeanSheetDirectService: single issue sync skipped for issue #{$issue->id} (GOOGLE_SHEETS_SYNC_ENABLED=false).");
            return false;
        }

        try {
            $monthName = self::getMonthNameForDate($issue->created_at);
            $year = $issue->created_at ? (int) $issue->created_at->format('Y') : (int) date('Y');
            $targetSpreadsheetId = $this->getSpreadsheetIdForYear($year);
            if (!$targetSpreadsheetId) {
                $issue->markSheetsSyncFailed("Spreadsheet untuk tahun {$year} belum terhubung di sistem.");
                Log::info("Issue #{$issue->id} holding sync: Spreadsheet for year {$year} is not connected yet.");
                return false;
            }

            $service = $this->getSheetsService();

            $row = $this->formatIssueRow($issue);
            $code = $row[0];
            $legacyCode = \App\Http\Controllers\LeanController::formatLegacyIssueCodeWithDept($issue, null);

            // Check if row already exists in month tab
            $existing = $service->spreadsheets_values->get($targetSpreadsheetId, "{$monthName}!A:A");
            $values = $existing->getValues() ?: [];

            $foundRowIndex = null;
            foreach ($values as $idx => $r) {
                if (!empty($r[0]) && self::matchesIssueCode((string) $r[0], $code, $legacyCode)) {
                    $foundRowIndex = $idx + 1; // 1-based index
                    break;
                }
            }

            $resolvedRowIdx = null;
            if ($foundRowIndex !== null) {
                // Update existing row
                $body = new ValueRange(['values' => [$row]]);
                $service->spreadsheets_values->update(
                    $targetSpreadsheetId,
                    "{$monthName}!A{$foundRowIndex}:U{$foundRowIndex}",
                    $body,
                    ['valueInputOption' => 'RAW']
                );
                $resolvedRowIdx = $foundRowIndex;
            } else {
                // Append new row
                $body = new ValueRange(['values' => [$row]]);
                $appendRes = $service->spreadsheets_values->append(
                    $targetSpreadsheetId,
                    "{$monthName}!A:U",
                    $body,
                    ['valueInputOption' => 'RAW']
                );
                $updatedRange = (string) ($appendRes->getUpdates()?->getUpdatedRange() ?? '');
                if (preg_match('/!(?:[A-Z]+)(\d+):/i', $updatedRange, $m)) {
                    $resolvedRowIdx = (int) $m[1];
                }
            }

            $colR = (string) ($row[17] ?? '');
            if ($resolvedRowIdx !== null && $colR !== '' && isset($service->spreadsheets)) {
                $gids = $this->getMonthGids($targetSpreadsheetId);
                if (isset($gids[$monthName])) {
                    $this->applyTransferHistoryRichText($service, $targetSpreadsheetId, (int) $gids[$monthName], [$resolvedRowIdx => $colR]);
                }
            }

            $issue->markSheetsSynced();
            return true;
        } catch (\Throwable $e) {
            $issue->markSheetsSyncFailed($e->getMessage());
            Log::error("Failed to sync single issue #{$issue->id} to Lean Sheet: " . $e->getMessage());
            return false;
        }
    }

    /**
     * Mark single issue as inactive (0) in Google Sheets when deleted from issue detail modal.
     */
    public function deleteSingleIssue(LeanIssue $issue, string $deletedBy = 'Supervisor'): bool
    {
        if (!$this->isSyncEnabled()) {
            Log::info("LeanSheetDirectService: delete sync skipped for issue #{$issue->id} (GOOGLE_SHEETS_SYNC_ENABLED=false).");
            return false;
        }

        try {
            $monthName = self::getMonthNameForDate($issue->created_at);
            $year = $issue->created_at ? (int) $issue->created_at->format('Y') : (int) date('Y');
            $targetSpreadsheetId = $this->getSpreadsheetIdForYear($year);
            if (!$targetSpreadsheetId) {
                $issue->markSheetsSyncFailed("Spreadsheet untuk tahun {$year} belum terhubung di sistem.");
                Log::info("Issue #{$issue->id} holding sync: Spreadsheet for year {$year} is not connected yet.");
                return false;
            }

            $service = $this->getSheetsService();
            $code = \App\Services\GoogleSheetsSyncService::formatIssueCode($issue);

            // Search row index by ticket code in Column A
            $existing = $service->spreadsheets_values->get($targetSpreadsheetId, "{$monthName}!A:A");
            $values = $existing->getValues() ?: [];

            $matchedRows = [];
            foreach ($values as $idx => $r) {
                if (empty($r[0])) continue;
                $val = trim($r[0]);
                if ($val === $code || (preg_match('/-(\d+)$/', $val, $m) && (int)$m[1] === (int)$issue->id)) {
                    $matchedRows[] = $idx + 1; // 1-based index
                }
            }

            $deletedAt = $issue->deleted_at
                ? Carbon::parse($issue->deleted_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i')
                : Carbon::now('Asia/Jakarta')->format('Y-m-d H:i');

            if (!empty($matchedRows)) {
                // Update columns S, T, U (Aktif di Dashboard, Dihapus Oleh, Waktu Dihapus) on all related rows
                foreach ($matchedRows as $foundRowIndex) {
                    $body = new ValueRange(['values' => [self::sanitizeSheetRow([0, $deletedBy, $deletedAt])]]);
                    $service->spreadsheets_values->update(
                        $targetSpreadsheetId,
                        "{$monthName}!S{$foundRowIndex}:U{$foundRowIndex}",
                        $body,
                        ['valueInputOption' => 'RAW']
                    );
                }
                $issue->markSheetsSynced();
                return true;
            }

            // If not found in sheet yet, sync entire row with trashed status
            return $this->syncSingleIssue($issue);
        } catch (\Throwable $e) {
            $issue->markSheetsSyncFailed($e->getMessage());
            Log::error("Failed to mark issue #{$issue->id} as deleted in Lean Sheet: " . $e->getMessage());
            return false;
        }
    }

    /**
     * Clear all monthly data rows (A2:V) across all 12 tabs for sandbox reset.
     */
    public function clearAllMonthlyData(): bool
    {
        if (!$this->isSyncEnabled()) {
            Log::info('LeanSheetDirectService: clearAllMonthlyData skipped (GOOGLE_SHEETS_SYNC_ENABLED=false).');
            return false;
        }

        try {
            $service = $this->getSheetsService();
            $gids = $this->getMonthGids(null, true);

            if (empty($gids)) {
                throw new \RuntimeException('Gagal mengambil metadata tab Google Sheets saat membersihkan data.');
            }

            foreach (self::MONTH_NAMES as $monthName) {
                if (!isset($gids[$monthName])) {
                    continue;
                }
                $service->spreadsheets_values->clear(
                    $this->spreadsheetId,
                    "{$monthName}!A2:V",
                    new \Google\Service\Sheets\ClearValuesRequest()
                );
            }

            // Ensure 21-column headers and teal formatting are present on all 12 tabs
            $this->setupHeadersAndFormatting();
            Cache::forget('lean_sheets_pending_clear');

            return true;
        } catch (\Throwable $e) {
            Log::error("Failed to clear monthly data in Lean Sheet: " . $e->getMessage());
            return false;
        }
    }

    public static function markPendingClear(): void
    {
        Cache::forever('lean_sheets_pending_clear', true);
    }

    public static function hasPendingClear(): bool
    {
        return (bool) Cache::get('lean_sheets_pending_clear', false);
    }

    /**
     * Self-healing background reconciliation for any pending SQL-to-Sheets changes.
     */
    public function reconcilePendingIssues(int $limit = 30): array
    {
        if (!$this->isSyncEnabled()) {
            return [
                'success'   => true,
                'skipped'   => true,
                'reason'    => 'Google Sheets sync is disabled.',
                'synced'    => 0,
                'failed'    => 0,
                'remaining' => 0,
            ];
        }

        $lock = Cache::lock('lean_sheets_reconcile_lock', 30);
        if (!$lock->get()) {
            return [
                'success' => true,
                'skipped' => true,
                'reason'  => 'Reconciliation already in progress.',
                'synced'  => 0,
                'failed'  => 0,
                'remaining' => LeanIssue::withTrashed()->where('needs_sheets_sync', true)->count(),
            ];
        }

        try {
            if (self::hasPendingClear()) {
                $cleared = $this->clearAllMonthlyData();
                if (!$cleared) {
                    return [
                        'success'   => false,
                        'skipped'   => false,
                        'synced'    => 0,
                        'failed'    => 1,
                        'remaining' => LeanIssue::withTrashed()->where('needs_sheets_sync', true)->count(),
                    ];
                }
            }

            $pendingIssues = LeanIssue::withTrashed()
                ->where('needs_sheets_sync', true)
                ->orderBy('id', 'asc')
                ->limit($limit)
                ->get();

            $synced = 0;
            $failed = 0;

            foreach ($pendingIssues as $issue) {
                $ok = ($issue->trashed() && !empty($issue->transfer_history))
                    ? $this->deleteSingleIssue($issue, $issue->deleted_by_name ?: 'Supervisor')
                    : $this->syncSingleIssue($issue);
                if ($ok) {
                    $synced++;
                } else {
                    $failed++;
                }
            }

            $remaining = LeanIssue::withTrashed()->where('needs_sheets_sync', true)->count();

            return [
                'success'   => $failed === 0 && !self::hasPendingClear(),
                'skipped'   => false,
                'synced'    => $synced,
                'failed'    => $failed,
                'remaining' => $remaining,
            ];
        } finally {
            $lock->release();
        }
    }

    /**
     * Match a sheet Column A ticket code against either the canonical YYMMDD code or its legacy DDMMYY code.
     */
    protected static function matchesIssueCode(string $cellValue, string $canonicalCode, ?string $legacyCode = null): bool
    {
        $trimmed = trim($cellValue);
        if ($trimmed === $canonicalCode) {
            return true;
        }

        return $legacyCode !== null && $trimmed === $legacyCode;
    }

    /**
     * Format transfer_history entries cleanly with explicit status tags for Column R.
     */
    public static function formatTransferHistorySummary(array $history): string
    {
        $lines = [];
        foreach ($history as $tr) {
            if (!is_array($tr)) {
                continue;
            }
            $ts = '';
            if (!empty($tr['transferred_at'])) {
                try {
                    $ts = Carbon::parse($tr['transferred_at'])->setTimezone('Asia/Jakarta')->format('d/m H:i');
                } catch (\Throwable $e) {
                    Log::warning('Failed parsing transferred_at in summary: ' . $e->getMessage());
                }
            }
            $from = $tr['from_department'] ?? '-';
            $to = $tr['to_department'] ?? '-';
            $by = $tr['transferred_by'] ?? '-';
            $reason = $tr['reason'] ?? '-';
            $status = $tr['status'] ?? 'accepted';
            $decidedBy = trim((string) ($tr['decided_by'] ?? ''));

            if ($status === 'pending_acc') {
                $lines[] = "[MENUNGGU ACC] [{$ts}] {$from} -> {$to} ({$by}): {$reason}";
            } elseif ($status === 'rejected') {
                $rejReason = trim((string) ($tr['rejection_reason'] ?? '-')) ?: '-';
                $decidedTag = $decidedBy !== '' ? " ({$decidedBy})" : '';
                $lines[] = "[DITOLAK] [{$ts}] {$from} -> {$to} ({$by}): {$reason} | Ditolak {$to}{$decidedTag}: {$rejReason}";
            } elseif ($status === 'cancelled') {
                $cancelTag = $decidedBy !== '' ? " (Dibatalkan: {$decidedBy})" : '';
                $lines[] = "[DIBATALKAN] [{$ts}] {$from} -> {$to} ({$by}): {$reason}{$cancelTag}";
            } else {
                $accTag = $decidedBy !== '' ? " (ACC: {$decidedBy})" : '';
                $lines[] = "[DITERIMA] [{$ts}] {$from} -> {$to} ({$by}): {$reason}{$accTag}";
            }
        }

        return implode("\n", $lines);
    }

    /**
     * Build Google Sheets textFormatRuns for Column R transfer status tags ([DITOLAK] red, [MENUNGGU ACC] amber, [DITERIMA] green, [DIBATALKAN] slate).
     *
     * @return array<int, array<string, mixed>>
     */
    public static function buildTransferHistoryTextFormatRuns(string $text): array
    {
        if ($text === '') {
            return [];
        }

        $tagColors = [
            '[DITOLAK]'      => ['red' => 0.863, 'green' => 0.149, 'blue' => 0.149],
            '[MENUNGGU ACC]' => ['red' => 0.851, 'green' => 0.467, 'blue' => 0.024],
            '[DITERIMA]'     => ['red' => 0.020, 'green' => 0.588, 'blue' => 0.412],
            '[DIBATALKAN]'   => ['red' => 0.392, 'green' => 0.455, 'blue' => 0.545],
        ];

        $defaultFormat = [
            'bold'            => false,
            'foregroundColor' => ['red' => 0.0, 'green' => 0.0, 'blue' => 0.0],
        ];

        $runs = [];
        $lines = explode("\n", $text);
        $utf16Offset = 0;

        foreach ($lines as $idx => $line) {
            foreach ($tagColors as $tag => $color) {
                if (str_starts_with($line, $tag)) {
                    $tagUtf16Len = (int) (strlen(mb_convert_encoding($tag, 'UTF-16LE', 'UTF-8')) / 2);
                    $runs[] = [
                        'startIndex' => $utf16Offset,
                        'format'     => [
                            'bold'            => true,
                            'foregroundColor' => $color,
                        ],
                    ];
                    $runs[] = [
                        'startIndex' => $utf16Offset + $tagUtf16Len,
                        'format'     => $defaultFormat,
                    ];
                    break;
                }
            }

            $lineUtf16Len = (int) (strlen(mb_convert_encoding($line, 'UTF-16LE', 'UTF-8')) / 2);
            $utf16Offset += $lineUtf16Len + ($idx < count($lines) - 1 ? 1 : 0);
        }

        return $runs;
    }

    /**
     * Apply rich-text coloring to Column R (Riwayat Pengalihan Dept) via batchUpdate updateCells.
     *
     * @param array<int, string> $rowTextMap Map of 1-based row index => full Column R text
     */
    protected function applyTransferHistoryRichText(Sheets $service, string $spreadsheetId, int $sheetId, array $rowTextMap): void
    {
        $requests = [];
        foreach ($rowTextMap as $rowIndex1Based => $text) {
            $runs = self::buildTransferHistoryTextFormatRuns((string) $text);
            if (empty($runs)) {
                continue;
            }
            $requests[] = [
                'updateCells' => [
                    'range' => [
                        'sheetId'          => $sheetId,
                        'startRowIndex'    => max(0, ((int) $rowIndex1Based) - 1),
                        'endRowIndex'      => (int) $rowIndex1Based,
                        'startColumnIndex' => 17,
                        'endColumnIndex'   => 18,
                    ],
                    'rows' => [
                        [
                            'values' => [
                                [
                                    'userEnteredValue' => ['stringValue' => (string) $text],
                                    'textFormatRuns'   => $runs,
                                ],
                            ],
                        ],
                    ],
                    'fields' => 'userEnteredValue,textFormatRuns',
                ],
            ];
        }

        if (empty($requests)) {
            return;
        }

        try {
            $batch = new BatchUpdateSpreadsheetRequest(['requests' => $requests]);
            $service->spreadsheets->batchUpdate($spreadsheetId, $batch);
        } catch (\Throwable $e) {
            Log::warning("Failed applying transfer history rich-text colors on sheet {$spreadsheetId}: " . $e->getMessage());
        }
    }

    /**
     * Build a lookup index of active (non-trashed) LeanIssues by canonical uppercase ticket code
     * and collision-free legacy code. When $year is provided, restricts the SQL query to that year
     * (with a 1-day WIB/UTC boundary buffer). Pass null to load all active issues once for multi-year scans.
     *
     * @return array{issues_by_code: array<string, LeanIssue>, canonical_code_map: array<int, string>}
     */
    public function buildActiveIssuesIndex(?int $year = null): array
    {
        $query = LeanIssue::query();
        if ($year !== null && $year >= 2020 && $year <= 2100) {
            $appTz = config('app.timezone', 'UTC');
            $startAt = Carbon::create($year, 1, 1, 0, 0, 0, 'Asia/Jakarta')->subDay()->setTimezone($appTz);
            $endAt = Carbon::create($year, 12, 31, 23, 59, 59, 'Asia/Jakarta')->addDay()->setTimezone($appTz);
            $query->whereBetween('created_at', [$startAt, $endAt]);
        }

        $activeIssues = $query->get();
        $issuesByCode = [];
        $canonicalCodeMap = [];
        $legacyCandidates = [];

        foreach ($activeIssues as $issue) {
            $canonical = strtoupper(ltrim(GoogleSheetsSyncService::formatIssueCode($issue), '#'));
            $canonicalCodeMap[$issue->id] = $canonical;
            $issuesByCode[$canonical] = $issue;

            $firstDept = is_array($issue->target_departments) ? ($issue->target_departments[0] ?? null) : null;
            if ($firstDept) {
                $legacy = strtoupper(ltrim(\App\Http\Controllers\LeanController::formatIssueCodeWithDept($issue, $firstDept), '#'));
                if ($legacy !== $canonical && !isset($issuesByCode[$legacy])) {
                    $legacyCandidates[$legacy][] = $issue;
                }
            }
        }
        foreach ($legacyCandidates as $legacyCode => $matches) {
            if (count($matches) === 1 && !isset($issuesByCode[$legacyCode])) {
                $issuesByCode[$legacyCode] = $matches[0];
            }
        }

        return [
            'issues_by_code'     => $issuesByCode,
            'canonical_code_map' => $canonicalCodeMap,
        ];
    }

    /**
     * Pull edits strictly for the 5 safe text columns from a yearly Issues Google Sheet
     * into the database. Always defaults to dry-run preview mode so Admin can review diffs first.
     *
     * Whitelisted columns (Option 1):
     * - Judul (title)
     * - Deskripsi (description)
     * - Lokasi (location)
     * - Alasan Pending (pending_reason)
     * - Catatan Penyelesaian (resolution_note)
     *
     * @param  array<int>|null  $onlyIssueIds
     * @param  array{issues_by_code: array<string, LeanIssue>, canonical_code_map: array<int, string>}|null  $preloadedIssueIndex
     * @return array<string, mixed>
     */
    public function pullSafeEditsFromSheet(
        int $year,
        bool $dryRun = true,
        ?User $actor = null,
        ?array $onlyIssueIds = null,
        ?string $expectedPreviewHash = null,
        ?array $preloadedIssueIndex = null
    ): array {
        if (!$this->isSyncEnabled()) {
            return [
                'success' => false,
                'message' => 'Sinkronisasi Google Sheets sedang dinonaktifkan.',
            ];
        }

        $targetSheetId = $this->getSpreadsheetIdForYear($year);
        if (!$targetSheetId) {
            return [
                'success' => false,
                'message' => "Spreadsheet untuk tahun {$year} belum terhubung.",
            ];
        }

        $monthGids = $this->getMonthGids($targetSheetId);
        $activeMonths = array_values(array_filter(
            self::MONTH_NAMES,
            fn (string $month) => array_key_exists($month, $monthGids)
        ));

        if (empty($activeMonths)) {
            return [
                'success'                   => true,
                'dry_run'                   => $dryRun,
                'year'                      => $year,
                'spreadsheet_id'            => $targetSheetId,
                'preview_hash'              => hash('sha256', '[]'),
                'scanned_rows'              => 0,
                'matched_issues'            => 0,
                'changed_count'             => 0,
                'allowed_changed_count'     => 0,
                'locked_restore_count'      => 0,
                'header_error_count'        => 0,
                'header_errors'             => [],
                'updated_count'             => 0,
                'restored_sheet_rows_count' => 0,
                'warnings'                  => ['Belum ada tab bulanan yang ditemukan di Spreadsheet tahun ' . $year . '.'],
                'items'                     => [],
            ];
        }

        $service = $this->getSheetsService();
        $ranges = array_map(fn (string $month) => "'{$month}'!A1:U", $activeMonths);

        try {
            $batchResp = $service->spreadsheets_values->batchGet($targetSheetId, [
                'ranges' => $ranges,
            ]);
        } catch (\Throwable $e) {
            Log::error("LeanSheetDirectService::pullSafeEditsFromSheet batchGet failed for year {$year}: " . $e->getMessage());
            return [
                'success' => false,
                'message' => 'Gagal membaca data dari Google Spreadsheet: ' . $e->getMessage(),
            ];
        }

        // Reuse preloaded index across multi-year drift scans, otherwise scope SQL strictly to $year
        $issueIndex = $preloadedIssueIndex ?? $this->buildActiveIssuesIndex($year);
        $issuesByCode = $issueIndex['issues_by_code'] ?? [];
        $canonicalCodeMap = $issueIndex['canonical_code_map'] ?? [];

        $normalize = static fn ($val): string => trim(str_replace(["\r\n", "\r"], "\n", (string) ($val ?? '')));
        $headers = self::getHeaders();
        $lockedColumnIndices = [1, 2, 3, 7, 8, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20];

        $valueRanges = $batchResp->getValueRanges() ?: [];
        $scannedRows = 0;
        $matchedIssues = 0;
        $seenIssueIds = [];
        $warnings = [];
        $headerErrors = [];
        $plannedItems = [];

        foreach ($valueRanges as $idx => $vr) {
            $tabTitle = $activeMonths[$idx] ?? 'Unknown';
            $rawRange = method_exists($vr, 'getRange') ? (string) $vr->getRange() : '';
            if ($rawRange !== '' && str_contains($rawRange, '!')) {
                $rangeTab = trim(explode('!', $rawRange, 2)[0], " '\"");
                if ($rangeTab !== '') {
                    $tabTitle = $rangeTab;
                }
            }

            $rows = $vr->getValues() ?: [];
            $startsAtRow2 = $rawRange !== '' && preg_match('/![A-Z]+2:/i', $rawRange) === 1;
            $dataRows = $rows;

            if (!$startsAtRow2 && !empty($rows)) {
                $hasAnyContent = false;
                foreach ($rows as $checkRow) {
                    if (!is_array($checkRow)) {
                        continue;
                    }
                    foreach ($checkRow as $cellVal) {
                        if ($normalize($cellVal) !== '') {
                            $hasAnyContent = true;
                            break 2;
                        }
                    }
                }

                if ($hasAnyContent) {
                    $headerRow = is_array($rows[0]) ? $rows[0] : [];
                    $mismatches = [];
                    foreach ($headers as $c => $expectedHeader) {
                        $actualHeader = $normalize($headerRow[$c] ?? '');
                        if (mb_strtolower($actualHeader) !== mb_strtolower($expectedHeader)) {
                            $mismatches[] = [
                                'column'   => chr(65 + $c),
                                'expected' => $expectedHeader,
                                'actual'   => $actualHeader !== '' ? $actualHeader : '(Kosong)',
                            ];
                        }
                    }

                    if (!empty($mismatches)) {
                        $mismatchCount = count($mismatches);
                        $headerErrors[] = [
                            'tab'            => $tabTitle,
                            'mismatches'     => $mismatches,
                            'mismatch_count' => $mismatchCount,
                        ];
                        $warnings[] = "Tab {$tabTitle}: Struktur header kolom (A1:U1) bergeser/berubah ({$mismatchCount} kolom tidak cocok). Tab dilewati demi keamanan — periksa Sheet atau jalankan Full Sync.";
                        continue;
                    }
                }

                $dataRows = array_slice($rows, 1);
            }

            foreach ($dataRows as $r => $row) {
                $rowNumber = $r + 2;
                $rawCode = strtoupper(ltrim($normalize($row[0] ?? ''), '#'));
                if ($rawCode === '') {
                    continue;
                }

                $scannedRows++;

                $statusCell = $normalize($row[8] ?? '');

                // Skip historical transfer rows only; do NOT skip activeFlag === '0' so tampering
                // with "Aktif di Dashboard" (1 -> 0) on an active issue row IS detected and restored.
                if (
                    preg_match('/^Dialihkan\s*\(/i', $statusCell) === 1
                    || preg_match('/\(H\d+\)$/i', $rawCode) === 1
                ) {
                    continue;
                }

                $issue = $issuesByCode[$rawCode] ?? null;
                if (!$issue || isset($seenIssueIds[$issue->id])) {
                    continue;
                }

                $seenIssueIds[$issue->id] = true;
                $matchedIssues++;

                $canonicalCode = $canonicalCodeMap[$issue->id];
                $expectedRow = $this->formatIssueRow($issue);
                $updates = [];
                $humanDiffs = [];
                $lockedChanges = [];

                // 1. Judul (title) — strip leading "[Limpahan dari ...]" display prefix
                $sheetTitleRaw = $normalize($row[5] ?? '');
                $sheetTitle = trim((string) preg_replace('/^\[Limpahan dari [^\]]+\]\s*/i', '', $sheetTitleRaw));
                $dbTitle = $normalize($issue->title);
                if ($sheetTitle === '' || $sheetTitle === '-') {
                    $warnings[] = "#{$canonicalCode} ({$tabTitle} baris {$rowNumber}): Judul kosong di Sheet, akan dikembalikan dari Dashboard.";
                    if ($dbTitle !== '') {
                        $lockedChanges['Judul Masalah (Wajib Terisi)'] = [
                            'sheet'      => $sheetTitle !== '' ? $sheetTitle : '(Kosong)',
                            'restore_to' => $dbTitle,
                        ];
                    }
                } else {
                    $sheetTitleClamped = mb_substr($sheetTitle, 0, 255);
                    if ($sheetTitleClamped !== $dbTitle) {
                        $updates['title'] = $sheetTitleClamped;
                        $humanDiffs['Judul'] = ['from' => $dbTitle !== '' ? $dbTitle : '(Kosong)', 'to' => $sheetTitleClamped];
                    }
                }

                // 2. Deskripsi (description)
                $sheetDesc = $normalize($row[6] ?? '');
                $dbDesc = $normalize($issue->description);
                $sheetDescEffective = ($sheetDesc === '-' && $dbDesc === '') ? '' : $sheetDesc;
                $sheetDescClamped = mb_substr($sheetDescEffective, 0, 5000);
                if ($sheetDescClamped !== $dbDesc) {
                    $updates['description'] = $sheetDescClamped;
                    $humanDiffs['Deskripsi'] = ['from' => $dbDesc !== '' ? $dbDesc : '(Kosong)', 'to' => $sheetDescClamped !== '' ? $sheetDescClamped : '(Kosong)'];
                }

                // 3. Lokasi (location)
                $sheetLoc = $normalize($row[4] ?? '');
                $dbLoc = $normalize($issue->location);
                if ($sheetLoc === '' || $sheetLoc === '-') {
                    $warnings[] = "#{$canonicalCode} ({$tabTitle} baris {$rowNumber}): Lokasi kosong di Sheet, akan dikembalikan dari Dashboard.";
                    if ($dbLoc !== '') {
                        $lockedChanges['Lokasi (Wajib Terisi)'] = [
                            'sheet'      => $sheetLoc !== '' ? $sheetLoc : '(Kosong)',
                            'restore_to' => $dbLoc,
                        ];
                    }
                } else {
                    $sheetLocClamped = mb_substr($sheetLoc, 0, 255);
                    if ($sheetLocClamped !== $dbLoc) {
                        $updates['location'] = $sheetLocClamped;
                        $humanDiffs['Lokasi'] = ['from' => $dbLoc !== '' ? $dbLoc : '(Kosong)', 'to' => $sheetLocClamped];
                    }
                }

                // 4. Alasan Pending (pending_reason)
                $sheetPending = $normalize($row[9] ?? '');
                $dbPending = $normalize($issue->pending_reason);
                if ($dbPending === '' && strtolower((string) $issue->status) === 'pending') {
                    $dbPending = $normalize(preg_replace('/^Pending:\s*/i', '', (string) ($issue->resolution_note ?? '')));
                }
                $sheetPendingClamped = mb_substr($sheetPending, 0, 1000);
                if ($sheetPendingClamped !== $dbPending) {
                    $updates['pending_reason'] = $sheetPendingClamped !== '' ? $sheetPendingClamped : null;
                    $humanDiffs['Alasan Pending'] = ['from' => $dbPending !== '' ? $dbPending : '(Kosong)', 'to' => $sheetPendingClamped !== '' ? $sheetPendingClamped : '(Kosong)'];
                }

                // 5. Catatan Penyelesaian (resolution_note)
                $sheetResNote = $normalize($row[15] ?? '');
                $dbResNote = $normalize($issue->resolution_note);
                $sheetResNoteClamped = mb_substr($sheetResNote, 0, 2000);
                if ($sheetResNoteClamped !== $dbResNote) {
                    $updates['resolution_note'] = $sheetResNoteClamped !== '' ? $sheetResNoteClamped : null;
                    $humanDiffs['Catatan Penyelesaian'] = ['from' => $dbResNote !== '' ? $dbResNote : '(Kosong)', 'to' => $sheetResNoteClamped !== '' ? $sheetResNoteClamped : '(Kosong)'];
                }

                // Check all 15 locked columns against canonical Dashboard row
                foreach ($lockedColumnIndices as $colIdx) {
                    $sheetVal = $normalize($row[$colIdx] ?? '');
                    $expectedVal = $normalize($expectedRow[$colIdx] ?? '');
                    if ($sheetVal !== $expectedVal) {
                        $colLabel = $headers[$colIdx] ?? "Kolom #{$colIdx}";
                        $lockedChanges[$colLabel] = [
                            'sheet'      => $sheetVal !== '' ? $sheetVal : '(Kosong)',
                            'restore_to' => $expectedVal !== '' ? $expectedVal : '(Kosong)',
                        ];
                    }
                }

                if (!empty($updates) || !empty($lockedChanges)) {
                    $plannedItems[] = [
                        'issue_id'            => $issue->id,
                        'issue_code'          => $canonicalCode,
                        'title'               => $issue->title,
                        'sheet_tab'           => $tabTitle,
                        'row_number'          => $rowNumber,
                        'updates'             => $updates,
                        'changes'             => $humanDiffs,
                        'locked_changes'      => $lockedChanges,
                        'has_allowed_changes' => !empty($updates),
                        'has_locked_changes'  => !empty($lockedChanges),
                    ];
                }
            }
        }

        $hashItems = array_map(static function (array $item): array {
            return [
                'issue_id'       => (int) ($item['issue_id'] ?? 0),
                'sheet_tab'      => (string) ($item['sheet_tab'] ?? ''),
                'row_number'     => (int) ($item['row_number'] ?? 0),
                'changes'        => $item['changes'] ?? [],
                'locked_changes' => $item['locked_changes'] ?? [],
            ];
        }, $plannedItems);
        usort($hashItems, static fn (array $a, array $b) => $a['issue_id'] <=> $b['issue_id']);
        $previewHash = hash('sha256', (string) json_encode([
            'items'         => $hashItems,
            'header_errors' => $headerErrors,
        ]));

        if ($dryRun) {
            $previewItems = array_map(static function (array $item): array {
                unset($item['updates']);
                return $item;
            }, $plannedItems);

            $allowedChangedCount = count(array_filter($previewItems, fn (array $it) => !empty($it['has_allowed_changes'])));
            $lockedRestoreCount = count(array_filter($previewItems, fn (array $it) => !empty($it['has_locked_changes'])));

            return [
                'success'               => true,
                'dry_run'               => true,
                'year'                  => $year,
                'spreadsheet_id'        => $targetSheetId,
                'preview_hash'          => $previewHash,
                'scanned_rows'          => $scannedRows,
                'matched_issues'        => $matchedIssues,
                'changed_count'         => count($previewItems),
                'allowed_changed_count' => $allowedChangedCount,
                'locked_restore_count'  => $lockedRestoreCount,
                'header_error_count'    => count($headerErrors),
                'header_errors'         => $headerErrors,
                'warnings'              => $warnings,
                'items'                 => $previewItems,
            ];
        }

        if ($expectedPreviewHash !== null && $expectedPreviewHash !== '' && !hash_equals($previewHash, $expectedPreviewHash)) {
            return [
                'success'       => false,
                'stale_preview' => true,
                'dry_run'       => false,
                'year'          => $year,
                'preview_hash'  => $previewHash,
                'message'       => 'Data di Google Sheet telah berubah sejak pratinjau terakhir. Silakan pindai ulang sebelum menerapkan perubahan.',
            ];
        }

        $filterSet = is_array($onlyIssueIds)
            ? array_fill_keys(array_map('intval', $onlyIssueIds), true)
            : null;

        $selectedItems = array_values(array_filter(
            $plannedItems,
            fn (array $item) => $filterSet === null || isset($filterSet[(int) $item['issue_id']])
        ));

        $actorName = $actor ? ($actor->staff_name ?: $actor->name) : 'Admin';
        $updatedItems = [];
        $dbUpdatedCount = 0;
        $restoreValueRanges = [];
        $richTextByTab = [];
        $createdAuditLogs = [];

        $prevObserverDisabled = LeanIssueObserver::$disabled;
        LeanIssueObserver::$disabled = true;

        try {
            DB::transaction(function () use (
                $selectedItems,
                $actor,
                $actorName,
                $year,
                &$updatedItems,
                &$dbUpdatedCount,
                &$restoreValueRanges,
                &$richTextByTab,
                &$createdAuditLogs
            ) {
                foreach ($selectedItems as $item) {
                    $locked = LeanIssue::lockForUpdate()->find($item['issue_id']);
                    if (!$locked) {
                        continue;
                    }

                    $hasAllowed = !empty($item['updates']);
                    $hasLocked = !empty($item['locked_changes']);

                    if ($hasAllowed) {
                        foreach ($item['updates'] as $col => $val) {
                            if (!in_array($col, ['title', 'description', 'location', 'pending_reason', 'resolution_note'], true)) {
                                continue;
                            }
                            $locked->{$col} = $val;
                        }

                        $changedFieldsLabel = implode(', ', array_keys($item['changes']));
                        $logMeta = [
                            'source'        => 'google_sheet_pull',
                            'year'          => $year,
                            'sheet_tab'     => $item['sheet_tab'],
                            'row_number'    => $item['row_number'],
                            'changes'       => $item['changes'],
                            'actor_user_id' => $actor?->id,
                        ];
                        if ($hasLocked) {
                            $logMeta['restored_locked_columns'] = array_keys($item['locked_changes']);
                        }

                        $locked->addProgressLog(
                            'edited',
                            $actorName,
                            'Admin',
                            "Data teks diperbarui dari Google Sheet ({$year} • {$item['sheet_tab']} #{$item['row_number']}): {$changedFieldsLabel}.",
                            $logMeta
                        );

                        $locked->save();
                        // Keep synced flag clean because values just originated from the Sheet
                        $locked->markSheetsSynced();
                        $dbUpdatedCount++;
                    }

                    if ($hasLocked) {
                        // Build canonical row from freshly updated $locked so approved text edits stay
                        // while all locked columns revert to exact Dashboard values.
                        $canonicalRow = $this->formatIssueRow($locked);
                        $restoreValueRanges[] = new ValueRange([
                            'range'  => "'{$item['sheet_tab']}'!A{$item['row_number']}:U{$item['row_number']}",
                            'values' => [$canonicalRow],
                        ]);
                        if (!empty($canonicalRow[17])) {
                            $richTextByTab[$item['sheet_tab']][$item['row_number']] = (string) $canonicalRow[17];
                        }
                    }

                    if ($hasAllowed || $hasLocked) {
                        $auditPayload = [
                            'issue_id'   => $locked->id,
                            'issue_code' => $item['issue_code'],
                            'title'      => $locked->title,
                            'location'   => $locked->location,
                            'source'     => "Google Sheet ({$year} • {$item['sheet_tab']} #{$item['row_number']})",
                            'changes'    => $item['changes'],
                        ];
                        if ($hasLocked) {
                            $auditPayload['restored_locked_columns'] = $item['locked_changes'];
                        }

                        $createdAuditLogs[] = UserAuditLog::record(
                            $actor,
                            null,
                            'ISSUE_UPDATED',
                            $auditPayload,
                            null,
                            null,
                            "#{$item['issue_code']} — {$locked->title}",
                            false
                        );
                    }

                    $cleanItem = $item;
                    unset($cleanItem['updates']);
                    $updatedItems[] = $cleanItem;
                }
            });
        } finally {
            LeanIssueObserver::$disabled = $prevObserverDisabled;
        }

        if (!empty($createdAuditLogs)) {
            app()->terminating(static function () use ($createdAuditLogs) {
                try {
                    app(AuditSheetService::class)->appendLogsBatch($createdAuditLogs);
                } catch (\Throwable $e) {
                    Log::warning('LeanSheetDirectService::pullSafeEditsFromSheet batch Audit Sheet append failed: ' . $e->getMessage());
                }
            });
        }

        $restoredSheetRowsCount = 0;
        if (!empty($restoreValueRanges)) {
            try {
                $batchReq = new BatchUpdateValuesRequest([
                    'valueInputOption' => 'RAW',
                    'data'             => $restoreValueRanges,
                ]);
                $service->spreadsheets_values->batchUpdate($targetSheetId, $batchReq);
                $restoredSheetRowsCount = count($restoreValueRanges);

                foreach ($richTextByTab as $tabName => $rowTextMap) {
                    if (isset($monthGids[$tabName]) && !empty($rowTextMap)) {
                        $this->applyTransferHistoryRichText($service, $targetSheetId, (int) $monthGids[$tabName], $rowTextMap);
                    }
                }
            } catch (\Throwable $e) {
                Log::error("LeanSheetDirectService::pullSafeEditsFromSheet restore batchUpdate failed for year {$year}: " . $e->getMessage());
                $warnings[] = 'Gagal menulis ulang baris kolom terkunci ke Google Sheet: ' . $e->getMessage();
            }

            if ($dbUpdatedCount === 0 && $restoredSheetRowsCount === 0) {
                return [
                    'success'                   => false,
                    'dry_run'                   => false,
                    'year'                      => $year,
                    'spreadsheet_id'            => $targetSheetId,
                    'updated_count'             => 0,
                    'restored_sheet_rows_count' => 0,
                    'header_error_count'        => count($headerErrors),
                    'header_errors'             => $headerErrors,
                    'warnings'                  => $warnings,
                    'items'                     => $updatedItems,
                    'message'                   => 'Gagal mengembalikan kolom terkunci ke Google Sheet. Periksa log sistem.',
                ];
            }
        }

        if ($dbUpdatedCount > 0 && $restoredSheetRowsCount > 0) {
            $message = "Berhasil memperbarui teks {$dbUpdatedCount} isu ke Dashboard dan mengembalikan kolom terkunci pada {$restoredSheetRowsCount} baris di Google Sheet.";
        } elseif ($dbUpdatedCount > 0) {
            $message = "Berhasil menerapkan perubahan teks dari Google Sheet untuk {$dbUpdatedCount} isu dan tercatat di Audit Trail.";
        } elseif ($restoredSheetRowsCount > 0) {
            $message = "Berhasil mengembalikan kolom terkunci pada {$restoredSheetRowsCount} baris di Google Sheet sesuai data Dashboard.";
        } else {
            $message = 'Tidak ada perubahan yang diterapkan.';
        }

        return [
            'success'                   => true,
            'dry_run'                   => false,
            'year'                      => $year,
            'spreadsheet_id'            => $targetSheetId,
            'updated_count'             => $dbUpdatedCount,
            'restored_sheet_rows_count' => $restoredSheetRowsCount,
            'header_error_count'        => count($headerErrors),
            'header_errors'             => $headerErrors,
            'warnings'                  => $warnings,
            'items'                     => $updatedItems,
            'message'                   => $message,
        ];
    }
}
