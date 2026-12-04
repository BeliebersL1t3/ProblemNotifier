<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\PasswordChangeWorkflowService;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class NewPasswordController extends Controller
{
    /**
     * Display the password reset view.
     */
    public function create(Request $request): Response
    {
        return Inertia::render('Auth/ResetPassword', [
            'email' => $request->email,
            'token' => $request->route('token'),
        ]);
    }

    /**
     * Handle an incoming new password request.
     *
     * @throws ValidationException
     */
    public function store(Request $request, PasswordChangeWorkflowService $passwordWorkflow): RedirectResponse
    {
        $request->validate([
            'token' => 'required',
            'email' => 'required|email',
            'password' => ['required', 'confirmed', Rules\Password::defaults()],
        ]);

        // Only check password reuse after verifying a valid reset token to prevent unauthenticated password-oracle probing,
        // and check before Password::reset() so the token is not consumed when rejecting an old password.
        $broker = Password::broker();
        $candidateUser = $broker->getUser($request->only('email'));
        if ($candidateUser instanceof User && $broker->tokenExists($candidateUser, (string) $request->input('token'))) {
            if (Hash::check((string) $request->password, (string) $candidateUser->password)) {
                $isEn = app()->getLocale() === 'en';
                throw ValidationException::withMessages([
                    'password' => [
                        $isEn
                            ? 'Your new password cannot be the same as your previous password. Please choose a different password.'
                            : 'Password baru tidak boleh sama dengan password lama Anda. Silakan gunakan password lain.',
                    ],
                ]);
            }
        }

        // Here we will attempt to reset the user's password. If it is successful we
        // will update the password on an actual user model and persist it to the
        // database. Otherwise we will parse the error and return the response.
        $status = Password::reset(
            $request->only('email', 'password', 'password_confirmation', 'token'),
            function ($user) use ($request, $passwordWorkflow) {
                $user->forceFill([
                    'password' => Hash::make($request->password),
                    'raw_password' => null,
                    'remember_token' => Str::random(60),
                ])->save();

                event(new PasswordReset($user));

                $passwordWorkflow->afterPasswordChanged(
                    $user,
                    'reset_link',
                    $request->ip(),
                    $request->userAgent()
                );
            }
        );

        // If the password was successfully reset, we will redirect the user back to
        // the application's home authenticated view. If there is an error we can
        // redirect them back to where they came from with their error message.
        if ($status == Password::PASSWORD_RESET) {
            $isEn = app()->getLocale() === 'en';
            $statusMessage = $isEn
                ? 'Your password has been reset successfully. A confirmation email has been sent—please sign in with your new password.'
                : 'Reset ulang password Anda berhasil. Email konfirmasi telah dikirim, silakan masuk menggunakan password baru Anda.';

            return redirect()->route('login')->with('status', $statusMessage);
        }

        throw ValidationException::withMessages([
            'email' => [trans($status)],
        ]);
    }
}
