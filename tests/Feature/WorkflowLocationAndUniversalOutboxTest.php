<?php

namespace Tests\Feature;

use App\Http\Controllers\Auth\LoginOtpController;
use App\Models\LeanIssue;
use App\Models\PendingWhatsappNotification;
use App\Models\User;
use App\Services\GoogleSheetsSyncService;
use App\Services\LeanSheetDirectService;
use App\Services\ReporterWhatsAppOutboxService;
use App\Services\TicketNotificationService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WorkflowLocationAndUniversalOutboxTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.bot.api_key'        => 'test-bot-secret',
            'services.bot.port'           => 3000,
            'services.bot.owner_whatsapp' => '08113861133',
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

    public function test_strict_workflow_transitions_enforce_open_to_progress_to_pending_to_progress_to_resolved(): void
    {
        Http::fake(['*' => Http::response(['success' => true], 200)]);

        $eng = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'staff_name'      => 'Budi Eng',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'location'           => 'TPI - Dermaga Baru - Blok Utara',
            'title'              => 'Pagar kayu goyang',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Staff GR',
            'reporter_dept'      => 'GR',
            'status'             => 'open',
            'last_progress_at'   => now(),
        ]);

        // Open -> Pending blocked
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/pending", ['reason' => 'Belum mulai'])
            ->assertStatus(422);

        // Open -> Resolve blocked
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/resolve", [
                'note'          => 'Langsung selesai',
                'final_workers' => ['Budi Eng'],
            ])
            ->assertStatus(422);

        // Open -> Claim (In Progress) succeeds
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/claim", ['workers' => ['Budi Eng']])
            ->assertOk();

        // In Progress -> Pending succeeds
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/pending", ['reason' => 'Menunggu baut stainless'])
            ->assertOk();

        // Pending -> Resolve blocked (must resume to In Progress first)
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/resolve", [
                'note'          => 'Selesai dari pending',
                'final_workers' => ['Budi Eng'],
            ])
            ->assertStatus(422);

        // Pending -> Resume without close_reason/note is blocked (422)
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/claim", ['workers' => ['Budi Eng']])
            ->assertStatus(422);

        // Pending -> Resume (Claim -> In Progress) with required close_reason succeeds
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/claim", [
                'workers'      => ['Budi Eng'],
                'close_reason' => 'Baut stainless sudah tiba di gudang',
            ])
            ->assertOk();

        // In Progress -> Resolve succeeds and preserves pending history with close_reason
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/resolve", [
                'note'          => 'Baut terpasang dan pagar kokoh',
                'final_workers' => ['Budi Eng'],
            ])
            ->assertOk();

        $issue->refresh();
        $this->assertSame('resolved', $issue->status);
        $this->assertCount(1, $issue->pending_history);
        $this->assertSame('Menunggu baut stainless', $issue->pending_history[0]['reason']);
        $this->assertSame('Baut stainless sudah tiba di gudang', $issue->pending_history[0]['close_reason']);
        $this->assertNotEmpty($issue->pending_history[0]['started_at']);
        $this->assertNotEmpty($issue->pending_history[0]['ended_at']);
    }

    public function test_collaborator_from_other_department_cannot_manage_issue(): void
    {
        Http::fake(['*' => Http::response(['success' => true], 200)]);

        $eng = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'staff_name'      => 'Budi Eng',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);
        $hk = User::factory()->create([
            'role'            => 'department',
            'department'      => 'HK',
            'staff_name'      => 'Sari HK',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'location'           => 'TPI - Restoran & Kantor',
            'title'              => 'AC bocor',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Staff GR',
            'reporter_dept'      => 'GR',
            'status'             => 'open',
            'last_progress_at'   => now(),
        ]);

        // Engineer adds HK collaborator while claiming
        $this->actingAs($eng)
            ->postJson("/lapangan/issues/{$issue->id}/claim", [
                'workers' => ['Budi Eng', 'Sari HK'],
            ])
            ->assertOk();

        // HK collaborator remains unauthorized to mutate issue workflow
        $this->actingAs($hk)
            ->postJson("/lapangan/issues/{$issue->id}/progress", ['comment' => 'Update dari HK'])
            ->assertStatus(403);

        $this->actingAs($hk)
            ->postJson("/lapangan/issues/{$issue->id}/resolve", [
                'note'          => 'Selesai dari HK',
                'final_workers' => ['Sari HK'],
            ])
            ->assertStatus(403);
    }

    public function test_universal_outbox_queues_all_non_otp_notifications_with_72h_ttl_and_skips_stale_reminders(): void
    {
        Carbon::setTestNow(Carbon::create(2026, 12, 22, 10, 0, 0, 'Asia/Jakarta'));

        // Bot offline (503)
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => false, 'error' => 'Socket closed'], 503),
            '*'                       => Http::response(['success' => false], 503),
        ]);

        $spv = User::factory()->create([
            'role'                    => 'department',
            'department'              => 'Engineer',
            'is_hod'                  => true,
            'hod_title'               => 'Supervisor Engineer',
            'staff_name'              => 'Spv Budi',
            'whatsapp_number'         => '081211112222',
            'notify_whatsapp_tickets' => true,
            'approval_status'         => 'approved',
            'is_active'               => true,
        ]);

        $admin = User::factory()->create([
            'role'                    => 'admin',
            'staff_name'              => 'Admin Phillip',
            'whatsapp_number'         => '081233334444',
            'notify_whatsapp_tickets' => true,
            'approval_status'         => 'approved',
            'is_active'               => true,
        ]);

        // 1. Escalation ticket (4h idle -> queues 1h SPV + 3h Owner)
        $activeIssue = LeanIssue::create([
            'location'           => 'TPI - Pool',
            'title'              => 'Pompa kolam mati',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Staff GR',
            'reporter_dept'      => 'GR',
            'status'             => 'open',
            'last_progress_at'   => now()->subHours(4),
            'created_at'         => now()->subHours(4),
        ]);

        // 2. Stale ticket that gets resolved before bot comes online
        $resolvedLaterIssue = LeanIssue::create([
            'location'           => 'TPI - Spa Pavillion',
            'title'              => 'Kran spa rembes',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Staff Spa',
            'reporter_dept'      => 'GR',
            'status'             => 'in_progress',
            'last_progress_at'   => now()->subHours(2),
            'created_at'         => now()->subHours(2),
        ]);

        // Run cron twice while bot is offline — must queue once and NOT duplicate
        Artisan::call('lean:check-escalations');
        Artisan::call('lean:check-escalations');

        $this->assertSame(1, PendingWhatsappNotification::where('lean_issue_id', $activeIssue->id)->where('event_type', 'escalation_1h')->count());
        $this->assertSame(1, PendingWhatsappNotification::where('lean_issue_id', $activeIssue->id)->where('event_type', 'escalation_owner')->count());
        $this->assertSame(1, PendingWhatsappNotification::where('lean_issue_id', $resolvedLaterIssue->id)->where('event_type', 'escalation_1h')->count());

        // Verify TTL is 72 hours (3 days)
        $sample = PendingWhatsappNotification::where('lean_issue_id', $activeIssue->id)->where('event_type', 'escalation_1h')->firstOrFail();
        $this->assertSame(72, (int) round($sample->event_occurred_at->diffInHours($sample->expires_at)));

        // 3. Delete request WA to Admin -> queued
        $this->actingAs($spv)
            ->postJson("/lapangan/issues/{$activeIssue->id}/request-delete", [
                'reason' => 'Salah buat laporan ganda di area kolam',
            ])
            ->assertOk();
        $this->assertSame(1, PendingWhatsappNotification::where('event_type', 'delete_request_admin')->where('status', 'pending')->count());

        // 4. Group WA message -> queued with channel='group'
        $groupSent = TicketNotificationService::sendWhatsAppGroup([
            'message'           => 'Pesan grup tertunda untuk Engineer',
            'targetDepartments' => ['Engineer'],
        ], true, 'group_created', $activeIssue->id);
        $this->assertFalse($groupSent);
        $this->assertDatabaseHas('pending_whatsapp_notifications', [
            'channel'       => 'group',
            'event_type'    => 'group_created',
            'lean_issue_id' => $activeIssue->id,
            'status'        => 'pending',
        ]);

        // 5. OTP login -> NEVER queued!
        $otpSent = LoginOtpController::initiateChallenge(Request::create('/login', 'POST'), $admin, false);
        $this->assertFalse($otpSent);
        $this->assertSame(0, PendingWhatsappNotification::where('event_type', 'login_otp')->count());

        // Resolve second ticket before bot comes back online
        $resolvedLaterIssue->status = 'resolved';
        $resolvedLaterIssue->resolved_at = now();
        $resolvedLaterIssue->save();

        // Add an old queued notification (> 72h) that MUST expire and NOT be sent
        $expired = PendingWhatsappNotification::create([
            'lean_issue_id'     => $activeIssue->id,
            'event_type'        => 'direct',
            'channel'           => 'direct',
            'phone'             => '081299998888',
            'message'           => 'Pesan sangat lama',
            'event_occurred_at' => now()->subHours(80),
            'status'            => 'pending',
            'attempts'          => 1,
            'expires_at'        => now()->subHours(8),
        ]);

        // Bot reconnects 2 hours later -> flush
        Carbon::setTestNow(Carbon::create(2026, 12, 22, 12, 0, 0, 'Asia/Jakarta'));
        $directSent = [];
        $groupSentPayloads = [];
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake(function ($request) use (&$directSent, &$groupSentPayloads) {
            if (str_ends_with($request->url(), '/notify-direct')) {
                $directSent[] = $request['message'] ?? '';
            } elseif (str_ends_with($request->url(), '/notify')) {
                $groupSentPayloads[] = $request->data();
            }
            return Http::response(['success' => true], 200);
        });

        $result = app(ReporterWhatsAppOutboxService::class)->flushPending(50, 0);

        $this->assertSame(4, $result['sent']); // spv 1h, owner 3h, admin delete req, group created
        $this->assertSame(1, $result['stale_skipped']); // resolvedLaterIssue escalation_1h
        $this->assertSame(1, $result['failed']); // >72h expired

        $this->assertCount(3, $directSent);
        $this->assertCount(1, $groupSentPayloads);
        $this->assertStringContainsString('Waktu Kejadian:', $groupSentPayloads[0]['message']);
        $this->assertSame('failed', $expired->fresh()->status);

        Carbon::setTestNow();
    }
}
