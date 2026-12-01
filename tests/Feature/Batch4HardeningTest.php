<?php

namespace Tests\Feature;

use App\Models\LeanIssue;
use App\Models\User;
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

        Http::fake([
            '*' => Http::response(['status' => 'success', 'success' => true], 200),
        ]);

        $this->mock(GoogleSheetsSyncService::class, function ($mock) {
            $mock->shouldReceive('syncIssue')->andReturn(true);
        });

        $this->mock(LeanSheetDirectService::class, function ($mock) {
            $mock->shouldReceive('syncSingleIssue')->andReturn(true);
            $mock->shouldReceive('deleteSingleIssue')->andReturn(true);
            $mock->shouldReceive('syncIssueTransfer')->andReturn(true);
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

        $staffDelete = $this->actingAs($staff)->deleteJson("/lapangan/issues/{$issue->id}");
        $staffDelete->assertStatus(403)
            ->assertJson(['success' => false]);
        $this->assertNull($issue->fresh()->deleted_at);

        $adminDelete = $this->actingAs($admin)->deleteJson("/lapangan/issues/{$issue->id}");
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
        $this->assertSame('open', $issue->status);
        $this->assertNull($issue->claimed_by_name);
        $this->assertNull($issue->claimed_by_dept);
        $this->assertNull($issue->claimed_at);
        $this->assertFalse($issue->department_accs['Housekeeping']['is_acc'] ?? true);
        $this->assertArrayHasKey('Housekeeping', $issue->department_accs);
        $this->assertNull($issue->department_accs['Housekeeping']['acc_by']);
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

        $accRes = $this->actingAs($viewerOnly)->postJson("/lapangan/issues/{$issue->id}/acc", [
            'department' => 'Engineering',
        ]);
        $accRes->assertStatus(403);

        $this->assertSame('open', $issue->fresh()->status);
    }
}
