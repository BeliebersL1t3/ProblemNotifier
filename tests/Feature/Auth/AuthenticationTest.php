<?php

namespace Tests\Feature\Auth;

use App\Http\Controllers\Auth\LoginOtpController;
use App\Models\User;
use App\Services\WhatsAppBotLauncher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Inertia\Testing\AssertableInertia as Assert;
use Mockery\MockInterface;
use Tests\TestCase;

class AuthenticationTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Config::set('telunas.restrict_wifi', false);
        Config::set('telunas.login_otp_enabled', true);
        Config::set('telunas.login_otp_require_whatsapp', false);
        Config::set('telunas.registration_enabled', false);
        Config::set('telunas.admin_login_slug', 'telunas123454321');
    }

    public function test_login_screen_can_be_rendered_and_hides_registration_when_disabled(): void
    {
        $response = $this->get('/login');

        $response->assertStatus(200)
            ->assertInertia(fn (Assert $page) => $page
                ->component('Auth/Login')
                ->where('canRegister', false)
                ->where('canRecoverBot', false)
                ->where('isAdminPortal', false)
            );
    }

    public function test_admin_login_portal_can_be_rendered_and_has_admin_portal_branding(): void
    {
        $this->get('/telunas123454321')->assertRedirect(route('admin.login'));

        $response = $this->get('/telunas123454321/login');

        $response->assertStatus(200)
            ->assertInertia(fn (Assert $page) => $page
                ->component('Auth/Login')
                ->where('isAdminPortal', true)
                ->where('canRecoverBot', false)
                ->where('loginPostUrl', route('admin.login.store'))
            );
    }

    public function test_non_admin_user_is_strictly_rejected_from_admin_login_portal(): void
    {
        $staff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Housekeeping',
            'whatsapp_number' => '081234567890',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $response = $this->from('/telunas123454321/login')->post('/telunas123454321/login', [
            'email'    => $staff->email,
            'password' => 'password',
        ]);

        $this->assertGuest();
        $response->assertRedirect('/telunas123454321/login');
        $response->assertSessionHasErrors('email');
    }

    public function test_admin_account_cannot_login_through_regular_login_portal(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'whatsapp_number' => '08113861133',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $response = $this->from('/login')->post('/login', [
            'email'    => $admin->email,
            'password' => 'password',
        ]);

        $this->assertGuest();
        $response->assertRedirect('/login');
        $response->assertSessionHasErrors('email');
    }

    public function test_email_only_user_without_whatsapp_can_authenticate_during_transitional_phase(): void
    {
        $user = User::factory()->create([
            'whatsapp_number' => null,
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $response = $this->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ]);

        $this->assertAuthenticatedAs($user);
        $response->assertRedirect(route('lean.index', absolute: false));
    }

    public function test_email_only_user_is_blocked_when_require_whatsapp_is_enabled(): void
    {
        Config::set('telunas.login_otp_require_whatsapp', true);

        $user = User::factory()->create([
            'whatsapp_number' => null,
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $response = $this->from('/login')->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ]);

        $this->assertGuest();
        $response->assertRedirect('/login');
        $response->assertSessionHasErrors('email');
    }

    public function test_users_with_whatsapp_must_complete_two_step_otp_login(): void
    {
        Http::fake([
            '*/notify-direct' => Http::response(['success' => true], 200),
            '*'                                   => Http::response(['success' => true], 200),
        ]);

        $user = User::factory()->create([
            'whatsapp_number' => '081234567890',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        // Step 1: Email + Password succeeds credential check, triggers OTP, keeps user as Guest
        $loginResponse = $this->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ]);

        $this->assertGuest();
        $loginResponse->assertRedirect(route('login.otp', absolute: false));
        $loginResponse->assertSessionHas(LoginOtpController::SESSION_KEY);

        $recorded = Http::recorded(fn ($req) => str_ends_with($req->url(), '/notify-direct'));
        $this->assertCount(1, $recorded);
        $sentMessage = (string) ($recorded[0][0]['message'] ?? '');
        $this->assertMatchesRegularExpression('/\*(\d{6})\*/', $sentMessage);
        preg_match('/\*(\d{6})\*/', $sentMessage, $matches);
        $otp = $matches[1];

        // OTP verification screen renders masked WhatsApp number
        $this->get('/login/otp')
            ->assertStatus(200)
            ->assertInertia(fn (Assert $page) => $page
                ->component('Auth/VerifyOtp')
                ->where('maskedPhone', '0812••••890')
                ->where('attemptsRemaining', 5)
            );

        // Wrong OTP is rejected and decrements remaining attempts
        $badOtpResponse = $this->from('/login/otp')->post('/login/otp', [
            'otp' => '000000' === $otp ? '111111' : '000000',
        ]);
        $this->assertGuest();
        $badOtpResponse->assertSessionHasErrors('otp');

        // Correct OTP logs user in and redirects to dashboard
        $verifyResponse = $this->post('/login/otp', [
            'otp' => $otp,
        ]);

        $this->assertAuthenticatedAs($user);
        $verifyResponse->assertRedirect(route('lean.index', absolute: false));
        $verifyResponse->assertSessionMissing(LoginOtpController::SESSION_KEY);
    }

    public function test_otp_clears_challenge_after_max_failed_attempts(): void
    {
        Config::set('telunas.login_otp_max_attempts', 3);

        Http::fake([
            '*/notify-direct' => Http::response(['success' => true], 200),
        ]);

        $user = User::factory()->create([
            'whatsapp_number' => '081234567891',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ])->assertRedirect(route('login.otp', absolute: false));

        $recorded = Http::recorded(fn ($req) => str_ends_with($req->url(), '/notify-direct'));
        preg_match('/\*(\d{6})\*/', (string) $recorded[0][0]['message'], $matches);
        $wrongOtp = $matches[1] === '111111' ? '222222' : '111111';

        $this->from('/login/otp')->post('/login/otp', ['otp' => $wrongOtp])->assertSessionHasErrors('otp');
        $this->from('/login/otp')->post('/login/otp', ['otp' => $wrongOtp])->assertSessionHasErrors('otp');

        $third = $this->from('/login/otp')->post('/login/otp', ['otp' => $wrongOtp]);
        $this->assertGuest();
        $third->assertRedirect(route('login', absolute: false));
        $third->assertSessionHasErrors('email');
        $third->assertSessionMissing(LoginOtpController::SESSION_KEY);
    }

    public function test_expired_otp_cannot_authenticate(): void
    {
        Config::set('telunas.login_otp_ttl_minutes', 5);

        Http::fake([
            '*/notify-direct' => Http::response(['success' => true], 200),
        ]);

        $user = User::factory()->create([
            'whatsapp_number' => '081234567892',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ]);

        $recorded = Http::recorded(fn ($req) => str_ends_with($req->url(), '/notify-direct'));
        preg_match('/\*(\d{6})\*/', (string) $recorded[0][0]['message'], $matches);
        $otp = $matches[1];

        $this->travel(6)->minutes();

        $response = $this->from('/login/otp')->post('/login/otp', ['otp' => $otp]);
        $this->assertGuest();
        $response->assertSessionHasErrors('otp');
    }

    public function test_otp_resend_enforces_cooldown_and_rotates_code(): void
    {
        Config::set('telunas.login_otp_resend_cooldown_seconds', 60);

        Http::fake([
            '*/notify-direct' => Http::response(['success' => true], 200),
        ]);

        $user = User::factory()->create([
            'whatsapp_number' => '081234567893',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ]);

        $firstRecorded = Http::recorded(fn ($req) => str_ends_with($req->url(), '/notify-direct'));
        preg_match('/\*(\d{6})\*/', (string) $firstRecorded[0][0]['message'], $m1);
        $firstOtp = $m1[1];

        // Immediate resend blocked by cooldown
        $earlyResend = $this->from('/login/otp')->post('/login/otp/resend');
        $earlyResend->assertSessionHasErrors('otp');

        // Advance past cooldown and resend
        $this->travel(65)->seconds();

        $resendResponse = $this->from('/login/otp')->post('/login/otp/resend');
        $resendResponse->assertRedirect('/login/otp');
        $resendResponse->assertSessionHas('status');

        $allRecorded = Http::recorded(fn ($req) => str_ends_with($req->url(), '/notify-direct'));
        $this->assertCount(2, $allRecorded);
        preg_match('/\*(\d{6})\*/', (string) $allRecorded[1][0]['message'], $m2);
        $secondOtp = $m2[1];

        // Verify with fresh OTP succeeds
        $this->post('/login/otp', ['otp' => $secondOtp])
            ->assertRedirect(route('lean.index', absolute: false));
        $this->assertAuthenticatedAs($user);
    }

    public function test_login_fails_safely_when_whatsapp_bot_is_offline(): void
    {
        Http::fake([
            '*/notify-direct' => Http::response(['error' => 'Bot offline'], 503),
        ]);

        $user = User::factory()->create([
            'whatsapp_number' => '081234567894',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $response = $this->from('/login')->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ]);

        $this->assertGuest();
        $response->assertRedirect('/login');
        $response->assertSessionHasErrors('email');
        $response->assertSessionMissing(LoginOtpController::SESSION_KEY);
        $response->assertSessionMissing(LoginOtpController::BOT_RECOVERY_SESSION_KEY);

        $this->get('/login')->assertInertia(fn (Assert $page) => $page
            ->component('Auth/Login')
            ->where('canRecoverBot', false)
        );

        $this->postJson('/login/bot-start')->assertStatus(403);
        $this->getJson('/login/bot-status')->assertStatus(403);
    }

    public function test_login_otp_can_be_disabled_via_config_flag(): void
    {
        Config::set('telunas.login_otp_enabled', false);

        $user = User::factory()->create([
            'whatsapp_number' => '081234567895',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $response = $this->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ]);

        $this->assertAuthenticatedAs($user);
        $response->assertRedirect(route('lean.index', absolute: false));
    }

    public function test_otp_cancel_clears_session_and_redirects_to_login(): void
    {
        Http::fake([
            '*/notify-direct' => Http::response(['success' => true], 200),
        ]);

        $user = User::factory()->create([
            'whatsapp_number' => '081234567896',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->post('/login', [
            'email'    => $user->email,
            'password' => 'password',
        ])->assertSessionHas(LoginOtpController::SESSION_KEY);

        $cancelResponse = $this->post('/login/otp/cancel');
        $this->assertGuest();
        $cancelResponse->assertRedirect(route('login', absolute: false));
        $cancelResponse->assertSessionMissing(LoginOtpController::SESSION_KEY);
    }

    public function test_users_can_not_authenticate_with_invalid_password(): void
    {
        $user = User::factory()->create([
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->post('/login', [
            'email'    => $user->email,
            'password' => 'wrong-password',
        ]);

        $this->assertGuest();
    }

    public function test_users_can_logout(): void
    {
        $user = User::factory()->create([
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $response = $this->actingAs($user)->post('/logout');

        $this->assertGuest();
        $response->assertRedirect(route('login', absolute: false));
    }

    public function test_wrong_password_on_admin_email_does_not_enable_bot_recovery(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'whatsapp_number' => '08113861133',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $response = $this->from('/login')->post('/login', [
            'email'    => $admin->email,
            'password' => 'wrong-password',
        ]);

        $this->assertGuest();
        $response->assertSessionHasErrors('email');
        $response->assertSessionMissing(LoginOtpController::BOT_RECOVERY_SESSION_KEY);

        $this->get('/login')->assertInertia(fn (Assert $page) => $page
            ->component('Auth/Login')
            ->where('canRecoverBot', false)
        );

        $this->postJson('/login/bot-start')->assertStatus(403);
    }

    public function test_admin_bot_recovery_starts_bot_polls_and_dispatches_otp_when_connected(): void
    {
        Http::fake([
            '*/notify-direct' => Http::sequence()
                ->push(['error' => 'Bot offline'], 503)
                ->push(['success' => true], 200),
        ]);

        $this->mock(WhatsAppBotLauncher::class, function (MockInterface $mock) {
            $mock->shouldReceive('inspectStatus')
                ->times(5)
                ->andReturn(
                    [
                        'reachable'  => false,
                        'connected'  => false,
                        'state'      => 'offline',
                        'raw_status' => 'offline',
                        'message'    => 'Bot WhatsApp sedang offline.',
                    ],
                    [
                        'reachable'  => false,
                        'connected'  => false,
                        'state'      => 'offline',
                        'raw_status' => 'offline',
                        'message'    => 'Bot WhatsApp sedang offline.',
                    ],
                    [
                        'reachable'  => false,
                        'connected'  => false,
                        'state'      => 'offline',
                        'raw_status' => 'offline',
                        'message'    => 'Bot WhatsApp sedang offline.',
                    ],
                    [
                        'reachable'  => true,
                        'connected'  => false,
                        'state'      => 'booting',
                        'raw_status' => 'connecting',
                        'message'    => 'Bot WhatsApp sedang menghubungkan koneksi...',
                    ],
                    [
                        'reachable'  => true,
                        'connected'  => true,
                        'state'      => 'connected',
                        'raw_status' => 'connected',
                        'message'    => 'Bot WhatsApp aktif dan terhubung.',
                    ]
                );

            $mock->shouldReceive('start')
                ->once()
                ->andReturn([
                    'started'         => true,
                    'already_running' => false,
                    'version'         => 'v2',
                    'state'           => 'booting',
                    'message'         => 'Perintah menyalakan Bot WA V2 berhasil dikirim.',
                ]);
        });

        $admin = User::factory()->create([
            'role'            => 'admin',
            'whatsapp_number' => '08113861133',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        // 1. Admin enters valid email + password at Admin Portal while bot is offline
        $loginResponse = $this->from('/telunas123454321/login')->post('/telunas123454321/login', [
            'email'    => $admin->email,
            'password' => 'password',
        ]);

        $this->assertGuest();
        $loginResponse->assertRedirect('/telunas123454321/login');
        $loginResponse->assertSessionHasErrors('email');
        $loginResponse->assertSessionHas(LoginOtpController::BOT_RECOVERY_SESSION_KEY);
        $loginResponse->assertSessionMissing(LoginOtpController::SESSION_KEY);

        // 2. Admin portal renders bottom-left recovery prop for verified admin
        $this->get('/telunas123454321/login')->assertInertia(fn (Assert $page) => $page
            ->component('Auth/Login')
            ->where('isAdminPortal', true)
            ->where('canRecoverBot', true)
            ->where('botRecoveryState', 'offline')
        );

        // 3. Regular /login page remains completely clean even with recovery session
        $this->get('/login')->assertInertia(fn (Assert $page) => $page
            ->component('Auth/Login')
            ->where('isAdminPortal', false)
            ->where('canRecoverBot', false)
        );

        // 3. Clicking "Aktifkan Bot" launches bot and returns booting state
        $startRes = $this->postJson('/login/bot-start');
        $startRes->assertOk()
            ->assertJson([
                'status' => 'booting',
                'state'  => 'booting',
            ]);

        // 4. First poll sees booting
        $poll1 = $this->getJson('/login/bot-status');
        $poll1->assertOk()->assertJson([
            'status' => 'booting',
            'state'  => 'booting',
        ]);
        $this->assertGuest();

        // 5. Second poll sees connected -> dispatches OTP, clears recovery session, returns redirect
        $poll2 = $this->getJson('/login/bot-status');
        $poll2->assertOk()->assertJson([
            'status'   => 'otp_sent',
            'state'    => 'connected',
            'redirect' => '/login/otp',
        ]);
        $this->assertGuest();
        $poll2->assertSessionHas(LoginOtpController::SESSION_KEY);
        $poll2->assertSessionMissing(LoginOtpController::BOT_RECOVERY_SESSION_KEY);

        // 6. Verify Admin completes login using the dispatched WhatsApp OTP
        $recorded = Http::recorded(fn ($req) => str_ends_with($req->url(), '/notify-direct'));
        $this->assertCount(2, $recorded);
        preg_match('/\*(\d{6})\*/', (string) $recorded[1][0]['message'], $matches);
        $otp = $matches[1];

        $this->post('/login/otp', ['otp' => $otp])
            ->assertRedirect(route('lean.index', absolute: false));
        $this->assertAuthenticatedAs($admin);
    }

    public function test_admin_bot_recovery_reports_needs_pairing_cleanly(): void
    {
        Http::fake([
            '*/notify-direct' => Http::response(['error' => 'Not connected'], 503),
        ]);

        $this->mock(WhatsAppBotLauncher::class, function (MockInterface $mock) {
            $mock->shouldReceive('inspectStatus')
                ->andReturn([
                    'reachable'  => true,
                    'connected'  => false,
                    'state'      => 'needs_pairing',
                    'raw_status' => 'qr_ready',
                    'message'    => 'Bot butuh pairing ulang.',
                ]);
            $mock->shouldReceive('fetchAuthState')->andReturn(null);
            $mock->shouldNotReceive('start');
        });

        $admin = User::factory()->create([
            'role'            => 'admin',
            'whatsapp_number' => '08113861133',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->from('/telunas123454321/login')->post('/telunas123454321/login', [
            'email'    => $admin->email,
            'password' => 'password',
        ])->assertSessionHas(LoginOtpController::BOT_RECOVERY_SESSION_KEY);

        $this->postJson('/login/bot-start')
            ->assertOk()
            ->assertJson([
                'status' => 'needs_pairing',
                'state'  => 'needs_pairing',
            ]);

        $this->getJson('/login/bot-status')
            ->assertOk()
            ->assertJson([
                'status' => 'needs_pairing',
                'state'  => 'needs_pairing',
            ]);

        $this->assertGuest();
    }

    public function test_admin_bot_recovery_expires_after_ttl(): void
    {
        Config::set('telunas.admin_bot_recovery_ttl_seconds', 120);

        Http::fake([
            '*/notify-direct' => Http::response(['error' => 'Bot offline'], 503),
        ]);

        $this->mock(WhatsAppBotLauncher::class, function (MockInterface $mock) {
            $mock->shouldReceive('inspectStatus')->andReturn([
                'reachable'  => false,
                'connected'  => false,
                'state'      => 'offline',
                'raw_status' => 'offline',
                'message'    => 'Bot WhatsApp sedang offline.',
            ]);
        });

        $admin = User::factory()->create([
            'role'            => 'admin',
            'whatsapp_number' => '08113861133',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->from('/telunas123454321/login')->post('/telunas123454321/login', [
            'email'    => $admin->email,
            'password' => 'password',
        ])->assertSessionHas(LoginOtpController::BOT_RECOVERY_SESSION_KEY);

        $this->travel(3)->minutes();

        $this->get('/telunas123454321/login')->assertInertia(fn (Assert $page) => $page
            ->component('Auth/Login')
            ->where('canRecoverBot', false)
        );

        $this->postJson('/login/bot-start')->assertStatus(403);
        $this->getJson('/login/bot-status')->assertStatus(403);
    }

    public function test_subsequent_non_admin_login_clears_previous_admin_bot_recovery_session(): void
    {
        Http::fake([
            '*/notify-direct' => Http::response(['error' => 'Bot offline'], 503),
        ]);

        $this->mock(WhatsAppBotLauncher::class, function (MockInterface $mock) {
            $mock->shouldReceive('inspectStatus')->andReturn([
                'reachable'  => false,
                'connected'  => false,
                'state'      => 'offline',
                'raw_status' => 'offline',
                'message'    => 'Bot WhatsApp sedang offline.',
            ]);
        });

        $admin = User::factory()->create([
            'role'            => 'admin',
            'whatsapp_number' => '08113861133',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $staff = User::factory()->create([
            'role'            => 'department',
            'whatsapp_number' => '081234567899',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->from('/telunas123454321/login')->post('/telunas123454321/login', [
            'email'    => $admin->email,
            'password' => 'password',
        ])->assertSessionHas(LoginOtpController::BOT_RECOVERY_SESSION_KEY);

        $this->from('/login')->post('/login', [
            'email'    => $staff->email,
            'password' => 'password',
        ])->assertSessionMissing(LoginOtpController::BOT_RECOVERY_SESSION_KEY);
    }

    public function test_admin_bot_recovery_exposes_qr_and_allows_pairing_code_only_for_verified_admin(): void
    {
        Http::fake([
            '*/notify-direct' => Http::response(['error' => 'Not connected'], 503),
        ]);

        // 1. Unauthenticated caller cannot request pairing code
        $this->postJson('/login/bot-pair', ['phone' => '081234567890'])
            ->assertStatus(403);

        $fakeQr = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';

        $this->mock(WhatsAppBotLauncher::class, function (MockInterface $mock) use ($fakeQr) {
            $mock->shouldReceive('inspectStatus')
                ->andReturn([
                    'reachable'  => true,
                    'connected'  => false,
                    'state'      => 'needs_pairing',
                    'raw_status' => 'qr_ready',
                    'message'    => 'Scan QR untuk menautkan WhatsApp Bot.',
                ]);
            $mock->shouldReceive('fetchAuthState')
                ->andReturn([
                    'qr'           => $fakeQr,
                    'pairingCode'  => null,
                    'pairingPhone' => null,
                    'status'       => 'qr_ready',
                ]);
            $mock->shouldReceive('requestPairingCode')
                ->once()
                ->with('081234567890')
                ->andReturn([
                    'success'     => true,
                    'pairingCode' => 'ABCD-1234',
                    'phone'       => '6281234567890',
                ]);
        });

        $admin = User::factory()->create([
            'role'            => 'admin',
            'whatsapp_number' => '08113861133',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        // 2. Credential-verified Admin gets recovery session
        $this->from('/telunas123454321/login')->post('/telunas123454321/login', [
            'email'    => $admin->email,
            'password' => 'password',
        ])->assertSessionHas(LoginOtpController::BOT_RECOVERY_SESSION_KEY);

        // 3. Admin portal receives QR code on page load
        $this->get('/telunas123454321/login')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Auth/Login')
                ->where('canRecoverBot', true)
                ->where('botRecoveryState', 'needs_pairing')
                ->where('botRecoveryQr', $fakeQr)
            );

        // 4. Regular /login stays completely sterile (no QR leaked)
        $this->get('/login')
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->component('Auth/Login')
                ->where('canRecoverBot', false)
                ->where('botRecoveryQr', null)
            );

        // 5. Polling bot-status returns QR payload
        $this->getJson('/login/bot-status')
            ->assertOk()
            ->assertJsonPath('status', 'needs_pairing')
            ->assertJsonPath('qr', $fakeQr);

        // 6. Verified Admin can request an 8-digit pairing code
        $this->postJson('/login/bot-pair', ['phone' => '081234567890'])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('pairing_code', 'ABCD-1234');
    }

    public function test_polling_bot_status_does_not_rate_limit_otp_verification(): void
    {
        $connected = false;
        $capturedOtp = null;
        Http::fake([
            '*/notify-direct' => function (\Illuminate\Http\Client\Request $request) use (&$capturedOtp, &$connected) {
                if (!$connected) {
                    return Http::response(['error' => 'Not connected'], 503);
                }
                $body = $request->data();
                if (isset($body['message']) && preg_match('/\b(\d{6})\b/', (string) $body['message'], $m)) {
                    $capturedOtp = $m[1];
                }
                return Http::response(['success' => true], 200);
            },
        ]);
        $this->mock(WhatsAppBotLauncher::class, function (MockInterface $mock) use (&$connected) {
            $mock->shouldReceive('inspectStatus')->andReturnUsing(function () use (&$connected) {
                return $connected
                    ? [
                        'reachable'  => true,
                        'connected'  => true,
                        'state'      => 'connected',
                        'raw_status' => 'connected',
                        'message'    => 'Bot aktif.',
                    ]
                    : [
                        'reachable'  => true,
                        'connected'  => false,
                        'state'      => 'needs_pairing',
                        'raw_status' => 'qr_ready',
                        'message'    => 'Scan QR.',
                    ];
            });
            $mock->shouldReceive('fetchAuthState')->andReturn([
                'qr'           => 'data:image/png;base64,iVBORw0KGgo=',
                'pairingCode'  => null,
                'pairingPhone' => null,
                'status'       => 'qr_ready',
            ]);
        });

        $admin = User::factory()->create([
            'role'            => 'admin',
            'whatsapp_number' => '081312867285',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->from('/telunas123454321/login')->post('/telunas123454321/login', [
            'email'    => $admin->email,
            'password' => 'password',
        ])->assertSessionHas(LoginOtpController::BOT_RECOVERY_SESSION_KEY);

        // Simulate polling /login/bot-status 15 times while scanning QR
        for ($i = 0; $i < 15; $i++) {
            $this->getJson('/login/bot-status')->assertOk();
        }

        // Now WhatsApp connects and dispatches OTP automatically
        $connected = true;
        $this->getJson('/login/bot-status')
            ->assertOk()
            ->assertJsonPath('status', 'otp_sent');

        $this->assertNotNull($capturedOtp);

        // Submitting OTP MUST NOT hit 429 Too Many Requests
        $this->post('/login/otp', ['otp' => $capturedOtp])
            ->assertRedirect(route('lean.index', absolute: false));

        $this->assertAuthenticatedAs($admin);
    }
}
