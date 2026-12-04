<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\PasswordResetSucceededNotification;
use App\Services\AuditSheetService;
use App\Services\EmployeeSheetService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class PasswordUpdateTest extends TestCase
{
    use RefreshDatabase;

    public function test_password_can_be_updated(): void
    {
        Notification::fake();

        $this->mock(EmployeeSheetService::class, function ($mock) {
            $mock->shouldReceive('syncSingleEmployeeToSheet')->once()->andReturn(true);
        });
        $this->mock(AuditSheetService::class, function ($mock) {
            $mock->shouldReceive('appendLog')->andReturn(false);
        });

        $user = User::factory()->create(['raw_password' => 'old-raw-secret']);

        $response = $this
            ->actingAs($user)
            ->from('/profile')
            ->put('/password', [
                'current_password' => 'password',
                'password' => 'new-password',
                'password_confirmation' => 'new-password',
            ]);

        $response
            ->assertSessionHasNoErrors()
            ->assertRedirect('/profile');

        $user->refresh();
        $this->assertTrue(Hash::check('new-password', $user->password));
        $this->assertNull($user->raw_password);

        Notification::assertSentTo($user, PasswordResetSucceededNotification::class);
        $this->assertDatabaseHas('user_audit_logs', [
            'admin_id'       => $user->id,
            'target_user_id' => $user->id,
            'action'         => 'PASSWORD_SELF_RESET',
        ]);
    }

    public function test_password_update_rejects_reusing_current_password(): void
    {
        Notification::fake();

        $user = User::factory()->create();

        $response = $this
            ->actingAs($user)
            ->from('/profile')
            ->put('/password', [
                'current_password' => 'password',
                'password' => 'password',
                'password_confirmation' => 'password',
            ]);

        $response
            ->assertSessionHasErrors('password')
            ->assertRedirect('/profile');

        Notification::assertNotSentTo($user, PasswordResetSucceededNotification::class);
        $this->assertDatabaseMissing('user_audit_logs', [
            'admin_id' => $user->id,
            'action'   => 'PASSWORD_SELF_RESET',
        ]);
    }

    public function test_correct_password_must_be_provided_to_update_password(): void
    {
        $user = User::factory()->create();

        $response = $this
            ->actingAs($user)
            ->from('/profile')
            ->put('/password', [
                'current_password' => 'wrong-password',
                'password' => 'new-password',
                'password_confirmation' => 'new-password',
            ]);

        $response
            ->assertSessionHasErrors('current_password')
            ->assertRedirect('/profile');
    }
}
