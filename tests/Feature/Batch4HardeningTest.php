<?php

namespace Tests\Feature;

use App\Models\LeanIssue;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\AuditSheetService;
use App\Services\GoogleSheetsSyncService;
use App\Services\LeanSheetDirectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class Batch4HardeningTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Config::set('services.bot.api_key', 'test-bot-secret');
        Config::set('services.bot.port', 3000);

        Http::fake([
            '*' => Http::response(['status' => 'success', 'success' => true], 200),
        ]);

        $this->mock(AuditSheetService::class, function ($mock) {
            $mock->shouldReceive('appendLog')->andReturn(true);
        });

        $this->mock(GoogleSheetsSyncService::class, function ($mock) {
            $mock->shouldReceive('syncIssue')->andReturn(true);
            $mock->shouldReceive('syncAll')->andReturn(['success' => true, 'message' => 'Synced']);
        });

        $this->mock(LeanSheetDirectService::class, function ($mock) {
            $mock->shouldReceive('syncSingleIssue')->andReturn(true);
            $mock->shouldReceive('deleteSingleIssue')->andReturn(true);
            $mock->shouldReceive('syncIssueTransfer')->andReturn(true);
            $mock->shouldReceive('syncAllIssues')->andReturn(['success' => true, 'total_issues' => 4]);
            $mock->shouldReceive('connectYearlySpreadsheet')->andReturn(['success' => true, 'message' => 'Connected']);
            $mock->shouldReceive('getYearlySpreadsheets')->andReturn([
                '2027' => ['year' => 2027, 'spreadsheet_id' => 'sheet_2027_xyz', 'url' => 'https://docs.google.com/spreadsheets/d/sheet_2027_xyz/edit'],
            ]);
        });
    }

    public function test_deactivated_user_is_logged_out_from_dashboard_and_blocked_on_json_endpoints(): void
    {
        $deactivated = User::factory()->create([
            'role'       => 'department',
            'department' => 'Engineering',
            'is_active'  => false,
        ]);

        $webResponse = $this->actingAs($deactivated)->get('/');
        $webResponse->assertRedirect(route('login'));
        $this->assertGuest();

        // Re-authenticate as the deactivated user to verify JSON endpoints reject with 403
        $notifResponse = $this->actingAs($deactivated)->getJson('/notifications');
        $notifResponse->assertStatus(403)
            ->assertJson(['success' => false]);

        $issueResponse = $this->actingAs($deactivated)->postJson('/lapangan/issues', [
            'location'      => 'TPI Lobby',
            'title'         => 'Test Deactivated Block',
            'reporter_name' => 'Test User',
        ]);
        $issueResponse->assertStatus(403)
            ->assertJson(['success' => false]);
    }

    public function test_non_admin_cannot_delete_resolved_issue_but_admin_can(): void
    {
        $staff = User::factory()->create([
            'role'       => 'department',
            'department' => 'Engineering',
            'staff_name' => 'Teknisi Satu',
            'is_active'  => true,
        ]);

        $admin = User::factory()->create([
            'role'       => 'admin',
            'department' => 'IT',
            'staff_name' => 'Super Admin',
            'is_active'  => true,
        ]);

        $issue = LeanIssue::create([
            'location'           => 'TBR Villa 2',
            'title'              => 'Keran Bocor',
            'target_departments' => ['Engineering'],
            'reporter_name'      => 'Housekeeping Staff',
            'status'             => 'resolved',
            'resolved_by_name'   => 'Teknisi Satu',
            'resolved_at'        => now(),
            'resolution_note'    => 'Seal diganti',
        ]);

        $staffDelete = $this->actingAs($staff)->deleteJson("/lapangan/issues/{$issue->id}", [
            'deletion_reason' => 'Alasan test staff',
        ]);
        $staffDelete->assertStatus(403)
            ->assertJson(['success' => false]);
        $this->assertNull($issue->fresh()->deleted_at);

        $adminDelete = $this->actingAs($admin)->deleteJson("/lapangan/issues/{$issue->id}", [
            'deletion_reason' => 'Pembersihan tiket testing',
        ]);
        $adminDelete->assertStatus(200)
            ->assertJson(['success' => true]);
        $this->assertSoftDeleted('lean_issues', ['id' => $issue->id]);
    }

    public function test_cross_department_store_prevents_auto_claim_and_auto_acc_spoofing(): void
    {
        $engStaff = User::factory()->create([
            'role'       => 'department',
            'department' => 'Engineering',
            'staff_name' => 'Eng Reporter',
            'is_active'  => true,
        ]);

        $response = $this->actingAs($engStaff)->post('/lapangan/issues', [
            'location'           => 'TPI Room 12',
            'title'              => 'Sprei Perlu Diganti',
            'target_departments' => ['Housekeeping'],
            'reporter_name'      => 'Eng Reporter',
            'start_in_progress'  => '1',
            'assigned_workers'   => 'Spoofed HK Worker',
        ]);

        $response->assertSessionHasNoErrors();

        $issue = LeanIssue::where('title', 'Sprei Perlu Diganti')->firstOrFail();
        $this->assertSame(['HK'], $issue->target_departments);
        $this->assertSame('open', $issue->status);
        $this->assertNull($issue->claimed_by_name);
        $this->assertNull($issue->claimed_by_dept);
        $this->assertNull($issue->claimed_at);
        $this->assertFalse($issue->department_accs['HK']['is_acc'] ?? true);
        $this->assertArrayHasKey('HK', $issue->department_accs);
        $this->assertNull($issue->department_accs['HK']['acc_by']);
    }

    public function test_bot_api_blocks_claim_pending_and_resolve_on_already_resolved_issue(): void
    {
        $botKey = config('services.bot.api_key');
        if (empty($botKey)) {
            $botKey = 'test-bot-secret-key';
            Config::set('services.bot.api_key', $botKey);
        }

        $issue = LeanIssue::create([
            'location'           => 'TPI Kitchen',
            'title'              => 'Freezer Normal Kembali',
            'target_departments' => ['Engineering'],
            'reporter_name'      => 'Chef',
            'status'             => 'resolved',
            'resolved_by_name'   => 'Budi',
            'resolved_at'        => now(),
            'resolution_note'    => 'Thermostat sudah diganti',
        ]);

        $pendingRes = $this->postJson("/api/lean/issues/{$issue->id}/pending", [
            'reason' => 'Mau ditunda ulang',
            'actor'  => 'Bot User',
        ], ['X-Bot-Key' => $botKey]);

        $pendingRes->assertStatus(422)
            ->assertJson(['success' => false]);

        $claimRes = $this->postJson("/api/lean/issues/{$issue->id}/claim", [
            'taker' => 'Bot User',
        ], ['X-Bot-Key' => $botKey]);

        $claimRes->assertStatus(422)
            ->assertJson(['success' => false]);

        $resolveRes = $this->postJson("/api/lean/issues/{$issue->id}/resolve", [
            'solver'         => 'Bot User',
            'fixDescription' => 'Menimpa catatan resolusi',
        ], ['X-Bot-Key' => $botKey]);

        $resolveRes->assertStatus(422)
            ->assertJson(['success' => false]);

        $fresh = $issue->fresh();
        $this->assertSame('resolved', $fresh->status);
        $this->assertSame('Thermostat sudah diganti', $fresh->resolution_note);
    }

    public function test_user_without_can_manage_issues_permission_is_blocked_from_mutations(): void
    {
        $viewerOnly = User::factory()->create([
            'role'        => 'department',
            'department'  => 'Engineering',
            'staff_name'  => 'Viewer Only',
            'is_active'   => true,
            'permissions' => [
                'can_view_all_departments' => false,
                'can_manage_issues'        => false,
                'can_export_reports'       => true,
            ],
        ]);

        $issue = LeanIssue::create([
            'location'           => 'TPI Generator',
            'title'              => 'Oli Rembes',
            'target_departments' => ['Engineering'],
            'reporter_name'      => 'Security',
            'status'             => 'open',
        ]);

        $claimRes = $this->actingAs($viewerOnly)->postJson("/lapangan/issues/{$issue->id}/claim");
        $claimRes->assertStatus(403);

        $pendingRes = $this->actingAs($viewerOnly)->postJson("/lapangan/issues/{$issue->id}/pending", [
            'reason' => 'Unauthorized pending',
        ]);
        $pendingRes->assertStatus(403);

        $accRes = $this->actingAs($viewerOnly)->postJson("/lapangan/issues/{$issue->id}/acc", [
            'dept' => 'Engineering',
        ]);
        $accRes->assertStatus(404);

        $this->assertSame('open', $issue->fresh()->status);
    }

    public function test_cross_department_collaborator_persists_across_lifecycle_and_formats_for_spreadsheets(): void
    {
        $itUser = User::factory()->create([
            'role'       => 'department',
            'department' => 'IT',
            'staff_name' => 'Rian IT',
            'is_active'  => true,
        ]);

        $storeRes = $this->actingAs($itUser)->post('/lapangan/issues', [
            'location'           => 'Server Room',
            'title'              => 'Instalasi Kabel CCTV Collab',
            'target_departments' => ['IT'],
            'reporter_name'      => 'Rian IT',
        ]);
        $storeRes->assertSessionHasNoErrors();

        $issue = LeanIssue::where('title', 'Instalasi Kabel CCTV Collab')->firstOrFail();

        $claimRes = $this->actingAs($itUser)->postJson("/lapangan/issues/{$issue->id}/claim", [
            'workers' => ['Rian IT', 'Wawan Engineer'],
        ]);
        $claimRes->assertStatus(200);
        $issue->refresh();

        $this->assertSame(['IT'], $issue->target_departments);
        $this->assertSame(['Rian IT', 'Wawan Engineer'], $issue->initial_workers);
        $this->assertSame(['Rian IT', 'Wawan Engineer'], $issue->contributors);

        // Add another Engineering collaborator during Progress update
        $progressRes = $this->actingAs($itUser)->postJson("/lapangan/issues/{$issue->id}/progress", [
            'workers'         => ['Rian IT', 'Wawan Engineer', 'Budi Engineer'],
            'comment'         => 'Penarikan kabel oleh IT dan Engineer',
            'notify_reporter' => false,
        ]);
        $progressRes->assertStatus(200);

        // Resolve with final team (Wawan finished earlier, Rian & Budi complete it)
        $resolveRes = $this->actingAs($itUser)->postJson("/lapangan/issues/{$issue->id}/resolve", [
            'final_workers' => ['Rian IT', 'Budi Engineer'],
            'note'          => 'Selesai bareng IT dan Engineer',
        ]);
        $resolveRes->assertStatus(200);

        $fresh = $issue->fresh();
        $this->assertSame(['IT'], $fresh->target_departments);
        $this->assertSame(['Rian IT', 'Wawan Engineer'], $fresh->initial_workers);
        $this->assertSame(['Rian IT', 'Wawan Engineer', 'Budi Engineer'], $fresh->progress_workers);
        $this->assertSame('Rian IT, Budi Engineer', $fresh->resolved_by_name);
        $this->assertSame(['Rian IT', 'Wawan Engineer', 'Budi Engineer'], $fresh->contributors);

        // Direct Sheet 21-column row formatting
        $realDirectSheet = new LeanSheetDirectService();
        $row = $realDirectSheet->formatIssueRow($fresh);
        $this->assertSame('IT', $row[7]);
        $this->assertSame('Rian IT, Wawan Engineer', $row[10]);
        $this->assertSame('Rian IT, Wawan Engineer, Budi Engineer', $row[12]);
        $this->assertSame('Rian IT, Budi Engineer', $row[13]);
        $this->assertSame('Rian IT, Wawan Engineer, Budi Engineer', $row[16]);

        // Webhook payload formatting
        $realWebhookService = new GoogleSheetsSyncService();
        $payload = $realWebhookService->formatIssuePayload($fresh);
        $this->assertSame('IT', $payload['target_departments']);
        $this->assertSame('Rian IT, Wawan Engineer', $payload['initial_workers']);
        $this->assertSame('Rian IT, Wawan Engineer, Budi Engineer', $payload['progress_workers']);
        $this->assertSame('Rian IT, Budi Engineer', $payload['resolved_by']);
        $this->assertSame('Rian IT, Wawan Engineer, Budi Engineer', $payload['contributors']);
    }

    public function test_multi_department_store_only_auto_accs_creators_own_department(): void
    {
        $itUser = User::factory()->create([
            'role'       => 'department',
            'department' => 'IT',
            'staff_name' => 'Rian IT',
            'is_active'  => true,
        ]);

        // Reporter-driven workflow enforces strictly 1 target department per issue
        $multiResponse = $this->actingAs($itUser)->post('/lapangan/issues', [
            'location'           => 'TPI Lobby',
            'title'              => 'Setup Switch & Power',
            'target_departments' => ['IT', 'Engineer'],
            'reporter_name'      => 'Rian IT',
        ]);
        $multiResponse->assertSessionHasErrors('target_departments');

        // Single-department submission starts open without auto-ACC even for creator's own department
        $singleResponse = $this->actingAs($itUser)->post('/lapangan/issues', [
            'location'           => 'TPI Lobby',
            'title'              => 'Setup Switch & Power Single',
            'target_departments' => ['IT'],
            'reporter_name'      => 'Rian IT',
        ]);
        $singleResponse->assertSessionHasNoErrors();

        $issue = LeanIssue::where('title', 'Setup Switch & Power Single')->firstOrFail();
        $this->assertSame('open', $issue->status);
        $this->assertArrayHasKey('IT', $issue->department_accs);
        $this->assertFalse($issue->department_accs['IT']['is_acc'] ?? true);
        $this->assertNull($issue->department_accs['IT']['acc_by']);
    }

    public function test_destroy_requires_deletion_reason_records_audit_log_and_alerts_supervisor_on_escalated_delete(): void
    {
        $engStaff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'staff_name'      => 'Budi Eng',
            'whatsapp_number' => '081211110001',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $admin = User::factory()->create([
            'role'            => 'admin',
            'staff_name'      => 'Admin Audit',
            'whatsapp_number' => '081211110009',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        User::factory()->create([
            'role'                    => 'department',
            'department'              => 'Engineer',
            'staff_name'              => 'Spv Engineer',
            'is_hod'                  => true,
            'whatsapp_number'         => '081299990002',
            'notify_whatsapp_tickets' => true,
            'approval_status'         => 'approved',
            'is_active'               => true,
        ]);

        $escalatedIssue = LeanIssue::create([
            'location'               => 'TBR - Villa 09',
            'title'                  => 'Generator berbunyi keras',
            'target_departments'     => ['Engineer'],
            'reporter_name'          => 'Rina',
            'status'                 => 'open',
            'escalation_group_count' => 1,
        ]);

        // Non-admin staff cannot soft-delete issues (Admin-only under reporter-driven workflow)
        $this->actingAs($engStaff)
            ->deleteJson("/lapangan/issues/{$escalatedIssue->id}", [
                'deletion_reason' => 'Laporan duplikat dengan tiket ENG-021226-1',
            ])
            ->assertStatus(403);
        $this->assertNull($escalatedIssue->fresh()->deleted_at);

        // Missing or too-short deletion_reason is rejected with 422
        $this->actingAs($admin)
            ->deleteJson("/lapangan/issues/{$escalatedIssue->id}", ['deletion_reason' => 'tes'])
            ->assertStatus(422);
        $this->assertNull($escalatedIssue->fresh()->deleted_at);

        // Valid reason soft-deletes, logs ISSUE_DELETED audit entry + deleted progress log, and alerts Supervisor
        $this->actingAs($admin)
            ->deleteJson("/lapangan/issues/{$escalatedIssue->id}", [
                'deletion_reason' => 'Laporan duplikat dengan tiket ENG-021226-1',
            ])
            ->assertOk();

        $escalatedIssue->refresh();
        $this->assertSoftDeleted('lean_issues', ['id' => $escalatedIssue->id]);
        $logTypes = array_column($escalatedIssue->progress_logs ?? [], 'type');
        $this->assertContains('deleted', $logTypes);

        $audit = UserAuditLog::where('action', 'ISSUE_DELETED')->latest('id')->first();
        $this->assertNotNull($audit);
        $this->assertSame('Admin Audit', $audit->admin_name);
        $this->assertSame('Laporan duplikat dengan tiket ENG-021226-1', $audit->changes['deletion_reason'] ?? null);

        Http::assertSent(function ($req) {
            return str_ends_with($req->url(), '/notify')
                && in_array('Engineer', (array) ($req['departments'] ?? []), true)
                && str_contains((string) ($req['message'] ?? ''), 'TIKET DIHAPUS OLEH ADMIN')
                && str_contains((string) ($req['message'] ?? ''), 'Laporan duplikat dengan tiket ENG-021226-1');
        });
    }

    public function test_admin_connect_spreadsheet_and_full_sync_record_user_audit_logs(): void
    {
        $admin = User::factory()->create([
            'role'       => 'admin',
            'staff_name' => 'Master Admin',
            'is_active'  => true,
        ]);

        $this->actingAs($admin)
            ->postJson('/lapangan/spreadsheets/connect', [
                'year' => 2027,
                'url'  => 'https://docs.google.com/spreadsheets/d/sheet_2027_xyz/edit',
            ])
            ->assertOk();

        $connectLog = UserAuditLog::where('action', 'SPREADSHEET_CONNECTED')->latest('id')->first();
        $this->assertNotNull($connectLog);
        $this->assertSame(2027, $connectLog->changes['year'] ?? null);
        $this->assertSame('sheet_2027_xyz', $connectLog->changes['spreadsheet_id'] ?? null);

        $this->actingAs($admin)
            ->postJson('/lapangan/sync-sheets')
            ->assertOk();

        $syncLog = UserAuditLog::where('action', 'SHEETS_FULL_SYNC')->latest('id')->first();
        $this->assertNotNull($syncLog);
        $this->assertTrue($syncLog->changes['success'] ?? false);
        $this->assertSame(4, $syncLog->changes['total_issues'] ?? null);
    }

    public function test_bot_api_enforces_department_ownership_and_links_verified_user_when_context_provided(): void
    {
        $engStaff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'staff_name'      => 'Budi Eng Verified',
            'whatsapp_number' => '081277770001',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        User::factory()->create([
            'role'            => 'department',
            'department'      => 'HK',
            'staff_name'      => 'Sari HK Verified',
            'whatsapp_number' => '081277770002',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'location'           => 'TBR - Lobby',
            'title'              => 'Stop kontak longgar',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Rina',
            'status'             => 'open',
        ]);

        $headers = ['X-Bot-Key' => 'test-bot-secret'];

        // Cross-department group context is blocked on claim/pending/resolve/transfer
        $this->withHeaders($headers)
            ->postJson("/api/lean/issues/{$issue->id}/claim", ['source_department' => 'HK'])
            ->assertStatus(403);
        $this->withHeaders($headers)
            ->postJson("/api/lean/issues/{$issue->id}/pending", ['source_department' => 'HK', 'reason' => 'Salah grup'])
            ->assertStatus(403);
        $this->withHeaders($headers)
            ->postJson("/api/lean/issues/{$issue->id}/resolve", ['source_department' => 'HK'])
            ->assertStatus(403);

        // Matched HK sender_phone is also blocked from transferring Engineer's ticket
        $this->withHeaders($headers)
            ->postJson("/api/lean/issues/{$issue->id}/transfer", [
                'to_department'        => 'IT',
                'reason'               => 'Unauthorized group transfer',
                'transferred_by'       => 'Sari HK',
                'transferred_by_phone' => '6281277770002',
            ])
            ->assertStatus(403);

        // Owning Engineer sender_phone succeeds & attributes canonical user + actor_user_id in progress_logs
        $this->withHeaders($headers)
            ->postJson("/api/lean/issues/{$issue->id}/claim", [
                'source_department' => 'Engineer',
                'sender_phone'      => '6281277770001',
            ])
            ->assertOk();

        $issue->refresh();
        $this->assertSame('in_progress', $issue->status);
        $this->assertSame('Budi Eng Verified', $issue->claimed_by_name);
        $logs = $issue->progress_logs ?? [];
        $lastLog = end($logs);
        $this->assertSame($engStaff->id, $lastLog['actor_user_id'] ?? null);

        // Legacy calls without source_department / sender_phone remain backwards-compatible
        $this->withHeaders($headers)
            ->postJson("/api/lean/issues/{$issue->id}/resolve", [
                'solver'         => 'Budi Eng Verified',
                'fixDescription' => 'Stop kontak diganti',
            ])
            ->assertOk();

        $this->assertSame('resolved', $issue->fresh()->status);
    }

    public function test_pending_duration_accumulates_across_resume_and_resolve_and_saves_pending_history(): void
    {
        $engStaff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'staff_name'      => 'Budi Eng',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'location'           => 'TBR - Kitchen',
            'title'              => 'Chiller tidak dingin',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Chef Rudi',
            'status'             => 'open',
        ]);

        // Start working (Open -> In Progress) before Pending
        \Illuminate\Support\Carbon::setTestNow(now()->subMinutes(30));
        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/claim", ['workers' => ['Budi Eng']])
            ->assertOk();

        // Mark Pending
        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/pending", ['reason' => 'Menunggu kompresor dari Batam'])
            ->assertOk();

        // Resume 20 minutes later (+20m pending accumulated)
        \Illuminate\Support\Carbon::setTestNow(now()->addMinutes(20));
        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/claim", [
                'workers'      => ['Budi Eng'],
                'close_reason' => 'Kompresor tiba dari Batam',
            ])
            ->assertOk();

        // Second Pending window of 10 minutes
        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/pending", ['reason' => 'Tunggu freon cadangan'])
            ->assertOk();

        // Resume from second Pending back to In Progress before Resolve
        \Illuminate\Support\Carbon::setTestNow(now()->addMinutes(10));
        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/claim", [
                'workers'      => ['Budi Eng'],
                'close_reason' => 'Freon cadangan tersedia',
            ])
            ->assertOk();

        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/resolve", [
                'note'          => 'Kompresor & freon terpasang aman',
                'final_workers' => ['Budi Eng'],
            ])
            ->assertOk();

        \Illuminate\Support\Carbon::setTestNow();
        $issue->refresh();

        $this->assertSame(30, $issue->total_pending_minutes);
        $this->assertCount(2, $issue->pending_history);
        $this->assertSame('Menunggu kompresor dari Batam', $issue->pending_history[0]['reason']);
        $this->assertSame(20, $issue->pending_history[0]['duration_minutes']);
        $this->assertSame('resume', $issue->pending_history[0]['ended_via']);
        $this->assertSame('Tunggu freon cadangan', $issue->pending_history[1]['reason']);
        $this->assertSame(10, $issue->pending_history[1]['duration_minutes']);
        $this->assertSame('resume', $issue->pending_history[1]['ended_via']);
    }

    public function test_reopen_allows_admin_and_owning_hod_blocks_regular_staff_and_records_audit_log(): void
    {
        $engStaff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'staff_name'      => 'Staf Biasa',
            'is_hod'          => false,
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $engHod = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'staff_name'      => 'HOD Engineer',
            'is_hod'          => true,
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $hkHod = User::factory()->create([
            'role'            => 'department',
            'department'      => 'HK',
            'staff_name'      => 'HOD HK',
            'is_hod'          => true,
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'location'           => 'TPI - Jetty',
            'title'              => 'Lampu dermaga mati',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Siti',
            'status'             => 'resolved',
            'resolved_by_name'   => 'Staf Biasa',
            'resolved_by_dept'     => 'Engineer',
            'resolved_at'          => now()->subMinutes(10),
            'resolution_note'      => 'Bohlam diganti',
            'resolution_image_url' => '/uploads/res-proof-cycle0.jpg',
            'active_workers'       => ['Staf Biasa', 'Teknisi 2'],
        ]);

        // Regular staff & other-dept HOD are forbidden (403)
        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/reopen", ['reason' => 'Mati lagi setelah hujan'])
            ->assertStatus(403);
        $this->actingAs($hkHod)
            ->postJson("/lapangan/issues/{$issue->id}/reopen", ['reason' => 'Mati lagi setelah hujan'])
            ->assertStatus(403);

        // Short reason rejected with 422
        $this->actingAs($engHod)
            ->postJson("/lapangan/issues/{$issue->id}/reopen", ['reason' => 'tes'])
            ->assertStatus(422);

        // Owning HOD succeeds cleanly
        $this->actingAs($engHod)
            ->postJson("/lapangan/issues/{$issue->id}/reopen", ['reason' => 'Lampu kembali padam saat malam hari'])
            ->assertOk();

        $issue->refresh();
        $this->assertSame('open', $issue->status);
        $this->assertSame(1, $issue->reopen_count);
        $this->assertNull($issue->resolved_at);
        $this->assertNull($issue->resolution_note);
        $this->assertNull($issue->resolution_image_url);
        $this->assertCount(1, $issue->reopen_history);
        $this->assertSame('Staf Biasa', $issue->reopen_history[0]['previous_resolved_by_name']);
        $this->assertSame('/uploads/res-proof-cycle0.jpg', $issue->reopen_history[0]['previous_resolution_image_url']);
        $this->assertSame(['Staf Biasa', 'Teknisi 2'], $issue->reopen_history[0]['previous_workers']);
        $this->assertSame('HOD Engineer', $issue->reopen_history[0]['reopened_by']);
        $this->assertSame('Lampu kembali padam saat malam hari', $issue->reopen_history[0]['reason']);

        $audit = UserAuditLog::where('action', 'ISSUE_REOPENED')->latest('id')->first();
        $this->assertNotNull($audit);
        $this->assertSame(1, $audit->changes['reopen_count'] ?? null);
        $this->assertSame('Lampu kembali padam saat malam hari', $audit->changes['reason'] ?? null);
    }

    public function test_multi_dept_resolve_soft_guard_enforces_confirmation_when_explicitly_unconfirmed(): void
    {
        $engStaff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'staff_name'      => 'Budi Eng',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $issue = LeanIssue::create([
            'location'           => 'TBR - Villa 01',
            'title'              => 'AC bocor & karpet basah',
            'target_departments' => ['Engineer', 'HK'],
            'reporter_name'      => 'Tamu',
            'status'             => 'in_progress',
            'department_accs'    => [
                'Engineer' => ['is_acc' => true, 'acc_by' => 'Budi Eng', 'acc_at' => now()->toIso8601String()],
                'HK'       => ['is_acc' => false, 'acc_by' => null, 'acc_at' => null],
            ],
        ]);

        // Explicit confirm_multi_dept=false when sibling HK is un-ACCed is rejected with 422
        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/resolve", [
                'note'               => 'AC selesai tapi HK belum konfirmasi',
                'final_workers'      => ['Budi Eng'],
                'confirm_multi_dept' => false,
            ])
            ->assertStatus(422);

        $this->assertSame('in_progress', $issue->fresh()->status);

        // Confirming checkbox succeeds cleanly
        $this->actingAs($engStaff)
            ->postJson("/lapangan/issues/{$issue->id}/resolve", [
                'note'               => 'Engineer & HK sama-sama sudah selesai di lapangan',
                'final_workers'      => ['Budi Eng'],
                'confirm_multi_dept' => true,
            ])
            ->assertOk();

        $this->assertSame('resolved', $issue->fresh()->status);
    }
}
