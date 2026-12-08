<?php

namespace App\Services;

use App\Models\LeanIssue;
use Carbon\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GoogleSheetsSyncService
{
    /**
     * Determine whether Google Sheets synchronization is enabled.
     */
    protected function isSyncEnabled(): bool
    {
        return (bool) config('telunas.google_sheets.sync_enabled', true);
    }

    /**
     * Get webhook URL for Issues Log sheet.
     */
    protected function getIssuesWebhookUrl(): ?string
    {
        $url = config('telunas.google_sheets.issues_webhook_url');
        return !empty($url) ? trim($url) : null;
    }

    /**
     * Build configured HTTP client with SSL verification enabled by default (opt-out via services.google.verify_ssl).
     */
    protected function httpClient(int $timeout = 15)
    {
        $client = Http::asJson()
            ->withOptions(['allow_redirects' => true])
            ->timeout($timeout);

        if (!config('services.google.verify_ssl', true)) {
            $client = $client->withoutVerifying();
        }

        return $client;
    }

    /**
     * Get webhook URL for Locations sheet.
     */
    protected function getLocationsWebhookUrl(): ?string
    {
        $url = config('telunas.google_sheets.locations_webhook_url');
        return !empty($url) ? trim($url) : null;
    }

    /**
     * Format issue code consistently.
     */
    public static function formatIssueCode(LeanIssue $issue): string
    {
        return \App\Http\Controllers\LeanController::formatIssueCode($issue);
    }

    /**
     * Format an issue into 25-column Google Spreadsheet payload.
     */
    public function formatIssuePayload(LeanIssue $issue, bool $isDeleted = false, ?string $deletedByName = null): array
    {
        $code = self::formatIssueCode($issue);
        $isActive = ($isDeleted || $issue->trashed()) ? 0 : 1;
        $deletedBy = ($isActive === 0) ? ($deletedByName ?: ($issue->deleted_by_name ?: 'Supervisor')) : '';
        $deletedAt = ($isActive === 0) ? ($issue->deleted_at ? $issue->deleted_at->format('Y-m-d H:i') : now()->format('Y-m-d H:i')) : '';

        // Format target departments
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
            'open' => 'Open',
            'in_progress' => 'In Progress',
            'pending' => 'Pending',
            'resolved' => 'Resolved',
        ];
        $statusStr = $statusLabels[$issue->status] ?? ucfirst($issue->status ?: 'Open');

        // Month Tab (12 monthly tabs per year)
        $monthNames = [
            1 => 'Januari', 2 => 'Februari', 3 => 'Maret', 4 => 'April',
            5 => 'Mei', 6 => 'Juni', 7 => 'Juli', 8 => 'Agustus',
            9 => 'September', 10 => 'Oktober', 11 => 'November', 12 => 'Desember'
        ];
        $createdDate = $issue->created_at ?? now();
        $monthTab = $monthNames[(int)$createdDate->format('n')] ?? $createdDate->format('F');
        $year = $createdDate->format('Y');

        $pendingReason = '';
        if ($issue->status === 'pending') {
            $pendingReason = preg_replace('/^Pending:\s*/i', '', $issue->resolution_note ?? '');
        }

        // Row & Status Colors for Google Spreadsheet Conditional Formatting
        $statusColors = [
            'open'        => '#f43f5e', // Rose/Red
            'in_progress' => '#fb923c', // Orange
            'pending'     => '#facc15', // Amber/Yellow
            'resolved'    => '#10b981', // Emerald/Green
        ];
        $statusColor = $statusColors[strtolower($issue->status)] ?? '#94a3b8';

        // Extract Google Maps URL if present in location
        $mapsUrl = '';
        if (preg_match('/https:\/\/maps\.google\.com\S+/', $issue->location ?? '', $match)) {
            $mapsUrl = $match[0];
        }

        $reportedWib = $issue->created_at
            ? Carbon::parse($issue->created_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i')
            : '';
        $claimedWib = $issue->claimed_at
            ? Carbon::parse($issue->claimed_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i')
            : '';
        $resolvedWib = $issue->resolved_at
            ? Carbon::parse($issue->resolved_at)->setTimezone('Asia/Jakarta')->format('Y-m-d H:i')
            : '';

        $rawTitle = $issue->title ?: '-';
        $formattedTitle = $rawTitle;
        $history = $issue->transfer_history;
        if (!empty($history) && is_array($history)) {
            $lastTransfer = end($history);
            if (!empty($lastTransfer['from_department'])) {
                $oldDeptCode = \App\Http\Controllers\LeanController::formatIssueCodeWithDept($issue, $lastTransfer['from_department']);
                $cleanTitle = preg_replace('/^\[Limpahan dari [^\]]+\]\s*/i', '', $rawTitle);
                $formattedTitle = "[Limpahan dari {$oldDeptCode}] {$cleanTitle}";
            }
        }

        $initialWorkersList = !empty($issue->initial_workers)
            ? $issue->initial_workers
            : LeanIssue::normalizeWorkerList($issue->claimed_by_name);
        $progressWorkersList = !empty($issue->progress_workers)
            ? $issue->progress_workers
            : (!empty($issue->active_workers) ? $issue->active_workers : $initialWorkersList);
        $activeWorkersList = !empty($issue->active_workers) ? $issue->active_workers : [];
        $contributorsList = !empty($issue->contributors)
            ? $issue->contributors
            : LeanIssue::mergeUniqueNames(
                $initialWorkersList,
                array_merge($progressWorkersList, LeanIssue::normalizeWorkerList($issue->resolved_by_name))
            );

        $initialWorkersStr = implode(', ', $initialWorkersList);
        $progressWorkersStr = implode(', ', $progressWorkersList);
        $activeWorkersStr = implode(', ', $activeWorkersList);
        $contributorsStr = implode(', ', $contributorsList);

        return [
            // Standard English Keys (Matches Apps Script Code.gs)
            'issue_code'           => $code,
            'month_tab'            => $monthTab,
            'tab_name'             => $monthTab,
            'year'                 => $year,
            'reported_at'          => $reportedWib,
            'reporter_name'        => $issue->reporter_name ?: '-',
            'reporter_dept'        => $issue->reporter_dept ?: '-',
            'location'             => $issue->location ?: '-',
            'title'                => $formattedTitle,
            'description'          => $issue->description ?: '-',
            'target_departments'   => $targetDeptsStr,
            'status'               => $statusStr,
            'status_color'         => $statusColor,
            'maps_url'             => $mapsUrl,
            'pending_reason'       => $pendingReason,
            'is_active'            => $isActive,
            'deleted_by'           => $deletedBy,
            'deleted_at'           => $deletedAt,
            'image_url'            => '', // Foto ditiadakan di spreadsheet sesuai permintaan
            'claimed_by'              => $issue->claimed_by_name ?: '',
            'claimed_at'              => $claimedWib,
            'initial_workers'         => $initialWorkersStr,
            'progress_workers'        => $progressWorkersStr,
            'active_workers'          => $activeWorkersStr,
            'contributors'            => $contributorsStr,
            'resolved_by'             => $issue->resolved_by_name ?: '',
            'resolved_at'             => $resolvedWib,
            'resolution_note'         => $issue->resolution_note ?: '',
            'proof_image_url'         => '', // Foto ditiadakan di spreadsheet sesuai permintaan
            'ai_category'          => '',
            'ai_sub_category'      => '',
            'ai_urgency'           => '',
            'ai_sparepart_needed'  => '',
            'ai_root_cause'        => '',
            'ai_mitigation'        => '',

            // Indonesian Aliases for Backwards Compatibility
            'kode_tiket'           => $code,
            'bulan_tab'            => $monthTab,
            'tahun'                => $year,
            'waktu_lapor'          => $reportedWib,
            'pelapor'              => $issue->reporter_name ?: '-',
            'dept_pelapor'         => $issue->reporter_dept ?: '-',
            'lokasi'               => $issue->location ?: '-',
            'judul_masalah'        => $formattedTitle,
            'deskripsi_awal'       => $issue->description ?: '-',
            'departemen_dituju'    => $targetDeptsStr,
            'status_tiket'         => $statusStr,
            'warna_status'         => $statusColor,
            'link_peta'            => $mapsUrl,
            'alasan_pending'       => $pendingReason,
            'aktif_di_dashboard'   => $isActive,
            'dihapus_oleh'         => $deletedBy,
            'waktu_dihapus'        => $deletedAt,
            'foto_masalah_url'     => '',
            'diambil_oleh'         => $issue->claimed_by_name ?: '',
            'waktu_ambil'          => $claimedWib,
            'pekerja_awal'         => $initialWorkersStr,
            'pekerja_progress'     => $progressWorkersStr,
            'pekerja_aktif'        => $activeWorkersStr,
            'seluruh_kontributor'  => $contributorsStr,
            'diselesaikan_oleh'    => $issue->resolved_by_name ?: '',
            'waktu_selesai'        => $resolvedWib,
            'catatan_penyelesaian' => $issue->resolution_note ?: '',
            'foto_selesai_url'     => '',
            'ai_kategori'          => '',
            'ai_sub_kategori'      => '',
            'ai_urgensi'           => '',
            'ai_butuh_sparepart'   => '',
            'ai_akar_masalah'      => '',
            'ai_mitigasi'          => '',
        ];
    }

    /**
     * Send a single issue to Google Spreadsheet Webhook.
     */
    public function syncIssue(LeanIssue $issue, bool $isDeleted = false, ?string $deletedByName = null): bool
    {
        if (!$this->isSyncEnabled()) {
            Log::info('Google Sheets sync disabled via GOOGLE_SHEETS_SYNC_ENABLED=false.');
            return false;
        }

        $webhookUrl = $this->getIssuesWebhookUrl();
        if (!$webhookUrl) {
            Log::info('Google Sheets sync skipped: GOOGLE_SHEET_ISSUES_WEBHOOK_URL not configured.');
            return false;
        }

        $payload = $this->formatIssuePayload($issue, $isDeleted, $deletedByName);

        try {
            $response = $this->httpClient(15)
                ->post($webhookUrl, [
                    'action' => 'upsert_issue',
                    'issues' => [$payload],
                    'items'  => [$payload],
                    'data'   => $payload,
                ]);

            if ($response->successful()) {
                Log::info('Google Sheets sync success for issue: ' . ($payload['issue_code'] ?? $payload['kode_tiket']));
                // Also trigger location summary sync
                $this->syncLocationsSummary();
                return true;
            } else {
                Log::warning('Google Sheets sync responded with error: ' . $response->status() . ' ' . $response->body());
                return false;
            }
        } catch (\Throwable $e) {
            Log::error('Google Sheets sync exception: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Aggregate and sync resort locations summary to Google Sheet 2.
     */
    public function syncLocationsSummary(): bool
    {
        if (!$this->isSyncEnabled()) {
            return false;
        }

        $webhookUrl = $this->getLocationsWebhookUrl();
        if (!$webhookUrl) {
            return false;
        }

        // Fetch all active issues grouped by location
        $issues = LeanIssue::whereNull('deleted_at')->get();

        $locMap = [];
        $urgencyRank = ['Darurat' => 4, 'Tinggi' => 3, 'Sedang' => 2, 'Rendah' => 1];

        foreach ($issues as $issue) {
            $loc = trim($issue->location ?: 'Lainnya');
            if (!isset($locMap[$loc])) {
                $isTbr = stripos($loc, 'tbr') !== false || stripos($loc, 'beach resort') !== false;
                $isOffice = stripos($loc, 'kantor') !== false || stripos($loc, 'office') !== false;
                $resort = $isOffice ? 'OFFICE' : ($isTbr ? 'TBR' : 'TPI');
                $zona = 'Umum';

                $locMap[$loc] = [
                    'nama_lokasi'             => $loc,
                    'resort'                  => $resort,
                    'zona_spasial'            => $zona,
                    'total_insiden'           => 0,
                    'insiden_aktif'           => 0,
                    'insiden_selesai'         => 0,
                    'darurat'                 => 0,
                    'tinggi'                  => 0,
                    'sedang'                  => 0,
                    'rendah'                  => 0,
                    'urgensi_tertinggi'       => 'Rendah',
                    'departemen_set'          => [],
                    'laporan_terakhir_judul'  => $issue->title ?: '',
                    'laporan_terakhir_waktu'  => $issue->created_at ? $issue->created_at->format('Y-m-d') : '',
                ];
            }

            $locMap[$loc]['total_insiden'] += 1;
            if ($issue->status === 'resolved') {
                $locMap[$loc]['insiden_selesai'] += 1;
            } else {
                $locMap[$loc]['insiden_aktif'] += 1;
            }

            $urg = $issue->ai_urgency ?: 'Sedang';
            if (isset($locMap[$loc][strtolower($urg)])) {
                $locMap[$loc][strtolower($urg)] += 1;
            } else {
                $locMap[$loc]['sedang'] += 1;
            }

            if (($urgencyRank[$urg] ?? 0) > ($urgencyRank[$locMap[$loc]['urgensi_tertinggi']] ?? 0)) {
                $locMap[$loc]['urgensi_tertinggi'] = $urg;
            }

            if (is_array($issue->target_departments)) {
                foreach ($issue->target_departments as $d) {
                    if ($d && !in_array($d, $locMap[$loc]['departemen_set'])) {
                        $locMap[$loc]['departemen_set'][] = $d;
                    }
                }
            }
        }

        $locationsPayload = [];
        foreach ($locMap as $item) {
            $rincian = sprintf(
                '%d Darurat, %d Tinggi, %d Sedang, %d Rendah',
                $item['darurat'],
                $item['tinggi'],
                $item['sedang'],
                $item['rendah']
            );

            // Determine status risiko
            if ($item['darurat'] > 0 || $item['tinggi'] > 1) {
                $statusRisiko = '🔴 Kritis';
            } elseif ($item['tinggi'] > 0 || $item['sedang'] > 2) {
                $statusRisiko = '🟡 Waspada';
            } else {
                $statusRisiko = '🟢 Normal';
            }

            $locationsPayload[] = [
                // English Keys (Matches Apps Script Code.gs)
                'location_name'            => $item['nama_lokasi'],
                'resort'                   => $item['resort'],
                'spatial_zone'             => $item['zona_spasial'],
                'total_issues'             => $item['total_insiden'],
                'active_issues'            => $item['insiden_aktif'],
                'resolved_issues'          => $item['insiden_selesai'],
                'highest_urgency'          => $item['urgensi_tertinggi'],
                'case_breakdown'           => $rincian,
                'related_departments'      => implode(', ', $item['departemen_set']),
                'latest_report_at'         => $item['laporan_terakhir_judul'] ? ($item['laporan_terakhir_judul'] . ' (' . $item['laporan_terakhir_waktu'] . ')') : '-',
                'risk_status'              => $statusRisiko,

                // Indonesian Aliases
                'nama_lokasi'              => $item['nama_lokasi'],
                'zona_spasial'             => $item['zona_spasial'],
                'total_insiden'            => $item['total_insiden'],
                'insiden_aktif'            => $item['insiden_aktif'],
                'insiden_selesai'          => $item['insiden_selesai'],
                'tingkat_urgensi_tertinggi'=> $item['urgensi_tertinggi'],
                'rincian_kasus'            => $rincian,
                'departemen_terkait'       => implode(', ', $item['departemen_set']),
                'laporan_terakhir'         => $item['laporan_terakhir_judul'] ? ($item['laporan_terakhir_judul'] . ' (' . $item['laporan_terakhir_waktu'] . ')') : '-',
                'status_risiko'            => $statusRisiko,
            ];
        }

        try {
            $response = $this->httpClient(20)
                ->post($webhookUrl, [
                    'action'    => 'sync_locations',
                    'locations' => $locationsPayload,
                ]);

            return $response->successful();
        } catch (\Throwable $e) {
            Log::error('Google Sheets locations sync exception: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Sync verified active staff directory to "Data Karyawan" tab on Google Sheet.
     */
    public function syncStaffDirectory(): array
    {
        if (!$this->isSyncEnabled()) {
            return [
                'success' => false,
                'skipped' => true,
                'count'   => 0,
                'message' => 'Google Sheets sync is disabled (GOOGLE_SHEETS_SYNC_ENABLED=false).',
            ];
        }

        $webhookUrl = $this->getIssuesWebhookUrl();
        if (!$webhookUrl) {
            return ['success' => false, 'message' => 'Issues webhook URL is not configured.'];
        }

        $users = \App\Models\User::activeApproved()
            ->whereNotNull('whatsapp_number')
            ->select('id', 'name', 'staff_name', 'department', 'subdivision', 'role', 'whatsapp_number', 'is_hod')
            ->get()
            ->map(function ($u) {
                return [
                    'id'              => $u->id,
                    'name'            => $u->staff_name ?: $u->name,
                    'whatsapp_number' => $u->whatsapp_number,
                    'department'      => $u->department ?: 'Umum',
                    'subdivision'     => $u->subdivision ?: '-',
                    'role'            => $u->role ?: 'staff',
                    'is_hod'          => $u->is_hod ? 'Ya' : 'Tidak',
                ];
            })
            ->toArray();

        try {
            $response = $this->httpClient(20)
                ->post($webhookUrl, [
                    'action' => 'sync_staff_directory',
                    'sheet'  => 'Data Karyawan',
                    'staff'  => $users,
                    'items'  => $users,
                ]);

            return [
                'success' => $response->successful(),
                'count'   => count($users),
                'message' => $response->successful() ? "Berhasil sinkron " . count($users) . " staf ke tab Data Karyawan." : "Gagal sinkron staf.",
            ];
        } catch (\Throwable $e) {
            Log::error('Staff directory sync exception: ' . $e->getMessage());
            return ['success' => false, 'message' => $e->getMessage()];
        }
    }

    /**
     * Bulk sync all issues (including soft deleted) to Google Sheets.
     */
    public function syncAll(): array
    {
        if (!$this->isSyncEnabled()) {
            return [
                'success'          => false,
                'skipped'          => true,
                'total_issues'     => 0,
                'issues_synced'    => false,
                'staff_synced'     => false,
                'locations_synced' => false,
                'message'          => 'Google Sheets sync is disabled (GOOGLE_SHEETS_SYNC_ENABLED=false).',
            ];
        }

        $issuesWebhookUrl = $this->getIssuesWebhookUrl();

        if (!$issuesWebhookUrl) {
            return [
                'success' => false,
                'message' => __('telunas.sheets_webhook_missing'),
            ];
        }

        $allIssues = LeanIssue::withTrashed()->orderBy('id', 'asc')->get();
        $items = [];

        foreach ($allIssues as $issue) {
            $items[] = $this->formatIssuePayload($issue, $issue->trashed());
        }

        $issuesSuccess = false;
        try {
            $response = $this->httpClient(30)
                ->post($issuesWebhookUrl, [
                    'action' => 'batch_upsert_issues',
                    'issues' => $items,
                    'items'  => $items,
                ]);
            $issuesSuccess = $response->successful();
        } catch (\Throwable $e) {
            Log::error('Bulk Google Sheets sync exception: ' . $e->getMessage());
        }

        // Sync Data Karyawan tab in the same Google Spreadsheet
        $staffResult = $this->syncStaffDirectory();

        // Gracefully attempt locations sync if configured
        $locationsSuccess = $this->syncLocationsSummary();

        return [
            'success' => $issuesSuccess,
            'total_issues' => count($items),
            'issues_synced' => $issuesSuccess,
            'staff_synced' => $staffResult['success'] ?? false,
            'locations_synced' => $locationsSuccess,
            'message' => $issuesSuccess
                ? __('telunas.sheets_sync_all_success', ['count' => count($items)])
                : __('telunas.sheets_sync_all_failed'),
        ];
    }
}
