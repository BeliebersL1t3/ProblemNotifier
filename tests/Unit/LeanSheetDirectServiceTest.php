<?php

namespace Tests\Unit;

use App\Models\LeanIssue;
use App\Services\LeanSheetDirectService;
use Tests\TestCase;

class LeanSheetDirectServiceTest extends TestCase
{
    public function test_get_headers_has_21_columns_matching_option_4b_without_eta(): void
    {
        $headers = LeanSheetDirectService::getHeaders();
        $this->assertCount(21, $headers);
        $this->assertEquals('Diambil Oleh (Pekerja Awal)', $headers[10]); // K
        $this->assertEquals('Pekerja Selama Progress', $headers[12]);     // M
        $this->assertEquals('Diselesaikan Oleh', $headers[13]);           // N
        $this->assertEquals('Seluruh Kontributor (Evaluasi)', $headers[16]); // Q
        $this->assertEquals('Riwayat Pengalihan Dept', $headers[17]);     // R
        $this->assertEquals('Aktif di Dashboard', $headers[18]);          // S
        $this->assertEquals('Dihapus Oleh', $headers[19]);                // T
        $this->assertEquals('Waktu Dihapus', $headers[20]);               // U
        $this->assertNotContains('Perkiraan Selesai', $headers);
        $this->assertNotContains('Riwayat Komentar & Log', $headers);
    }

    public function test_format_issue_row_active_has_status_1_and_option_4b_contributors(): void
    {
        $service = app(LeanSheetDirectService::class);

        $issue = new LeanIssue([
            'location'           => 'Villa 10 TBR',
            'title'              => 'Pipa Bocor',
            'description'        => 'Pipa air bocor',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Ahmad',
            'reporter_dept'      => 'HK',
            'status'             => 'resolved',
            'claimed_by_name'    => 'Budi, Citra',
            'claimed_at'         => now(),
            'initial_workers'    => ['Andi', 'Budi'],
            'progress_workers'   => ['Andi', 'Budi', 'Citra'],
            'resolved_by_name'   => 'Budi, Citra, Doni',
            'resolved_at'        => now(),
            'resolution_note'    => 'Pipa diganti dan dites aman',
            'contributors'       => ['Andi', 'Budi', 'Citra', 'Doni'],
            'progress_logs'      => [
                [
                    'type'       => 'progress',
                    'actor'      => 'Budi',
                    'message'    => 'Sedang pembongkaran pipa',
                    'workers'    => ['Budi', 'Citra'],
                    'created_at' => now()->toIso8601String(),
                ],
            ],
            'transfer_history'   => [
                [
                    'from_department' => 'HK',
                    'to_department'   => 'Engineer',
                    'transferred_by'  => 'Siti',
                    'reason'          => 'Butuh teknisi perpipaan',
                    'transferred_at'  => now()->toIso8601String(),
                ],
            ],
        ]);
        $issue->id = 101;
        $issue->created_at = now();

        $row = $service->formatIssueRow($issue);
        $this->assertCount(21, $row);
        $this->assertEquals('Andi, Budi', $row[10]);                  // K: Initial workers
        $this->assertEquals('Andi, Budi, Citra', $row[12]);           // M: Progress workers
        $this->assertEquals('Budi, Citra, Doni', $row[13]);           // N: Resolved by
        $this->assertEquals('Pipa diganti dan dites aman', $row[15]); // P: Resolution note
        $this->assertEquals('Andi, Budi, Citra, Doni', $row[16]);     // Q: All Contributors
        $this->assertStringNotContainsString('Sedang pembongkaran pipa', implode("\n", $row));
        $this->assertStringContainsString('HK -> Engineer', $row[17]); // R: Transfers
        $this->assertEquals(1, $row[18]);  // S: Aktif di Dashboard = 1
        $this->assertEquals('', $row[19]); // T: Dihapus Oleh = ''
        $this->assertEquals('', $row[20]); // U: Waktu Dihapus = ''
    }

    public function test_format_issue_row_trashed_has_status_0(): void
    {
        $service = app(LeanSheetDirectService::class);

        $issue = new LeanIssue([
            'location'           => 'Villa 10 TBR',
            'title'              => 'Pipa Bocor',
            'description'        => 'Pipa air bocor',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Ahmad',
            'reporter_dept'      => 'HK',
            'status'             => 'open',
            'deleted_by_name'    => 'Supervisor Phillip',
        ]);
        $issue->id = 102;
        $issue->created_at = now();
        $issue->deleted_at = now();

        $row = $service->formatIssueRow($issue);
        $this->assertCount(21, $row);
        $this->assertEquals(0, $row[18]); // S: Aktif di Dashboard = 0
        $this->assertEquals('Supervisor Phillip', $row[19]); // T: Dihapus Oleh
        $this->assertNotEmpty($row[20]); // U: Waktu Dihapus
    }

