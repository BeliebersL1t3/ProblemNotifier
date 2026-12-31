<?php

namespace Tests\Feature;

use App\Models\PendingWhatsappNotification;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\AuditSheetService;
use App\Services\GoogleServiceAccountManager;
use App\Services\SystemIntegrationService;
use App\Services\SystemSettingsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class SystemIntegrationTest extends TestCase
{
    use RefreshDatabase;

    private string $auditConfigPath;
    private string $settingsPath;
    private ?string $origAuditConfig = null;
    private ?string $origSettings = null;

    protected function setUp(): void
    {
        parent::setUp();

        $this->auditConfigPath = storage_path('app/audit_spreadsheet_config.json');
        $this->settingsPath = storage_path('app/system_settings.json');

        $this->origAuditConfig = File::exists($this->auditConfigPath) ? File::get($this->auditConfigPath) : null;
        $this->origSettings = File::exists($this->settingsPath) ? File::get($this->settingsPath) : null;

        Cache::forget(SystemIntegrationService::SCHEDULER_HEARTBEAT_KEY);
        Cache::forget(GoogleServiceAccountManager::ACCESS_CACHE_KEY);
    }

    protected function tearDown(): void
    {
        if ($this->origAuditConfig !== null) {
            File::put($this->auditConfigPath, $this->origAuditConfig);
        } elseif (File::exists($this->auditConfigPath)) {
            File::delete($this->auditConfigPath);
        }

        if ($this->origSettings !== null) {
            File::put($this->settingsPath, $this->origSettings);
        } elseif (File::exists($this->settingsPath)) {
            File::delete($this->settingsPath);
        }

        Cache::forget(SystemIntegrationService::SCHEDULER_HEARTBEAT_KEY);
        Cache::forget(GoogleServiceAccountManager::ACCESS_CACHE_KEY);

        parent::tearDown();
    }

    public function test_non_admin_cannot_access_system_integration_endpoints(): void
    {
        $staff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'IT',
            'subdivision'     => 'IT',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->actingAs($staff)->getJson('/api/system-integration/overview')->assertStatus(403);
        $this->actingAs($staff)->getJson('/api/system-integration/wa-groups')->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/system-integration/wa-groups', [])->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/system-integration/wa-groups/test', ['group_id' => '123@g.us'])->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/system-integration/escalation-phones', ['phones' => []])->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/system-integration/escalation-phones/test')->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/system-integration/audit-sheet', ['url' => '1TEST'])->assertStatus(403);
    }

    public function test_escalation_phones_have_no_hardcoded_fallback_and_can_be_updated(): void
    {
        config(['services.bot.owner_whatsapp' => '']);
        $settings = app(SystemSettingsService::class);
        $this->assertSame([], $settings->getOwnerWhatsAppPhones());
        $this->assertSame('none', $settings->getOwnerWhatsAppSource());

        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->actingAs($admin)
            ->postJson('/api/system-integration/escalation-phones', [
                'phones' => ['0812-3456-7890', '+62 813 0000 1111'],
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('escalation.source', 'admin_panel')
            ->assertJsonPath('escalation.phones', ['6281234567890', '6281300001111']);

        $this->assertSame(['6281234567890', '6281300001111'], app(SystemSettingsService::class)->getOwnerWhatsAppPhones());

        $log = UserAuditLog::where('action', 'escalation_phones_updated')->latest()->first();
        $this->assertNotNull($log);
        $this->assertSame('Keamanan', AuditSheetService::formatCategoryLabel('escalation_phones_updated'));
        $this->assertStringContainsString('6281234567890', AuditSheetService::formatChangesSummary($log->changes, 'escalation_phones_updated'));
    }

    public function test_audit_sheet_url_switcher_persists_config_and_rechecks_access(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $mockGoogle = $this->createMock(GoogleServiceAccountManager::class);
        $mockGoogle->method('getCredentialsSummary')->willReturn(['valid' => true, 'client_email' => 'bot@example.com']);
        $mockGoogle->expects($this->once())->method('checkAllSheetsAccess')->willReturn([
            'success' => true,
            'summary' => ['total' => 3, 'editable' => 3, 'needs_attention' => 0],
            'sheets'  => [],
        ]);
        $this->app->instance(GoogleServiceAccountManager::class, $mockGoogle);

        $dummyId = '1TEST_NEW_AUDIT_SHEET_ID_000000000999';
        $this->actingAs($admin)
            ->postJson('/api/system-integration/audit-sheet', [
                'url' => "https://docs.google.com/spreadsheets/d/{$dummyId}/edit",
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('audit_source', 'admin_panel');

        $this->assertSame($dummyId, app(AuditSheetService::class)->getSpreadsheetId());
        $this->assertSame('Isu & Sheet', AuditSheetService::formatCategoryLabel('audit_spreadsheet_updated'));
        $this->assertSame('Link Audit Sheet Diperbarui', AuditSheetService::formatActionLabel('audit_spreadsheet_updated'));

        $log = UserAuditLog::where('action', 'audit_spreadsheet_updated')->latest()->first();
        $this->assertNotNull($log);
        $this->assertStringContainsString($dummyId, AuditSheetService::formatChangesSummary($log->changes, 'audit_spreadsheet_updated'));
    }

    public function test_wa_group_mapping_validates_and_saves_via_bot_api(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        // Reject invalid group ID without @g.us
        $this->actingAs($admin)
            ->postJson('/api/system-integration/wa-groups', [
                'general_group_id' => 'invalid-group-id',
            ])
            ->assertStatus(422)
            ->assertJsonPath('success', false);

        Http::fake([
            'http://127.0.0.1:*/groups/mapping' => Http::response(['success' => true], 200),
            'http://127.0.0.1:*/groups' => Http::response([
                'success'   => true,
                'connected' => true,
                'botPhone'  => '628111111111',
                'config'    => [
                    'generalGroupId'   => '120363000000000001@g.us',
                    'departmentGroups' => ['it' => '120363000000000002@g.us'],
                ],
                'groups' => [
                    ['id' => '120363000000000001@g.us', 'subject' => 'Telunas General', 'size' => 50],
                    ['id' => '120363000000000002@g.us', 'subject' => 'Telunas IT', 'size' => 5],
                ],
            ], 200),
        ]);

        $this->actingAs($admin)
            ->postJson('/api/system-integration/wa-groups', [
                'general_group_id'  => '120363000000000001@g.us',
                'department_groups' => ['it' => '120363000000000002@g.us'],
            ])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('saved_via_bot', true)
            ->assertJsonPath('wa_groups.general_group_id', '120363000000000001@g.us')
            ->assertJsonPath('wa_groups.mapped_count', 1);

        $log = UserAuditLog::where('action', 'whatsapp_groups_updated')->latest()->first();
        $this->assertNotNull($log);
        $this->assertSame('Pemetaan Grup WA Diperbarui', AuditSheetService::formatActionLabel('whatsapp_groups_updated'));
    }

    public function test_overview_reports_scheduler_heartbeat_and_wa_outbox_counts(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        Http::fake([
            'http://127.0.0.1:*/groups' => Http::response(['success' => false], 503),
        ]);

        // Never seen heartbeat
        $this->actingAs($admin)
            ->getJson('/api/system-integration/overview')
            ->assertOk()
            ->assertJsonPath('scheduler.status', 'never_seen')
            ->assertJsonPath('wa_outbox.pending', 0)
            ->assertJsonPath('wa_outbox.failed', 0);

        // Healthy heartbeat
        Cache::put(
            SystemIntegrationService::SCHEDULER_HEARTBEAT_KEY,
            now('Asia/Jakarta')->subSeconds(10)->toIso8601String(),
            now()->addHour()
        );

        PendingWhatsappNotification::create([
            'event_type'        => 'created',
            'phone'             => '6281234567890',
            'message'           => 'Test pending',
            'status'            => 'pending',
            'event_occurred_at' => now(),
        ]);

        $this->actingAs($admin)
            ->getJson('/api/system-integration/overview')
            ->assertOk()
            ->assertJsonPath('scheduler.status', 'healthy')
            ->assertJsonPath('wa_outbox.pending', 1);
    }
}
