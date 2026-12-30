<?php

namespace App\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class SheetDriftMonitorService
{
    public const CACHE_SNAPSHOT_KEY = 'sheet_drift_monitor:snapshot_v1';
    public const CACHE_LAST_ALERT_KEY = 'sheet_drift_monitor:last_alert_v1';
    public const LOCK_KEY = 'sheet_drift_monitor:scan_lock';
    public const SNAPSHOT_TTL_SECONDS = 900; // 15 minutes
    public const ALERT_COOLDOWN_SECONDS = 86400; // 24 hours

    public static function forgetSnapshot(): void
    {
        try {
            Cache::forget(self::CACHE_SNAPSHOT_KEY);
        } catch (\Throwable $e) {
            Log::warning('SheetDriftMonitorService: failed forgetting snapshot cache: ' . $e->getMessage());
        }
    }

    /**
     * Scan all connected yearly Google Spreadsheets (cached for 15 minutes unless forced)
     * and optionally notify active Admins via DashboardNotification + WhatsApp with anti-spam deduplication.
     *
     * @return array<string, mixed>
     */
    public function getStatus(bool $forceRefresh = false, bool $notifyAdmins = true): array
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
                return $cached;
            }
        }

        $lock = Cache::lock(self::LOCK_KEY, 60);
        if (!$lock->get()) {
            $cached = Cache::get(self::CACHE_SNAPSHOT_KEY);
            if (is_array($cached)) {
                return $cached;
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

            $yearsReport = [];
            $affectedYears = [];
            $scanErrors = [];
            $totalHeaderErrors = 0;
            $totalLockedRows = 0;
            $totalAllowedRows = 0;
            $fingerprintParts = [];

            foreach ($connectedYears as $year => $cfg) {
                try {
                    $scan = $sheetService->pullSafeEditsFromSheet($year, true);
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
                if ($yearHasDrift) {
                    $affectedYears[] = $year;
                    $fingerprintParts[] = [
                        'year'    => $year,
                        'headers' => $headerSignatures,
                        'items'   => $itemSignatures,
                    ];
                }

                $totalHeaderErrors += $headerErrorCount;
                $totalLockedRows += $lockedCount;
                $totalAllowedRows += $allowedCount;

                $yearsReport[] = [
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
                ];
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
                'connected_years'     => array_values(array_keys($connectedYears)),
                'affected_years'      => $affectedYears,
                'total_header_errors' => $totalHeaderErrors,
                'total_locked_rows'   => $totalLockedRows,
                'total_allowed_rows'  => $totalAllowedRows,
                'years'               => $yearsReport,
                'scan_errors'         => $scanErrors,
            ];

            Cache::put(self::CACHE_SNAPSHOT_KEY, $snapshot, now()->addSeconds(self::SNAPSHOT_TTL_SECONDS));

            if (!$hasDrift && empty($scanErrors)) {
                Cache::forget(self::CACHE_LAST_ALERT_KEY);
            } elseif ($hasDrift && $notifyAdmins) {
                $snapshot['alert_dispatched'] = $this->notifyAdminsIfNeeded($snapshot);
            }

            return $snapshot;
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
