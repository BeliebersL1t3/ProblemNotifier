<?php

namespace Tests;

use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        putenv('CACHE_STORE=array');
        $_ENV['CACHE_STORE'] = 'array';
        $_SERVER['CACHE_STORE'] = 'array';

        $app = parent::createApplication();

        // Enforce in-memory SQLite and array cache for all tests so dev database/cache is never touched or leaked
        $app['config']->set('database.default', 'sqlite');
        $app['config']->set('database.connections.sqlite.database', ':memory:');
        $app['config']->set('cache.default', 'array');
        $app['config']->set('cache.limiter', 'array');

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
