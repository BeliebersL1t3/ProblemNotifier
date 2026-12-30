<?php

namespace App\Console\Commands;

use App\Services\SheetDriftMonitorService;
use Illuminate\Console\Command;

class CheckSheetDriftCommand extends Command
{
    protected $signature = 'lean:check-sheet-drift {--force : Bypass the 15-minute scan cache} {--no-notify : Scan only without sending WA/Dashboard alerts}';
    protected $description = 'Scan all connected yearly Google Spreadsheets for shifted headers, locked-column tampering, or unpulled safe text edits and alert Admins.';

    public function handle(SheetDriftMonitorService $monitor): int
    {
        $force = (bool) $this->option('force');
        $notify = !(bool) $this->option('no-notify');

        $result = $monitor->getStatus($force, $notify);

        if (empty($result['sync_enabled'])) {
            $this->line('Sheet drift check skipped (Google Sheets sync disabled).');
            return Command::SUCCESS;
        }

        if (!empty($result['scanning'])) {
            $this->line('Sheet drift check already in progress.');
            return Command::SUCCESS;
        }

        $years = implode(', ', $result['connected_years'] ?? []);
        $this->info(sprintf(
            'Sheet Drift Check [%s]: severity=%s, header_errors=%d, locked_rows=%d, allowed_rows=%d, alert_dispatched=%s',
            $years !== '' ? $years : 'no-years',
            $result['severity'] ?? 'none',
            (int) ($result['total_header_errors'] ?? 0),
            (int) ($result['total_locked_rows'] ?? 0),
            (int) ($result['total_allowed_rows'] ?? 0),
            !empty($result['alert_dispatched']) ? 'yes' : 'no'
        ));

        return Command::SUCCESS;
    }
}
