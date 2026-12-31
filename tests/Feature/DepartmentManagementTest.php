<?php

namespace Tests\Feature;

use App\Http\Controllers\LeanController;
use App\Models\Department;
use App\Models\LeanIssue;
use App\Models\User;
use App\Services\DepartmentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class DepartmentManagementTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        DepartmentService::clearCache();
    }

    public function test_default_eleven_departments_are_seeded_and_helpers_work(): void
    {
        $this->assertSame(11, Department::count());
        $this->assertSame('HR, Legal, L&D', DepartmentService::formatDepartmentDisplay('HR'));
        $this->assertSame('Sales, Marketing & Reservasi', DepartmentService::formatDepartmentDisplay('Reservasi'));
        $this->assertSame('HR', DepartmentService::normalizeDepartment('Legal'));
        $this->assertSame('Reservasi', DepartmentService::normalizeDepartment('Marketing'));
        $this->assertSame('ENG', DepartmentService::getTicketCodePrefix('Engineer'));
        $this->assertSame('HK', DepartmentService::getTicketCodePrefix('Housekeeping'));
        $this->assertContains('Tekong', User::getSubdivisionsForDepartment('HR'));
    }

    public function test_non_admin_cannot_access_department_management_endpoints(): void
    {
        $staff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'IT',
            'subdivision'     => 'IT',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->actingAs($staff)->getJson('/api/departments')->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/departments', ['name' => 'Laundry'])->assertStatus(403);
    }

    public function test_admin_can_create_department_and_ticket_code_uses_custom_prefix(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $res = $this->actingAs($admin)
            ->postJson('/api/departments', [
                'name'          => 'Laundry',
                'display_label' => 'Laundry & Linen',
                'short_code'    => 'LND',
                'color_bg'      => '#14B8A6',
                'subdivisions'  => ['Washing', 'Pressing'],
            ])
            ->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('department.short_code', 'LND');

        $deptId = $res->json('department.id');
        $this->assertNotNull($deptId);

        $this->assertSame('Laundry & Linen', LeanController::formatDepartmentDisplay('Laundry'));
        $this->assertSame('Laundry', LeanController::normalizeDepartment('Pressing'));
        $this->assertSame(['Washing', 'Pressing'], User::getSubdivisionsForDepartment('Laundry'));

        $issue = LeanIssue::create([
            'title'              => 'Mesin cuci bocor',
            'location'           => 'Ruang Laundry',
            'target_departments' => ['Laundry'],
            'reporter_name'      => 'Tester',
            'status'             => 'open',
        ]);

        $this->assertStringStartsWith('LND-', LeanController::formatIssueCode($issue));
    }

    public function test_subdivision_add_and_rename_auto_syncs_assigned_users(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $hr = Department::where('name', 'HR')->firstOrFail();

        $staff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'HR',
            'subdivision'     => 'Tekong',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        // Add subdivision
        $this->actingAs($admin)
            ->postJson("/api/departments/{$hr->id}/subdivisions", [
                'name' => 'Marine Crew',
            ])
            ->assertStatus(201)
            ->assertJsonPath('subdivision', 'Marine Crew');

        $this->assertContains('Marine Crew', User::getSubdivisionsForDepartment('HR'));

        // Seed staff directory cache before renaming to verify flushCaches() clears it
        Cache::put('lean_staff_directory_payload', ['stale' => true], 120);

        // Rename Tekong -> Boat Captain (Opsi 1 auto-sync)
        $this->actingAs($admin)
            ->patchJson("/api/departments/{$hr->id}/subdivisions", [
                'old_name' => 'Tekong',
                'new_name' => 'Boat Captain',
            ])
            ->assertOk()
            ->assertJsonPath('synced_users_count', 1);

        $this->assertFalse(Cache::has('lean_staff_directory_payload'));
        $this->assertSame('Boat Captain', $staff->fresh()->subdivision);
        $this->assertContains('Boat Captain', User::getSubdivisionsForDepartment('HR'));
        $this->assertNotContains('Tekong', User::getSubdivisionsForDepartment('HR'));

        // Verify batched GET /api/departments returns accurate usage counts
        LeanIssue::create([
            'title'              => 'Test HR issue',
            'location'           => 'Office',
            'target_departments' => ['HR'],
            'reporter_name'      => 'Tester',
            'status'             => 'open',
        ]);

        $indexRes = $this->actingAs($admin)->getJson('/api/departments')->assertOk();
        $hrData = collect($indexRes->json('departments'))->firstWhere('name', 'HR');
        $this->assertNotNull($hrData);
        $this->assertSame(1, $hrData['users_count']);
        $this->assertSame(1, $hrData['active_users_count']);
        $this->assertSame(1, $hrData['issues_count']);
        $this->assertSame(1, $hrData['subdivision_counts']['Boat Captain']);
    }

    public function test_cannot_delete_department_in_use_but_can_delete_unused(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $it = Department::where('name', 'IT')->firstOrFail();
        User::factory()->create([
            'role'            => 'department',
            'department'      => 'IT',
            'subdivision'     => 'IT',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->actingAs($admin)
            ->deleteJson("/api/departments/{$it->id}")
            ->assertStatus(422);

        $temp = Department::create([
            'name'          => 'TempDept',
            'display_label' => 'Temporary',
            'short_code'    => 'TMP',
            'color_bg'      => '#64748B',
            'color_text'    => '#FFFFFF',
            'subdivisions'  => ['TempDept'],
            'aliases'       => [],
            'sort_order'    => 999,
            'is_active'     => true,
        ]);

        $this->actingAs($admin)
            ->deleteJson("/api/departments/{$temp->id}")
            ->assertOk();

        $this->assertNull(Department::find($temp->id));
    }

    public function test_bot_departments_endpoint_requires_key_and_returns_catalog(): void
    {
        config(['services.bot.api_key' => 'test-bot-secret']);

        $this->getJson('/api/bot/departments')->assertStatus(401);

        $this->withHeaders(['X-Bot-Key' => 'test-bot-secret'])
            ->getJson('/api/bot/departments')
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonCount(11, 'departments');
    }

    public function test_duplicate_department_name_label_or_alias_is_denied_case_insensitively(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $laundryRes = $this->actingAs($admin)
            ->postJson('/api/departments', [
                'name'          => 'Laundry',
                'display_label' => 'Laundry & Linen',
                'short_code'    => 'LND',
                'color_bg'      => '#14B8A6',
                'aliases'       => ['linen'],
            ])
            ->assertStatus(201)
            ->assertJsonPath('success', true);

        $laundryId = $laundryRes->json('department.id');

        // Case-insensitive name duplicates, whitespace-padded name, display label collision, alias collision
        foreach ([
            ['name' => 'laundry'],
            ['name' => '  LAUNDRY  '],
            ['name' => 'Laundry & Linen'],
            ['name' => 'LINEN'],
            ['name' => 'NewDept', 'display_label' => 'Laundry & Linen'],
        ] as $payload) {
            $this->actingAs($admin)
                ->postJson('/api/departments', $payload)
                ->assertStatus(422)
                ->assertJsonPath('success', false);
        }

        // Deactivate Laundry and verify creating it again is still denied with inactive hint
        $this->actingAs($admin)
            ->putJson("/api/departments/{$laundryId}", ['is_active' => false])
            ->assertOk();

        $inactiveRes = $this->actingAs($admin)
            ->postJson('/api/departments', ['name' => 'Laundry'])
            ->assertStatus(422)
            ->assertJsonPath('success', false);
        $this->assertStringContainsString('nonaktif', mb_strtolower((string) $inactiveRes->json('message')));

        // Create Spa and verify updating display_label to collide with Laundry & Linen is denied
        $spaRes = $this->actingAs($admin)
            ->postJson('/api/departments', [
                'name'          => 'Spa',
                'display_label' => 'Spa Center',
                'short_code'    => 'SPA',
                'color_bg'      => '#EC4899',
            ])
            ->assertStatus(201);

        $spaId = $spaRes->json('department.id');

        $this->actingAs($admin)
            ->putJson("/api/departments/{$spaId}", ['display_label' => 'Laundry & Linen'])
            ->assertStatus(422)
            ->assertJsonPath('success', false);

        // Updating Spa's own short_code/color_bg without changing its label still succeeds
        $this->actingAs($admin)
            ->putJson("/api/departments/{$spaId}", [
                'short_code' => 'SPC',
                'color_bg'   => '#F97316',
            ])
            ->assertOk()
            ->assertJsonPath('department.short_code', 'SPC');
    }
}
