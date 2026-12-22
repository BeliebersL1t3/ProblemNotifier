<?php

namespace Tests\Feature;

use App\Models\LeanIssue;
use App\Models\PendingWhatsappNotification;
use App\Models\User;
use App\Services\GoogleSheetsSyncService;
use App\Services\LeanSheetDirectService;
use App\Services\ReporterWhatsAppOutboxService;
use App\Services\TicketNotificationService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ReporterWhatsAppOutboxTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.bot.api_key' => 'test-bot-secret',
            'services.bot.port'    => 3000,
        ]);

        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $sheetMock = $this->createMock(LeanSheetDirectService::class);
        $sheetMock->method('syncSingleIssue')->willReturn(true);
        $sheetMock->method('syncIssueTransfer')->willReturn(true);
        $sheetMock->method('deleteSingleIssue')->willReturn(true);
        $this->app->instance(LeanSheetDirectService::class, $sheetMock);

        $gasMock = $this->createMock(GoogleSheetsSyncService::class);
        $gasMock->method('syncIssue')->willReturn(true);
        $gasMock->method('syncAll')->willReturn(['success' => true]);
        $this->app->instance(GoogleSheetsSyncService::class, $gasMock);
    }

    private function makeStaffUser(string $role = 'department', string $department = 'Engineer', string $name = 'Spv Budi'): User
    {
        return User::factory()->create([
            'role'       => $role,
            'department' => $department,
            'staff_name' => $name,
            'name'       => $name,
            'is_active'  => true,
        ]);
    }

    private function makeEngineerIssue(): LeanIssue
    {
        return LeanIssue::create([
            'location'           => 'TBR - Villa 08',
            'title'              => 'AC bocor dan netes ke lantai',
            'description'        => 'Pipa pembuangan tersumbat',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Nadya',
            'reporter_dept'      => 'GR',
            'reporter_phone'     => '081234567890',
            'status'             => 'open',
            'last_progress_at'   => now(),
        ]);
    }

    public function test_offline_bot_queues_pending_notification_and_updates_progress_log_status(): void
    {
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake([
            'http://127.0.0.1:3000/notify-direct' => Http::response(['success' => false, 'error' => 'Socket closed'], 503),
            '*'                                   => Http::response(['success' => true], 200),
        ]);

        $engUser = $this->makeStaffUser('department', 'Engineer', 'Spv Budi');
        $issue = $this->makeEngineerIssue();

        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/claim", [
                'workers' => ['Andi', 'Budi'],
                'note'    => 'Bawa tangga dan vakum',
            ])
            ->assertStatus(200);

        $issue->refresh();
        $log = $issue->progress_logs[0] ?? [];
        $this->assertFalse($log['notified_wa']);
        $this->assertEquals('pending', $log['wa_status']);
        $this->assertNotEmpty($log['wa_notification_id']);

        $this->assertDatabaseHas('pending_whatsapp_notifications', [
            'id'              => $log['wa_notification_id'],
            'lean_issue_id'   => $issue->id,
            'progress_log_id' => $log['id'],
            'event_type'      => 'claim',
            'status'          => 'pending',
        ]);
    }

    public function test_three_queued_updates_flush_separately_in_fifo_order_with_status_timestamps_and_sync_logs(): void
    {
        Carbon::setTestNow(Carbon::create(2026, 12, 4, 14, 15, 0, 'Asia/Jakarta'));

        // Bot offline while 3 separate actions happen
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake([
            'http://127.0.0.1:3000/notify-direct' => Http::response(['success' => false], 503),
            '*'                                   => Http::response(['success' => true], 200),
        ]);

        $engUser = $this->makeStaffUser('department', 'Engineer', 'Spv Budi');
        $issue = $this->makeEngineerIssue();

        // 1. Claim by Andi (14:15 WIB)
        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/claim", [
                'workers' => ['Andi'],
                'note'    => 'Cek unit indoor',
            ])->assertStatus(200);

        // 2. Progress by Budi (14:22 WIB)
        Carbon::setTestNow(Carbon::create(2026, 12, 4, 14, 22, 0, 'Asia/Jakarta'));
        $budiUser = $this->makeStaffUser('department', 'Engineer', 'Budi Teknisi');
        $this->actingAs($budiUser)
            ->postJson("/lapangan/issues/{$issue->id}/progress", [
                'comment' => 'Ganti selang drain baru',
                'workers' => ['Andi', 'Budi'],
            ])->assertStatus(200);

        // 3. Pending by Citra (14:35 WIB)
        Carbon::setTestNow(Carbon::create(2026, 12, 4, 14, 35, 0, 'Asia/Jakarta'));
        $citraUser = $this->makeStaffUser('department', 'Engineer', 'Citra Eng');
        $this->actingAs($citraUser)
            ->postJson("/lapangan/issues/{$issue->id}/pending", [
                'reason' => 'Menunggu lem PVC dari gudang',
            ])->assertStatus(200);

        $issue->refresh();
        $this->assertCount(3, $issue->progress_logs);
        $this->assertEquals('pending', $issue->progress_logs[0]['wa_status']);
        $this->assertEquals('pending', $issue->progress_logs[1]['wa_status']);
        $this->assertEquals('pending', $issue->progress_logs[2]['wa_status']);
        $this->assertEquals(3, PendingWhatsappNotification::where('lean_issue_id', $issue->id)->where('status', 'pending')->count());

        // Now bot comes back online at 15:00 WIB and flushes via /api/lean/notifications/flush-pending
        Carbon::setTestNow(Carbon::create(2026, 12, 4, 15, 0, 0, 'Asia/Jakarta'));
        $sentMessages = [];
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake(function ($request) use (&$sentMessages) {
            if (str_ends_with($request->url(), '/notify-direct')) {
                $sentMessages[] = $request['message'] ?? '';
            }
            return Http::response(['success' => true], 200);
        });

        // Unauthenticated flush without bot key must be rejected (401/403)
        $this->postJson('/api/lean/notifications/flush-pending', ['limit' => 50])
            ->assertStatus(401);

        // Authenticated flush with X-Bot-Key delivers all 3 separately in FIFO order
        $flushRes = $this->postJson('/api/lean/notifications/flush-pending', ['limit' => 50], [
            'X-Bot-Key' => 'test-bot-secret',
        ])->assertStatus(200);

        $this->assertEquals(3, $flushRes->json('data.sent'));
        $this->assertCount(3, $sentMessages);

        $this->assertStringContainsString('Laporan Mulai Dikerjakan', $sentMessages[0]);
        $this->assertStringContainsString('04 Des 2026, 14.15 WIB', $sentMessages[0]);

        $this->assertStringContainsString('Ganti selang drain baru', $sentMessages[1]);
        $this->assertStringContainsString('04 Des 2026, 14.22 WIB', $sentMessages[1]);

        $this->assertStringContainsString('Menunggu lem PVC dari gudang', $sentMessages[2]);
        $this->assertStringContainsString('04 Des 2026, 14.35 WIB', $sentMessages[2]);

        foreach ($sentMessages as $msg) {
            $this->assertStringContainsString('Waktu Perubahan Status:', $msg);
        }

        $issue->refresh();
        foreach ($issue->progress_logs as $log) {
            $this->assertTrue($log['notified_wa']);
            $this->assertEquals('sent', $log['wa_status']);
            $this->assertTrue($log['wa_was_delayed']);
            $this->assertNotEmpty($log['wa_sent_at']);
        }
        $this->assertEquals(0, PendingWhatsappNotification::where('lean_issue_id', $issue->id)->where('status', 'pending')->count());

        Carbon::setTestNow();
    }

    public function test_expired_pending_notification_past_24h_becomes_failed_and_manual_retry_respects_auth_and_idor(): void
    {
        Carbon::setTestNow(Carbon::create(2026, 12, 3, 10, 0, 0, 'Asia/Jakarta'));

        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake([
            'http://127.0.0.1:3000/notify-direct' => Http::response(['success' => false], 503),
            '*'                                   => Http::response(['success' => true], 200),
        ]);

        $engUser = $this->makeStaffUser('department', 'Engineer', 'Spv Budi');
        $otherDeptUser = $this->makeStaffUser('department', 'Kitchen', 'Chef Adi');
        $issue = $this->makeEngineerIssue();
        $otherIssue = LeanIssue::create([
            'location'           => 'TBR - Kitchen',
            'title'              => 'Chiller hangat',
            'description'        => 'Cek termostat',
            'target_departments' => ['Kitchen'],
            'reporter_name'      => 'Chef',
            'reporter_dept'      => 'Kitchen',
            'reporter_phone'     => '081200001111',
            'status'             => 'open',
            'last_progress_at'   => now(),
        ]);

        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/claim", [
                'workers' => ['Andi'],
            ])->assertStatus(200);

        $issue->refresh();
        $notifId = $issue->progress_logs[0]['wa_notification_id'];

        // Advance past 72h (3-day) retry window
        Carbon::setTestNow(Carbon::create(2026, 12, 6, 11, 0, 0, 'Asia/Jakarta'));
        $flushResult = app(ReporterWhatsAppOutboxService::class)->flushPending(50, 0);
        $this->assertEquals(1, $flushResult['failed']);

        $issue->refresh();
        $this->assertEquals('failed', $issue->progress_logs[0]['wa_status']);
        $this->assertFalse($issue->progress_logs[0]['notified_wa']);

        // Other department user is forbidden from retrying Engineer's issue notification
        $this->actingAs($otherDeptUser)
            ->postJson("/lapangan/issues/{$issue->id}/notifications/{$notifId}/retry")
            ->assertStatus(403);

        // IDOR check: using Engineer's notification ID under $otherIssue route returns 404
        $this->actingAs($otherDeptUser)
            ->postJson("/lapangan/issues/{$otherIssue->id}/notifications/{$notifId}/retry")
            ->assertStatus(404);

        // Authorized Engineer user retries successfully once bot is online
        $retriedBody = null;
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake(function ($request) use (&$retriedBody) {
            if (str_ends_with($request->url(), '/notify-direct')) {
                $retriedBody = $request['message'] ?? '';
            }
            return Http::response(['success' => true], 200);
        });

        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/notifications/{$notifId}/retry")
            ->assertStatus(200)
            ->assertJsonPath('success', true);

        $this->assertStringContainsString('03 Des 2026, 10.00 WIB', (string) $retriedBody);

        $issue->refresh();
        $this->assertTrue($issue->progress_logs[0]['notified_wa']);
        $this->assertEquals('sent', $issue->progress_logs[0]['wa_status']);

        Carbon::setTestNow();
    }

    public function test_transfer_history_wa_status_syncs_from_pending_to_sent_on_flush(): void
    {
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake([
            'http://127.0.0.1:3000/notify-direct' => Http::response(['success' => false], 503),
            '*'                                   => Http::response(['success' => true], 200),
        ]);

        $engUser = $this->makeStaffUser('department', 'Engineer', 'Spv Budi');
        $issue = $this->makeEngineerIssue();

        $this->actingAs($engUser)
            ->postJson("/lapangan/issues/{$issue->id}/transfer", [
                'to_department' => 'IT',
                'reason'        => 'Masalah modul kontrol smart AC',
            ])->assertStatus(200);

        $issue->refresh();
        $this->assertEquals('pending', $issue->progress_logs[0]['wa_status']);
        $this->assertEquals('pending', $issue->transfer_history[0]['wa_status']);

        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $flushRes = app(ReporterWhatsAppOutboxService::class)->flushPending(50, 0);
        $this->assertEquals(1, $flushRes['sent']);

        $issue->refresh();
        $this->assertEquals('sent', $issue->progress_logs[0]['wa_status']);
        $this->assertTrue($issue->progress_logs[0]['notified_wa']);
        $this->assertEquals('sent', $issue->transfer_history[0]['wa_status']);
        $this->assertTrue($issue->transfer_history[0]['notified_wa']);
    }

    public function test_retry_timeout_returns_friendly_message_without_raw_curl_leak(): void
    {
        $engUser = $this->makeStaffUser('department', 'Engineer', 'Spv Budi');
        $issue = $this->makeEngineerIssue();

        $notification = PendingWhatsappNotification::create([
            'lean_issue_id'     => $issue->id,
            'progress_log_id'   => 'log-timeout-test',
            'event_type'        => 'claim',
            'phone'             => '6281234567890',
            'message'           => 'Test reporter alert',
            'event_occurred_at' => now()->subMinutes(5),
            'status'            => 'pending',
            'attempts'          => 1,
            'last_error'        => 'HTTP 503',
            'expires_at'        => now()->addHours(23),
        ]);

        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake(function ($request) {
            if (str_ends_with($request->url(), '/notify-direct')) {
                throw new ConnectionException(
                    'cURL error 28: Operation timed out after 3005 milliseconds with 0 bytes received (see https://curl.se/libcurl/c/libcurl-errors.html) for http://127.0.0.1:3000/notify-direct'
                );
            }
            return Http::response(['success' => true], 200);
        });

        $res = $this->actingAs($engUser)
            ->withHeaders(['X-Telunas-Locale' => 'en'])
            ->postJson("/lapangan/issues/{$issue->id}/notifications/{$notification->id}/retry");

        $res->assertStatus(200)
            ->assertJsonPath('success', false);

        $msg = (string) $res->json('message');
        $this->assertStringContainsString('timed out', strtolower($msg));
        $this->assertStringNotContainsStringIgnoringCase('cURL', $msg);
        $this->assertStringNotContainsString('curl.se', $msg);
        $this->assertStringNotContainsString('127.0.0.1', $msg);

        $notification->refresh();
        $this->assertSame('pending', $notification->status);
        $this->assertSame(2, $notification->attempts);
    }

    public function test_humanize_delivery_error_maps_offline_timeout_and_socket_errors(): void
    {
        $this->assertSame(
            'WhatsApp bot is offline or not running',
            TicketNotificationService::humanizeDeliveryError('cURL error 7: Failed to connect to 127.0.0.1 port 3000', null, true)
        );
        $this->assertSame(
            'Bot WhatsApp sedang mati atau tidak aktif',
            TicketNotificationService::humanizeDeliveryError('cURL error 7: Could not connect to server', null, false)
        );
        $this->assertSame(
            'WhatsApp bot timed out while sending',
            TicketNotificationService::humanizeDeliveryError('cURL error 28: Operation timed out after 8000 ms', null, true)
        );
        $this->assertSame(
            'Bot WhatsApp timeout saat mengirim pesan',
            TicketNotificationService::humanizeDeliveryError('cURL error 28: Operation timed out', null, false)
        );
        $this->assertSame(
            'WhatsApp bot is not connected to WhatsApp',
            TicketNotificationService::humanizeDeliveryError('HTTP 503: {"success":false,"error":"Socket closed"}', 503, true)
        );
        $this->assertSame(
            'Bot WhatsApp belum tersambung ke WhatsApp',
            TicketNotificationService::humanizeDeliveryError('WhatsApp socket not connected.', 503, false)
        );
        $this->assertSame(
            'WhatsApp bot authentication failed',
            TicketNotificationService::humanizeDeliveryError('HTTP 401: Unauthorized', 401, true)
        );
        $this->assertSame(
            'Autentikasi bot WhatsApp gagal',
            TicketNotificationService::humanizeDeliveryError('HTTP 401', 401, false)
        );
    }
}