    public function test_format_transfer_history_rows_preserves_snapshots_and_disambiguates_ping_pong_codes(): void
    {
        $service = app(LeanSheetDirectService::class);
        $claimedAt = now('Asia/Jakarta')->subHour();
        $firstTransferAt = now('Asia/Jakarta')->subMinutes(30);
        $secondTransferAt = now('Asia/Jakarta')->subMinutes(10);

        $issue = new LeanIssue([
            'location'           => 'TBR - Villa 05',
            'title'              => 'AC Bocor',
            'description'        => 'Air menetes di ruang tamu',
            'target_departments' => ['Engineer'], // Transferred Engineer -> HK -> Engineer (ping-pong)
            'reporter_name'      => 'Ahmad',
            'reporter_dept'      => 'GR',
            'status'             => 'in_progress',
            'active_workers'     => ['Dedi Eng'],
            'initial_workers'    => ['Dedi Eng'],
            'progress_workers'   => ['Dedi Eng'],
            'transfer_history'   => [
                [
                    'from_department'           => 'Engineer',
                    'to_department'             => 'HK',
                    'transferred_by'            => 'Budi Eng',
                    'reason'                    => 'Perlu bersihkan jamur ducting',
                    'transferred_at'            => $firstTransferAt->toIso8601String(),
                    'previous_status'           => 'pending',
                    'previous_workers'          => ['Andi Eng'],
                    'previous_initial_workers'  => ['Andi Eng'],
                    'previous_progress_workers' => ['Andi Eng', 'Budi Eng'],
                    'previous_claimed_at'       => $claimedAt->toIso8601String(),
                    'previous_pending_reason'   => 'Butuh deep cleaning dulu',
                ],
                [
                    'from_department'           => 'HK',
                    'to_department'             => 'Engineer',
                    'transferred_by'            => 'Sari HK',
                    'reason'                    => 'Cleaning selesai, pipa bocor perlu las',
                    'transferred_at'            => $secondTransferAt->toIso8601String(),
                    'previous_status'           => 'in_progress',
                    'previous_workers'          => ['Sari HK'],
                    'previous_initial_workers'  => ['Sari HK'],
                    'previous_progress_workers' => ['Sari HK'],
                ],
            ],
        ]);
        $issue->id = 305;
        $issue->created_at = now('Asia/Jakarta')->subHours(2);

        $activeRow = $service->formatIssueRow($issue);
        $histRows = $service->formatTransferHistoryRows($issue, (string) $activeRow[0]);

        $this->assertCount(2, $histRows);
        $this->assertCount(21, $histRows[0]);
        $this->assertCount(21, $histRows[1]);

        // Hop 1 (Engineer -> HK) matches current active code (ENG-...) so it gets disambiguated (H1)
        $this->assertStringStartsWith('ENG-', $activeRow[0]);
        $this->assertSame($activeRow[0] . ' (H1)', $histRows[0][0]);
        $this->assertSame('Engineer', $histRows[0][7]); // H
        $this->assertSame('Dialihkan (ke HK)', $histRows[0][8]); // I
        $this->assertSame('Butuh deep cleaning dulu', $histRows[0][9]); // J
        $this->assertSame('Andi Eng', $histRows[0][10]); // K
        $this->assertSame($claimedAt->format('Y-m-d H:i'), $histRows[0][11]); // L
        $this->assertSame('Andi Eng, Budi Eng', $histRows[0][12]); // M
        $this->assertSame('Budi Eng (Pengalihan)', $histRows[0][13]); // N
        $this->assertSame('Andi Eng, Budi Eng', $histRows[0][16]); // Q

        // Hop 2 (HK -> Engineer) retains clean HK code & Limpahan title from Hop 1
        $this->assertStringStartsWith('HK-', $histRows[1][0]);
        $this->assertStringStartsWith("[Limpahan dari {$histRows[0][0]}]", $histRows[1][5]);
        $this->assertSame('Dialihkan (ke Engineer)', $histRows[1][8]);
        $this->assertSame('Sari HK', $histRows[1][10]);
        $this->assertSame('Sari HK (Pengalihan)', $histRows[1][13]);
    }

