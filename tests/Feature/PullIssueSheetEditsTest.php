<?php

namespace Tests\Feature;

use App\Models\LeanIssue;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\GoogleSheetsSyncService;
use App\Services\LeanSheetDirectService;
use Google\Service\Sheets;
use Google\Service\Sheets\BatchGetValuesResponse;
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

    private function bindFakeSheetService(array $rows, int $year = 2026): void
    {
        $vr = new ValueRange();
        $vr->setRange("'Desember'!A2:S");
        $vr->setValues($rows);

        $batchResp = new BatchGetValuesResponse();
        $batchResp->setValueRanges([$vr]);

        $valuesMock = $this->createMock(SpreadsheetsValues::class);
        $valuesMock->method('batchGet')->willReturn($batchResp);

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

    public function test_dry_run_preview_detects_only_five_safe_columns_without_mutating_db(): void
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

        $code = GoogleSheetsSyncService::formatIssueCode($issue);

        // Row matching active issue: edits title/desc/loc/pending/resnote AND attempts to change status/dept/active
        $activeRow = array_fill(0, 19, '');
        $activeRow[0] = $code;
        $activeRow[4] = 'Villa 01 - Kamar Utama';
        $activeRow[5] = '[Limpahan dari GR-261201-1] AC Villa 01 mati total';
        $activeRow[6] = 'Tidak dingin sejak pagi';
        $activeRow[7] = 'Kitchen'; // MUST BE IGNORED
        $activeRow[8] = 'Resolved'; // MUST BE IGNORED
        $activeRow[9] = 'Menunggu kompresor';
        $activeRow[15] = 'Catatan sudah dirapikan';
        $activeRow[18] = '1';

        // Historical transfer row (MUST BE SKIPPED)
        $historyRow = array_fill(0, 19, '');
        $historyRow[0] = $code;
        $historyRow[4] = 'Should Ignore';
        $historyRow[5] = 'Should Ignore';
        $historyRow[8] = 'Dialihkan (ke Engineer)';
        $historyRow[18] = '0';

        $this->bindFakeSheetService([$activeRow, $historyRow]);

        $res = $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'    => 2026,
                'dry_run' => true,
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('dry_run', true)
            ->assertJsonPath('changed_count', 1)
            ->assertJsonPath('matched_issues', 1);

        $item = $res->json('items.0');
        $this->assertSame($issue->id, $item['issue_id']);
        $this->assertSame('AC Villa 01 mati total', $item['changes']['Judul']['to']);
        $this->assertSame('Tidak dingin sejak pagi', $item['changes']['Deskripsi']['to']);
        $this->assertSame('Villa 01 - Kamar Utama', $item['changes']['Lokasi']['to']);
        $this->assertSame('Menunggu kompresor', $item['changes']['Alasan Pending']['to']);
        $this->assertSame('Catatan sudah dirapikan', $item['changes']['Catatan Penyelesaian']['to']);
        $this->assertArrayNotHasKey('Status', $item['changes']);
        $this->assertArrayNotHasKey('Departemen', $item['changes']);

        // DB and Audit Log must remain untouched in dry-run
        $fresh = $issue->fresh();
        $this->assertSame('AC Villa 1 mati', $fresh->title);
        $this->assertSame('pending', $fresh->status);
        $this->assertSame(['Engineer'], $fresh->target_departments);
        $this->assertSame(0, UserAuditLog::where('action', 'ISSUE_UPDATED')->count());
    }

    public function test_apply_updates_only_safe_columns_and_records_audit_log(): void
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

        $code = GoogleSheetsSyncService::formatIssueCode($issue);

        $row = array_fill(0, 19, '');
        $row[0] = $code;
        $row[4] = 'Taman Depan Dermaga';
        $row[5] = 'Lampu taman padam';
        $row[6] = 'Lampu jalur pantai sisi timur padam';
        $row[7] = 'IT'; // MUST BE IGNORED
        $row[8] = 'Resolved'; // MUST BE IGNORED
        $row[9] = '';
        $row[15] = 'Sudah ganti bohlam baru';
        $row[18] = '1';

        $this->bindFakeSheetService([$row]);

        $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/pull-edits', [
                'year'      => 2026,
                'dry_run'   => false,
                'issue_ids' => [$issue->id],
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('dry_run', false)
            ->assertJsonPath('updated_count', 1);

        $fresh = $issue->fresh();
        $this->assertSame('Lampu taman padam', $fresh->title);
        $this->assertSame('Lampu jalur pantai sisi timur padam', $fresh->description);
        $this->assertSame('Taman Depan Dermaga', $fresh->location);
        $this->assertSame('Sudah ganti bohlam baru', $fresh->resolution_note);
        // Locked fields unchanged
        $this->assertSame('in_progress', $fresh->status);
        $this->assertSame(['Engineer'], $fresh->target_departments);
        $this->assertFalse((bool) $fresh->needs_sheets_sync);

        // Audit log created with source and changes
        $audit = UserAuditLog::where('action', 'ISSUE_UPDATED')->first();
        $this->assertNotNull($audit);
        $this->assertSame('Phillip Admin', $audit->admin_name);
        $this->assertStringContainsString('Google Sheet', $audit->changes['source'] ?? '');
        $this->assertSame('Lampu taman padam', $audit->changes['changes']['Judul']['to'] ?? null);
    }
}
