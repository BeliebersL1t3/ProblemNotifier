<?php

namespace App\Console\Commands;

use App\Services\ReporterWhatsAppOutboxService;
use Illuminate\Console\Command;

class FlushPendingWhatsAppNotificationsCommand extends Command
{
    protected $signature = 'lean:flush-wa-notifications {--limit=50 : Max pending notifications to flush per run}';
    protected $description = 'Flush pending WhatsApp reporter notifications in FIFO order with delayed timestamps';

    public function handle(ReporterWhatsAppOutboxService $outbox): int
    {
        $limit = max(1, (int) $this->option('limit'));
        $result = $outbox->flushPending($limit);

        if (!empty($result['skipped'])) {
            $this->line('Skipped: flush lock is currently active.');
            return Command::SUCCESS;
        }

        $this->info("WA Outbox Flush: sent={$result['sent']}, failed={$result['failed']}, still_pending={$result['still_pending']}");

        return Command::SUCCESS;
    }
}
