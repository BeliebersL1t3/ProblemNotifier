<?php

namespace Tests\Feature;

use App\Models\LeanIssue;
use App\Models\User;
use App\Services\GoogleSheetsSyncService;
use App\Services\LeanSheetDirectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class RateLimitingTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Cache::flush();
        Config::set('telunas.restrict_wifi', false);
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
        $sheetMock->method('syncAllIssues')->willReturn([
            'synced_count' => 0,
            'months'       => [],
        ]);
        $this->app->instance(LeanSheetDirectService::class, $sheetMock);

        $gasMock = $this->createMock(GoogleSheetsSyncService::class);
        $gasMock->method('syncIssue')->willReturn(true);
        $gasMock->method('syncAll')->willReturn([
            'success' => true,
            'message' => 'OK',
        ]);
        $this->app->instance(GoogleSheetsSyncService::class, $gasMock);
    }

    protected function tearDown(): void
    {
        Cache::flush();
        parent::tearDown();
    }

    protected function makeUser(string $role = 'department', ?string $department = 'Engineer', string $name = 'Staff User'): User
    {
        return User::factory()->create([
            'name'            => $name,
            'staff_name'      => $name,
            'role'            => $role,
            'department'      => $department,
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);
    }

    public function test_login_shared_wifi_limits_per_email_without_blocking_other_staff_on_same_ip(): void
    {
        for ($i = 1; $i <= 10; $i++) {
            $res = $this->withServerVariables(['REMOTE_ADDR' => '10.10.1.5'])
                ->postJson('/login', [
                    'email'    => 'alice@example.com',
                    'password' => 'wrong-password',
                ]);
            $this->assertNotEquals(429, $res->getStatusCode(), "Attempt {$i} for alice should not hit route throttle");
        }

        $aliceBlocked = $this->withServerVariables(['REMOTE_ADDR' => '10.10.1.5'])
            ->postJson('/login', [
                'email'    => 'alice@example.com',
                'password' => 'wrong-password',
            ]);
        $aliceBlocked->assertStatus(429);

        // Another staff member sharing the same Telunas Wi-Fi IP is NOT locked out
        $bobAttempt = $this->withServerVariables(['REMOTE_ADDR' => '10.10.1.5'])
            ->postJson('/login', [
                'email'    => 'bob@example.com',
                'password' => 'wrong-password',
            ]);
        $this->assertNotEquals(429, $bobAttempt->getStatusCode());
    }

    public function test_auth_sensitive_routes_throttle_reset_confirm_and_password_update(): void
    {
        // Guest password reset route throttles after 6 requests per minute
        for ($i = 1; $i <= 6; $i++) {
            $res = $this->withServerVariables(['REMOTE_ADDR' => '10.10.1.6'])
                ->postJson('/reset-password', [
                    'token'                 => 'dummy-token',
                    'email'                 => 'guest@example.com',
                    'password'              => 'NewSecret123!',
                    'password_confirmation' => 'NewSecret123!',
                ]);
            $this->assertNotEquals(429, $res->getStatusCode(), "Guest reset attempt {$i} should not be 429");
        }

        $this->withServerVariables(['REMOTE_ADDR' => '10.10.1.6'])
            ->postJson('/reset-password', [
                'token'                 => 'dummy-token',
                'email'                 => 'guest@example.com',
                'password'              => 'NewSecret123!',
                'password_confirmation' => 'NewSecret123!',
            ])
            ->assertStatus(429);

        // Authenticated confirm-password route throttles after 6 requests per user
        $user = $this->makeUser('department', 'Engineer', 'Confirm User');
        for ($i = 1; $i <= 6; $i++) {
            $res = $this->actingAs($user)
                ->withServerVariables(['REMOTE_ADDR' => '10.10.1.6'])
                ->postJson('/confirm-password', [
                    'password' => 'wrong-password',
                ]);
            $this->assertNotEquals(429, $res->getStatusCode(), "Confirm attempt {$i} should not be 429");
        }

        $this->actingAs($user)
            ->withServerVariables(['REMOTE_ADDR' => '10.10.1.6'])
            ->postJson('/confirm-password', [
                'password' => 'wrong-password',
            ])
            ->assertStatus(429);
    }

    public function test_sheets_sync_routes_return_429_after_limit(): void
    {
        $admin = $this->makeUser('admin', 'Admin', 'Admin Sync');

        for ($i = 1; $i <= 6; $i++) {
            $this->actingAs($admin)
                ->postJson('/lapangan/sync-sheets')
                ->assertStatus(200);
        }

        $this->actingAs($admin)
            ->postJson('/lapangan/sync-sheets')
            ->assertStatus(429);
    }

    public function test_issue_mutations_rate_limit_is_scoped_per_user(): void
    {
        $userA = $this->makeUser('department', 'Engineer', 'Tech A');
        $userB = $this->makeUser('department', 'Engineer', 'Tech B');

        $issue = LeanIssue::create([
            'location'           => 'TBR - Villa 02',
            'title'              => 'Lampu teras redup',
            'description'        => 'Perlu ganti fitting',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Nadya',
            'reporter_dept'      => 'GR',
            'status'             => 'in_progress',
            'active_workers'     => ['Tech A'],
            'claimed_by_name'    => 'Tech A',
            'claimed_by_dept'    => 'Engineer',
            'last_progress_at'   => now(),
        ]);

        for ($i = 1; $i <= 30; $i++) {
            $res = $this->actingAs($userA)
                ->withServerVariables(['REMOTE_ADDR' => '10.10.1.9'])
                ->postJson("/lapangan/issues/{$issue->id}/progress", [
                    'comment'         => "Progress check #{$i}",
                    'notify_reporter' => false,
                ]);
            $this->assertNotEquals(429, $res->getStatusCode(), "Issue mutation {$i} for User A should not be 429");
        }

        $this->actingAs($userA)
            ->withServerVariables(['REMOTE_ADDR' => '10.10.1.9'])
            ->postJson("/lapangan/issues/{$issue->id}/progress", [
                'comment'         => 'Progress check #31',
                'notify_reporter' => false,
            ])
            ->assertStatus(429);

        // User B on the exact same IP is unaffected because issue-mutations keys by user_id
        $userBRes = $this->actingAs($userB)
            ->withServerVariables(['REMOTE_ADDR' => '10.10.1.9'])
            ->postJson("/lapangan/issues/{$issue->id}/progress", [
                'comment'         => 'Progress check from Tech B',
                'notify_reporter' => false,
            ]);
        $this->assertNotEquals(429, $userBRes->getStatusCode());
    }
}
