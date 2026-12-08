<?php

namespace Tests\Feature;

use App\Models\ApprovalTicket;
use App\Models\LeanIssue;
use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\AuditSheetService;
use App\Services\EmployeeSheetService;
use App\Services\GoogleSheetsSyncService;
use App\Services\LeanSheetDirectService;
use App\Services\TicketSheetService;
use Database\Seeders\PresentationFreshSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class GoogleSheetsSyncGuardAndFreshSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_all_google_sheets_services_short_circuit_cleanly_when_sync_is_disabled(): void
    {
        config([
            'telunas.google_sheets.sync_enabled'          => false,
            'telunas.google_sheets.issues_webhook_url'    => 'https://example.test/webhook/issues',
            'telunas.google_sheets.locations_webhook_url' => 'https://example.test/webhook/locations',
        ]);

        Http::fake();

        $issue = LeanIssue::create([
            'location'           => 'TPI Villa 1',
            'title'              => 'AC unit warm',
            'description'        => 'Needs coolant check',
            'target_departments' => ['Engineer'],
            'reporter_name'      => 'Admin Telunas',
            'reporter_dept'      => 'Admin',
            'status'             => 'open',
        ]);

        $user = User::factory()->create([
            'role'            => 'department',
            'department'      => 'Engineer',
            'whatsapp_number' => '081234567101',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $auditLog = UserAuditLog::create([
            'admin_id'       => $user->id,
            'target_user_id' => $user->id,
            'action'         => 'USER_UPDATED',
            'target_name'    => $user->name,
            'ip_address'     => '127.0.0.1',
        ]);

        $ticket = new ApprovalTicket([
            'ticket_number' => 'TKT-DEMO-001',
            'user_id'       => $user->id,
            'request_type'  => 'profile_update',
            'status'        => 'pending',
        ]);
        $ticket->id = 999;

        // 1. GoogleSheetsSyncService
        $webhookSync = app(GoogleSheetsSyncService::class);
        $this->assertFalse($webhookSync->syncIssue($issue));
        $this->assertFalse($webhookSync->syncLocationsSummary());
        $staffSyncRes = $webhookSync->syncStaffDirectory();
        $this->assertFalse($staffSyncRes['success']);
        $this->assertTrue($staffSyncRes['skipped']);
        $allSyncRes = $webhookSync->syncAll();
        $this->assertFalse($allSyncRes['success']);
        $this->assertTrue($allSyncRes['skipped']);

        // 2. LeanSheetDirectService
        $leanDirect = app(LeanSheetDirectService::class);
        $this->assertSame([], $leanDirect->getMonthGids());
        $yearRes = $leanDirect->syncIssuesForYear(2026);
        $this->assertFalse($yearRes['success']);
        $this->assertTrue($yearRes['skipped']);
        $allIssuesRes = $leanDirect->syncAllIssues(2026);
        $this->assertFalse($allIssuesRes['success']);
        $this->assertTrue($allIssuesRes['skipped']);
        $this->assertFalse($leanDirect->syncIssueTransfer($issue, 'Engineer', 'IT', 'Admin', 'Routing'));
        $this->assertFalse($leanDirect->syncSingleIssue($issue));
        $this->assertFalse($leanDirect->deleteSingleIssue($issue));
        $this->assertFalse($leanDirect->clearAllMonthlyData());
        $reconcileRes = $leanDirect->reconcilePendingIssues();
        $this->assertTrue($reconcileRes['success']);
        $this->assertTrue($reconcileRes['skipped']);

        // 3. AuditSheetService
        $auditSheet = app(AuditSheetService::class);
        $this->assertFalse($auditSheet->appendLog($auditLog));
        $this->assertFalse($auditSheet->appendLogsBatch([$auditLog]));
        $reconcileAuditRes = $auditSheet->reconcileDeletionsFromSheet();
        $this->assertFalse($reconcileAuditRes['success']);
        $this->assertTrue($reconcileAuditRes['skipped']);
        $syncAuditRes = $auditSheet->syncAllLogs();
        $this->assertFalse($syncAuditRes['success']);
        $this->assertTrue($syncAuditRes['skipped']);

        // 4. EmployeeSheetService
        $employeeSheet = app(EmployeeSheetService::class);
        $empImportRes = $employeeSheet->syncEmployeesFromSheet($user, true);
        $this->assertFalse($empImportRes['success']);
        $this->assertTrue($empImportRes['skipped']);
        $empExportRes = $employeeSheet->exportAllEmployeesToSheet();
        $this->assertFalse($empExportRes['success']);
        $this->assertTrue($empExportRes['skipped']);
        $this->assertFalse($employeeSheet->syncSingleEmployeeToSheet($user));

        // 5. TicketSheetService
        $ticketSheet = app(TicketSheetService::class);
        $this->assertFalse($ticketSheet->syncTicket($ticket));
        $this->assertSame(0, $ticketSheet->syncAllTickets());

        Http::assertNothingSent();
    }

    public function test_presentation_fresh_seeder_creates_1_admin_and_11_departments_with_zero_issues_and_audit_logs(): void
    {
        $this->seed(PresentationFreshSeeder::class);

        $users = User::orderBy('id')->get();
        $this->assertCount(12, $users);

        $admins = $users->where('role', 'admin');
        $departments = $users->where('role', 'department');

        $this->assertCount(1, $admins);
        $this->assertCount(11, $departments);

        $expectedDepartments = array_keys(User::DEPARTMENT_SUBDIVISIONS);
        sort($expectedDepartments);
        $seededDepartments = $departments->pluck('department')->all();
        sort($seededDepartments);
        $this->assertSame($expectedDepartments, $seededDepartments);

        foreach ($users as $account) {
            $this->assertTrue((bool) $account->is_active);
            $this->assertSame('approved', $account->approval_status);
            $this->assertFalse($account->hasDummyEmail(), "Account {$account->email} unexpectedly flagged as dummy email.");
            $this->assertNotEmpty($account->whatsapp_number, "Account {$account->email} is missing a WhatsApp number.");
        }

        $this->assertSame(0, LeanIssue::count());
        $this->assertSame(0, UserAuditLog::count());
    }

    public function test_presentation_fresh_seeder_blocks_primary_database_and_allows_fresh_database(): void
    {
        $this->assertSame('telunas_issue_tracker_fresh', config('database.connections.mysql_fresh.database'));
        $this->assertNotSame('telunas_issue_tracker', config('database.connections.mysql_fresh.database'));

        PresentationFreshSeeder::assertSafeTargetDatabase('telunas_issue_tracker_fresh');
        $this->assertTrue(true);

        $this->expectException(\RuntimeException::class);
        PresentationFreshSeeder::assertSafeTargetDatabase('telunas_issue_tracker');
    }
}
