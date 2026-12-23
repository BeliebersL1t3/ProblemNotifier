<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\WhatsAppMessageTemplate;
use App\Services\WhatsAppTemplateService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class WhatsAppTemplateCustomizationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        WhatsAppTemplateService::clearCache();
    }

    public function test_all_registered_templates_render_cleanly_with_sample_data(): void
    {
        $registry = WhatsAppTemplateService::registry();
        $this->assertCount(41, $registry);

        foreach ($registry as $key => $def) {
            $preview = WhatsAppTemplateService::renderPreview($key);
            $this->assertNotSame('', $preview, "Template '{$key}' rendered empty preview.");
            $this->assertDoesNotMatchRegularExpression(
                '/\{\{[#\/]?[a-zA-Z0-9_]+\}\}/',
                $preview,
                "Template '{$key}' has unresolved placeholder tokens in preview."
            );
        }
    }

    public function test_optional_blocks_hide_cleanly_when_empty_and_render_when_present(): void
    {
        $renderedEmpty = WhatsAppTemplateService::render('reporter_created', [
            'reporter_name'     => 'Budi',
            'title'             => 'Lampu mati',
            'location'          => 'Lobby',
            'issue_code'        => 'ENG-261223-101',
            'target_department' => 'Engineer',
            'assigned_workers'  => '',
            'status_text'       => 'Open',
            'link'              => 'https://example.test/1',
            'map_link'          => '',
        ]);

        $this->assertNotNull($renderedEmpty);
        $this->assertStringNotContainsString('Ditugaskan Kepada', $renderedEmpty);
        $this->assertStringNotContainsString('Lihat di Peta', $renderedEmpty);
        $this->assertStringNotContainsString("\n\n\n", $renderedEmpty);

        $renderedFull = WhatsAppTemplateService::render('reporter_created', [
            'reporter_name'     => 'Budi',
            'title'             => 'Lampu mati',
            'location'          => 'Lobby',
            'issue_code'        => 'ENG-261223-101',
            'target_department' => 'Engineer',
            'assigned_workers'  => 'Wawan, Anto',
            'status_text'       => 'In Progress',
            'link'              => 'https://example.test/1',
            'map_link'          => 'https://example.test/map/1',
        ]);

        $this->assertStringContainsString('Wawan, Anto', $renderedFull);
        $this->assertStringContainsString('https://example.test/map/1', $renderedFull);
    }

    public function test_non_admin_cannot_access_template_endpoints(): void
    {
        $staff = User::factory()->create([
            'role'            => 'staff',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->actingAs($staff)
            ->getJson('/api/whatsapp-templates')
            ->assertStatus(403);

        $this->actingAs($staff)
            ->putJson('/api/whatsapp-templates/reporter_created', ['body' => 'Hack'])
            ->assertStatus(403);
    }

    public function test_admin_can_update_toggle_and_reset_templates(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
            'whatsapp_number' => '081234567890',
        ]);

        $this->actingAs($admin)
            ->getJson('/api/whatsapp-templates')
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonCount(41, 'templates');

        // Update custom body
        $this->actingAs($admin)
            ->putJson('/api/whatsapp-templates/reporter_created', [
                'body'       => 'Halo {{reporter_name}}, tiket #{{issue_code}} diterima!',
                'is_enabled' => true,
            ])
            ->assertOk()
            ->assertJsonPath('template.is_customized', true);

        $this->assertSame(
            'Halo Budi, tiket #ENG-1 diterima!',
            WhatsAppTemplateService::render('reporter_created', [
                'reporter_name' => 'Budi',
                'issue_code'    => 'ENG-1',
            ])
        );

        // Toggle disabled -> render returns null
        $this->actingAs($admin)
            ->patchJson('/api/whatsapp-templates/reporter_created/toggle', [
                'is_enabled' => false,
            ])
            ->assertOk()
            ->assertJsonPath('template.is_enabled', false);

        $this->assertNull(WhatsAppTemplateService::render('reporter_created', ['reporter_name' => 'Budi']));

        // Reset single
        $this->actingAs($admin)
            ->postJson('/api/whatsapp-templates/reporter_created/reset')
            ->assertOk()
            ->assertJsonPath('template.is_customized', false)
            ->assertJsonPath('template.is_enabled', true);

        $this->assertSame(0, WhatsAppMessageTemplate::count());

        // Customize two templates & reset all
        $this->actingAs($admin)->putJson('/api/whatsapp-templates/group_created', ['body' => 'Custom group {{issue_code}}'])->assertOk();
        $this->actingAs($admin)->putJson('/api/whatsapp-templates/group_resolved', ['body' => 'Custom done {{issue_code}}'])->assertOk();
        $this->assertSame(2, WhatsAppMessageTemplate::count());

        $this->actingAs($admin)->postJson('/api/whatsapp-templates/reset-all')->assertOk();
        $this->assertSame(0, WhatsAppMessageTemplate::count());
    }

    public function test_validation_protects_required_vars_and_non_disableable_templates(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        // Missing {{otp}} must be rejected
        $this->actingAs($admin)
            ->putJson('/api/whatsapp-templates/login_otp', [
                'body' => 'Halo {{staff_name}}, kode Anda hilang!',
            ])
            ->assertStatus(422);

        // Disabling login_otp must be rejected
        $this->actingAs($admin)
            ->patchJson('/api/whatsapp-templates/login_otp/toggle', [
                'is_enabled' => false,
            ])
            ->assertStatus(422);
    }

    public function test_bot_render_template_endpoint_requires_key_and_respects_custom_and_disabled(): void
    {
        config(['services.bot.api_key' => 'test-bot-secret']);

        $this->postJson('/api/bot/render-template', [
            'key'  => 'bot_number_changed',
            'vars' => ['new_phone' => '6281234567890'],
        ])->assertStatus(401);

        WhatsAppMessageTemplate::create([
            'key'        => 'bot_number_changed',
            'body'       => 'Bot pindah ke +{{new_phone}}',
            'is_enabled' => true,
        ]);
        WhatsAppTemplateService::clearCache();

        $this->withHeaders(['X-Bot-Key' => 'test-bot-secret'])
            ->postJson('/api/bot/render-template', [
                'key'  => 'bot_number_changed',
                'vars' => ['new_phone' => '6281234567890'],
            ])
            ->assertOk()
            ->assertJsonPath('enabled', true)
            ->assertJsonPath('message', 'Bot pindah ke +6281234567890');

        WhatsAppMessageTemplate::where('key', 'bot_number_changed')->update(['is_enabled' => false]);
        WhatsAppTemplateService::clearCache();

        $this->withHeaders(['X-Bot-Key' => 'test-bot-secret'])
            ->postJson('/api/bot/render-template', [
                'key'  => 'bot_number_changed',
                'vars' => ['new_phone' => '6281234567890'],
            ])
            ->assertOk()
            ->assertJsonPath('enabled', false)
            ->assertJsonPath('message', null);
    }

    public function test_reopen_templates_render_cleanly_with_optional_map_link(): void
    {
        $reporterMsg = WhatsAppTemplateService::render('reporter_reopened', [
            'reporter_name'     => 'Budi',
            'title'             => 'AC bocor lagi',
            'location'          => 'Villa 02',
            'issue_code'        => 'ENG-261223-200',
            'target_department' => 'Engineer',
            'reopen_count'      => '2',
            'actor_name'        => 'Phillip',
            'actor_dept'        => 'Admin',
            'reason'            => 'Air kembali menetes setelah 1 jam',
            'link'              => 'https://example.test/lapangan?focus=ENG-261223-200',
            'map_link'          => '',
        ]);

        $this->assertNotNull($reporterMsg);
        $this->assertStringContainsString('ENG-261223-200', $reporterMsg);
        $this->assertStringContainsString('2x', $reporterMsg);
        $this->assertStringNotContainsString('Lihat di Peta', $reporterMsg);

        $groupMsg = WhatsAppTemplateService::render('group_reopened', [
            'issue_code'        => 'ENG-261223-200',
            'title'             => 'AC bocor lagi',
            'location'          => 'Villa 02',
            'target_department' => 'Engineer',
            'reporter_name'     => 'Budi',
            'reporter_dept'     => 'Front Office',
            'reopen_count'      => '2',
            'actor_name'        => 'Phillip',
            'actor_dept'        => 'Admin',
            'reason'            => 'Air kembali menetes setelah 1 jam',
            'link'              => 'https://example.test/lapangan?focus=ENG-261223-200',
            'map_link'          => 'https://example.test/lapangan/peta?focus_map=200',
        ]);

        $this->assertNotNull($groupMsg);
        $this->assertStringContainsString('Front Office', $groupMsg);
        $this->assertStringContainsString('https://example.test/lapangan/peta?focus_map=200', $groupMsg);
    }

    public function test_test_send_reports_bot_offline_when_bot_returns_503(): void
    {
        config([
            'services.bot.port'    => 3999,
            'services.bot.api_key' => 'test-bot-secret',
        ]);

        Http::fake([
            'http://127.0.0.1:3999/notify-direct' => Http::response(['error' => 'Socket not connected'], 503),
        ]);

        $admin = User::factory()->create([
            'role'            => 'admin',
            'department'      => 'Admin',
            'whatsapp_number' => '081234567890',
        ]);

        $this->actingAs($admin)
            ->postJson('/api/whatsapp-templates/reporter_reopened/test-send', [
                'body' => 'Tes pesan {{issue_code}}',
            ])
            ->assertOk()
            ->assertJsonPath('success', false)
            ->assertJsonPath('bot_offline', true);
    }
}
