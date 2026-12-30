<?php

use App\Http\Controllers\Auth\AuthenticatedSessionController;
use App\Http\Controllers\Auth\ConfirmablePasswordController;
use App\Http\Controllers\Auth\EmailVerificationNotificationController;
use App\Http\Controllers\Auth\EmailVerificationPromptController;
use App\Http\Controllers\Auth\LoginOtpController;
use App\Http\Controllers\Auth\NewPasswordController;
use App\Http\Controllers\Auth\PasswordController;
use App\Http\Controllers\Auth\PasswordResetLinkController;
use App\Http\Controllers\Auth\RegisteredUserController;
use App\Http\Controllers\Auth\VerifyEmailController;
use Illuminate\Support\Facades\Route;

Route::middleware('guest')->group(function () {
    Route::get('register', [RegisteredUserController::class, 'create'])
        ->name('register');

    Route::post('register', [RegisteredUserController::class, 'store'])
        ->middleware('throttle:10,1');

    Route::post('register/check-phone', [RegisteredUserController::class, 'checkPhone'])
        ->middleware('throttle:30,1');

    Route::get('login', [AuthenticatedSessionController::class, 'create'])
        ->name('login');

    Route::post('login', [AuthenticatedSessionController::class, 'store'])
        ->middleware('throttle:login-shared-wifi');

    $adminSlug = trim((string) config('telunas.admin_login_slug', 'telunas123454321'), '/');
    if ($adminSlug !== '') {
        Route::get("{$adminSlug}", fn () => redirect()->route('admin.login'));
        Route::get("{$adminSlug}/login", [AuthenticatedSessionController::class, 'createAdmin'])
            ->name('admin.login');
        Route::post("{$adminSlug}/login", [AuthenticatedSessionController::class, 'storeAdmin'])
            ->middleware('throttle:login-shared-wifi')
            ->name('admin.login.store');
    }

    if (app()->environment('local') && (bool) config('app.debug')) {
        Route::post('dev/quick-login', [AuthenticatedSessionController::class, 'devQuickLogin'])
            ->middleware('throttle:30,1')
            ->name('dev.quick-login');
    }

    Route::post('login/bot-start', [LoginOtpController::class, 'startBotForRecovery'])
        ->middleware('throttle:bot-recovery-start')
        ->name('login.bot.start');

    Route::get('login/bot-status', [LoginOtpController::class, 'botRecoveryStatus'])
        ->middleware('throttle:bot-recovery-status')
        ->name('login.bot.status');

    Route::post('login/bot-pair', [LoginOtpController::class, 'requestBotPairingForRecovery'])
        ->middleware('throttle:bot-recovery-pair')
        ->name('login.bot.pair');

    Route::get('login/otp', [LoginOtpController::class, 'show'])
        ->name('login.otp');

    Route::post('login/otp', [LoginOtpController::class, 'verify'])
        ->middleware('throttle:otp-verify')
        ->name('login.otp.verify');

    Route::post('login/otp/resend', [LoginOtpController::class, 'resend'])
        ->middleware('throttle:otp-resend')
        ->name('login.otp.resend');

    Route::post('login/otp/cancel', [LoginOtpController::class, 'cancel'])
        ->name('login.otp.cancel');

    Route::get('forgot-password', [PasswordResetLinkController::class, 'create'])
        ->name('password.request');

    Route::post('forgot-password', [PasswordResetLinkController::class, 'store'])
        ->middleware('throttle:5,1')
        ->name('password.email');

    Route::get('reset-password/{token}', [NewPasswordController::class, 'create'])
        ->name('password.reset');

    Route::post('reset-password', [NewPasswordController::class, 'store'])
        ->middleware('throttle:auth-sensitive')
        ->name('password.store');
});

Route::middleware('auth')->group(function () {
    Route::get('verify-email', EmailVerificationPromptController::class)
        ->name('verification.notice');

    Route::get('verify-email/{id}/{hash}', VerifyEmailController::class)
        ->middleware(['signed', 'throttle:6,1'])
        ->name('verification.verify');

    Route::post('email/verification-notification', [EmailVerificationNotificationController::class, 'store'])
        ->middleware('throttle:6,1')
        ->name('verification.send');

    Route::get('confirm-password', [ConfirmablePasswordController::class, 'show'])
        ->name('password.confirm');

    Route::post('confirm-password', [ConfirmablePasswordController::class, 'store'])
        ->middleware('throttle:auth-sensitive');

    Route::put('password', [PasswordController::class, 'update'])
        ->middleware('throttle:auth-sensitive')
        ->name('password.update');

    Route::post('logout', [AuthenticatedSessionController::class, 'destroy'])
        ->name('logout');
});
