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
            'http://localhost:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $user = User::factory()->create([
            'name'            => 'Budi Spv',
            'role'            => 'department',
            'department'      => 'Engineer',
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

        $response = $this->actingAs($user)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'Housekeeping',
                'reason'        => 'Bukan kerusakan pipa, perlu pembersihan menyeluruh',
            ]);

        $response->assertStatus(200);

        // 1. Verify reporter received DM with Tailscale link
        Http::assertSent(function (Request $request) {
            if ($request->url() === 'http://localhost:3000/notify-direct') {
                $body = $request->data();
                return str_contains($body['phone'] ?? '', '81299998888')
                    && str_contains($body['message'] ?? '', 'Pengalihan Departemen Penangan')
                    && str_contains($body['message'] ?? '', 'https://msi.taile8cc1e.ts.net/lapangan?focus=');
            }
            return false;
        });

        // 2. Verify Old Department Group received release notice with Tailscale link
        Http::assertSent(function (Request $request) {
            if ($request->url() === 'http://localhost:3000/notify') {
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
            if ($request->url() === 'http://localhost:3000/notify') {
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
            if ($request->url() === 'http://localhost:3000/notify') {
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
            'http://localhost:3000/*' => Http::response(['success' => true], 200),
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

        $this->actingAs($engUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'HK',
                'reason'        => 'Perlu pembersihan kerak oleh tim HK',
            ])
            ->assertStatus(200);

        $issue->refresh();
        $this->assertEquals(['HK'], $issue->target_departments);
        $this->assertEquals('open', $issue->status);
        $this->assertEquals([], $issue->active_workers);
        $this->assertNull($issue->claimed_by_name);
        $this->assertNull($issue->pending_reason);

        // Pre-transfer snapshot saved cleanly in transfer_history[0]
        $this->assertCount(1, $issue->transfer_history);
        $snapshot = $issue->transfer_history[0];
        $this->assertEquals('pending', $snapshot['previous_status']);
        $this->assertEquals(['Andi', 'Budi Eng'], $snapshot['previous_workers']);
        $this->assertNotNull($snapshot['previous_claimed_at']);
        $this->assertEquals('Butuh deep cleaning HK dulu', $snapshot['previous_pending_reason']);
        $this->assertGreaterThanOrEqual(40, $snapshot['held_minutes']);

        // Receiving department must explicitly ACC (sender does NOT auto-ACC on behalf of receiver)
        $this->assertArrayHasKey('HK', $issue->department_accs);
        $this->assertFalse($issue->department_accs['HK']['is_acc']);
        $this->assertNull($issue->department_accs['HK']['acc_by']);
        $this->assertNull($issue->department_accs['HK']['acc_at']);

        // Old department cannot ACC on behalf of the new department
        $this->actingAs($engUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/acc", ['dept' => 'HK'])
            ->assertStatus(403);

        // New receiving department confirms receipt (ACC)
        $this->actingAs($hkUser)
            ->withServerVariables(['REMOTE_ADDR' => '127.0.0.1'])
            ->postJson("/lapangan/issues/{$issue->id}/acc", ['dept' => 'HK'])
            ->assertStatus(200);

        $issue->refresh();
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

        // Old row updates ONLY Column I and Columns N:R — Columns J:M are NEVER overwritten
        $this->assertArrayHasKey("{$monthName}!I2", $capturedUpdates);
        $this->assertSame(['Dialihkan (ke HK)'], $capturedUpdates["{$monthName}!I2"]);
        $this->assertArrayNotHasKey("{$monthName}!I2:R2", $capturedUpdates);

        $this->assertArrayHasKey("{$monthName}!N2:R2", $capturedUpdates);
        $outcomeCols = $capturedUpdates["{$monthName}!N2:R2"];
        $this->assertSame('Budi Eng (Pengalihan)', $outcomeCols[0]); // N
        $this->assertSame('Andi, Dedi, Budi Eng', $outcomeCols[3]);  // Q: pre-transfer workers + contributor + actor merged
        $this->assertStringContainsString('Engineer -> HK', $outcomeCols[4]); // R
    }
}
