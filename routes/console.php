<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('lean:reconcile-sheets')
    ->everyMinute()
    ->withoutOverlapping()
    ->runInBackground();

Schedule::command('lean:check-sheet-drift --force')
    ->hourly()
    ->withoutOverlapping()
    ->runInBackground();

Schedule::command('lean:check-escalations')
    ->everyMinute()
    ->withoutOverlapping()
    ->runInBackground();

Schedule::command('lean:flush-wa-notifications')
    ->everyMinute()
    ->withoutOverlapping()
    ->runInBackground();

Schedule::call(static function () {
    \Illuminate\Support\Facades\Cache::put(
        \App\Services\SystemIntegrationService::SCHEDULER_HEARTBEAT_KEY,
        now('Asia/Jakarta')->toIso8601String(),
        now()->addHours(24)
    );
})->everyMinute()->name('telunas-scheduler-heartbeat');

// Automatically prune expired sessions and finished queue batches to keep the database slim
Schedule::command('session:prune')
    ->daily()
    ->runInBackground();

Schedule::command('queue:prune-batches')
    ->daily()
    ->runInBackground();



