<?php

namespace App\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\Vite;
use Illuminate\Support\ServiceProvider;
use Inertia\Inertia;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        $this->configureRateLimiters();

        // Force HTTPS URL generation when request is forwarded over HTTPS (tunnels, proxies, cloudflare)
        if (request()->isSecure() || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && $_SERVER['HTTP_X_FORWARDED_PROTO'] === 'https')) {
            URL::forceScheme('https');
        }

        Vite::prefetch(concurrency: 3);

        // Real-time automatic Google Sheets synchronization for LeanIssue
        \App\Models\LeanIssue::observe(\App\Observers\LeanIssueObserver::class);

        // Auto-heal stale public/hot: If Vite dev server is not actively reachable, delete hot file
        if (file_exists(public_path('hot'))) {
            $hotContent = trim(@file_get_contents(public_path('hot')));
            $parsed = parse_url($hotContent);
            $host = $parsed['host'] ?? '127.0.0.1';
            $port = $parsed['port'] ?? 5173;

            $conn = @fsockopen($host, (int) $port, $errno, $errstr, 0.05);
            if (!$conn) {
                @unlink(public_path('hot'));
            } else {
                fclose($conn);
            }
        }

        // Share authenticated user (with role/department data) to every Inertia page
        Inertia::share([
            'auth' => function () {
                $user = auth()->user();
                if (!$user) return ['user' => null];
                return [
                    'user' => [
                        'id'          => $user->id,
                        'name'        => $user->name,
                        'email'       => $user->email,
                        'role'        => $user->role,
                        'department'  => $user->department,
                        'subdivision' => $user->subdivision,
                        'staff_name'  => $user->staff_name,
                    ],
                ];
            },
        ]);
    }

    /**
     * Configure named application rate limiters tuned for Telunas shared Wi-Fi,
     * Google Sheets quotas, and WhatsApp anti-ban protection.
     */
    protected function configureRateLimiters(): void
    {
        RateLimiter::for('login-shared-wifi', function (Request $request) {
            $email = mb_strtolower(trim((string) $request->input('email')));

            return [
                Limit::perMinute(10)->by("login-acct:{$email}|" . $request->ip()),
                Limit::perMinute(60)->by('login-ip:' . $request->ip()),
            ];
        });

        RateLimiter::for('auth-sensitive', function (Request $request) {
            if ($request->user()) {
                return Limit::perMinute(6)->by('auth-user:' . $request->user()->id);
            }

            $email = mb_strtolower(trim((string) $request->input('email')));

            return [
                Limit::perMinute(6)->by("auth-guest:{$email}|" . $request->ip()),
                Limit::perMinute(20)->by('auth-guest-ip:' . $request->ip()),
            ];
        });

        RateLimiter::for('sheets-sync', function (Request $request) {
            return Limit::perMinute(6)->by('sheets:' . ($request->user()?->id ?: $request->ip()));
        });

        RateLimiter::for('sheets-auto', function (Request $request) {
            return Limit::perMinute(12)->by('sheets-auto:' . ($request->user()?->id ?: $request->ip()));
        });

        RateLimiter::for('issue-mutations', function (Request $request) {
            return Limit::perMinute(30)->by('issue-write:' . ($request->user()?->id ?: $request->ip()));
        });

        RateLimiter::for('notification-actions', function (Request $request) {
            return Limit::perMinute(15)->by('notif-action:' . ($request->user()?->id ?: $request->ip()));
        });

        RateLimiter::for('bot-api', function (Request $request) {
            return Limit::perMinute(120)->by('bot-api:' . $request->ip());
        });

        RateLimiter::for('csrf-refresh', function (Request $request) {
            return Limit::perMinute(60)->by('csrf:' . ($request->user()?->id ?: $request->ip()));
        });

        // Dedicated isolated limiters so polling /login/bot-status never shares a bucket with /login/otp
        RateLimiter::for('bot-recovery-start', function (Request $request) {
            return Limit::perMinute(6)->by('bot-rec-start:' . $request->ip());
        });

        RateLimiter::for('bot-recovery-status', function (Request $request) {
            $key = $request->hasSession() ? $request->session()->getId() : $request->ip();

            return Limit::perMinute(60)->by('bot-rec-status:' . $key);
        });

        RateLimiter::for('bot-recovery-pair', function (Request $request) {
            return Limit::perMinute(6)->by('bot-rec-pair:' . $request->ip());
        });

        RateLimiter::for('otp-verify', function (Request $request) {
            $sessKey = $request->hasSession() ? $request->session()->getId() : $request->ip();

            return [
                Limit::perMinute(10)->by('otp-verify-sess:' . $sessKey),
                Limit::perMinute(60)->by('otp-verify-ip:' . $request->ip()),
            ];
        });

        RateLimiter::for('otp-resend', function (Request $request) {
            $sessKey = $request->hasSession() ? $request->session()->getId() : $request->ip();

            return [
                Limit::perMinute(5)->by('otp-resend-sess:' . $sessKey),
                Limit::perMinute(30)->by('otp-resend-ip:' . $request->ip()),
            ];
        });
    }
}
