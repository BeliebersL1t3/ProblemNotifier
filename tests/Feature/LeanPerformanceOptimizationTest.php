<?php

namespace Tests\Feature;

use App\Models\LeanIssue;
use App\Models\User;
use App\Services\LeanSheetDirectService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

class LeanPerformanceOptimizationTest extends TestCase
{
    use RefreshDatabase;

    public function test_map_page_returns_lean_issues_payload_and_omits_unused_props(): void
    {
        $user = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $timestamp = Carbon::parse('2026-12-21 10:00:00', 'Asia/Jakarta');
        Carbon::setTestNow($timestamp);

        $issue = LeanIssue::create([
            'location'           => 'TPI - Vila Terapung 04',
            'title'              => 'Lampu teras mati',
            'description'        => 'Perlu penggantian bohlam',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Budi HK',
            'reporter_dept'      => 'HK',
            'image_url'          => '/uploads/nonexistent-test-image.jpg',
            'status'             => 'open',
            'department_accs'    => ['Engineer' => ['is_acc' => false, 'acc_by' => null, 'acc_at' => null]],
            'pending_history'    => [['reason' => 'waiting']],
            'edit_history'       => [['note' => 'edited']],
            'progress_logs'      => [['type' => 'created', 'actor' => 'Budi HK', 'text' => 'Created']],
            'reopen_count'       => 2,
            'transfer_history'   => [],
            'map_resort'         => 'TPI',
            'map_x'              => 42.5,
            'map_y'              => 18.2,
            'map_label'          => 'Vila Terapung 04',
        ]);

        $expectedVersion = $issue->updated_at->timestamp;

        $this->actingAs($user)
            ->get('/lapangan/peta')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Lean/Map')
                ->missing('staffDirectory')
                ->missing('spreadsheetUrl')
                ->missing('monthGids')
                ->missing('needsAutoReconcile')
                ->missing('unconnectedYearAlerts')
                ->loadDeferredProps('issues', fn (Assert $reload) => $reload
                    ->where('issues.0.id', $issue->id)
                    ->where('issues.0.map_x', 42.5)
                    ->where('issues.0.map_y', 18.2)
                    ->where('issues.0.image_url', "/uploads/nonexistent-test-image.jpg?v={$expectedVersion}")
                    ->has('issues.0.progress_logs', 1)
                    ->where('issues.0.reopen_count', 2)
                    ->has('issues.0.transfer_history', 0)
                    ->missing('issues.0.department_accs')
                    ->missing('issues.0.pending_history')
                    ->missing('issues.0.edit_history')
                )
            );

        Carbon::setTestNow();
    }

    public function test_staff_directory_payload_is_cached_and_invalidated_on_user_save(): void
    {
        Cache::forget('lean_staff_directory_payload');

        $mock = $this->createMock(LeanSheetDirectService::class);
        $mock->method('getMonthGids')->willReturn(['December' => 12345]);
        $mock->method('getUnconnectedYearsWithPendingIssues')->willReturn([]);
        $this->app->instance(LeanSheetDirectService::class, $mock);

        $user = User::factory()->create([
            'name'            => 'Andi Teknisi',
            'staff_name'      => 'Andi Teknisi',
            'role'            => 'department',
            'department'      => 'Engineer',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $this->assertFalse(Cache::has('lean_staff_directory_payload'));

        $this->actingAs($user)
            ->get('/lapangan')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Lean/Index')
                ->loadDeferredProps('meta', fn (Assert $reload) => $reload
                    ->has('staffDirectory', 1)
                )
            );

        $this->assertTrue(Cache::has('lean_staff_directory_payload'));

        // Updating a user must automatically bust the cached staff directory payload
        $user->staff_name = 'Andi Teknisi Senior';
        $user->save();

        $this->assertFalse(Cache::has('lean_staff_directory_payload'));
    }

    public function test_analytics_page_omits_staff_directory_and_needs_auto_reconcile(): void
    {
        config(['services.google.lean_spreadsheet_id' => 'test-lean-spreadsheet-id']);

        $mock = $this->createMock(LeanSheetDirectService::class);
        $mock->method('getMonthGids')->willReturn(['December' => 12345]);
        $mock->method('getUnconnectedYearsWithPendingIssues')->willReturn([]);
        $this->app->instance(LeanSheetDirectService::class, $mock);

        $admin = User::factory()->create([
            'role'            => 'admin',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $this->actingAs($admin)
            ->get('/lapangan/analisis')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Lean/Analytics')
                ->missing('staffDirectory')
                ->missing('needsAutoReconcile')
                ->whereNot('spreadsheetUrl', null)
                ->loadDeferredProps('meta', fn (Assert $reload) => $reload
                    ->has('monthGids')
                    ->has('unconnectedYearAlerts')
                )
                ->loadDeferredProps('issues', fn (Assert $reload) => $reload
                    ->has('issues')
                )
            );
    }
}
