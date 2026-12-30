<?php

namespace Tests\Feature;

use App\Models\DashboardNotification;
use App\Models\User;
use App\Services\LeanSheetDirectService;
use App\Services\SheetDriftMonitorService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SheetDriftMonitorTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Config::set('cache.default', 'array');
        Config::set('session.driver', 'array');
        Config::set('telunas.google_sheets.sync_enabled', true);
        Cache::flush();
    }

    private function bindFakeSheetServiceForYears(array $yearlyResults): void
    {
        $configs = [];
        foreach (array_keys($yearlyResults) as $year) {
            $configs[(string) $year] = [
                'year'           => (int) $year,
                'spreadsheet_id' => "sheet-{$year}",
                'title'          => "Telunas Issues {$year}",
            ];
        }

        $mock = $this->getMockBuilder(LeanSheetDirectService::class)
            ->onlyMethods(['getYearlySpreadsheets', 'pullSafeEditsFromSheet'])
            ->getMock();

        $mock->method('getYearlySpreadsheets')->willReturn($configs);
        $mock->method('pullSafeEditsFromSheet')->willReturnCallback(
            function (int $year) use (&$yearlyResults) {
                return $yearlyResults[$year] ?? [
                    'success'               => true,
                    'dry_run'               => true,
                    'year'                  => $year,
                    'changed_count'         => 0,
                    'allowed_changed_count' => 0,
                    'locked_restore_count'  => 0,
                    'header_error_count'    => 0,
                    'header_errors'         => [],
                    'items'                 => [],
                ];
            }
        );

        $this->app->instance(LeanSheetDirectService::class, $mock);
    }

    public function test_non_admin_cannot_access_drift_status_endpoint(): void
    {
        $staff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'approval_status' => 'approved',
            'is_active'       => true,
        ]);

        $this->actingAs($staff)
            ->getJson('/lapangan/spreadsheets/drift-status')
            ->assertStatus(403);
    }

    public function test_multi_year_drift_alerts_admins_and_deduplicates_until_clean(): void
    {
        Http::fake([
            '*' => Http::response(['success' => true], 200),
        ]);

        $admin = User::factory()->create([
            'role'            => 'admin',
            'staff_name'      => 'Phillip Admin',
            'department'      => 'Admin',
            'approval_status' => 'approved',
            'is_active'       => true,
            'whatsapp_number' => '081234567890',
        ]);

        $driftYear2026 = [
            'success'               => true,
            'dry_run'               => true,
            'year'                  => 2026,
            'changed_count'         => 1,
            'allowed_changed_count' => 1,
            'locked_restore_count'  => 1,
            'header_error_count'    => 1,
            'header_errors'         => [
                [
                    'tab'            => 'Desember',
                    'mismatch_count' => 2,
                    'mismatches'     => [
                        ['column' => 'E', 'expected' => 'Lokasi', 'actual' => 'Geser'],
                        ['column' => 'F', 'expected' => 'Judul Masalah', 'actual' => 'Lokasi'],
                    ],
                ],
            ],
            'items' => [
                [
                    'issue_id'       => 101,
                    'issue_code'     => 'ENG-261201-101',
                    'changes'        => ['Judul' => ['from' => 'A', 'to' => 'B']],
                    'locked_changes' => ['Status' => ['sheet' => 'Resolved', 'restore_to' => 'Open']],
                ],
            ],
        ];

        $cleanYear2025 = [
            'success'               => true,
            'dry_run'               => true,
            'year'                  => 2025,
            'changed_count'         => 0,
            'allowed_changed_count' => 0,
            'locked_restore_count'  => 0,
            'header_error_count'    => 0,
            'header_errors'         => [],
            'items'                 => [],
        ];

        $this->bindFakeSheetServiceForYears([
            2025 => $cleanYear2025,
            2026 => $driftYear2026,
        ]);

        // 1. First scan via endpoint dispatches 1 DashboardNotification + 1 WA alert
        $this->actingAs($admin)
            ->getJson('/lapangan/spreadsheets/drift-status?refresh=1')
            ->assertOk()
            ->assertJsonPath('has_drift', true)
            ->assertJsonPath('severity', 'critical')
            ->assertJsonPath('total_header_errors', 1)
            ->assertJsonPath('total_locked_rows', 1)
            ->assertJsonPath('total_allowed_rows', 1)
            ->assertJsonPath('affected_years', [2026])
            ->assertJsonPath('alert_dispatched', true);

        $this->assertSame(1, DashboardNotification::where('type', 'sheet_drift_alert')->where('role_target', 'admin')->count());
        Http::assertSentCount(1);

        // 2. Second forced scan with identical findings must NOT spam WA or DashboardNotification
        $this->actingAs($admin)
            ->getJson('/lapangan/spreadsheets/drift-status?refresh=1')
            ->assertOk()
            ->assertJsonPath('has_drift', true)
            ->assertJsonPath('alert_dispatched', false);

        $this->assertSame(1, DashboardNotification::where('type', 'sheet_drift_alert')->count());
        Http::assertSentCount(1);

        // 3. Once Sheet is clean again, alert fingerprint resets
        $this->bindFakeSheetServiceForYears([
            2025 => $cleanYear2025,
            2026 => array_merge($cleanYear2025, ['year' => 2026]),
        ]);

        $this->actingAs($admin)
            ->getJson('/lapangan/spreadsheets/drift-status?refresh=1')
            ->assertOk()
            ->assertJsonPath('has_drift', false)
            ->assertJsonPath('severity', 'none');

        $this->assertNull(Cache::get(SheetDriftMonitorService::CACHE_LAST_ALERT_KEY));

        // 4. New drift after clean state alerts again
        $this->bindFakeSheetServiceForYears([
            2025 => $cleanYear2025,
            2026 => $driftYear2026,
        ]);

        $this->actingAs($admin)
            ->getJson('/lapangan/spreadsheets/drift-status?refresh=1')
            ->assertOk()
            ->assertJsonPath('alert_dispatched', true);

        $this->assertSame(2, DashboardNotification::where('type', 'sheet_drift_alert')->count());
        Http::assertSentCount(2);
    }

    public function test_artisan_command_runs_cleanly(): void
    {
        Http::fake(['*' => Http::response(['success' => true], 200)]);

        $this->bindFakeSheetServiceForYears([
            2026 => [
                'success'               => true,
                'dry_run'               => true,
                'year'                  => 2026,
                'changed_count'         => 0,
                'allowed_changed_count' => 0,
                'locked_restore_count'  => 0,
                'header_error_count'    => 0,
                'header_errors'         => [],
                'items'                 => [],
            ],
        ]);

        $exit = Artisan::call('lean:check-sheet-drift', ['--force' => true]);
        $this->assertSame(0, $exit);
        $this->assertStringContainsString('severity=none', Artisan::output());
    }
}