    public function test_issue_code_uses_yymmdd_aligned_with_sheet_date_and_preserves_legacy_lookup(): void
    {
        $service = app(LeanSheetDirectService::class);

        $issue = new LeanIssue([
            'location'           => 'Kantor',
            'title'              => 'Tes konsistensi tanggal kode tiket',
            'description'        => 'Cek YYMMDD vs YYYY-MM-DD',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Admin',
            'reporter_dept'      => 'ADMIN',
            'status'             => 'open',
        ]);
        $issue->id = 395;
        $issue->created_at = \Carbon\Carbon::create(2026, 12, 2, 2, 57, 0, 'UTC'); // 2026-12-02 09:57 WIB

        $canonicalCode = \App\Http\Controllers\LeanController::formatIssueCode($issue);
        $legacyCode = \App\Http\Controllers\LeanController::formatLegacyIssueCodeWithDept($issue, null);
        $row = $service->formatIssueRow($issue);

        $this->assertSame('ENG-261202-395', $canonicalCode);
        $this->assertSame('ENG-021226-395', $legacyCode);
        $this->assertSame('ENG-261202-395', $row[0]);
        $this->assertSame('2026-12-02 09:57', $row[1]);
        $this->assertEquals(1, preg_match('/^(?:[A-Z0-9]{2,6}-\d{6}|LEAN)-(\d+)$/i', $legacyCode));
        $this->assertEquals(1, preg_match('/^(?:[A-Z0-9]{2,6}-\d{6}|LEAN)-(\d+)$/i', $canonicalCode));
    }

    public function test_pending_and_rejected_transfers_do_not_emit_duplicate_rows_and_build_rich_text_colors(): void
    {
        $service = app(LeanSheetDirectService::class);

        $issue = new LeanIssue([
            'location'           => 'TBR - Villa 02',
            'title'              => 'Pintu balkon macet',
            'description'        => 'Engsel berkarat',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Tamu',
            'reporter_dept'      => 'GR',
            'status'             => 'in_progress',
            'pending_transfer'   => [
                'transfer_id'     => 'tr_123',
                'from_department' => 'Engineer',
                'to_department'   => 'HK',
                'reason'          => 'Cek kebersihan rel',
                'requested_by'    => 'Budi Eng',
            ],
            'transfer_history'   => [
                [
                    'status'           => 'rejected',
                    'from_department'  => 'Engineer',
                    'to_department'    => 'IT',
                    'transferred_by'   => 'Budi Eng',
                    'reason'           => 'Cek smart lock',
                    'transferred_at'   => '2026-12-07T09:00:00+07:00',
                    'decided_by'       => 'Joko IT',
                    'rejection_reason' => 'Masalah mekanik engsel, bukan modul IT',
                ],
                [
                    'status'          => 'pending_acc',
                    'from_department' => 'Engineer',
                    'to_department'   => 'HK',
                    'transferred_by'  => 'Budi Eng',
                    'reason'          => 'Cek kebersihan rel',
                    'transferred_at'  => '2026-12-07T10:00:00+07:00',
                ],
            ],
        ]);
        $issue->id = 401;
        $issue->created_at = \Carbon\Carbon::create(2026, 12, 7, 2, 0, 0, 'UTC');

        $row = $service->formatIssueRow($issue);
        $histRows = $service->formatTransferHistoryRows($issue, (string) $row[0]);

        // Only 1 active row in sheet while waiting for ACC / after rejection (no extra historical transfer row)
        $this->assertCount(0, $histRows);
        $this->assertSame('Menunggu ACC Pengalihan (ke HK)', $row[8]);
        $this->assertSame(1, $row[18]); // Aktif di Dashboard stays 1
        $this->assertStringStartsWith('[DITOLAK]', $row[17]);
        $this->assertStringContainsString('Ditolak IT (Joko IT): Masalah mekanik engsel, bukan modul IT', $row[17]);
        $this->assertStringContainsString('[MENUNGGU ACC]', $row[17]);

        // Rich text runs start with red bold [DITOLAK] and second line amber bold [MENUNGGU ACC]
        $runs = LeanSheetDirectService::buildTransferHistoryTextFormatRuns((string) $row[17]);
        $this->assertCount(4, $runs);
        $this->assertSame(0, $runs[0]['startIndex']);
        $this->assertTrue($runs[0]['format']['bold']);
        $this->assertSame(0.863, $runs[0]['format']['foregroundColor']['red']);
        $this->assertSame(9, $runs[1]['startIndex']);
        $this->assertFalse($runs[1]['format']['bold']);
        $this->assertTrue($runs[2]['format']['bold']);
        $this->assertSame(0.851, $runs[2]['format']['foregroundColor']['red']);
    }
}
