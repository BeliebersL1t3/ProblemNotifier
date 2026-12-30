<?php

namespace Tests\Feature;

use App\Models\LeanIssue;
use App\Models\User;
use App\Services\GoogleSheetsSyncService;
use App\Services\LeanSheetDirectService;
use App\Services\TicketNotificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class LeanTransferNotificationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Config::set('cache.default', 'array');
        Config::set('session.driver', 'array');
        Config::set('services.bot.api_key', 'test-bot-secret');
        Config::set('services.bot.port', 3000);
        Config::set('telunas.public_url', 'https://msi.taile8cc1e.ts.net');

        $sheetMock = $this->createMock(LeanSheetDirectService::class);
        $sheetMock->method('syncIssueTransfer')->willReturn(true);
        $sheetMock->method('syncSingleIssue')->willReturn(true);
        $this->app->instance(LeanSheetDirectService::class, $sheetMock);

        $gasMock = $this->createMock(GoogleSheetsSyncService::class);
        $gasMock->method('syncIssue')->willReturn(true);
        $this->app->instance(GoogleSheetsSyncService::class, $gasMock);
    }

    public function test_tailscale_app_url_helper_resolves_correctly(): void
    {
        $url = TicketNotificationService::getTailscaleAppUrl('/lapangan?focus=ENG-123456-1');
        $this->assertEquals('https://msi.taile8cc1e.ts.net/lapangan?focus=ENG-123456-1', $url);
    }

    public function test_transfer_notifies_main_group_destination_group_source_group_and_reporter(): void
    {
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $user = User::factory()->create([
            'name'            => 'Budi Spv',
            'role'            => 'department',
            'department'      => 'Engineer',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $hkUser = User::factory()->create([
            'name'            => 'Sari HK',
            'staff_name'      => 'Sari HK',
            'role'            => 'department',
            'department'      => 'HK',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'title'              => 'Keran bocor parah',
            'location'           => 'TBR - Villa 05',
            'reporter_name'      => 'Siti Pelapor',
            'reporter_phone'     => '081299998888',
            'target_departments' => ['Engineer'],
            'status'             => 'open',
            'image_url'          => '/uploads/lean/keran_bocor.jpg',
            'description'        => 'Air merembes di bawah wastafel',
        ]);

        // Step 1: Request transfer (awaits HK ACC) -> notifies HK group & reporter DM
        $response = $this->actingAs($user)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'Housekeeping',
                'reason'        => 'Bukan kerusakan pipa, perlu pembersihan menyeluruh',
            ]);

        $response->assertStatus(200);

        Http::assertSent(function (Request $request) {
            if ($request->url() === 'http://127.0.0.1:3000/notify') {
                $body = $request->data();
                $depts = $body['departments'] ?? [];
                return in_array('HK', $depts)
                    && str_contains($body['message'] ?? '', 'PENGAJUAN PENGALIHAN TIKET (MENUNGGU ACC)');
            }
            return false;
        });

        // Step 2: HK ACCs transfer -> notifies reporter DM + Old Dept + New Dept + General Group
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $this->actingAs($hkUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer/accept")
            ->assertStatus(200);

        // 1. Verify reporter received DM with Tailscale link
        Http::assertSent(function (Request $request) {
            if ($request->url() === 'http://127.0.0.1:3000/notify-direct') {
                $body = $request->data();
                return str_contains($body['phone'] ?? '', '81299998888')
                    && str_contains($body['message'] ?? '', 'Pengalihan Departemen Penangan (Resmi Diterima)')
                    && str_contains($body['message'] ?? '', 'https://msi.taile8cc1e.ts.net/lapangan?focus=');
            }
            return false;
        });

        // 2. Verify Old Department Group received release notice with Tailscale link
        Http::assertSent(function (Request $request) {
            if ($request->url() === 'http://127.0.0.1:3000/notify') {
                $body = $request->data();
                $depts = $body['departments'] ?? [];
                return in_array('Engineer', $depts)
                    && str_contains($body['message'] ?? '', 'TIKET DIALIHKAN KE DEPARTEMEN LAIN')
                    && str_contains($body['message'] ?? '', 'https://msi.taile8cc1e.ts.net/lapangan?focus=');
            }
            return false;
        });

        // 3. Verify Destination Department Group received incoming notice with photo & Tailscale link
        Http::assertSent(function (Request $request) {
            if ($request->url() === 'http://127.0.0.1:3000/notify') {
                $body = $request->data();
                $depts = $body['departments'] ?? [];
                return in_array('HK', $depts)
                    && str_contains($body['message'] ?? '', 'TIKET MASUK (DIALIHKAN DARI Engineer)')
                    && ($body['imageUrl'] ?? '') === '/uploads/lean/keran_bocor.jpg'
                    && str_contains($body['message'] ?? '', 'https://msi.taile8cc1e.ts.net/lapangan?focus=');
            }
            return false;
        });

        // 4. Verify Main / General Group received operational update with photo & Tailscale link
        Http::assertSent(function (Request $request) {
            if ($request->url() === 'http://127.0.0.1:3000/notify') {
                $body = $request->data();
                return !empty($body['generalOnly'])
                    && str_contains($body['message'] ?? '', 'PENGALIHAN TIKET (UPDATE OPERASIONAL)')
                    && ($body['imageUrl'] ?? '') === '/uploads/lean/keran_bocor.jpg'
                    && str_contains($body['message'] ?? '', 'https://msi.taile8cc1e.ts.net/lapangan?focus=');
            }
            return false;
        });
    }

    public function test_transfer_preserves_pre_transfer_snapshot_and_requires_receiver_acc(): void
    {
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $engUser = User::factory()->create([
            'name'            => 'Budi Eng',
            'staff_name'      => 'Budi Eng',
            'role'            => 'department',
            'department'      => 'Engineer',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $hkUser = User::factory()->create([
            'name'            => 'Sari HK',
            'staff_name'      => 'Sari HK',
            'role'            => 'department',
            'department'      => 'HK',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $createdAt = now()->subMinutes(45);
        $claimedAt = now()->subMinutes(30);
        $pendingSince = now()->subMinutes(10);

        $issue = LeanIssue::create([
            'title'              => 'Saluran kamar mandi mampet',
            'location'           => 'TBR - Villa 08',
            'reporter_name'      => 'Rudi',
            'target_departments' => ['Engineer'],
            'status'             => 'pending',
            'active_workers'     => ['Andi', 'Budi Eng'],
            'claimed_by_name'    => 'Andi, Budi Eng',
            'claimed_by_dept'    => 'Engineer',
            'claimed_at'         => $claimedAt,
            'pending_reason'     => 'Butuh deep cleaning HK dulu',
            'pending_since'      => $pendingSince,
            'department_accs'    => [
                'Engineer' => [
                    'is_acc' => true,
                    'acc_by' => 'Budi Eng',
                    'acc_at' => $claimedAt->toIso8601String(),
                ],
            ],
        ]);
        // Backdate created_at safely so held_minutes reflects prior dept hold time
        LeanIssue::whereKey($issue->id)->update(['created_at' => $createdAt]);
        $issue->refresh();

        // Step 1: Request transfer -> stays on Engineer with pending_transfer active until HK ACCs
        $this->actingAs($engUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'HK',
                'reason'        => 'Perlu pembersihan kerak oleh tim HK',
            ])
            ->assertStatus(200);

        $issue->refresh();
        $this->assertEquals(['Engineer'], $issue->target_departments);
        $this->assertEquals('pending', $issue->status);
        $this->assertNotEmpty($issue->pending_transfer);
        $this->assertEquals('pending_acc', $issue->transfer_history[0]['status']);

        // Pre-transfer snapshot saved cleanly in pending_transfer & transfer_history[0]
        $this->assertCount(1, $issue->transfer_history);
        $snapshot = $issue->transfer_history[0];
        $this->assertEquals('pending', $snapshot['previous_status']);
        $this->assertEquals(['Andi', 'Budi Eng'], $snapshot['previous_workers']);
        $this->assertNotNull($snapshot['previous_claimed_at']);
        $this->assertEquals('Butuh deep cleaning HK dulu', $snapshot['previous_pending_reason']);
        $this->assertGreaterThanOrEqual(40, $snapshot['held_minutes']);

        // Old department CANNOT ACC or reject on behalf of destination department
        $this->actingAs($engUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer/accept")
            ->assertStatus(403);

        // Step 2: Destination department (HK) officially ACCs transfer -> code & dept move to HK, contributors preserved
        $this->actingAs($hkUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer/accept")
            ->assertStatus(200);

        $issue->refresh();
        $this->assertNull($issue->pending_transfer);
        $this->assertEquals(['HK'], $issue->target_departments);
        $this->assertEquals('open', $issue->status);
        $this->assertEquals([], $issue->active_workers);
        $this->assertNull($issue->claimed_by_name);
        $this->assertNull($issue->pending_reason);
        $this->assertSame('accepted', $issue->transfer_history[0]['status']);
        $this->assertSame('Sari HK', $issue->transfer_history[0]['decided_by']);
        $this->assertTrue($issue->department_accs['HK']['is_acc']);
        $this->assertSame('Sari HK', $issue->department_accs['HK']['acc_by']);
        $this->assertNotNull($issue->department_accs['HK']['acc_at']);
    }

    public function test_sheet_transfer_preserves_columns_j_to_m_and_merges_contributors(): void
    {
        $service = new LeanSheetDirectService();
        $monthName = LeanSheetDirectService::getMonthNameForDate(now());

        $issue = new LeanIssue([
            'location'           => 'Villa 08 TBR',
            'title'              => 'Saluran mampet',
            'description'        => 'Perlu cek saluran',
            'target_departments' => ['HK'],
            'reporter_name'      => 'Rudi',
            'reporter_dept'      => 'GR',
            'status'             => 'open',
            'contributors'       => ['Andi'],
            'transfer_history'   => [
                [
                    'from_department'  => 'Engineer',
                    'to_department'    => 'HK',
                    'transferred_by'   => 'Budi Eng',
                    'reason'           => 'Perlu cleaning',
                    'transferred_at'   => now('Asia/Jakarta')->toIso8601String(),
                    'previous_workers' => ['Andi', 'Dedi'],
                ],
            ],
        ]);
        $issue->id = 55;
        $issue->created_at = now();

        $oldCode = \App\Http\Controllers\LeanController::formatIssueCodeWithDept($issue, 'Engineer');

        $existingResponse = new \Google\Service\Sheets\ValueRange([
            'values' => [
                ['Kode Tiket'],
                [$oldCode],
            ],
        ]);

        $capturedUpdates = [];
        $valuesMock = $this->createMock(\Google\Service\Sheets\Resource\SpreadsheetsValues::class);
        $valuesMock->method('get')->willReturn($existingResponse);
        $valuesMock->method('update')->willReturnCallback(function ($spreadsheetId, $range, $body) use (&$capturedUpdates) {
            $capturedUpdates[$range] = $body->getValues()[0] ?? [];
            return new \Google\Service\Sheets\UpdateValuesResponse();
        });
        $valuesMock->method('append')->willReturn(new \Google\Service\Sheets\AppendValuesResponse());

        $sheetsStub = $this->createMock(\Google\Service\Sheets::class);
        $sheetsStub->spreadsheets_values = $valuesMock;

        $refProp = new \ReflectionProperty(LeanSheetDirectService::class, 'sheets');
        $refProp->setAccessible(true);
        $refProp->setValue($service, $sheetsStub);

        $result = $service->syncIssueTransfer($issue, 'Engineer', 'HK', 'Budi Eng', 'Perlu cleaning');
        $this->assertTrue($result);

        // Old row updates ONLY Column I and Columns N:S — Columns J:M are NEVER overwritten, Column S = 0
        $this->assertArrayHasKey("{$monthName}!I2", $capturedUpdates);
        $this->assertSame(['Dialihkan (ke HK)'], $capturedUpdates["{$monthName}!I2"]);
        $this->assertArrayNotHasKey("{$monthName}!I2:R2", $capturedUpdates);

        $this->assertArrayHasKey("{$monthName}!N2:S2", $capturedUpdates);
        $outcomeCols = $capturedUpdates["{$monthName}!N2:S2"];
        $this->assertSame('Budi Eng (Pengalihan)', $outcomeCols[0]); // N
        $this->assertSame('Andi, Dedi, Budi Eng', $outcomeCols[3]);  // Q: pre-transfer workers + contributor + actor merged
        $this->assertStringContainsString('Engineer -> HK', $outcomeCols[4]); // R
        $this->assertSame(0, $outcomeCols[5]); // S: old row deactivated (0)
    }

    public function test_transfer_clears_initial_and_progress_workers_so_receiver_gets_clean_credit(): void
    {
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $engUser = User::factory()->create([
            'name'            => 'Budi Eng',
            'staff_name'      => 'Budi Eng',
            'role'            => 'department',
            'department'      => 'Engineer',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $hkUser = User::factory()->create([
            'name'            => 'Sari HK',
            'staff_name'      => 'Sari HK',
            'role'            => 'department',
            'department'      => 'HK',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'title'              => 'Karpet basah bau',
            'location'           => 'TBR - Villa 12',
            'reporter_name'      => 'Tamu',
            'target_departments' => ['Engineer'],
            'status'             => 'in_progress',
            'active_workers'     => ['Andi Eng', 'Budi Eng'],
            'initial_workers'    => ['Andi Eng'],
            'progress_workers'   => ['Andi Eng', 'Budi Eng'],
            'contributors'       => ['Andi Eng', 'Budi Eng'],
            'claimed_by_name'    => 'Andi Eng, Budi Eng',
            'claimed_by_dept'    => 'Engineer',
            'claimed_at'         => now()->subMinutes(20),
        ]);

        $this->actingAs($engUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'HK',
                'reason'        => 'Pipa aman, sisa pengeringan & shampoo karpet oleh HK',
            ])
            ->assertStatus(200);

        $this->actingAs($hkUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer/accept")
            ->assertStatus(200);

        $issue->refresh();
        // Old dept workers moved to snapshot & preserved in cumulative contributors, cleared from live dept worker columns
        $this->assertSame([], $issue->initial_workers);
        $this->assertSame([], $issue->progress_workers);
        $this->assertSame([], $issue->active_workers);
        $this->assertSame(['Andi Eng', 'Budi Eng'], $issue->contributors);
        $this->assertSame(['Andi Eng'], $issue->transfer_history[0]['previous_initial_workers']);
        $this->assertSame(['Andi Eng', 'Budi Eng'], $issue->transfer_history[0]['previous_progress_workers']);

        // Receiving dept (HK) claims ticket: Sari HK cleanly becomes initial & progress worker
        $this->actingAs($hkUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/claim", [
                'workers' => ['Sari HK'],
            ])
            ->assertStatus(200);

        $issue->refresh();
        $this->assertSame(['Sari HK'], $issue->initial_workers);
        $this->assertSame(['Sari HK'], $issue->progress_workers);
        $this->assertSame(['Andi Eng', 'Budi Eng', 'Sari HK'], $issue->contributors);
    }

    public function test_transfer_rejection_keeps_source_ownership_notifies_source_group_and_reporter_only_and_cancels(): void
    {
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $engUser = User::factory()->create([
            'name'            => 'Budi Eng',
            'staff_name'      => 'Budi Eng',
            'role'            => 'department',
            'department'      => 'Engineer',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $hkUser = User::factory()->create([
            'name'            => 'Sari HK',
            'staff_name'      => 'Sari HK',
            'role'            => 'department',
            'department'      => 'HK',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'title'              => 'Dinding lembab berjamur',
            'location'           => 'TBR - Villa 04',
            'reporter_name'      => 'Siti Pelapor',
            'reporter_phone'     => '081299997777',
            'target_departments' => ['Engineer'],
            'status'             => 'in_progress',
            'active_workers'     => ['Andi Eng', 'Budi Eng'],
            'initial_workers'    => ['Andi Eng'],
            'progress_workers'   => ['Andi Eng', 'Budi Eng'],
            'contributors'       => ['Andi Eng', 'Budi Eng'],
            'claimed_by_name'    => 'Andi Eng, Budi Eng',
            'claimed_by_dept'    => 'Engineer',
            'claimed_at'         => now()->subMinutes(15),
        ]);

        // 1. Request transfer to HK
        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'HK',
                'reason'        => 'Perlu bersihkan jamur dinding',
            ])->assertStatus(200);

        // 2. Duplicate transfer request while pending ACC is rejected (422)
        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'IT',
                'reason'        => 'Dobel request',
            ])->assertStatus(422);

        // 3. Reset HTTP fake before HK rejects so we can strictly assert notification targets
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $this->actingAs($hkUser)
            ->postJson("/lapangan/issues/{$issue->id}/transfer/reject", [
                'rejection_reason' => 'Sumber kebocoran pipa di dalam tembok masih wewenang Engineer.',
            ])->assertStatus(200);

        $issue->refresh();
        $this->assertNull($issue->pending_transfer);
        $this->assertSame(['Engineer'], $issue->target_departments);
        $this->assertSame('in_progress', $issue->status);
        $this->assertSame(['Andi Eng', 'Budi Eng'], $issue->active_workers);
        $this->assertSame('rejected', $issue->transfer_history[0]['status']);
        $this->assertSame('Sumber kebocoran pipa di dalam tembok masih wewenang Engineer.', $issue->transfer_history[0]['rejection_reason']);
        $this->assertSame('Sari HK', $issue->transfer_history[0]['decided_by']);

        // Reporter DM sent
        Http::assertSent(fn (Request $req) => $req->url() === 'http://127.0.0.1:3000/notify-direct'
            && str_contains($req['phone'] ?? '', '81299997777')
            && str_contains($req['message'] ?? '', 'ditolak oleh *Sari HK*')
            && str_contains($req['message'] ?? '', 'Sumber kebocoran pipa di dalam tembok'));

        // Source Dept Group (Engineer) notified
        Http::assertSent(fn (Request $req) => $req->url() === 'http://127.0.0.1:3000/notify'
            && in_array('Engineer', $req['departments'] ?? [])
            && !empty($req['departmentOnly'])
            && str_contains($req['message'] ?? '', 'PENGALIHAN ISU DITOLAK DEPARTEMEN'));

        // General Group MUST NOT receive rejection notification
        Http::assertNotSent(fn (Request $req) => $req->url() === 'http://127.0.0.1:3000/notify'
            && !empty($req['generalOnly']));

        // 4. Request transfer again then cancel from source department
        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'HK',
                'reason'        => 'Ajukan ulang setelah pipa diperbaiki',
            ])->assertStatus(200);

        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/transfer/cancel")
            ->assertStatus(200);

        $issue->refresh();
        $this->assertNull($issue->pending_transfer);
        $this->assertSame('cancelled', $issue->transfer_history[1]['status']);
    }

    public function test_sync_all_issues_preserves_historical_transfer_rows_and_uses_unbounded_clear_range(): void
    {
        $issue = LeanIssue::create([
            'location'           => 'TBR - Villa 03',
            'title'              => 'Keran rusak & lantai kotor',
            'description'        => 'Butuh perbaikan lalu pembersihan',
            'target_departments' => ['HK'],
            'reporter_name'      => 'Ahmad',
            'reporter_dept'      => 'GR',
            'status'             => 'resolved',
            'resolved_by_name'   => 'Sari HK',
            'resolved_by_dept'   => 'HK',
            'resolved_at'        => now(),
            'resolution_note'    => 'Selesai dibersihkan',
            'initial_workers'    => ['Sari HK'],
            'progress_workers'   => ['Sari HK'],
            'contributors'       => ['Andi Eng', 'Sari HK'],
            'transfer_history'   => [
                [
                    'from_department'           => 'Engineer',
                    'to_department'             => 'HK',
                    'transferred_by'            => 'Budi Eng',
                    'reason'                    => 'Perlu deep cleaning',
                    'transferred_at'            => now('Asia/Jakarta')->subMinutes(15)->toIso8601String(),
                    'previous_status'           => 'in_progress',
                    'previous_workers'          => ['Andi Eng'],
                    'previous_initial_workers'  => ['Andi Eng'],
                    'previous_progress_workers' => ['Andi Eng'],
                ],
            ],
        ]);

        $monthName = LeanSheetDirectService::getMonthNameForDate($issue->created_at);

        $clearedRanges = [];
        $updatedData = [];
        $valuesMock = $this->createMock(\Google\Service\Sheets\Resource\SpreadsheetsValues::class);
        $valuesMock->method('clear')->willReturnCallback(function ($spreadsheetId, $range) use (&$clearedRanges) {
            $clearedRanges[] = $range;
            return new \Google\Service\Sheets\ClearValuesResponse();
        });
        $valuesMock->method('update')->willReturnCallback(function ($spreadsheetId, $range, $body) use (&$updatedData) {
            $updatedData[$range] = $body->getValues();
            return new \Google\Service\Sheets\UpdateValuesResponse();
        });

        $sheetsStub = $this->createMock(\Google\Service\Sheets::class);
        $sheetsStub->spreadsheets_values = $valuesMock;

        $service = $this->getMockBuilder(LeanSheetDirectService::class)
            ->onlyMethods(['getMonthGids', 'setupHeadersAndFormattingForTargetSheet'])
            ->getMock();
        $service->method('getMonthGids')->willReturn([$monthName => 12345]);
        $service->method('setupHeadersAndFormattingForTargetSheet');

        $refProp = new \ReflectionProperty(LeanSheetDirectService::class, 'sheets');
        $refProp->setAccessible(true);
        $refProp->setValue($service, $sheetsStub);

        $result = $service->syncAllIssues((int) now('Asia/Jakarta')->format('Y'));

        $this->assertTrue($result['success']);
        $this->assertContains("{$monthName}!A2:U", $clearedRanges);
        $this->assertNotContains("{$monthName}!A2:U1000", $clearedRanges);

        $writtenRange = "{$monthName}!A2:U3";
        $this->assertArrayHasKey($writtenRange, $updatedData);
        $rows = $updatedData[$writtenRange];
        $this->assertCount(2, $rows);
        $this->assertSame('Dialihkan (ke HK)', $rows[0][8]);
        $this->assertSame('Engineer', $rows[0][7]);
        $this->assertSame('Andi Eng', $rows[0][10]);
        $this->assertSame('Resolved', $rows[1][8]);
        $this->assertSame('HK', $rows[1][7]);
    }

    public function test_public_url_helper_falls_back_to_app_url_when_public_url_empty(): void
    {
        Config::set('telunas.public_url', '');
        Config::set('app.url', 'https://tracker.telunasresorts.com');

        $url = TicketNotificationService::getTailscaleAppUrl('/lapangan');
        $this->assertSame('https://tracker.telunasresorts.com/lapangan', $url);
    }
}
