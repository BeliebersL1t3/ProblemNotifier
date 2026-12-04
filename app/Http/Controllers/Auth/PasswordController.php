<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Services\PasswordChangeWorkflowService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class PasswordController extends Controller
{
    /**
     * Update the user's password.
     */
    public function update(Request $request, PasswordChangeWorkflowService $passwordWorkflow): RedirectResponse
    {
        $validated = $request->validate([
            'current_password' => ['required', 'current_password'],
            'password' => ['required', Password::defaults(), 'confirmed'],
        ]);

        $user = $request->user();

        if (Hash::check((string) $validated['password'], (string) $user->password)) {
            $isEn = app()->getLocale() === 'en';
            throw ValidationException::withMessages([
                'password' => [
                    $isEn
                        ? 'Your new password cannot be the same as your current password. Please choose a different password.'
                        : 'Password baru tidak boleh sama dengan password lama Anda. Silakan gunakan password lain.',
                ],
            ]);
        }

        $user->forceFill([
            'password'     => Hash::make($validated['password']),
            'raw_password' => null,
        ])->save();

        $passwordWorkflow->afterPasswordChanged(
            $user,
            'profile_update',
            $request->ip(),
            $request->userAgent()
        );

        return back();
    }
}
