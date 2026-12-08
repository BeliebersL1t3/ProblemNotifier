<?php

namespace Tests;

use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        foreach ([
            'CACHE_STORE' => 'array',
            'MAIL_MAILER' => 'array',
            'SESSION_DRIVER' => 'array',
            'QUEUE_CONNECTION' => 'sync',
        ] as $envKey => $envVal) {
            putenv("{$envKey}={$envVal}");
            $_ENV[$envKey] = $envVal;
            $_SERVER[$envKey] = $envVal;
        }

        $app = parent::createApplication();

        // Enforce in-memory SQLite, array mail/cache/session, and disabled external services for all tests
        $app['config']->set('database.default', 'sqlite');
        $app['config']->set('database.connections.sqlite.database', ':memory:');
        $app['config']->set('cache.default', 'array');
        $app['config']->set('cache.limiter', 'array');
        $app['config']->set('mail.default', 'array');
        $app['config']->set('session.driver', 'array');
        $app['config']->set('queue.default', 'sync');
        $app['config']->set('services.google.credentials_path', 'app/__testing_disabled_google_credentials__.json');
        $app['config']->set('services.google.lean_spreadsheet_id', '');
        $app['config']->set('services.google.tickets_spreadsheet_id', '');
        $app['config']->set('services.google.audit_spreadsheet_id', '');
        $app['config']->set('services.google.employee_spreadsheet_id', '');
        $app['config']->set('telunas.google_sheets.issues_webhook_url', '');
        $app['config']->set('telunas.google_sheets.locations_webhook_url', '');

        if ($app->resolved(\Illuminate\Cache\RateLimiter::class)) {
            $limiter = $app->make(\Illuminate\Cache\RateLimiter::class);
            $cacheProp = new \ReflectionProperty($limiter, 'cache');
            $cacheProp->setAccessible(true);
            $cacheProp->setValue($limiter, $app->make('cache')->driver('array'));
        }

        return $app;
    }

    protected function setUp(): void
    {
        parent::setUp();

        $this->withoutMiddleware([
            ValidateCsrfToken::class,
            PreventRequestForgery::class,
            \App\Http\Middleware\VerifyCsrfToken::class,
        ]);
    }
}
