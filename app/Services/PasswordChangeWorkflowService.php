<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserAuditLog;
use App\Notifications\PasswordResetSucceededNotification;
use Illuminate\Support\Facades\Log;

class PasswordChangeWorkflowService
{
    public function __construct(
        private readonly EmployeeSheetService $employeeSheetService,
    ) {
    }

    /**
     * Run post-password-change synchronization, audit logging, and confirmation email.
     *
     * @return array{sheet_synced: bool, audit_logged: bool, email_sent: bool}
     */
    public function afterPasswordChanged(
        User $user,
        string $source = 'reset_link',
        ?string $ipAddress = null,
        ?string $userAgent = null,
    ): array {
        $sheetSynced = false;
        $auditLogged = false;
        $emailSent = false;

        try {
            $sheetSynced = $this->employeeSheetService->syncSingleEmployeeToSheet($user);
            if (!$sheetSynced) {
                Log::warning('Password change succeeded, but Employee Master Sheet sync returned false.', [
                    'user_id' => $user->id,
                    'email'   => $user->email,
                    'source'  => $source,
                ]);
            }
        } catch (\Throwable $e) {
            Log::warning('Employee Master Sheet sync failed after password change.', [
                'user_id' => $user->id,
                'email'   => $user->email,
                'source'  => $source,
                'error'   => $e->getMessage(),
            ]);
        }

        try {
            UserAuditLog::record(
                $user,
                $user,
                'PASSWORD_SELF_RESET',
                [
                    'source'       => $source,
                    'sheet_synced' => $sheetSynced,
                    'before'       => ['password_reset' => false],
                    'after'        => ['password_reset' => true],
                ],
                $ipAddress,
                $userAgent
            );
            $auditLogged = true;
        } catch (\Throwable $e) {
            Log::warning('Failed to record PASSWORD_SELF_RESET audit log.', [
                'user_id' => $user->id,
                'email'   => $user->email,
                'source'  => $source,
                'error'   => $e->getMessage(),
            ]);
        }

        try {
            if (!empty($user->email)) {
                $user->notify(new PasswordResetSucceededNotification($source, $ipAddress, now()));
                $emailSent = true;
            }
        } catch (\Throwable $e) {
            Log::warning('Failed to send password reset confirmation email.', [
                'user_id' => $user->id,
                'email'   => $user->email,
                'source'  => $source,
                'error'   => $e->getMessage(),
            ]);
        }

        return [
            'sheet_synced' => $sheetSynced,
            'audit_logged' => $auditLogged,
            'email_sent'   => $emailSent,
        ];
    }
}
