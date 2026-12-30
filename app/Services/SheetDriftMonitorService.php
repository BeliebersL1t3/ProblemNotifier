<?php

namespace App\Services;

use App\Models\DashboardNotification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class SheetDriftMonitorService
{
    public const CACHE_SNAPSHOT_KEY = 'sheet_drift_monitor:snapshot_v1';
    public const CACHE_STALE_SNAPSHOT_KEY = 'sheet_drift_monitor:stale_snapshot_v1';
    public const CACHE_LAST_ALERT_KEY = 'sheet_drift_monitor:last_alert_v1';
    public const LOCK_KEY = 'sheet_drift_monitor:scan_lock';
    public const SNAPSHOT_TTL_SECONDS = 900; // 15 minutes
    public const STALE_SNAPSHOT_TTL_SECONDS = 86400; // 24 hours
    public const ALERT_COOLDOWN_SECONDS = 86400; // 24 hours

    public static function forgetSnapshot(): void
    {
        try {
            Cache::forget(self::CACHE_SNAPSHOT_KEY);
            Cache::forget(self::CACHE_STALE_SNAPSHOT_KEY);
        } catch (\Throwable $e) {
            Log::warning('SheetDriftMonitorService: failed forgetting snapshot cache: ' . $e->getMessage());
        }
    }

    /**
     * Mark unread admin sheet_drift_alert bell notifications as read.
     */
    protected function resolveUnreadDriftNotifications(): void
    {
        try {
            DashboardNotification::where('type', 'sheet_drift_alert')
                ->where('role_target', 'admin')
                ->where('is_read', false)
                ->update(['is_read' => true]);
        } catch (\Throwable $e) {
            Log::warning('SheetDriftMonitorService: failed marking unread drift notifications read: ' . $e->getMessage());
        }
    }

    /**
     * Build a normalized per-year report entry and fingerprint signature from a dry-run scan result.
     *
     * @param  array<string, mixed>  $cfg
     * @param  array<string, mixed>  $scan
     * @return array{report: array<string, mixed>, signature: array<string, mixed>|null, header_error_count: int, locked_count: int, allowed_count: int, has_drift: bool}
     */
    protected function buildYearReportAndSignatures(int $year, array $cfg, array $scan): array
    {
        $headerErrors = is_array($scan['header_errors'] ?? null) ? $scan['header_errors'] : [];
        $headerErrorCount = count($headerErrors);
        $lockedCount = (int) ($scan['locked_restore_count'] ?? 0);
        $allowedCount = (int) ($scan['allowed_changed_count'] ?? 0);
        $changedCount = (int) ($scan['changed_count'] ?? 0);
        $items = is_array($scan['items'] ?? null) ? $scan['items'] : [];

        $sampleCodes = [];
        $itemSignatures = [];
        foreach ($items as $it) {
            $code = (string) ($it['issue_code'] ?? $it['issue_id'] ?? '');
            if ($code !== '' && count($sampleCodes) < 5) {
                $sampleCodes[] = '#' . $code;
            }
            $allowedKeys = array_keys(is_array($it['changes'] ?? null) ? $it['changes'] : []);
            $lockedKeys = array_keys(is_array($it['locked_changes'] ?? null) ? $it['locked_changes'] : []);
            sort($allowedKeys);
            sort($lockedKeys);
            $itemSignatures[] = [
                'code'    => $code,
                'allowed' => $allowedKeys,
                'locked'  => $lockedKeys,
            ];
        }
        usort($itemSignatures, static fn ($a, $b) => strcmp($a['code'], $b['code']));

        $headerSignatures = [];
        foreach ($headerErrors as $he) {
            $cols = array_map(
                static fn ($m) => ($m['column'] ?? '') . ':' . ($m['actual'] ?? ''),
                is_array($he['mismatches'] ?? null) ? $he['mismatches'] : []
            );
            sort($cols);
            $headerSignatures[] = [
                'tab'  => (string) ($he['tab'] ?? ''),
                'cols' => $cols,
            ];
        }
        usort($headerSignatures, static fn ($a, $b) => strcmp($a['tab'], $b['tab']));

        $yearHasDrift = $headerErrorCount > 0 || $changedCount > 0;
        $signature = $yearHasDrift ? [
            'year'    => $year,
            'headers' => $headerSignatures,
            'items'   => $itemSignatures,
        ] : null;

        return [
            'report' => [
                'year'                  => $year,
                'title'                 => (string) ($cfg['title'] ?? "Spreadsheet {$year}"),
                'spreadsheet_id'        => (string) ($cfg['spreadsheet_id'] ?? ''),
                'has_drift'             => $yearHasDrift,
                'header_error_count'    => $headerErrorCount,
                'header_errors'         => $headerErrors,
                'locked_restore_count'  => $lockedCount,
                'allowed_changed_count' => $allowedCount,
                'changed_count'         => $changedCount,
                'sample_codes'          => $sampleCodes,
                'signature'             => $signature,
            ],
            'signature'          => $signature,
            'header_error_count' => $headerErrorCount,
            'locked_count'       => $lockedCount,
            'allowed_count'      => $allowedCount,
            'has_drift'          => $yearHasDrift,
        ];
    }

    /**
     * Recompute aggregate counts, severity, fingerprint, persist snapshot caches,
     * and optionally auto-resolve or notify active Admins.
     *
     * @param  array<int>  $connectedYears
     * @param  array<int, array<string, mixed>>  $yearsReport
     * @param  array<int, array<string, mixed>>  $scanErrors
     * @return array<string, mixed>
     */
    protected function finalizeSnapshot(
        array $connectedYears,
        array $yearsReport,
        array $scanErrors,
        bool $notifyAdmins
    ): array {
        usort($yearsReport, static fn ($a, $b) => ((int) ($b['year'] ?? 0)) <=> ((int) ($a['year'] ?? 0)));

        $affectedYears = [];
        $fingerprintParts = [];
        $totalHeaderErrors = 0;
        $totalLockedRows = 0;
        $totalAllowedRows = 0;
        $publicYearsReport = [];

        foreach ($yearsReport as $yr) {
            $y = (int) ($yr['year'] ?? 0);
            $hCount = (int) ($yr['header_error_count'] ?? 0);
            $lCount = (int) ($yr['locked_restore_count'] ?? 0);
            $aCount = (int) ($yr['allowed_changed_count'] ?? 0);
            $yearHasDrift = !empty($yr['has_drift']);

            $totalHeaderErrors += $hCount;
            $totalLockedRows += $lCount;
            $totalAllowedRows += $aCount;

            if ($yearHasDrift) {
                $affectedYears[] = $y;
                if (is_array($yr['signature'] ?? null)) {
                    $fingerprintParts[] = $yr['signature'];
                } else {
                    $fingerprintParts[] = [
                        'year'    => $y,
                        'headers' => $yr['header_errors'] ?? [],
                        'codes'   => $yr['sample_codes'] ?? [],
                    ];
                }
            }

            $cleanYr = $yr;
            unset($cleanYr['signature']);
            $publicYearsReport[] = $cleanYr;
        }

        $hasDrift = $totalHeaderErrors > 0 || $totalLockedRows > 0 || $totalAllowedRows > 0;

        if ($totalHeaderErrors > 0) {
            $severity = 'critical';
        } elseif ($totalLockedRows > 0) {
            $severity = 'warning';
        } elseif ($totalAllowedRows > 0) {
            $severity = 'info';
        } else {
            $severity = 'none';
        }

        $fingerprint = $hasDrift
            ? hash('sha256', (string) json_encode($fingerprintParts))
            : null;

        $snapshot = [
            'success'             => true,
            'sync_enabled'        => true,
            'has_drift'           => $hasDrift,
            'severity'            => $severity,
            'fingerprint'         => $fingerprint,
            'checked_at'          => Carbon::now('Asia/Jakarta')->toIso8601String(),
            'connected_years'     => array_values($connectedYears),
            'affected_years'      => $affectedYears,
            'total_header_errors' => $totalHeaderErrors,
            'total_locked_rows'   => $totalLockedRows,
            'total_allowed_rows'  => $totalAllowedRows,
            'years'               => $publicYearsReport,
            'scan_errors'         => $scanErrors,
        ];

        $storedSnapshot = $snapshot;
        $storedSnapshot['years'] = $yearsReport;

        Cache::put(self::CACHE_SNAPSHOT_KEY, $storedSnapshot, now()->addSeconds(self::SNAPSHOT_TTL_SECONDS));
        Cache::put(self::CACHE_STALE_SNAPSHOT_KEY, $storedSnapshot, now()->addSeconds(self::STALE_SNAPSHOT_TTL_SECONDS));

        if (!$hasDrift && empty($scanErrors)) {
            Cache::forget(self::CACHE_LAST_ALERT_KEY);
            $this->resolveUnreadDriftNotifications();
        } elseif ($hasDrift && $notifyAdmins) {
            $snapshot['alert_dispatched'] = $this->notifyAdminsIfNeeded($snapshot);
        }

        return $snapshot;
    }

    /**
     * Strip internal fingerprint signature keys before returning a snapshot to callers/API.
     *
     * @param  array<string, mixed>  $snapshot
     * @return array<string, mixed>
     */
    protected function sanitizeSnapshotForOutput(array $snapshot): array
    {
        if (!empty($snapshot['years']) && is_array($snapshot['years'])) {
            $snapshot['years'] = array_map(static function ($yr) {
                if (is_array($yr)) {
                    unset($yr['signature']);
                }
                return $yr;
            }, $snapshot['years']);
        }
        return $snapshot;
    }

    /**
     * Rescan only a single year inside the existing cached drift snapshot (e.g. after pulling/restoring that year)
     * so untouched yearly Spreadsheets are not rescanned unnecessarily.
     *
     * @return array<string, mixed>|null
     */
    public function refreshSingleYearInSnapshot(int $year, bool $notifyAdmins = false): ?array
    {
        if (!(bool) config('telunas.google_sheets.sync_enabled', true)) {
            return null;
        }

        $existing = Cache::get(self::CACHE_SNAPSHOT_KEY) ?: Cache::get(self::CACHE_STALE_SNAPSHOT_KEY);
        if (!is_array($existing) || !isset($existing['years']) || !is_array($existing['years'])) {
            self::forgetSnapshot();
            return null;
        }

        $sheetService = app(LeanSheetDirectService::class);
        $yearlyConfigs = $sheetService->getYearlySpreadsheets();
        $cfg = $yearlyConfigs[(string) $year] ?? $yearlyConfigs[$year] ?? null;

        if (!is_array($cfg) || empty($cfg['spreadsheet_id'])) {
            self::forgetSnapshot();
            return null;
        }

        try {
            $scan = $sheetService->pullSafeEditsFromSheet($year, true);
        } catch (\Throwable $e) {
            Log::warning("SheetDriftMonitorService: single-year refresh failed for year {$year}: " . $e->getMessage());
            self::forgetSnapshot();
            return null;
        }

        if (empty($scan['success'])) {
            Log::warning("SheetDriftMonitorService: non-success single-year refresh for year {$year}: " . ($scan['message'] ?? 'unknown'));
            self::forgetSnapshot();
            return null;
        }

        $updatedEntry = $this->buildYearReportAndSignatures($year, $cfg, $scan)['report'];

        $yearsReport = [];
        $replaced = false;
        foreach ($existing['years'] as $yr) {
            if ((int) ($yr['year'] ?? 0) === $year) {
                $yearsReport[] = $updatedEntry;
                $replaced = true;
            } else {
                $yearsReport[] = $yr;
            }
        }
        if (!$replaced) {
            $yearsReport[] = $updatedEntry;
        }

        $connectedYears = array_values(array_unique(array_map(
            static fn ($yr) => (int) ($yr['year'] ?? 0),
            $yearsReport
        )));
        rsort($connectedYears);

        $scanErrors = array_values(array_filter(
            is_array($existing['scan_errors'] ?? null) ? $existing['scan_errors'] : [],
            static fn ($err) => (int) ($err['year'] ?? 0) !== $year
        ));

        return $this->finalizeSnapshot($connectedYears, $yearsReport, $scanErrors, $notifyAdmins);
    }

    /**
     * Scan all connected yearly Google Spreadsheets (cached for 15 minutes unless forced)
     * and optionally notify active Admins via DashboardNotification + WhatsApp with anti-spam deduplication.
     * Supports stale-while-revalidate when $allowStaleReturn is true.
     *
     * @return array<string, mixed>
     */
    public function getStatus(bool $forceRefresh = false, bool $notifyAdmins = true, bool $allowStaleReturn = false): array
    {
        if (!(bool) config('telunas.google_sheets.sync_enabled', true)) {
            return [
                'success'             => true,
                'sync_enabled'        => false,
                'has_drift'           => false,
                'severity'            => 'none',
                'fingerprint'         => null,
                'checked_at'          => now('Asia/Jakarta')->toIso8601String(),
                'connected_years'     => [],
                'affected_years'      => [],
                'total_header_errors' => 0,
                'total_locked_rows'   => 0,
                'total_allowed_rows'  => 0,
                'years'               => [],
                'scan_errors'         => [],
            ];
        }

        if (!$forceRefresh) {
            $cached = Cache::get(self::CACHE_SNAPSHOT_KEY);
            if (is_array($cached)) {
                return $this->sanitizeSnapshotForOutput($cached);
            }

            if ($allowStaleReturn) {
                $stale = Cache::get(self::CACHE_STALE_SNAPSHOT_KEY);
                if (is_array($stale)) {
                    app()->terminating(function () use ($notifyAdmins) {
                        try {
                            $this->getStatus(true, $notifyAdmins, false);
                        } catch (\Throwable $e) {
                            Log::warning('SheetDriftMonitorService: background stale refresh failed: ' . $e->getMessage());
                        }
                    });
                    $out = $this->sanitizeSnapshotForOutput($stale);
                    $out['stale'] = true;
                    return $out;
                }
            }
        }

        $lock = Cache::lock(self::LOCK_KEY, 60);
        if (!$lock->get()) {
            $cached = Cache::get(self::CACHE_SNAPSHOT_KEY) ?: Cache::get(self::CACHE_STALE_SNAPSHOT_KEY);
            if (is_array($cached)) {
                return $this->sanitizeSnapshotForOutput($cached);
            }

            return [
                'success'             => true,
                'sync_enabled'        => true,
                'scanning'            => true,
                'has_drift'           => false,
                'severity'            => 'none',
                'fingerprint'         => null,
                'checked_at'          => now('Asia/Jakarta')->toIso8601String(),
                'connected_years'     => [],
                'affected_years'      => [],
                'total_header_errors' => 0,
                'total_locked_rows'   => 0,
                'total_allowed_rows'  => 0,
                'years'               => [],
                'scan_errors'         => [],
            ];
        }

        try {
            $sheetService = app(LeanSheetDirectService::class);
            $yearlyConfigs = $sheetService->getYearlySpreadsheets();

            $connectedYears = [];
            foreach ($yearlyConfigs as $yearKey => $cfg) {
                $y = (int) ($cfg['year'] ?? $yearKey);
                if ($y >= 2020 && $y <= 2100 && !empty($cfg['spreadsheet_id'])) {
                    $connectedYears[$y] = $cfg;
                }
            }
            krsort($connectedYears);

            // Load active LeanIssues once and reuse the lookup index across all connected years
            $preloadedIssueIndex = !empty($connectedYears) ? $sheetService->buildActiveIssuesIndex(null) : null;

            $yearsReport = [];
            $scanErrors = [];

            foreach ($connectedYears as $year => $cfg) {
                try {
                    $scan = $sheetService->pullSafeEditsFromSheet($year, true, null, null, null, $preloadedIssueIndex);
                } catch (\Throwable $e) {
                    Log::warning("SheetDriftMonitorService: scan failed for year {$year}: " . $e->getMessage());
                    $scanErrors[] = [
                        'year'    => $year,
                        'message' => $e->getMessage(),
                    ];
                    continue;
                }

                if (empty($scan['success'])) {
                    $errMsg = (string) ($scan['message'] ?? 'Gagal memindai Google Spreadsheet.');
                    Log::warning("SheetDriftMonitorService: non-success scan for year {$year}: {$errMsg}");
                    $scanErrors[] = [
                        'year'    => $year,
                        'message' => $errMsg,
                    ];
                    continue;
                }

                $yearsReport[] = $this->buildYearReportAndSignatures($year, $cfg, $scan)['report'];
            }

            return $this->finalizeSnapshot(array_keys($connectedYears), $yearsReport, $scanErrors, $notifyAdmins);
        } finally {
            $lock->release();
        }
    }

    /**
     * Dispatch DashboardNotification and WhatsApp alert to active Admins if this fingerprint
     * has not been alerted within the last 24 hours.
     *
     * @param  array<string, mixed>  $snapshot
     */
    protected function notifyAdminsIfNeeded(array $snapshot): bool
    {
        $fingerprint = (string) ($snapshot['fingerprint'] ?? '');
        if ($fingerprint === '') {
            return false;
        }

        $lastAlert = Cache::get(self::CACHE_LAST_ALERT_KEY);
        if (
            is_array($lastAlert)
            && ($lastAlert['fingerprint'] ?? null) === $fingerprint
            && (now()->timestamp - (int) ($lastAlert['sent_at'] ?? 0)) < self::ALERT_COOLDOWN_SECONDS
        ) {
            return false;
        }

        $severity = (string) ($snapshot['severity'] ?? 'info');
        $affectedYears = is_array($snapshot['affected_years'] ?? null) ? $snapshot['affected_years'] : [];
        $firstYear = !empty($affectedYears) ? (int) $affectedYears[0] : (int) date('Y');
        $totalHeaderErrors = (int) ($snapshot['total_header_errors'] ?? 0);
        $totalLockedRows = (int) ($snapshot['total_locked_rows'] ?? 0);
        $totalAllowedRows = (int) ($snapshot['total_allowed_rows'] ?? 0);

        $yearParts = [];
        $headerDetailLines = [];
        foreach ($snapshot['years'] ?? [] as $yr) {
            if (empty($yr['has_drift'])) {
                continue;
            }
            $details = [];
            if (!empty($yr['header_error_count'])) {
                $details[] = "{$yr['header_error_count']} tab header bergeser";
                foreach ($yr['header_errors'] ?? [] as $he) {
                    $tab = (string) ($he['tab'] ?? 'Tab');
                    $cnt = (int) ($he['mismatch_count'] ?? 0);
                    $headerDetailLines[] = "• {$yr['year']}: Tab {$tab} ({$cnt} kolom tidak cocok)";
                }
            }
            if (!empty($yr['locked_restore_count'])) {
                $details[] = "{$yr['locked_restore_count']} baris kolom terkunci diubah";
            }
            if (!empty($yr['allowed_changed_count'])) {
                $details[] = "{$yr['allowed_changed_count']} baris edit teks belum ditarik";
            }
            $yearParts[] = "{$yr['year']} (" . implode(', ', $details) . ')';
        }

        $yearsSummary = implode('; ', $yearParts);
        $headerErrorSummary = implode("\n", $headerDetailLines);

        if ($severity === 'critical') {
            $severityLabel = '🔴 DARURAT: STRUKTUR KOLOM SHEET BERGESER';
            $notifTitle = 'Struktur Kolom Google Sheet Bergeser';
        } elseif ($severity === 'warning') {
            $severityLabel = '⚠️ PERINGATAN: KOLOM TERKUNCI DIUBAH';
            $notifTitle = 'Perubahan Kolom Terkunci di Google Sheet';
        } else {
            $severityLabel = '📝 INFO: EDIT TEKS SHEET BELUM DITARIK';
            $notifTitle = 'Edit Teks Google Sheet Belum Ditarik';
        }

        $relativeLink = "/lapangan?open_sheet_pull=1&sheet_year={$firstYear}";
        $dashboardUrl = TicketNotificationService::getTailscaleAppUrl($relativeLink);
        $checkedAtText = Carbon::now('Asia/Jakarta')->format('d M Y H:i') . ' WIB';

        // Mark prior unread drift alerts as read so the admin notification bell never stacks duplicates
        $this->resolveUnreadDriftNotifications();

        try {
            TicketNotificationService::createDashboardNotification([
                'role_target' => 'admin',
                'type'        => 'sheet_drift_alert',
                'title'       => $notifTitle,
                'message'     => "Terdeteksi di Sheet: {$yearsSummary}. Klik untuk meninjau, menarik edit teks, atau memulihkan kolom terkunci.",
                'link'        => $relativeLink,
            ]);
        } catch (\Throwable $e) {
            Log::warning('SheetDriftMonitorService: failed creating DashboardNotification: ' . $e->getMessage());
        }

        try {
            $admins = TicketNotificationService::snapshotActiveAdmins();
            foreach ($admins as $admin) {
                $phone = trim((string) ($admin['whatsapp_number'] ?? ''));
                if ($phone === '') {
                    continue;
                }
                $adminName = trim((string) ($admin['name'] ?? 'Admin')) ?: 'Admin';
                $rendered = WhatsAppTemplateService::render('admin_sheet_drift_alert', [
                    'admin_name'           => $adminName,
                    'severity_label'       => $severityLabel,
                    'years_summary'        => $yearsSummary,
                    'header_error_summary' => $headerErrorSummary,
                    'locked_count'         => (string) $totalLockedRows,
                    'allowed_count'        => (string) $totalAllowedRows,
                    'header_error_count'   => (string) $totalHeaderErrors,
                    'dashboard_url'        => $dashboardUrl,
                    'checked_at'           => $checkedAtText,
                ]);
                if ($rendered !== null) {
                    TicketNotificationService::sendWhatsApp($phone, $rendered, true, 'admin_sheet_drift_alert');
                }
            }
        } catch (\Throwable $e) {
            Log::warning('SheetDriftMonitorService: failed sending WhatsApp drift alerts: ' . $e->getMessage());
        }

        Cache::put(self::CACHE_LAST_ALERT_KEY, [
            'fingerprint' => $fingerprint,
            'sent_at'     => now()->timestamp,
        ], now()->addDays(30));

        return true;
    }
}
