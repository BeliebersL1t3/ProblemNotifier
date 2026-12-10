<?php

namespace Tests\Feature;

use App\Console\Commands\CheckLeanIssueEscalationsCommand;
use App\Models\DashboardNotification;
use App\Models\LeanIssue;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\GoogleSheetsSyncService;
use App\Services\LeanSheetDirectService;
use App\Services\WebPushService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ReporterDrivenWorkflowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'services.bot.api_key'                  => 'test-bot-secret',
            'services.bot.port'                     => 3000,
            'services.bot.owner_whatsapp'           => '08113861133',
            'telunas.google_sheets.sync_enabled'    => false,
        ]);

        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        $sheetMock = $this->createMock(LeanSheetDirectService::class);
        $sheetMock->method('syncSingleIssue')->willReturn(true);
        $sheetMock->method('deleteSingleIssue')->willReturn(true);
        $sheetMock->method('syncIssueTransfer')->willReturn(true);
        $this->app->instance(LeanSheetDirectService::class, $sheetMock);

        $gasMock = $this->createMock(GoogleSheetsSyncService::class);
        $gasMock->method('syncIssue')->willReturn(true);
        $this->app->instance(GoogleSheetsSyncService::class, $gasMock);
    }

    private function makeUser(string $role, ?string $dept, string $name, string $phone): User
    {
        return User::factory()->create([
            'name'                    => $name,
            'staff_name'              => $name,
            'role'                    => $role,
            'department'              => $dept,
            'whatsapp_number'         => $phone,
            'notify_whatsapp_tickets' => true,
            'is_active'               => true,
            'approval_status'         => 'approved',
            'permissions'             => [
                'can_view_all_departments' => $role === 'admin',
                'can_manage_issues'        => true,
                'can_export_reports'       => true,
            ],
        ]);
    }

    public function test_cross_dept_report_locks_reporter_starts_open_and_sends_2a_receipt_dm_and_group(): void
    {
        $hkUser = $this->makeUser('department', 'HK', 'Siti HK', '081234567102');

        $this->actingAs($hkUser)->postJson('/lapangan/issues', [
            'location'           => 'TBR - Villa 05',
            'title'              => 'Pipa bocor',
            'description'        => 'Air keluar dari bawah wastafel',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Spoofed Name',
            'reporter_dept'      => 'IT',
            'reporter_phone'     => '089999999999',
        ])->assertStatus(200);

        $issue = LeanIssue::latest('id')->firstOrFail();
        $this->assertSame('open', $issue->status);
        $this->assertSame($hkUser->id, $issue->reporter_user_id);
        $this->assertSame('Siti HK', $issue->reporter_name);
        $this->assertSame('HK', $issue->reporter_dept);
        $this->assertSame('081234567102', $issue->reporter_phone);
        $this->assertNull($issue->claimed_by_name);
        $this->assertSame(['Engineer'], $issue->target_departments);

        Http::assertSent(fn ($req) => str_ends_with($req->url(), '/notify-direct')
            && ($req['phone'] ?? '') === '6281234567102'
            && str_contains($req['message'] ?? '', '*Departemen Penangan:* Engineer')
            && !str_contains($req['message'] ?? '', 'Penerima Laporan:'));

        Http::assertSent(fn ($req) => str_ends_with($req->url(), '/notify')
            && ($req['departments'] ?? []) === ['Engineer']
            && !str_contains($req['message'] ?? '', 'Dicatat Oleh:'));
    }

    public function test_self_dept_report_skips_reporter_dm_until_transferred_to_another_department(): void
    {
        $engReporter = $this->makeUser('department', 'Engineer', 'Wawan Eng', '081234567101');
        $engHandler = $this->makeUser('department', 'Engineer', 'Budi Eng', '081234567109');
        $itHandler = $this->makeUser('department', 'IT', 'Rian IT', '081234567105');

        $this->actingAs($engReporter)->postJson('/lapangan/issues', [
            'location'           => 'TPI - Jetty',
            'title'              => 'Kabel lampu dermaga longgar',
            'description'        => 'Perlu pengecekan panel',
            'target_departments' => ['Engineer'],
        ])->assertStatus(200);

        $issue = LeanIssue::latest('id')->firstOrFail();
        $this->assertSame('open', $issue->status);

        // Self-dept create sends group WA but 0 DM to reporter
        Http::assertSent(fn ($req) => str_ends_with($req->url(), '/notify'));
        Http::assertNotSent(fn ($req) => str_ends_with($req->url(), '/notify-direct'));

        // Self-dept claim/progress/pending/resolve also send 0 DM to reporter
        $this->actingAs($engHandler)->postJson("/lapangan/issues/{$issue->id}/claim", [
            'workers' => ['Budi Eng'],
        ])->assertStatus(200);

        $this->actingAs($engHandler)->postJson("/lapangan/issues/{$issue->id}/progress", [
            'comment' => 'Sedang memeriksa panel',
            'workers' => ['Budi Eng'],
        ])->assertStatus(200);

        Http::assertNotSent(fn ($req) => str_ends_with($req->url(), '/notify-direct'));

        // Transfer to IT -> once accepted by IT, reporter_dept (Engineer) != target_dept (IT) so DMs resume!
        $this->actingAs($engHandler)->postJson("/lapangan/issues/{$issue->id}/transfer", [
            'to_department' => 'IT',
            'reason'        => 'Masalah modul jaringan Smart Lighting milik IT',
        ])->assertStatus(200);

        $this->actingAs($itHandler)->postJson("/lapangan/issues/{$issue->id}/transfer/accept")->assertStatus(200);

        $this->actingAs($itHandler)->postJson("/lapangan/issues/{$issue->id}/claim", [
            'workers' => ['Rian IT'],
        ])->assertStatus(200);

        Http::assertSent(fn ($req) => str_ends_with($req->url(), '/notify-direct')
            && ($req['phone'] ?? '') === '6281234567101'
            && str_contains($req['message'] ?? '', 'Mulai Dikerjakan'));
    }

    public function test_reporter_edit_enforces_open_status_locked_title_2_edits_and_non_resetting_30_min_window(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-10 10:00:00', 'Asia/Jakarta'));

        $hkUser = $this->makeUser('department', 'HK', 'Siti HK', '081234567102');
        $engUser = $this->makeUser('department', 'Engineer', 'Budi Eng', '081234567101');
        $adminUser = $this->makeUser('admin', 'Admin', 'Admin Telunas', '08113861133');

        $issue = LeanIssue::create([
            'reporter_user_id'   => $hkUser->id,
            'reporter_name'      => 'Siti HK',
            'reporter_dept'      => 'HK',
            'reporter_phone'     => '081234567102',
            'target_departments' => ['Engineer'],
            'location'           => 'TBR - Villa 10',
            'title'              => 'Kran shower bocor',
            'description'        => 'Tetesan pelan',
            'status'             => 'open',
            'edit_count'         => 0,
            'edit_history'       => [],
        ]);

        // Non-reporter (target dept & Admin) cannot edit via /edit
        $this->actingAs($engUser)->postJson("/lapangan/issues/{$issue->id}/edit", [
            'location'    => 'TBR - Villa 11',
            'description' => 'Dicoba oleh Engineer',
        ])->assertStatus(403);

        $this->actingAs($adminUser)->postJson("/lapangan/issues/{$issue->id}/edit", [
            'location'    => 'TBR - Villa 11',
            'description' => 'Dicoba oleh Admin',
        ])->assertStatus(403);

        // Changing title is rejected (422)
        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue->id}/edit", [
            'title'       => 'Judul Diubah',
            'location'    => 'TBR - Villa 11',
            'description' => 'Updated desc',
        ])->assertStatus(422);

        // Edit #1 at minute 15 -> allowed; sends ONLY group notification (General + Location + HK + Engineer), NO reporter DM
        Carbon::setTestNow(Carbon::parse('2026-12-10 10:15:00', 'Asia/Jakarta'));
        $fakeImg = UploadedFile::fake()->image('updated_photo.jpg');
        $this->actingAs($hkUser)->post("/lapangan/issues/{$issue->id}/edit", [
            'location'    => 'TBR - Villa 12',
            'description' => 'Aliran makin deras di kamar mandi utama',
            'image'       => $fakeImg,
        ], ['Accept' => 'application/json'])->assertStatus(200);

        $issue->refresh();
        $this->assertSame(1, $issue->edit_count);
        $this->assertSame('TBR - Villa 12', $issue->location);
        $this->assertSame('Aliran makin deras di kamar mandi utama', $issue->description);
        $this->assertNotNull($issue->image_url);
        $this->assertCount(1, $issue->edit_history);

        Http::assertNotSent(fn ($req) => str_ends_with($req->url(), '/notify-direct'));

        Http::assertSent(function ($req) {
            $depts = $req['departments'] ?? [];
            return str_ends_with($req->url(), '/notify')
                && ($req['includeGeneral'] ?? false) === true
                && ($req['includeLocation'] ?? false) === true
                && in_array('Engineer', $depts, true)
                && in_array('HK', $depts, true)
                && str_contains($req['message'] ?? '', 'EDIT 1/2');
        });

        // After 30 min from created_at (even though only 20 min since edit #1!) -> Edit #2 MUST fail with 422
        Carbon::setTestNow(Carbon::parse('2026-12-10 10:35:00', 'Asia/Jakarta'));
        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue->id}/edit", [
            'location'    => 'TBR - Villa 12',
            'description' => 'Terlambat melewati 30 menit',
        ])->assertStatus(422);

        // Fresh ticket for testing max 2 edits limit AND non-open blocking
        Carbon::setTestNow(Carbon::parse('2026-12-10 11:00:00', 'Asia/Jakarta'));
        $this->actingAs($hkUser)->postJson('/lapangan/issues', [
            'location'           => 'TPI - Resto',
            'title'              => 'Lampu teras mati',
            'description'        => 'Lampu sebelah kiri',
            'target_departments' => ['Engineer'],
        ])->assertStatus(200);
        $issue2 = LeanIssue::latest('id')->firstOrFail();

        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue2->id}/edit", [
            'location'    => 'TPI - Resto',
            'description' => 'Edit ke-1',
        ])->assertStatus(200);
        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue2->id}/edit", [
            'location'    => 'TPI - Resto',
            'description' => 'Edit ke-2',
        ])->assertStatus(200);
        // 3rd edit rejected
        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue2->id}/edit", [
            'location'    => 'TPI - Resto',
            'description' => 'Edit ke-3',
        ])->assertStatus(422);

        // Claimed ticket (in_progress) blocks edit even at edit_count = 0 within 5 minutes
        Carbon::setTestNow(Carbon::parse('2026-12-10 11:05:00', 'Asia/Jakarta'));
        $this->actingAs($hkUser)->postJson('/lapangan/issues', [
            'location'           => 'TPI - Dermaga',
            'title'              => 'Lantai kayu goyang',
            'description'        => 'Ujung kiri',
            'target_departments' => ['Engineer'],
        ])->assertStatus(200);
        $issue3 = LeanIssue::latest('id')->firstOrFail();

        $this->actingAs($engUser)->postJson("/lapangan/issues/{$issue3->id}/claim", [
            'workers' => ['Budi Eng'],
        ])->assertStatus(200);

        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue3->id}/edit", [
            'location'    => 'TPI - Dermaga',
            'description' => 'Coba edit setelah diklaim',
        ])->assertStatus(422);

        Carbon::setTestNow();
    }

    public function test_admin_delete_notifies_both_target_and_reporter_departments(): void
    {
        $hkUser = $this->makeUser('department', 'HK', 'Siti HK', '081234567102');
        $adminUser = $this->makeUser('admin', 'Admin', 'Admin Telunas', '08113861133');

        $issue = LeanIssue::create([
            'reporter_user_id'   => $hkUser->id,
            'reporter_name'      => 'Siti HK',
            'reporter_dept'      => 'HK',
            'reporter_phone'     => '081234567102',
            'target_departments' => ['Engineer'],
            'location'           => 'TBR - Villa 09',
            'title'              => 'Salah input foto',
            'description'        => 'Foto blur',
            'status'             => 'open',
        ]);

        // HK reporter cannot delete directly
        $this->actingAs($hkUser)->deleteJson("/lapangan/issues/{$issue->id}", [
            'deletion_reason' => 'Mau hapus sendiri',
        ])->assertStatus(403);

        // Admin deletes and sends group alert to Engineer + HK AND DM to Siti HK
        $this->actingAs($adminUser)->deleteJson("/lapangan/issues/{$issue->id}", [
            'deletion_reason' => 'Permintaan pelapor karena salah foto',
        ])->assertStatus(200);

        $this->assertSoftDeleted('lean_issues', ['id' => $issue->id]);

        Http::assertSent(function ($req) {
            $depts = $req['departments'] ?? [];
            return str_ends_with($req->url(), '/notify')
                && ($req['departmentOnly'] ?? false) === true
                && in_array('Engineer', $depts, true)
                && in_array('HK', $depts, true)
                && str_contains($req['message'] ?? '', 'TIKET DIHAPUS OLEH ADMIN');
        });

        Http::assertSent(fn ($req) => str_ends_with($req->url(), '/notify-direct')
            && ($req['phone'] ?? '') === '6281234567102'
            && str_contains($req['message'] ?? '', 'Laporan Dihapus oleh Admin'));
    }

    public function test_escalation_timer_pauses_when_pending_transfer_is_active(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-10 14:00:00', 'Asia/Jakarta'));

        $this->makeUser('admin', 'Admin', 'Admin Telunas', '08113861133');

        // Ticket aged 4 hours WITH pending_transfer -> paused, must NOT escalate
        $appTz = config('app.timezone', 'UTC');
        $pausedTicket = LeanIssue::create([
            'location'           => 'TBR - Office',
            'title'              => 'Salah departemen sedang proses transfer',
            'description'        => 'Dialihkan dari HK ke IT',
            'target_departments' => ['HK'],
            'reporter_name'      => 'Siti HK',
            'reporter_dept'      => 'HK',
            'status'             => 'open',
            'pending_transfer'   => [
                'from_department' => 'HK',
                'to_department'   => 'IT',
                'requested_by'    => 'Siti HK',
                'requested_at'    => Carbon::now('Asia/Jakarta')->subHour()->toIso8601String(),
                'reason'          => 'Masalah jaringan Wi-Fi',
            ],
            'last_progress_at'   => Carbon::now($appTz)->subHours(4),
        ]);

        // Control ticket aged 4 hours WITHOUT pending_transfer -> MUST escalate to Supervisor & Owner
        $normalTicket = LeanIssue::create([
            'location'           => 'TPI - Villa 01',
            'title'              => 'Kunci pintu rusak',
            'description'        => 'Macet total',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Wayan GR',
            'reporter_dept'      => 'GR',
            'status'             => 'open',
            'pending_transfer'   => null,
            'last_progress_at'   => Carbon::now($appTz)->subHours(4),
        ]);

        $this->artisan(CheckLeanIssueEscalationsCommand::class)->assertExitCode(0);

        $pausedTicket->refresh();
        $normalTicket->refresh();

        $this->assertNull($pausedTicket->group_escalated_at);
        $this->assertNull($pausedTicket->owner_escalated_at);

        $this->assertNotNull($normalTicket->group_escalated_at);
        $this->assertNotNull($normalTicket->owner_escalated_at);

        Carbon::setTestNow();
    }

    public function test_request_delete_enforces_authorization_validation_cooldown_and_notifies_admins(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-10 11:00:00', 'Asia/Jakarta'));

        $hkUser = $this->makeUser('department', 'HK', 'Siti HK', '081234567102');
        $engUser = $this->makeUser('department', 'Engineer', 'Budi Eng', '081234567101');
        $kitchenUser = $this->makeUser('department', 'Kitchen', 'Dedi Kitchen', '081234567103');
        $admin1 = $this->makeUser('admin', 'Admin', 'Admin Satu', '08113861133');
        $this->makeUser('admin', 'Admin', 'Admin Dua (Same Phone)', '628113861133');
        $this->makeUser('admin', 'Admin', 'Admin Tiga', '081122334455');

        $issue = LeanIssue::create([
            'reporter_user_id'   => $hkUser->id,
            'reporter_name'      => 'Siti HK',
            'reporter_dept'      => 'HK',
            'reporter_phone'     => '081234567102',
            'target_departments' => ['Engineer'],
            'location'           => 'TBR - Villa 08',
            'title'              => 'Salah input lokasi',
            'description'        => 'Harusnya tidak dilaporkan',
            'status'             => 'open',
        ]);

        // Unrelated department cannot request delete (403)
        $this->actingAs($kitchenUser)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'Saya departemen lain ingin hapus',
        ])->assertStatus(403);
        Http::assertNothingSent();

        // Admin cannot use request-delete (422, Admin deletes directly)
        $this->actingAs($admin1)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'Admin langsung hapus saja',
        ])->assertStatus(422);

        // Short reason rejected (422)
        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'abcd',
        ])->assertStatus(422);

        // Reporter submits valid deletion request -> 200, logs timeline, audit, dashboard notif, & 2 deduplicated WA DMs
        $res = $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'Laporan duplikat dengan tiket sebelumnya',
        ]);
        $res->assertStatus(200)
            ->assertJson([
                'success'       => true,
                'wa_sent_count' => 2,
                'admin_count'   => 2,
            ]);

        $issue->refresh();
        $deleteReqLogs = collect($issue->progress_logs ?? [])->where('type', 'delete_requested');
        $this->assertCount(1, $deleteReqLogs);
        $this->assertSame($hkUser->id, $deleteReqLogs->first()['actor_user_id']);

        $this->assertDatabaseHas('dashboard_notifications', [
            'role_target' => 'admin',
            'type'        => 'issue_delete_request',
        ]);
        $this->assertSame(1, DashboardNotification::where('type', 'issue_delete_request')->count());
        $this->assertSame(1, UserAuditLog::where('action', 'ISSUE_DELETE_REQUESTED')->count());

        $directCalls = collect(Http::recorded())
            ->filter(fn ($pair) => str_ends_with($pair[0]->url(), '/notify-direct'))
            ->values();
        $this->assertCount(2, $directCalls);
        $this->assertSame(['628113861133', '6281122334455'], $directCalls->map(fn ($p) => $p[0]['phone'])->all());
        $this->assertStringContainsString('PENGAJUAN HAPUS TIKET KE ADMIN', $directCalls[0][0]['message']);

        // Same user re-requesting within 10 minutes is blocked by cooldown (422)
        Carbon::setTestNow(Carbon::parse('2026-12-10 11:02:00', 'Asia/Jakarta'));
        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'Kirim ulang lagi dalam 2 menit',
        ])->assertStatus(422);

        // Target department user CAN independently submit request (different actor)
        $this->actingAs($engUser)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'Konfirmasi dari Engineer memang duplikat',
        ])->assertStatus(200);

        // After 11 minutes, original reporter can submit again if ticket is still open
        Carbon::setTestNow(Carbon::parse('2026-12-10 11:11:00', 'Asia/Jakarta'));
        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'Follow up penghapusan tiket',
        ])->assertStatus(200);

        $issue->refresh();
        $this->assertCount(3, collect($issue->progress_logs ?? [])->where('type', 'delete_requested'));

        Carbon::setTestNow();
    }

    public function test_admin_can_reject_delete_request_notifies_requester_and_allows_clarified_resubmit(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-10 12:00:00', 'Asia/Jakarta'));

        $hkUser = $this->makeUser('department', 'HK', 'Siti HK', '081234567102');
        $engUser = $this->makeUser('department', 'Engineer', 'Budi Eng', '081234567101');
        $adminUser = $this->makeUser('admin', 'Admin', 'Admin Telunas', '08113861133');

        $issue = LeanIssue::create([
            'reporter_user_id'   => $hkUser->id,
            'reporter_name'      => 'Siti HK',
            'reporter_dept'      => 'HK',
            'reporter_phone'     => '081234567102',
            'target_departments' => ['Engineer'],
            'location'           => 'TBR - Villa 04',
            'title'              => 'AC ruang tamu tidak dingin',
            'description'        => 'Sudah dicek sekilas',
            'status'             => 'open',
        ]);

        // Verify structured Web Push payload builder for Admin delete request alerts
        $pushPayload = WebPushService::buildDeleteRequestPayload(
            'ENG-001',
            'AC ruang tamu tidak dingin',
            'Siti HK',
            'HK',
            'Salah input tiket'
        );
        $this->assertStringContainsString('Pengajuan Hapus Tiket #ENG-001', $pushPayload['title']);
        $this->assertStringContainsString('Siti HK (HK)', $pushPayload['body']);
        $this->assertTrue($pushPayload['requireInteraction']);
        $this->assertSame('/?focus=ENG-001', $pushPayload['data']['url']);
        $this->assertSame('issue_delete_request', $pushPayload['data']['type']);

        // Non-admin cannot reject delete requests (403)
        $this->actingAs($engUser)->postJson("/lapangan/issues/{$issue->id}/reject-delete-request", [
            'reason' => 'Ditolak bukan admin',
        ])->assertStatus(403);

        // Admin rejecting when there is NO pending delete request fails cleanly (422)
        $this->actingAs($adminUser)->postJson("/lapangan/issues/{$issue->id}/reject-delete-request", [
            'reason' => 'Belum ada pengajuan masuk',
        ])->assertStatus(422);

        // Reporter submits deletion request (returns webpush_sent_count key cleanly)
        $reqRes = $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'Salah input tiket',
        ]);
        $reqRes->assertStatus(200)
            ->assertJsonStructure(['success', 'message', 'wa_sent_count', 'admin_count', 'webpush_sent_count', 'issue']);

        // Admin short rejection reason rejected (422)
        $this->actingAs($adminUser)->postJson("/lapangan/issues/{$issue->id}/reject-delete-request", [
            'reason' => 'No',
        ])->assertStatus(422);

        // Reset HTTP recordings before rejection call so we isolate the rejection DM
        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*'                       => Http::response(['success' => true], 200),
        ]);

        // Admin rejects with valid reason -> 200
        Carbon::setTestNow(Carbon::parse('2026-12-10 12:01:00', 'Asia/Jakarta'));
        $rejRes = $this->actingAs($adminUser)->postJson("/lapangan/issues/{$issue->id}/reject-delete-request", [
            'reason' => 'Tiket masih valid dan sudah dijadwalkan ke Engineer',
        ]);
        $rejRes->assertStatus(200)
            ->assertJson([
                'success' => true,
                'wa_sent' => true,
            ]);

        $issue->refresh();
        $rejLogs = collect($issue->progress_logs ?? [])->where('type', 'delete_rejected');
        $this->assertCount(1, $rejLogs);
        $this->assertSame($adminUser->id, $rejLogs->first()['actor_user_id']);
        $this->assertSame('Tiket masih valid dan sudah dijadwalkan ke Engineer', $rejLogs->first()['rejection_reason']);

        $this->assertDatabaseHas('dashboard_notifications', [
            'user_id' => $hkUser->id,
            'type'    => 'issue_delete_rejected',
        ]);
        $this->assertSame(1, UserAuditLog::where('action', 'ISSUE_DELETE_REQUEST_REJECTED')->count());

        $directCalls = collect(Http::recorded())
            ->filter(fn ($pair) => str_ends_with($pair[0]->url(), '/notify-direct'))
            ->values();
        $this->assertCount(1, $directCalls);
        $this->assertSame('6281234567102', $directCalls[0][0]['phone']);
        $this->assertStringContainsString('PENGAJUAN HAPUS TIKET DITOLAK ADMIN', $directCalls[0][0]['message']);

        // Admin trying to reject again when no active request remains -> 422
        $this->actingAs($adminUser)->postJson("/lapangan/issues/{$issue->id}/reject-delete-request", [
            'reason' => 'Tolak dua kali',
        ])->assertStatus(422);

        // Reporter can immediately submit a clarified delete request within 2 minutes (cooldown reset after Admin rejection)
        Carbon::setTestNow(Carbon::parse('2026-12-10 12:02:00', 'Asia/Jakarta'));
        $this->actingAs($hkUser)->postJson("/lapangan/issues/{$issue->id}/request-delete", [
            'reason' => 'Klarifikasi: ternyata tamu check-out dan AC sudah diganti unit baru',
        ])->assertStatus(200);

        $issue->refresh();
        $this->assertCount(2, collect($issue->progress_logs ?? [])->where('type', 'delete_requested'));
        $this->assertCount(1, collect($issue->progress_logs ?? [])->where('type', 'delete_rejected'));

        Carbon::setTestNow();
    }
}
