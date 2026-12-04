<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Models\UserAuditLog;
use App\Notifications\PasswordResetSucceededNotification;
use App\Services\AuditSheetService;
use App\Services\EmployeeSheetService;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class PasswordResetTest extends TestCase
{
    use RefreshDatabase;

    public function test_reset_password_link_screen_can_be_rendered(): void
    {
        $response = $this->get('/forgot-password');

        $response->assertStatus(200);
    }

    public function test_reset_password_link_can_be_requested(): void
    {
        Notification::fake();

        $user = User::factory()->create();

        $this->post('/forgot-password', ['email' => $user->email]);

        Notification::assertSentTo($user, ResetPassword::class);
    }

    public function test_reset_password_screen_can_be_rendered(): void
    {
        Notification::fake();

        $user = User::factory()->create();

        $this->post('/forgot-password', ['email' => $user->email]);

        Notification::assertSentTo($user, ResetPassword::class, function ($notification) {
            $response = $this->get('/reset-password/'.$notification->token);

            $response->assertStatus(200);

            return true;
        });
    }

    public function test_password_can_be_reset_with_valid_token(): void
    {
        Notification::fake();

        $this->mock(EmployeeSheetService::class, function ($mock) {
            $mock->shouldReceive('syncSingleEmployeeToSheet')->once()->andReturn(true);
        });
        $this->mock(AuditSheetService::class, function ($mock) {
            $mock->shouldReceive('appendLog')->andReturn(false);
        });

        $user = User::factory()->create(['raw_password' => 'old-raw-secret']);

        $this->post('/forgot-password', ['email' => $user->email]);

        Notification::assertSentTo($user, ResetPassword::class, function ($notification) use ($user) {
            $response = $this->post('/reset-password', [
                'token' => $notification->token,
                'email' => $user->email,
                'password' => 'new-secure-password-123',
                'password_confirmation' => 'new-secure-password-123',
            ]);

            $response
                ->assertSessionHasNoErrors()
                ->assertRedirect(route('login'));

            return true;
        });

        $user->refresh();
        $this->assertTrue(Hash::check('new-secure-password-123', $user->password));
        $this->assertNull($user->raw_password);

        Notification::assertSentTo($user, PasswordResetSucceededNotification::class);

        $this->assertDatabaseHas('user_audit_logs', [
            'admin_id'       => $user->id,
            'target_user_id' => $user->id,
            'action'         => 'PASSWORD_SELF_RESET',
        ]);
    }

    public function test_password_reset_rejects_reusing_old_password_and_preserves_token(): void
    {
        Notification::fake();

        $this->mock(EmployeeSheetService::class, function ($mock) {
            $mock->shouldReceive('syncSingleEmployeeToSheet')->once()->andReturn(true);
        });
        $this->mock(AuditSheetService::class, function ($mock) {
            $mock->shouldReceive('appendLog')->andReturn(false);
        });

        $user = User::factory()->create();

        $this->post('/forgot-password', ['email' => $user->email]);

        Notification::assertSentTo($user, ResetPassword::class, function ($notification) use ($user) {
            // 1. Attempting to reuse old password ('password') must fail with error on 'password'
            $rejected = $this->post('/reset-password', [
                'token'                 => $notification->token,
                'email'                 => $user->email,
                'password'              => 'password',
                'password_confirmation' => 'password',
            ]);

            $rejected->assertSessionHasErrors('password');
            $this->assertTrue(Hash::check('password', $user->refresh()->password));
            Notification::assertNotSentTo($user, PasswordResetSucceededNotification::class);

            // 2. The reset token must still be valid for submitting a genuinely new password
            $accepted = $this->post('/reset-password', [
                'token'                 => $notification->token,
                'email'                 => $user->email,
                'password'              => 'brand-new-password-456',
                'password_confirmation' => 'brand-new-password-456',
            ]);

            $accepted
                ->assertSessionHasNoErrors()
                ->assertRedirect(route('login'));

            return true;
        });

        $this->assertTrue(Hash::check('brand-new-password-456', $user->refresh()->password));
        Notification::assertSentTo($user, PasswordResetSucceededNotification::class);
    }

    public function test_password_reset_with_invalid_token_does_not_leak_password_oracle(): void
    {
        Notification::fake();

        $user = User::factory()->create();

        $response = $this->post('/reset-password', [
            'token'                 => 'invalid-reset-token',
            'email'                 => $user->email,
            'password'              => 'password',
            'password_confirmation' => 'password',
        ]);

        // Must fail on 'email' (invalid token), NOT reveal via 'password' that 'password' matched
        $response->assertSessionHasErrors('email');
        $response->assertSessionDoesntHaveErrors('password');
    }
}
