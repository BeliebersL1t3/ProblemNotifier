<?php

namespace Tests\Feature;

use App\Models\LeanIssue;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\LeanSheetDirectService;
use Google\Service\Sheets;
use Google\Service\Sheets\BatchGetValuesResponse;
use Google\Service\Sheets\BatchUpdateValuesRequest;
use Google\Service\Sheets\BatchUpdateValuesResponse;
use Google\Service\Sheets\Resource\SpreadsheetsValues;
use Google\Service\Sheets\ValueRange;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Tests\TestCase;

class PullIssueSheetEditsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Config::set('cache.default', 'array');
        Config::set('session.driver', 'array');
        Config::set('telunas.google_sheets.sync_enabled', true);
    }

    private function buildBaselineRow(LeanIssue $issue): array
    {
        $helper = new LeanSheetDirectService();
        return array_map(
            static fn ($v) => (string) ($v ?? ''),
            $helper->formatIssueRow($issue)
        );
    }

    private function bindFakeSheetService(array $rows, array &$capturedBatchUpdates = [], ?array $headerRow = null): void
    {
        $allRows = array_merge([$headerRow ?? LeanSheetDirectService::getHeaders()], $rows);
        $vr = new ValueRange();
        $vr->setRange("'Desember'!A1:U");
        $vr->setValues($allRows);

        $batchResp = new BatchGetValuesResponse();
        $batchResp->setValueRanges([$vr]);

        $valuesMock = $this->createMock(SpreadsheetsValues::class);
        $valuesMock->method('batchGet')->willReturn($batchResp);
        $valuesMock->method('batchUpdate')->willReturnCallback(
            function (string $spreadsheetId, BatchUpdateValuesRequest $postBody) use (&$capturedBatchUpdates) {
                $capturedBatchUpdates[] = [
                    'spreadsheet_id'     => $spreadsheetId,
                    'value_input_option' => $postBody->getValueInputOption(),
                    'data'               => $postBody->getData(),
                ];
                return new BatchUpdateValuesResponse();
            }
        );

        $sheetsStub = $this->createMock(Sheets::class);
        $sheetsStub->spreadsheets_values = $valuesMock;

        $service = $this->getMockBuilder(LeanSheetDirectService::class)
            ->onlyMethods(['getSpreadsheetIdForYear', 'getMonthGids'])
            ->getMock();
        $service->method('getSpreadsheetIdForYear')->willReturn('fake-sheet-id-2026');
        $service->method('getMonthGids')->willReturn(['Desember' => 101]);

        $refProp = new \ReflectionProperty(LeanSheetDirectService::class, 'sheets');
        $refProp->setAccessible(true);
        $refProp->setValue($service, $sheetsStub);

        $this->app->instance(LeanSheetDirectService::class, $service);
    }

    public function test_non_admin_cannot_pull_edits_from_sheet(): void
    {
        $staff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $this->actingAs($staff)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'    => 2026,
                'dry_run' => true,
            ])
            ->assertStatus(403);
    }

    public function test_dry_run_preview_detects_allowed_edits_and_locked_column_tampering_without_mutating(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'title'              => 'AC Villa 1 mati',
            'description'        => 'Tidak dingin',
            'location'           => 'Villa 1',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Budi',
            'reporter_dept'      => 'Front Office',
            'status'             => 'pending',
            'pending_reason'     => 'Menunggu part',
            'resolution_note'    => 'Pending: Menunggu part',
        ]);

        // Start from canonical 21-column row, then modify all 5 allowed cols + tamper 3 locked cols
        $activeRow = $this->buildBaselineRow($issue);
        $activeRow[4] = 'Villa 01 - Kamar Utama';
        $activeRow[5] = '[Limpahan dari GR-261201-1] AC Villa 01 mati total';
        $activeRow[6] = 'Tidak dingin sejak pagi';
        $activeRow[7] = 'Kitchen'; // Locked — MUST be flagged for restore
        $activeRow[8] = 'Resolved'; // Locked — MUST be flagged for restore
        $activeRow[9] = 'Menunggu kompresor';
        $activeRow[15] = 'Catatan sudah dirapikan';
        $activeRow[18] = '0'; // Locked — Aktif di Dashboard tampered 1 -> 0

        // Historical transfer row (MUST BE SKIPPED)
        $historyRow = $this->buildBaselineRow($issue);
        $historyRow[4] = 'Should Ignore';
        $historyRow[5] = 'Should Ignore';
        $historyRow[8] = 'Dialihkan (ke Engineer)';
        $historyRow[18] = '0';

        $capturedBatchUpdates = [];
        $this->bindFakeSheetService([$activeRow, $historyRow], $capturedBatchUpdates);

        $res = $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'    => 2026,
                'dry_run' => true,
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('dry_run', true)
            ->assertJsonPath('changed_count', 1)
            ->assertJsonPath('allowed_changed_count', 1)
            ->assertJsonPath('locked_restore_count', 1)
            ->assertJsonPath('matched_issues', 1);

        $item = $res->json('items.0');
        $this->assertSame($issue->id, $item['issue_id']);
        $this->assertSame('AC Villa 01 mati total', $item['changes']['Judul']['to']);
        $this->assertSame('Tidak dingin sejak pagi', $item['changes']['Deskripsi']['to']);
        $this->assertSame('Villa 01 - Kamar Utama', $item['changes']['Lokasi']['to']);
        $this->assertSame('Menunggu kompresor', $item['changes']['Alasan Pending']['to']);
        $this->assertSame('Catatan sudah dirapikan', $item['changes']['Catatan Penyelesaian']['to']);
        $this->assertArrayNotHasKey('Status', $item['changes']);
        $this->assertArrayNotHasKey('Departemen Dituju', $item['changes']);

        // Locked columns flagged for restore back to canonical Dashboard values
        $this->assertSame('Kitchen', $item['locked_changes']['Departemen Dituju']['sheet']);
        $this->assertSame('Engineer', $item['locked_changes']['Departemen Dituju']['restore_to']);
        $this->assertSame('Resolved', $item['locked_changes']['Status']['sheet']);
        $this->assertSame('Pending', $item['locked_changes']['Status']['restore_to']);
        $this->assertSame('0', $item['locked_changes']['Aktif di Dashboard']['sheet']);
        $this->assertSame('1', $item['locked_changes']['Aktif di Dashboard']['restore_to']);

        // DB, Audit Log, and Sheet write API must remain untouched in dry-run
        $fresh = $issue->fresh();
        $this->assertSame('AC Villa 1 mati', $fresh->title);
        $this->assertSame('pending', $fresh->status);
        $this->assertSame(['Engineer'], $fresh->target_departments);
        $this->assertSame(0, UserAuditLog::where('action', 'ISSUE_UPDATED')->count());
        $this->assertCount(0, $capturedBatchUpdates);
    }

    public function test_apply_updates_allowed_columns_and_restores_locked_columns_in_sheet(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'staff_name'      => 'Phillip Admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'title'              => 'Lampu taman redup',
            'description'        => 'Lampu jalur pantai',
            'location'           => 'Taman',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Sari',
            'reporter_dept'      => 'Housekeeping',
            'status'             => 'in_progress',
        ]);

        $row = $this->buildBaselineRow($issue);
        $row[4] = 'Taman Depan Dermaga';
        $row[5] = 'Lampu taman padam';
        $row[6] = 'Lampu jalur pantai sisi timur padam';
        $row[7] = 'IT'; // Locked — MUST be restored to Engineer
        $row[8] = 'Resolved'; // Locked — MUST be restored to In Progress
        $row[15] = 'Sudah ganti bohlam baru';
        $row[19] = 'Hacker'; // Locked — Dihapus Oleh MUST be restored to ''

        $capturedBatchUpdates = [];
        $this->bindFakeSheetService([$row], $capturedBatchUpdates);

        $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'      => 2026,
                'dry_run'   => false,
                'issue_ids' => [$issue->id],
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('dry_run', false)
            ->assertJsonPath('updated_count', 1)
            ->assertJsonPath('restored_sheet_rows_count', 1);

        $fresh = $issue->fresh();
        $this->assertSame('Lampu taman padam', $fresh->title);
        $this->assertSame('Lampu jalur pantai sisi timur padam', $fresh->description);
        $this->assertSame('Taman Depan Dermaga', $fresh->location);
        $this->assertSame('Sudah ganti bohlam baru', $fresh->resolution_note);
        // Locked fields unchanged in DB
        $this->assertSame('in_progress', $fresh->status);
        $this->assertSame(['Engineer'], $fresh->target_departments);
        $this->assertFalse((bool) $fresh->needs_sheets_sync);

        // Sheet batchUpdate MUST have restored row A2:U2 in RAW mode with new allowed text + original locked values
        $this->assertCount(1, $capturedBatchUpdates);
        $batch = $capturedBatchUpdates[0];
        $this->assertSame('RAW', $batch['value_input_option']);
        $this->assertCount(1, $batch['data']);
        $vr = $batch['data'][0];
        $this->assertSame("'Desember'!A2:U2", $vr->getRange());
        $writtenRow = $vr->getValues()[0];
        $this->assertSame('Taman Depan Dermaga', $writtenRow[4]);
        $this->assertSame('Lampu taman padam', $writtenRow[5]);
        $this->assertSame('Lampu jalur pantai sisi timur padam', $writtenRow[6]);
        $this->assertSame('Engineer', $writtenRow[7]);
        $this->assertSame('In Progress', $writtenRow[8]);
        $this->assertSame('Sudah ganti bohlam baru', $writtenRow[15]);
        $this->assertSame(1, $writtenRow[18]);
        $this->assertSame('', $writtenRow[19]);

        // Audit log records both allowed changes and restored locked columns
        $audit = UserAuditLog::where('action', 'ISSUE_UPDATED')->first();
        $this->assertNotNull($audit);
        $this->assertSame('Phillip Admin', $audit->admin_name);
        $this->assertStringContainsString('Google Sheet', $audit->changes['source'] ?? '');
        $this->assertSame('Lampu taman padam', $audit->changes['changes']['Judul']['to'] ?? null);
        $this->assertSame('Resolved', $audit->changes['restored_locked_columns']['Status']['sheet'] ?? null);
        $this->assertSame('In Progress', $audit->changes['restored_locked_columns']['Status']['restore_to'] ?? null);
        $this->assertSame('IT', $audit->changes['restored_locked_columns']['Departemen Dituju']['sheet'] ?? null);
        $this->assertSame('Hacker', $audit->changes['restored_locked_columns']['Dihapus Oleh']['sheet'] ?? null);
    }

    public function test_apply_restore_only_row_reverts_sheet_without_mutating_db_or_adding_edit_timeline(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'staff_name'      => 'Phillip Admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'title'              => 'Keran wastafel bocor',
            'description'        => 'Menetes terus',
            'location'           => 'Toilet Lobby',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Rina',
            'reporter_dept'      => 'Front Office',
            'status'             => 'open',
        ]);

        // Tamper ONLY locked columns; allowed 5 text columns match DB exactly
        $row = $this->buildBaselineRow($issue);
        $row[2] = 'Palsu';
        $row[8] = 'Resolved';

        $capturedDryRun = [];
        $this->bindFakeSheetService([$row], $capturedDryRun);

        $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'    => 2026,
                'dry_run' => true,
            ])
            ->assertOk()
            ->assertJsonPath('changed_count', 1)
            ->assertJsonPath('allowed_changed_count', 0)
            ->assertJsonPath('locked_restore_count', 1);

        $this->assertCount(0, $capturedDryRun);

        $capturedApply = [];
        $this->bindFakeSheetService([$row], $capturedApply);

        $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'      => 2026,
                'dry_run'   => false,
                'issue_ids' => [$issue->id],
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('updated_count', 0)
            ->assertJsonPath('restored_sheet_rows_count', 1);

        // No spurious 'edited' timeline entry on DB issue
        $fresh = $issue->fresh();
        $editedLogs = array_filter(
            is_array($fresh->progress_logs) ? $fresh->progress_logs : [],
            static fn ($entry) => ($entry['action'] ?? '') === 'edited'
        );
        $this->assertCount(0, $editedLogs);

        // Sheet row restored back to canonical values
        $this->assertCount(1, $capturedApply);
        $writtenRow = $capturedApply[0]['data'][0]->getValues()[0];
        $this->assertSame('Rina', $writtenRow[2]);
        $this->assertSame('Open', $writtenRow[8]);

        // Audit log recorded the restore
        $audit = UserAuditLog::where('action', 'ISSUE_UPDATED')->first();
        $this->assertNotNull($audit);
        $this->assertSame([], $audit->changes['changes'] ?? null);
        $this->assertSame('Palsu', $audit->changes['restored_locked_columns']['Pelapor']['sheet'] ?? null);
        $this->assertSame('Rina', $audit->changes['restored_locked_columns']['Pelapor']['restore_to'] ?? null);
        $this->assertSame('Resolved', $audit->changes['restored_locked_columns']['Status']['sheet'] ?? null);
        $this->assertSame('Open', $audit->changes['restored_locked_columns']['Status']['restore_to'] ?? null);
    }

    public function test_shifted_header_row_reports_header_errors_and_skips_corrupted_tab(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'title'              => 'Pintu macet',
            'description'        => 'Engsel berkarat',
            'location'           => 'Villa 2',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Andi',
            'reporter_dept'      => 'Housekeeping',
            'status'             => 'open',
        ]);

        $row = $this->buildBaselineRow($issue);
        $row[5] = 'Judul Bergeser';

        $badHeaders = LeanSheetDirectService::getHeaders();
        $badHeaders[4] = 'Kolom Disisipkan';
        $badHeaders[5] = 'Lokasi';

        $captured = [];
        $this->bindFakeSheetService([$row], $captured, $badHeaders);

        $res = $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'    => 2026,
                'dry_run' => true,
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('header_error_count', 1)
            ->assertJsonPath('changed_count', 0)
            ->assertJsonPath('matched_issues', 0);

        $this->assertSame('Desember', $res->json('header_errors.0.tab'));
        $this->assertSame(2, $res->json('header_errors.0.mismatch_count'));
        $this->assertSame('E', $res->json('header_errors.0.mismatches.0.column'));
        $this->assertSame('Lokasi', $res->json('header_errors.0.mismatches.0.expected'));
        $this->assertSame('Kolom Disisipkan', $res->json('header_errors.0.mismatches.0.actual'));
        $this->assertCount(0, $captured);
    }

    public function test_audit_sheet_service_formats_sheet_restore_and_config_logs_readably(): void
    {
        $restoreOnly = [
            'issue_id'                => 399,
            'issue_code'              => 'GR-261221-399',
            'title'                   => 'gnset meledak',
            'location'                => 'TPI - Gudang / Genset',
            'source'                  => 'Google Sheet (2026 • Desember #7)',
            'changes'                 => [],
            'restored_locked_columns' => [
                'Aktif di Dashboard' => ['sheet' => '0', 'restore_to' => '1'],
            ],
        ];
        $this->assertSame(
            'Restore Sheet Isu',
            \App\Services\AuditSheetService::formatActionLabel('ISSUE_UPDATED', $restoreOnly)
        );
        $restoreSummary = \App\Services\AuditSheetService::formatChangesSummary($restoreOnly, 'ISSUE_UPDATED');
        $this->assertStringContainsString('Sumber: Google Sheet (2026 • Desember #7)', $restoreSummary);
        $this->assertStringContainsString('Dipulihkan di Sheet: Aktif di Dashboard (Sheet: "0" -> Dashboard: "1")', $restoreSummary);
        $this->assertStringNotContainsString('{', $restoreSummary);

        $mixedPullRestore = [
            'issue_id'   => 12,
            'issue_code' => 'ENG-261201-12',
            'source'     => 'Google Sheet (2026 • Desember #2)',
            'changes'    => [
                'Judul' => ['from' => 'Lama', 'to' => 'Baru'],
            ],
            'restored_locked_columns' => [
                'Status' => ['sheet' => 'Resolved', 'restore_to' => 'Open'],
            ],
        ];
        $this->assertSame(
            'Tarik & Restore Sheet',
            \App\Services\AuditSheetService::formatActionLabel('ISSUE_UPDATED', $mixedPullRestore)
        );
        $mixedSummary = \App\Services\AuditSheetService::formatChangesSummary($mixedPullRestore, 'ISSUE_UPDATED');
        $this->assertStringContainsString('Teks ditarik: Judul: "Lama" -> "Baru"', $mixedSummary);
        $this->assertStringContainsString('Dipulihkan di Sheet: Status (Sheet: "Resolved" -> Dashboard: "Open")', $mixedSummary);

        $this->assertSame(
            'Template WA Diperbarui',
            \App\Services\AuditSheetService::formatActionLabel('wa_template_updated')
        );
        $waSummary = \App\Services\AuditSheetService::formatChangesSummary([
            'body' => ['from' => "Halo\nDunia", 'to' => 'meledak'],
        ], 'wa_template_updated');
        $this->assertStringContainsString('Isi pesan diubah: "Halo / Dunia" -> "meledak"', $waSummary);
        $this->assertStringNotContainsString('{', $waSummary);

        $this->assertSame(
            'Template WA Direset',
            \App\Services\AuditSheetService::formatActionLabel('wa_template_reset')
        );
        $this->assertSame(
            'Template dikembalikan ke format bawaan sistem.',
            \App\Services\AuditSheetService::formatChangesSummary(
                ['key' => 'reporter_created', 'action' => 'reset_to_default'],
                'wa_template_reset'
            )
        );

        $this->assertSame(
            'Departemen Diperbarui',
            \App\Services\AuditSheetService::formatActionLabel('department_updated')
        );
        $deptSummary = \App\Services\AuditSheetService::formatChangesSummary([
            'before'       => ['display_label' => 'Eng', 'short_code' => 'ENG', 'is_active' => true],
            'after'        => ['display_label' => 'Engineering', 'short_code' => 'ENG', 'is_active' => false],
            'synced_users' => 4,
        ], 'department_updated');
        $this->assertStringContainsString('Nama Tampilan: Eng -> Engineering', $deptSummary);
        $this->assertStringContainsString('Status: Aktif -> Nonaktif', $deptSummary);
        $this->assertStringContainsString('(4 staf disinkronkan)', $deptSummary);
    }

    public function test_audit_sheet_uses_eight_column_layout_with_category_and_multiline_details(): void
    {
        $headers = \App\Services\AuditSheetService::getHeaders();
        $this->assertCount(8, $headers);
        $this->assertSame('ID Log', $headers[0]);
        $this->assertSame('Kategori', $headers[2]);
        $this->assertSame('Tipe Aksi', $headers[3]);
        $this->assertSame('Alamat IP', $headers[7]);

        $this->assertSame('Keamanan', \App\Services\AuditSheetService::formatCategoryLabel('PASSWORD_RESET'));
        $this->assertSame('Pengguna', \App\Services\AuditSheetService::formatCategoryLabel('USER_CREATED'));
        $this->assertSame('Isu & Sheet', \App\Services\AuditSheetService::formatCategoryLabel('ISSUE_UPDATED'));
        $this->assertSame('Departemen', \App\Services\AuditSheetService::formatCategoryLabel('department_created'));
        $this->assertSame('Template WA', \App\Services\AuditSheetService::formatCategoryLabel('wa_template_updated'));
        $this->assertSame('Keamanan', \App\Services\AuditSheetService::formatCategoryLabel('USER_UPDATED', [
            'before' => ['department' => 'IT'],
            'after'  => ['department' => 'IT', 'password_reset' => true],
        ]));
        $this->assertSame('Pengguna', \App\Services\AuditSheetService::formatCategoryLabel('USER_UPDATED', [
            'before' => ['department' => 'IT'],
            'after'  => ['department' => 'HR'],
        ]));

        $log = new \App\Models\UserAuditLog([
            'action'           => 'department_updated',
            'admin_name'       => 'Phillip',
            'target_user_name' => 'Departemen: Engineer',
            'changes'          => [
                'before' => ['display_label' => 'Eng', 'is_active' => true],
                'after'  => ['display_label' => 'Engineering', 'is_active' => false],
            ],
            'ip_address'       => '127.0.0.1',
        ]);
        $log->id = 141;
        $log->created_at = \Carbon\Carbon::parse('2026-12-31 11:00:00', 'Asia/Jakarta');

        $row = \App\Services\AuditSheetService::formatRow($log);
        $this->assertCount(8, $row);
        $this->assertSame('141', $row[0]);
        $this->assertSame('Departemen', $row[2]);
        $this->assertSame('Departemen Diperbarui', $row[3]);
        $this->assertSame('Phillip', $row[4]);
        $this->assertSame('Departemen: Engineer', $row[5]);
        $this->assertStringContainsString("• Nama Tampilan: Eng -> Engineering\n• Status: Aktif -> Nonaktif", $row[6]);
        $this->assertSame('127.0.0.1', $row[7]);

        $this->assertCount(8, \App\Services\AuditSheetService::formatMonthSeparator('2026-12'));
    }

    public function test_audit_logs_endpoint_supports_custom_wib_date_range_and_single_date(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'staff_name'      => 'Phillip Admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $appTz = config('app.timezone', 'UTC');
        $logOld = UserAuditLog::create([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip Admin',
            'action'           => 'ISSUE_UPDATED',
            'target_user_name' => '#OLD-1',
            'changes'          => ['issue_code' => 'OLD-1'],
        ]);
        $logOld->created_at = \Illuminate\Support\Carbon::createFromFormat('Y-m-d H:i:s', '2026-12-05 10:00:00', 'Asia/Jakarta')->setTimezone($appTz);
        $logOld->save();

        $logInRange = UserAuditLog::create([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip Admin',
            'action'           => 'ISSUE_UPDATED',
            'target_user_name' => '#MID-2',
            'changes'          => ['issue_code' => 'MID-2'],
        ]);
        $logInRange->created_at = \Illuminate\Support\Carbon::createFromFormat('Y-m-d H:i:s', '2026-12-12 23:30:00', 'Asia/Jakarta')->setTimezone($appTz);
        $logInRange->save();

        $logLate = UserAuditLog::create([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip Admin',
            'action'           => 'ISSUE_UPDATED',
            'target_user_name' => '#NEW-3',
            'changes'          => ['issue_code' => 'NEW-3'],
        ]);
        $logLate->created_at = \Illuminate\Support\Carbon::createFromFormat('Y-m-d H:i:s', '2026-12-20 08:00:00', 'Asia/Jakarta')->setTimezone($appTz);
        $logLate->save();

        $rangeRes = $this->actingAs($admin)
            ->getJson('/api/user-audit-logs?period=custom&date_from=2026-12-10&date_to=2026-12-15')
            ->assertOk()
            ->assertJsonPath('success', true);
        $rangeTargets = collect($rangeRes->json('data'))->pluck('target_user_name')->all();
        $this->assertSame(['#MID-2'], $rangeTargets);

        $singleRes = $this->actingAs($admin)
            ->getJson('/api/user-audit-logs?period=custom&date_from=2026-12-20')
            ->assertOk()
            ->assertJsonPath('success', true);
        $singleTargets = collect($singleRes->json('data'))->pluck('target_user_name')->all();
        $this->assertSame(['#NEW-3'], $singleTargets);
    }

    public function test_apply_rejects_stale_preview_hash_with_409(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'title'              => 'Lampu koridor mati',
            'description'        => 'Lantai 2 gelap',
            'location'           => 'Kantor',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Sari',
            'reporter_dept'      => 'HR',
            'status'             => 'open',
        ]);

        $row = $this->buildBaselineRow($issue);
        $row[5] = 'Lampu koridor mati total';
        $capturedBatchUpdates = [];
        $this->bindFakeSheetService([$row], $capturedBatchUpdates);

        $previewRes = $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'    => 2026,
                'dry_run' => true,
            ])
            ->assertOk();

        $previewHash = (string) $previewRes->json('preview_hash');
        $this->assertNotEmpty($previewHash);

        // Simulate concurrent Sheet edit before Admin clicks Apply
        $mutatedRow = $row;
        $mutatedRow[5] = 'Lampu koridor dan tangga mati';
        $this->bindFakeSheetService([$mutatedRow], $capturedBatchUpdates);

        $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'                  => 2026,
                'dry_run'               => false,
                'issue_ids'             => [$issue->id],
                'expected_preview_hash' => $previewHash,
            ])
            ->assertStatus(409)
            ->assertJsonPath('success', false)
            ->assertJsonPath('stale_preview', true);

        // Database must remain unchanged
        $this->assertSame('Lampu koridor mati', $issue->fresh()->title);
        $this->assertSame(0, UserAuditLog::where('action', 'ISSUE_UPDATED')->count());
    }

    public function test_apply_multiple_issues_batches_audit_sheet_append_once(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue1 = LeanIssue::create([
            'title'              => 'Keran bocor 1',
            'description'        => 'Netes terus',
            'location'           => 'TPI',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Andi',
            'reporter_dept'      => 'HK',
            'status'             => 'open',
        ]);
        $issue2 = LeanIssue::create([
            'title'              => 'Keran bocor 2',
            'description'        => 'Netes deras',
            'location'           => 'TBR',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Budi',
            'reporter_dept'      => 'HK',
            'status'             => 'open',
        ]);

        $row1 = $this->buildBaselineRow($issue1);
        $row1[5] = 'Keran bocor 1 diperbarui';
        $row2 = $this->buildBaselineRow($issue2);
        $row2[5] = 'Keran bocor 2 diperbarui';

        $capturedBatchUpdates = [];
        $this->bindFakeSheetService([$row1, $row2], $capturedBatchUpdates);

        $batchCalls = 0;
        $batchCount = 0;
        $auditMock = $this->createMock(\App\Services\AuditSheetService::class);
        $auditMock->expects($this->never())->method('appendLog');
        $auditMock->expects($this->once())
            ->method('appendLogsBatch')
            ->willReturnCallback(function (array $logs) use (&$batchCalls, &$batchCount) {
                $batchCalls++;
                $batchCount = count($logs);
                return true;
            });
        $this->app->instance(\App\Services\AuditSheetService::class, $auditMock);

        $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'      => 2026,
                'dry_run'   => false,
                'issue_ids' => [$issue1->id, $issue2->id],
            ])
            ->assertOk()
            ->assertJsonPath('updated_count', 2);

        $this->assertSame(1, $batchCalls);
        $this->assertSame(2, $batchCount);
    }

    public function test_audit_logs_endpoint_filters_scope_and_uses_wib_today_preset(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'staff_name'      => 'Phillip Admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $appTz = config('app.timezone', 'UTC');
        $nowWib = \Illuminate\Support\Carbon::now('Asia/Jakarta');

        $issueLog = UserAuditLog::create([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip Admin',
            'action'           => 'ISSUE_UPDATED',
            'target_user_name' => '#ENG-1',
            'changes'          => ['issue_code' => 'ENG-1'],
        ]);
        $issueLog->created_at = $nowWib->copy()->startOfDay()->addMinutes(5)->setTimezone($appTz);
        $issueLog->save();

        $generalLog = UserAuditLog::create([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip Admin',
            'action'           => 'USER_UPDATED',
            'target_user_name' => 'Budi Staff',
            'changes'          => [],
        ]);
        $generalLog->created_at = $nowWib->copy()->subDays(2)->setTimezone($appTz);
        $generalLog->save();

        $issuesRes = $this->actingAs($admin)
            ->getJson('/api/user-audit-logs?scope=issues&period=today')
            ->assertOk()
            ->assertJsonPath('total_count', 1);
        $this->assertSame(['#ENG-1'], collect($issuesRes->json('data'))->pluck('target_user_name')->all());

        $generalRes = $this->actingAs($admin)
            ->getJson('/api/user-audit-logs?scope=general&period=all')
            ->assertOk()
            ->assertJsonPath('total_count', 1);
        $this->assertSame(['Budi Staff'], collect($generalRes->json('data'))->pluck('target_user_name')->all());
    }
}
