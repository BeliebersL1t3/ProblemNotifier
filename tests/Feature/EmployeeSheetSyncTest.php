<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\AuditSheetService;
use App\Services\EmployeeSheetService;
use Carbon\Carbon;
use Google\Service\Sheets;
use Google\Service\Sheets\BatchGetValuesResponse;
use Google\Service\Sheets\Resource\Spreadsheets;
use Google\Service\Sheets\Resource\SpreadsheetsValues;
use Google\Service\Sheets\Spreadsheet;
use Google\Service\Sheets\Sheet;
use Google\Service\Sheets\SheetProperties;
use Google\Service\Sheets\ValueRange;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class EmployeeSheetSyncTest extends TestCase
{
    use RefreshDatabase;

    protected ?string $originalConfigFileContent = null;
    protected string $configFilePath;

    protected function setUp(): void
    {
        parent::setUp();
        $this->configFilePath = storage_path('app/employee_spreadsheet_config.json');
        if (File::exists($this->configFilePath)) {
            $this->originalConfigFileContent = File::get($this->configFilePath);
        }

        Http::fake([
            'http://127.0.0.1:3000/*' => Http::response(['success' => true], 200),
            '*' => Http::response(['success' => true], 200),
        ]);
    }

    protected function tearDown(): void
    {
        // Explicitly guarantee production config is always restored to 1KM1AXSZS6-KXJdnKUfpfYaWypyKa8Homam4ce3t160M
        $prodConfig = [
            'spreadsheet_id' => '1KM1AXSZS6-KXJdnKUfpfYaWypyKa8Homam4ce3t160M',
            'updated_at'     => Carbon::now('Asia/Jakarta')->toIso8601String(),
        ];
        File::put($this->configFilePath, json_encode($prodConfig, JSON_PRETTY_PRINT));

        parent::tearDown();
    }

    public function test_extract_spreadsheet_id(): void
    {
        $url1 = 'https://docs.google.com/spreadsheets/d/1hF2X6DrcWvOv4h77T_B4pmcNklO2-Zq2CzAiAR-UYIg/edit#gid=0';
        $this->assertEquals('1hF2X6DrcWvOv4h77T_B4pmcNklO2-Zq2CzAiAR-UYIg', EmployeeSheetService::extractSpreadsheetId($url1));

        $rawId = '11FJllelJdd37tR9dUnCawgU1iycm6bQOLMgHM2t-z84';
        $this->assertEquals($rawId, EmployeeSheetService::extractSpreadsheetId($rawId));

        $this->assertNull(EmployeeSheetService::extractSpreadsheetId(''));
        $this->assertNull(EmployeeSheetService::extractSpreadsheetId('invalid_id'));
    }

    public function test_normalize_phone_number(): void
    {
        $this->assertEquals('6281234567890', EmployeeSheetService::normalizePhoneNumber('0812-3456-7890'));
        $this->assertEquals('6281234567890', EmployeeSheetService::normalizePhoneNumber('+62 812 3456 7890'));
        $this->assertEquals('6281234567890', EmployeeSheetService::normalizePhoneNumber('81234567890'));
        $this->assertEquals('6281234567890', EmployeeSheetService::normalizePhoneNumber('6281234567890'));
        $this->assertNull(EmployeeSheetService::normalizePhoneNumber(''));
    }

    public function test_is_bcrypt_hash(): void
    {
        $plain = 'Telunas#2026';
        $this->assertFalse(EmployeeSheetService::isBcryptHash($plain));

        $hash = Hash::make($plain);
        $this->assertTrue(EmployeeSheetService::isBcryptHash($hash));
        $this->assertFalse(EmployeeSheetService::isBcryptHash('md5_or_short_string'));
    }

    public function test_admin_can_get_and_update_employee_sheet_config(): void
    {
        $admin = User::factory()->create([
            'role' => 'admin',
            'department' => 'IT',
            'staff_name' => 'Admin Test',
        ]);

        $staff = User::factory()->create([
            'role' => 'staff',
            'department' => 'HK',
            'staff_name' => 'Staff Test',
        ]);

        // Staff is forbidden
        $this->actingAs($staff)->get('/users/employee-sheet-config')->assertStatus(403);
        $this->actingAs($staff)->post('/users/employee-sheet-config', [
            'url' => 'https://docs.google.com/spreadsheets/d/1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890/edit',
        ])->assertStatus(403);

        // Admin can update
        $res = $this->actingAs($admin)->post('/users/employee-sheet-config', [
            'url' => 'https://docs.google.com/spreadsheets/d/1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890/edit',
        ]);
        $res->assertStatus(200);
        $res->assertJsonPath('success', true);
        $res->assertJsonPath('spreadsheet_id', '1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890');

        // Admin can read back config
        $getRes = $this->actingAs($admin)->get('/users/employee-sheet-config');
        $getRes->assertStatus(200);
        $getRes->assertJsonPath('spreadsheet_id', '1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890');
    }

    public function test_sync_employees_handles_bcrypt_and_updates_database(): void
    {
        $admin = User::factory()->create([
            'role' => 'admin',
            'department' => 'IT',
            'staff_name' => 'Admin Officer',
        ]);

        // Mock Google Sheets Service
        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);

        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        // Mock metadata
        $sheetProp = new SheetProperties();
        $sheetProp->setTitle('Data Karyawan');
        $sheetProp->setSheetId(0);

        $sheetObj = new Sheet();
        $sheetObj->setProperties($sheetProp);

        $spreadsheetObj = new Spreadsheet();
        $spreadsheetObj->setSheets([$sheetObj]);

        $mockSpreadsheets->method('get')->willReturn($spreadsheetObj);

        // Mock reading rows A2:I:
        // Row 1: New employee with plain-text password -> must be hashed into DB and marked for write-back
        // Row 2: Existing employee with already hashed Bcrypt password -> must preserve hash without re-hashing
        $existingHash = Hash::make('SecretPass123');
        $existingStaff = User::factory()->create([
            'name'            => 'Budi Existing',
            'staff_name'      => 'Budi Existing',
            'email'           => 'budi@telunasresorts.com',
            'whatsapp_number' => '628111222333',
            'department'      => 'HK',
            'password'        => $existingHash,
        ]);

        $mockRows = [
            [
                'Ahmad Baru',            // A: Nama
                'Engineering',           // B: Dept
                '081234567890',          // C: Phone
                'ahmad@telunas.internal',// D: Email
                'PlainPass2026!',        // E: Password (plain text)
                'staff',                 // F: Role
                'Pest Control',          // G: Subdivisi
                'Aktif',                 // H: Status
                '',                      // I: Status Sync
            ],
            [
                'Budi Existing',         // A: Nama
                'Housekeeping',          // B: Dept
                '628111222333',          // C: Phone
                'budi@telunasresorts.com',// D: Email
                $existingHash,           // E: Password (already Bcrypt hash!)
                'admin',                 // F: Role (promoted to admin)
                'Room',                  // G: Subdivisi
                'Aktif',                 // H: Status
                '',                      // I: Status Sync
            ],
        ];

        $valRange = new ValueRange();
        $valRange->setValues($mockRows);
        $mockValues->method('get')->willReturn($valRange);

        // Expect batch update back to spreadsheet
        $batchWriteBackRecorded = false;
        $mockValues->method('batchUpdate')->willReturnCallback(function ($sheetId, $body) use (&$batchWriteBackRecorded) {
            $batchWriteBackRecorded = true;
            return true;
        });

        // Inject mock service
        $service = new EmployeeSheetService();
        $service->setSpreadsheetId('1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890');

        $reflection = new \ReflectionClass($service);
        $prop = $reflection->getProperty('sheets');
        $prop->setAccessible(true);
        $prop->setValue($service, $mockSheets);

        $result = $service->syncEmployeesFromSheet($admin);

        $this->assertTrue($result['success']);
        $this->assertEquals(1, $result['created']);
        $this->assertEquals(1, $result['updated']);
        $this->assertEquals(1, $result['hashed_passwords']);
        $this->assertTrue($batchWriteBackRecorded);

        // Verify Ahmad Baru was created
        $ahmad = User::where('staff_name', 'Ahmad Baru')->firstOrFail();
        $this->assertEquals('Engineer', $ahmad->department);
        $this->assertEquals('6281234567890', $ahmad->whatsapp_number);
        $this->assertTrue(Hash::check('PlainPass2026!', $ahmad->password));

        // Verify Budi was updated & role changed to admin
        $budi = User::where('staff_name', 'Budi Existing')->firstOrFail();
        $this->assertEquals('admin', $budi->role);
        $this->assertEquals('HK', $budi->department);
        // Password hash should remain original
        $this->assertEquals($existingHash, $budi->password);

        // Verify UserAuditLogs
        $batchLog = UserAuditLog::where('action', 'BATCH_USERS_SYNCED_FROM_SHEET')->latest()->first();
        $this->assertNotNull($batchLog);
        $this->assertEquals($admin->id, $batchLog->admin_id);

        $createdLog = UserAuditLog::where('action', 'USER_CREATED_VIA_SHEET_SYNC')
            ->where('target_user_id', $ahmad->id)
            ->first();
        $this->assertNotNull($createdLog);
        $this->assertEquals('Google Spreadsheet (Data Karyawan)', $createdLog->changes['source']);

        $updatedLog = UserAuditLog::where('action', 'USER_UPDATED_VIA_SHEET_SYNC')
            ->where('target_user_id', $budi->id)
            ->first();
        $this->assertNotNull($updatedLog);
        $this->assertEquals('admin', $updatedLog->changes['after']['role']);
    }

    public function test_export_and_sync_sheet_routes_are_not_intercepted_by_wildcard_user_id(): void
    {
        $admin = User::factory()->create([
            'role' => 'admin',
            'department' => 'IT',
            'staff_name' => 'Admin Routes Test',
        ]);

        $mockService = $this->createMock(EmployeeSheetService::class);
        $mockService->method('getSpreadsheetId')->willReturn('1KM1AXSZS6-KXJdnKUfpfYaWypyKa8Homam4ce3t160M');
        $mockService->method('exportAllEmployeesToSheet')->willReturn([
            'success'         => true,
            'message'         => '59 data karyawan berhasil diekspor.',
            'count'           => 59,
            'spreadsheet_url' => 'https://docs.google.com/spreadsheets/d/1KM1AXSZS6-KXJdnKUfpfYaWypyKa8Homam4ce3t160M/edit',
        ]);
        $mockService->method('syncEmployeesFromSheet')->willReturn([
            'success'          => true,
            'message'          => 'Sync berhasil.',
            'created'          => 0,
            'updated'          => 0,
            'hashed_passwords' => 0,
            'skipped'          => 0,
            'errors'           => [],
            'spreadsheet_url'  => 'https://docs.google.com/spreadsheets/d/1KM1AXSZS6-KXJdnKUfpfYaWypyKa8Homam4ce3t160M/edit',
        ]);

        $this->app->instance(EmployeeSheetService::class, $mockService);

        // Test POST /api/users/export-sheet
        $resExport = $this->actingAs($admin)->postJson('/api/users/export-sheet');
        $resExport->assertStatus(200);
        $resExport->assertJsonPath('success', true);
        $resExport->assertJsonPath('count', 59);

        // Test POST /users/export-sheet
        $resExportWeb = $this->actingAs($admin)->postJson('/users/export-sheet');
        $resExportWeb->assertStatus(200);

        // Test POST /api/users/sync-sheet
        $resSync = $this->actingAs($admin)->postJson('/api/users/sync-sheet');
        $resSync->assertStatus(200);
        $resSync->assertJsonPath('success', true);

        // Test POST /users/sync-sheet
        $resSyncWeb = $this->actingAs($admin)->postJson('/users/sync-sheet');
        $resSyncWeb->assertStatus(200);
    }

    public function test_sync_single_employee_to_sheet(): void
    {
        $user = User::factory()->create([
            'staff_name' => 'Charlie Delta',
            'department' => 'Kitchen',
            'whatsapp_number' => '628999888777',
            'email' => 'charlie@telunasresorts.com',
            'role' => 'staff',
        ]);

        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);

        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        $meta = new Spreadsheet();
        $sheetObj = new Sheet();
        $props = new SheetProperties();
        $props->setTitle('Data Karyawan');
        $sheetObj->setProperties($props);
        $meta->setSheets([$sheetObj]);
        $mockSpreadsheets->method('get')->willReturn($meta);

        // Mock existing rows: row 2 is Charlie Delta
        $valRange = new ValueRange();
        $valRange->setValues([
            ['Charlie Delta', 'Kitchen', '628999888777', 'charlie@telunasresorts.com', 'oldhash', 'staff', '', 'Aktif', 'Tersinkron'],
        ]);
        $mockValues->method('get')->willReturn($valRange);

        $updatedRange = null;
        $mockValues->method('update')->willReturnCallback(function ($sheetId, $range, $body) use (&$updatedRange) {
            $updatedRange = $range;
            return true;
        });

        $service = new EmployeeSheetService();
        $service->setSpreadsheetId('1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890');

        $reflection = new \ReflectionClass($service);
        $prop = $reflection->getProperty('sheets');
        $prop->setAccessible(true);
        $prop->setValue($service, $mockSheets);

        $success = $service->syncSingleEmployeeToSheet($user);

        $this->assertTrue($success);
        $this->assertEquals('Data Karyawan!A2:K2', $updatedRange);
    }

    public function test_sync_employees_records_password_updated_via_sheet_sync_audit_log(): void
    {
        $admin = User::factory()->create([
            'role' => 'admin',
            'department' => 'IT',
            'staff_name' => 'Admin Pass Sync',
        ]);

        $existingStaff = User::factory()->create([
            'name' => 'Rudi Staff',
            'staff_name' => 'Rudi Staff',
            'email' => 'rudi@telunasresorts.com',
            'whatsapp_number' => '628123444555',
            'department' => 'Kitchen',
            'password' => Hash::make('OldSecret2025!'),
        ]);

        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);

        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        $meta = new Spreadsheet();
        $sheetObj = new Sheet();
        $props = new SheetProperties();
        $props->setTitle('Data Karyawan');
        $sheetObj->setProperties($props);
        $meta->setSheets([$sheetObj]);
        $mockSpreadsheets->method('get')->willReturn($meta);

        // Row has plain text password 'NewTelunas2026!'
        $valRange = new ValueRange();
        $valRange->setValues([
            ['Rudi Staff', 'Kitchen', '628123444555', 'rudi@telunasresorts.com', 'NewTelunas2026!', 'staff', '', 'Aktif', ''],
        ]);
        $mockValues->method('get')->willReturn($valRange);
        $mockValues->method('batchUpdate')->willReturn(true);

        $service = new EmployeeSheetService();
        $service->setSpreadsheetId('1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890');

        $reflection = new \ReflectionClass($service);
        $prop = $reflection->getProperty('sheets');
        $prop->setAccessible(true);
        $prop->setValue($service, $mockSheets);

        $result = $service->syncEmployeesFromSheet($admin);

        $this->assertTrue($result['success']);
        $this->assertEquals(1, $result['hashed_passwords']);

        // Check password changed in DB
        $freshRudi = $existingStaff->fresh();
        $this->assertTrue(Hash::check('NewTelunas2026!', $freshRudi->password));

        // Check audit log
        $passLog = UserAuditLog::where('action', 'PASSWORD_UPDATED_VIA_SHEET_SYNC')
            ->where('target_user_id', $existingStaff->id)
            ->first();
        $this->assertNotNull($passLog);
        $this->assertEquals($admin->id, $passLog->admin_id);
        $this->assertTrue($passLog->changes['after']['password_reset']);
    }

    public function test_dry_run_preview_detects_admin_promotion_without_mutating_database_and_enforces_preview_hash(): void
    {
        $admin = User::factory()->create([
            'role'       => 'admin',
            'department' => 'IT',
            'staff_name' => 'Admin Reviewer',
        ]);

        $existingHash = Hash::make('StaySafe2026!');
        $staff = User::factory()->create([
            'name'            => 'Ana Marketing',
            'staff_name'      => 'Ana Marketing',
            'email'           => 'ana@telunasresorts.com',
            'whatsapp_number' => '628123999888',
            'department'      => 'HR',
            'role'            => 'staff',
            'password'        => $existingHash,
        ]);

        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);

        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        $meta = new Spreadsheet();
        $sheetObj = new Sheet();
        $props = new SheetProperties();
        $props->setTitle('Data Karyawan');
        $sheetObj->setProperties($props);
        $meta->setSheets([$sheetObj]);
        $mockSpreadsheets->method('get')->willReturn($meta);

        // Sheet promotes Ana Marketing from staff -> admin
        $valRange = new ValueRange();
        $valRange->setValues([
            ['Ana Marketing', 'HR', '628123999888', 'ana@telunasresorts.com', $existingHash, 'admin', '', 'Aktif', ''],
        ]);
        $mockValues->method('get')->willReturn($valRange);

        // batchUpdate MUST NOT be called during dry-run or stale hash rejection
        $batchUpdateCalls = 0;
        $mockValues->method('batchUpdate')->willReturnCallback(function () use (&$batchUpdateCalls) {
            $batchUpdateCalls++;
            return true;
        });

        $service = new EmployeeSheetService();
        $service->setSpreadsheetId('1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890');
        $reflection = new \ReflectionClass($service);
        $prop = $reflection->getProperty('sheets');
        $prop->setAccessible(true);
        $prop->setValue($service, $mockSheets);

        // 1. Dry-run preview
        $preview = $service->syncEmployeesFromSheet($admin, true);

        $this->assertTrue($preview['success']);
        $this->assertTrue($preview['dry_run']);
        $this->assertFalse($preview['stale_preview']);
        $this->assertNotEmpty($preview['preview_hash']);
        $this->assertEquals(1, $preview['updated']);
        $this->assertCount(1, $preview['changes']);
        $this->assertEquals('Ana Marketing', $preview['changes'][0]['name']);
        $this->assertTrue($preview['changes'][0]['sensitive']);
        $this->assertContains('PROMOTED_TO_ADMIN', $preview['changes'][0]['sensitive_tags']);
        $this->assertCount(1, $preview['security_alerts']);
        $this->assertEquals('critical', $preview['security_alerts'][0]['severity']);
        $this->assertEquals(0, $batchUpdateCalls);

        // Database must remain untouched after dry-run
        $this->assertEquals('staff', $staff->fresh()->role);
        $this->assertEquals(0, UserAuditLog::where('target_user_id', $staff->id)->count());

        // 2. Stale preview hash (simulating sheet tampering between preview and apply) MUST be rejected
        $staleAttempt = $service->syncEmployeesFromSheet($admin, false, str_repeat('0', 64));

        $this->assertFalse($staleAttempt['success']);
        $this->assertTrue($staleAttempt['stale_preview']);
        $this->assertEquals('staff', $staff->fresh()->role);
        $this->assertEquals(0, $batchUpdateCalls);

        // 3. Valid preview hash applies the change cleanly
        $applied = $service->syncEmployeesFromSheet($admin, false, $preview['preview_hash']);

        $this->assertTrue($applied['success']);
        $this->assertFalse($applied['dry_run']);
        $this->assertFalse($applied['stale_preview']);
        $this->assertEquals(1, $applied['updated']);
        $this->assertCount(1, $applied['changes']);
        $this->assertEquals('admin', $staff->fresh()->role);
        $this->assertEquals(1, $batchUpdateCalls);
    }

    public function test_demoted_admin_receives_pre_revocation_whatsapp_alert_at_original_phone_even_if_phone_changed_in_sheet(): void
    {
        $actingAdmin = User::factory()->create([
            'name'            => 'Super Admin',
            'staff_name'      => 'Super Admin',
            'email'           => 'superadmin@telunasresorts.com',
            'whatsapp_number' => '628111000111',
            'role'            => 'admin',
            'department'      => 'IT',
            'is_active'       => true,
        ]);

        $existingHash = Hash::make('AdminPass2026!');
        $victimAdmin = User::factory()->create([
            'name'            => 'Admin Korban',
            'staff_name'      => 'Admin Korban',
            'email'           => 'korban@telunasresorts.com',
            'whatsapp_number' => '628122000222',
            'role'            => 'admin',
            'department'      => 'HR',
            'is_active'       => true,
            'password'        => $existingHash,
        ]);

        // Track role in DB at the exact instant the pre-revocation HTTP call fires!
        $victimRoleAtNotifTime = null;
        $notifiedPhones = [];

        Http::fake(function ($request) use ($victimAdmin, &$victimRoleAtNotifTime, &$notifiedPhones) {
            if (str_contains($request->url(), '/notify-direct')) {
                $phone = $request['phone'] ?? '';
                $notifiedPhones[] = $phone;
                if ($phone === '628122000222') {
                    // Verify victim is STILL 'admin' in DB when they receive the pre-revocation alert!
                    $victimRoleAtNotifTime = User::find($victimAdmin->id)?->role;
                }
            }
            return Http::response(['success' => true], 200);
        });

        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);
        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        $meta = new Spreadsheet();
        $sheetObj = new Sheet();
        $props = new SheetProperties();
        $props->setTitle('Data Karyawan');
        $sheetObj->setProperties($props);
        $meta->setSheets([$sheetObj]);
        $mockSpreadsheets->method('get')->willReturn($meta);

        // Attacker demotes Admin Korban to staff AND tries to change their phone number to silence alert!
        $valRange = new ValueRange();
        $valRange->setValues([
            ['Admin Korban', 'HR', '081999888777', 'korban@telunasresorts.com', $existingHash, 'staff', '', 'Aktif', ''],
        ]);
        $mockValues->method('get')->willReturn($valRange);
        $mockValues->method('batchUpdate')->willReturn(true);

        $service = new EmployeeSheetService();
        $service->setSpreadsheetId('1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890');
        $reflection = new \ReflectionClass($service);
        $prop = $reflection->getProperty('sheets');
        $prop->setAccessible(true);
        $prop->setValue($service, $mockSheets);

        $result = $service->syncEmployeesFromSheet($actingAdmin, false);
        // Trigger terminating callbacks (as HTTP Kernel::terminate does)
        app()->terminate();

        $this->assertTrue($result['success']);
        // 1. Victim was STILL admin in DB at the moment they received the WhatsApp alert!
        $this->assertEquals('admin', $victimRoleAtNotifTime);
        // 2. Final role in DB is now staff
        $this->assertEquals('staff', $victimAdmin->fresh()->role);
        // 3. Original phone (628122000222) received alert (NOT silenced by phone swap to 6281999888777)
        $this->assertContains('628122000222', $notifiedPhones);
        // 4. Other active admin (628111000111) also received the security alert
        $this->assertContains('628111000111', $notifiedPhones);
        // 5. Victim did not receive duplicate alerts
        $this->assertEquals(1, count(array_filter($notifiedPhones, fn ($p) => $p === '628122000222')));
    }

    public function test_web_demotion_and_archive_notify_admin_before_revocation_with_email_fallback_when_bot_offline(): void
    {
        Mail::fake();

        // Reset Http fake from setUp() so we cleanly simulate WhatsApp bot offline (HTTP 500) -> must fallback to Email!
        Http::swap(new \Illuminate\Http\Client\Factory());
        Http::fake([
            '*' => Http::response(['error' => 'Bot offline'], 500),
        ]);

        $actingAdmin = User::factory()->create([
            'name'            => 'Primary Admin',
            'staff_name'      => 'Primary Admin',
            'email'           => 'primary.admin@telunasresorts.com',
            'whatsapp_number' => '081111222333',
            'role'            => 'admin',
            'department'      => 'IT',
            'is_active'       => true,
        ]);

        $demotedAdmin = User::factory()->create([
            'name'            => 'Second Admin',
            'staff_name'      => 'Second Admin',
            'email'           => 'second.admin@telunasresorts.com',
            'whatsapp_number' => '081222333444',
            'role'            => 'admin',
            'department'      => 'HR',
            'is_active'       => true,
        ]);

        // Mock EmployeeSheetService so update() doesn't call real Google API
        $mockSheetService = $this->createMock(EmployeeSheetService::class);
        $mockSheetService->method('syncSingleEmployeeToSheet')->willReturn(true);
        $this->app->instance(EmployeeSheetService::class, $mockSheetService);

        // Demote Second Admin from admin -> department via Web endpoint
        $res = $this->actingAs($actingAdmin)->putJson("/api/users/{$demotedAdmin->id}", [
            'name'            => 'Second Admin',
            'staff_name'      => 'Second Admin',
            'email'           => 'second.admin@telunasresorts.com',
            'role'            => 'department',
            'department'      => 'HR',
            'subdivision'     => 'HR',
            'whatsapp_number' => '081222333444',
            'is_active'       => true,
        ]);

        $res->assertStatus(200);
        $this->assertEquals('department', $demotedAdmin->fresh()->role);

        // Also test archiving a third Admin via DELETE /api/users/{id}
        $thirdAdmin = User::factory()->create([
            'name'            => 'Third Admin',
            'staff_name'      => 'Third Admin',
            'email'           => 'third.admin@telunasresorts.com',
            'whatsapp_number' => '081333444555',
            'role'            => 'admin',
            'department'      => 'IT',
            'is_active'       => true,
        ]);

        $delRes = $this->actingAs($actingAdmin)->deleteJson("/api/users/{$thirdAdmin->id}");
        $delRes->assertStatus(200);
        $this->assertTrue($thirdAdmin->fresh()->trashed());

        // Verify fallback email delivery when WA bot is offline
        $delivery = \App\Services\TicketNotificationService::notifyTargetAdminBeforeRevocation([
            'type'              => 'DEMOTED_FROM_ADMIN',
            'target_name'       => 'Second Admin',
            'target_email'      => 'second.admin@telunasresorts.com',
            'target_department' => 'HR',
            'change_detail'     => 'Administrator → Departemen / Staff',
            'actor_name'        => 'Primary Admin',
            'actor_ip'          => '127.0.0.1',
            'source'            => 'Web Manajemen User',
        ], [
            'id'              => $demotedAdmin->id,
            'name'            => 'Second Admin',
            'whatsapp_number' => '081222333444',
            'email'           => 'second.admin@telunasresorts.com',
        ]);

        $this->assertFalse($delivery['whatsapp_sent']);
        $this->assertTrue($delivery['email_sent']);
    }

    public function test_department_role_exports_as_staff_to_sheet_and_round_trips_without_false_diff(): void
    {
        $existingHash = Hash::make('DeptUser2026!');
        $deptUser = User::factory()->create([
            'name'            => 'Siti Dept',
            'staff_name'      => 'Siti Dept',
            'email'           => 'siti@telunasresorts.com',
            'whatsapp_number' => '628123555666',
            'department'      => 'HR',
            'subdivision'     => 'HR',
            'role'            => 'department',
            'password'        => $existingHash,
            'is_active'       => true,
        ]);

        $adminUser = User::factory()->create([
            'name'            => 'Budi Admin',
            'staff_name'      => 'Budi Admin',
            'email'           => 'budi.admin@telunasresorts.com',
            'whatsapp_number' => '628123777888',
            'department'      => 'IT',
            'role'            => 'admin',
            'password'        => $existingHash,
            'is_active'       => true,
        ]);

        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);
        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        $meta = new Spreadsheet();
        $sheetObj = new Sheet();
        $props = new SheetProperties();
        $props->setTitle('Data Karyawan');
        $sheetObj->setProperties($props);
        $meta->setSheets([$sheetObj]);
        $mockSpreadsheets->method('get')->willReturn($meta);

        $exportedRows = [];
        $capturedBatchRequests = [];
        $mockSpreadsheets->method('batchUpdate')->willReturnCallback(function ($sheetId, $body) use (&$capturedBatchRequests) {
            $capturedBatchRequests = $body->getRequests() ?: [];
            return true;
        });
        $capturedExportOption = null;
        $mockValues->method('clear')->willReturn(true);
        $mockValues->method('update')->willReturnCallback(function ($sheetId, $range, $body, $optArgs = []) use (&$exportedRows, &$capturedExportOption) {
            $exportedRows = $body->getValues();
            $capturedExportOption = $optArgs['valueInputOption'] ?? null;
            return true;
        });

        $service = new EmployeeSheetService();
        $service->setSpreadsheetId('1TEST_MOCK_EMPLOYEE_SHEET_ID_ABCD1234567890');
        $reflection = new \ReflectionClass($service);
        $prop = $reflection->getProperty('sheets');
        $prop->setAccessible(true);
        $prop->setValue($service, $mockSheets);

        // 1. Export Web -> Sheet must write 'staff' (NOT 'department') for department users, and 'admin' for admins using RAW
        $exportRes = $service->exportAllEmployeesToSheet();
        $this->assertTrue($exportRes['success']);
        $this->assertEquals('RAW', $capturedExportOption);

        // Verify Column F dropdown validation ('staff' / 'admin') and Column H ('Aktif' / 'Nonaktif') were configured via batchUpdate
        $roleValidationReq = null;
        $statusValidationReq = null;
        foreach ($capturedBatchRequests as $req) {
            $dv = $req->getSetDataValidation();
            if ($dv !== null) {
                $colIdx = $dv->getRange()->getStartColumnIndex();
                if ($colIdx === 5) {
                    $roleValidationReq = $dv;
                } elseif ($colIdx === 7) {
                    $statusValidationReq = $dv;
                }
            }
        }
        $this->assertNotNull($roleValidationReq);
        $this->assertEquals(1, $roleValidationReq->getRange()->getStartRowIndex());
        $this->assertEquals(5, $roleValidationReq->getRange()->getStartColumnIndex());
        $this->assertEquals(6, $roleValidationReq->getRange()->getEndColumnIndex());
        $this->assertEquals('ONE_OF_LIST', $roleValidationReq->getRule()->getCondition()->getType());
        $this->assertTrue($roleValidationReq->getRule()->getStrict());
        $this->assertTrue($roleValidationReq->getRule()->getShowCustomUi());
        $allowedRoleValues = array_map(
            fn ($v) => $v->getUserEnteredValue(),
            $roleValidationReq->getRule()->getCondition()->getValues()
        );
        $this->assertEquals(['staff', 'admin'], $allowedRoleValues);

        $this->assertNotNull($statusValidationReq);
        $this->assertEquals(1, $statusValidationReq->getRange()->getStartRowIndex());
        $this->assertEquals(7, $statusValidationReq->getRange()->getStartColumnIndex());
        $this->assertEquals(8, $statusValidationReq->getRange()->getEndColumnIndex());
        $this->assertEquals('ONE_OF_LIST', $statusValidationReq->getRule()->getCondition()->getType());
        $this->assertTrue($statusValidationReq->getRule()->getStrict());
        $this->assertTrue($statusValidationReq->getRule()->getShowCustomUi());
        $allowedStatusValues = array_map(
            fn ($v) => $v->getUserEnteredValue(),
            $statusValidationReq->getRule()->getCondition()->getValues()
        );
        $this->assertEquals(['Aktif', 'Nonaktif'], $allowedStatusValues);

        $rolesByEmail = [];
        $rowsByEmail = [];
        foreach ($exportedRows as $r) {
            $rolesByEmail[$r[3]] = $r[5];
            $rowsByEmail[$r[3]] = $r;
        }
        $this->assertEquals('staff', $rolesByEmail['siti@telunasresorts.com']);
        $this->assertEquals('admin', $rolesByEmail['budi.admin@telunasresorts.com']);
        // Verify Column J (Tanggal Dibuat) and Column K (Dibuat Oleh)
        $this->assertStringEndsWith(' WIB', $rowsByEmail['siti@telunasresorts.com'][9]);
        $this->assertEquals('Sistem / Data Awal', $rowsByEmail['siti@telunasresorts.com'][10]);

        // Record a USER_CREATED audit log for Siti Dept and verify single-user sync picks up creator name
        UserAuditLog::record($adminUser, $deptUser, 'USER_CREATED', ['created_user' => ['name' => $deptUser->name]], null, null, null, false);

        // 2. Single-user sync Web -> Sheet must also write 'staff' (NOT 'department') and creator info in J & K
        $singleRow = null;
        $mockValuesSingle = $this->createMock(SpreadsheetsValues::class);
        $valRangeSingle = new ValueRange();
        $valRangeSingle->setValues([
            ['Siti Dept', 'HR', '628123555666', 'siti@telunasresorts.com', $existingHash, 'department', 'HR', 'Aktif', 'Tersinkron'],
        ]);
        $mockValuesSingle->method('get')->willReturn($valRangeSingle);
        $mockValuesSingle->method('update')->willReturnCallback(function ($sheetId, $range, $body) use (&$singleRow) {
            $singleRow = $body->getValues()[0] ?? null;
            return true;
        });
        $mockSheets->spreadsheets_values = $mockValuesSingle;

        $this->assertTrue($service->syncSingleEmployeeToSheet($deptUser));
        $this->assertEquals('staff', $singleRow[5]);
        $this->assertStringEndsWith(' WIB', $singleRow[9]);
        $this->assertEquals('Budi Admin', $singleRow[10]);

        // 3. Round-trip Sheet ('staff') -> Web (DB has 'department') must produce 0 false changes
        $mockValuesRoundTrip = $this->createMock(SpreadsheetsValues::class);
        $valRangeRoundTrip = new ValueRange();
        $valRangeRoundTrip->setValues([
            ['Siti Dept', 'HR', '628123555666', 'siti@telunasresorts.com', $existingHash, 'staff', 'HR', 'Aktif', 'Tersinkron'],
        ]);
        $mockValuesRoundTrip->method('get')->willReturn($valRangeRoundTrip);
        $mockSheets->spreadsheets_values = $mockValuesRoundTrip;

        $preview = $service->syncEmployeesFromSheet($adminUser, true);
        $this->assertTrue($preview['success']);
        $this->assertEquals(0, $preview['updated']);
        $this->assertEquals(1, $preview['skipped']);
        $this->assertEmpty($preview['changes']);

        // 4. Verify UserController::index() counts BOTH 'department' and 'staff' roles under total_departments & ?role=department filter
        User::factory()->create([
            'name'       => 'Andi Staff Sheet',
            'staff_name' => 'Andi Staff Sheet',
            'email'      => 'andi.staff@telunasresorts.com',
            'role'       => 'staff',
            'department' => 'HK',
            'is_active'  => true,
        ]);

        $indexRes = $this->actingAs($adminUser)->getJson('/api/users?role=department');
        $indexRes->assertStatus(200);
        $indexRes->assertJsonPath('stats.total_admins', 1);
        $indexRes->assertJsonPath('stats.total_departments', 2); // Both 'department' and 'staff' counted!
        $this->assertCount(2, $indexRes->json('data'));

        // 5. Verify creating an Admin via Web sets department = 'Admin' automatically
        $mockSheetService = $this->createMock(EmployeeSheetService::class);
        $mockSheetService->method('syncSingleEmployeeToSheet')->willReturn(true);
        $this->app->instance(EmployeeSheetService::class, $mockSheetService);

        $createAdminRes = $this->actingAs($adminUser)->postJson('/api/users', [
            'name'            => 'Admin Baru Auto Dept',
            'staff_name'      => 'Admin Baru Auto Dept',
            'email'           => 'admin.autodept@telunasresorts.com',
            'whatsapp_number' => '081299988877',
            'password'        => 'SecretAdmin2026!',
            'role'            => 'admin',
            'department'      => null,
        ]);
        $createAdminRes->assertStatus(200);
        $createdAdmin = User::where('email', 'admin.autodept@telunasresorts.com')->firstOrFail();
        $this->assertEquals('Admin', $createdAdmin->department);
        $this->assertNull($createdAdmin->subdivision);
    }

    public function test_sync_employees_simultaneous_create_password_and_profile_update_separates_counters_and_stores_applied_changes(): void
    {
        $admin = User::factory()->create([
            'role' => 'admin',
            'department' => 'Admin',
            'staff_name' => 'Admin Audit',
        ]);

        $userA = User::factory()->create([
            'name'            => 'Wayan GRE',
            'staff_name'      => 'Wayan GRE',
            'email'           => 'wayan.gre@telunas.com',
            'whatsapp_number' => '6281234567110',
            'department'      => 'GR',
            'subdivision'     => 'GRE',
            'role'            => 'staff',
            'password'        => Hash::make('OldPassA!'),
            'is_active'       => true,
        ]);

        $userB = User::factory()->create([
            'name'            => 'Wahyu Pest Control',
            'staff_name'      => 'Wahyu Pest Control',
            'email'           => 'WahyuPestControl@telunas.com',
            'whatsapp_number' => null,
            'department'      => 'HK',
            'subdivision'     => 'Pest Control',
            'role'            => 'staff',
            'password'        => Hash::make('OldPassB!'),
            'is_active'       => true,
        ]);

        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);
        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        $sheetProp = new SheetProperties();
        $sheetProp->setTitle('Data Karyawan');
        $sheetProp->setSheetId(0);
        $sheetObj = new Sheet();
        $sheetObj->setProperties($sheetProp);
        $spreadsheetObj = new Spreadsheet();
        $spreadsheetObj->setSheets([$sheetObj]);
        $mockSpreadsheets->method('get')->willReturn($spreadsheetObj);

        $valRange = new ValueRange();
        $valRange->setValues([
            // Row 2: Existing User A -> password update only
            ['Wayan GRE', 'GR', '6281234567110', 'wayan.gre@telunas.com', 'NewPassA2026!', 'staff', 'GRE', 'Aktif', ''],
            // Row 3: Existing User B -> department + password update simultaneously
            ['Wahyu Pest Control', 'IT', '', 'wahyupestcontrol@telunas.com', 'NewPassB2026!', 'staff', 'Pest Control', 'Aktif', ''],
            // Row 4: Brand new user -> new account with plain password
            ['Karyawan Baru', 'IT', '081200009999', 'karyawan.baru@telunas.com', 'BrandNew2026!', 'staff', 'GRE', 'Aktif', ''],
        ]);
        $mockValues->method('get')->willReturn($valRange);

        $capturedValueInputOption = null;
        $mockValues->method('batchUpdate')->willReturnCallback(function ($spreadsheetId, $batchBody) use (&$capturedValueInputOption) {
            $capturedValueInputOption = $batchBody->getValueInputOption();
            return true;
        });

        $service = new EmployeeSheetService();
        $ref = new \ReflectionClass($service);
        $propSheets = $ref->getProperty('sheets');
        $propSheets->setAccessible(true);
        $propSheets->setValue($service, $mockSheets);
        $propId = $ref->getProperty('spreadsheetId');
        $propId->setAccessible(true);
        $propId->setValue($service, '1TEST_SIMULTANEOUS_SYNC_SHEET_ID_12345678');

        $preview = $service->syncEmployeesFromSheet($admin, true);
        $this->assertTrue($preview['success']);
        $this->assertEquals(1, $preview['created']);
        $this->assertEquals(2, $preview['updated']);
        $this->assertEquals(2, $preview['password_updated_count']);
        $this->assertEquals(1, $preview['new_account_passwords']);
        $this->assertEquals(3, $preview['hashed_passwords']);

        $result = $service->syncEmployeesFromSheet($admin, false);

        $this->assertTrue($result['success']);
        $this->assertEquals(1, $result['created']);
        $this->assertEquals(2, $result['updated']);
        $this->assertEquals(2, $result['password_updated_count']);
        $this->assertEquals(1, $result['new_account_passwords']);
        $this->assertEquals(3, $result['hashed_passwords']);
        $this->assertEquals('RAW', $capturedValueInputOption);

        $batchLog = UserAuditLog::where('action', 'BATCH_USERS_SYNCED_FROM_SHEET')->latest()->first();
        $this->assertNotNull($batchLog);
        $this->assertEquals(1, $batchLog->changes['created_count']);
        $this->assertEquals(2, $batchLog->changes['updated_count']);
        $this->assertEquals(2, $batchLog->changes['password_updated_count']);
        $this->assertEquals(1, $batchLog->changes['new_account_passwords']);
        $this->assertEquals(3, $batchLog->changes['hashed_passwords']);
        $this->assertCount(3, $batchLog->changes['applied_changes']);

        $createdLog = UserAuditLog::where('action', 'USER_CREATED_VIA_SHEET_SYNC')->latest()->first();
        $this->assertNotNull($createdLog);
        $this->assertTrue($createdLog->changes['created_user']['is_active']);
        $this->assertEquals('hash_plain', $createdLog->changes['created_user']['password_mode']);
    }

    public function test_audit_sheet_service_formats_sheet_sync_diffs_and_masks_reset_passwords(): void
    {
        $this->assertEquals('User Baru (Sync Sheet)', AuditSheetService::formatActionLabel('USER_CREATED_VIA_SHEET_SYNC'));
        $this->assertEquals('Data Diperbarui (Sync Sheet)', AuditSheetService::formatActionLabel('USER_UPDATED_VIA_SHEET_SYNC'));
        $this->assertEquals('Ganti Password (Sync Sheet)', AuditSheetService::formatActionLabel('PASSWORD_UPDATED_VIA_SHEET_SYNC'));
        $this->assertEquals('Ekspor Karyawan ke Sheet', AuditSheetService::formatActionLabel('EMPLOYEES_EXPORTED_TO_SHEET'));
        $this->assertEquals('Izin Akun Diperbarui', AuditSheetService::formatActionLabel('PERMISSIONS_UPDATED'));

        $mixedSheetChanges = [
            'before' => ['department' => 'HK'],
            'after'  => ['department' => 'IT', 'password_reset' => true],
        ];
        $this->assertEquals('Data & Password (Sync Sheet)', AuditSheetService::formatActionLabel('PASSWORD_UPDATED_VIA_SHEET_SYNC', $mixedSheetChanges));
        $this->assertEquals('Ganti Password (Sync Sheet)', AuditSheetService::formatActionLabel('PASSWORD_UPDATED_VIA_SHEET_SYNC', [
            'before' => ['department' => 'HK'],
            'after'  => ['department' => 'HK', 'password_reset' => true],
        ]));
        $this->assertEquals('Data & Password Diperbarui', AuditSheetService::formatActionLabel('USER_UPDATED', $mixedSheetChanges));

        $batchSummary = AuditSheetService::formatChangesSummary([
            'batch'                  => true,
            'created_count'          => 1,
            'updated_count'          => 2,
            'skipped_count'          => 59,
            'hashed_passwords'       => 3,
            'password_updated_count' => 2,
            'new_account_passwords'  => 1,
            'errors_count'           => 0,
            'applied_changes'        => [
                [
                    'row'        => 63,
                    'action'     => 'created',
                    'name'       => 'yyyyyyyy',
                    'department' => 'IT',
                    'role'       => 'staff',
                ],
                [
                    'row'    => 62,
                    'action' => 'updated',
                    'name'   => 'Wayan GRE',
                    'diffs'  => [['field' => 'password', 'label' => 'Password']],
                ],
                [
                    'row'    => 57,
                    'action' => 'updated',
                    'name'   => 'Wahyu Pest Control',
                    'diffs'  => [
                        ['field' => 'department', 'label' => 'Departemen', 'before' => 'HK', 'after' => 'IT'],
                        ['field' => 'password', 'label' => 'Password', 'before' => '••••••••', 'after' => 'Password baru (di-hash Bcrypt)'],
                    ],
                ],
            ],
        ]);
        $this->assertStringContainsString('1 akun baru, 2 akun diperbarui — Total 3 password di-hash (2 ganti password akun lama + 1 password awal akun baru), 59 tetap', $batchSummary);
        $this->assertStringContainsString('[Baru #63] yyyyyyyy (Dept: IT, Role: Staff)', $batchSummary);
        $this->assertStringContainsString('[Diubah #62] Wayan GRE (Password)', $batchSummary);
        $this->assertStringContainsString('[Diubah #57] Wahyu Pest Control (Departemen: HK -> IT, Password: Diubah)', $batchSummary);

        $createdSummary = AuditSheetService::formatChangesSummary([
            'row'          => 63,
            'created_user' => [
                'name'            => 'yyyyyyyy',
                'email'           => 'anomali360@gmail.com',
                'role'            => 'staff',
                'department'      => 'IT',
                'subdivision'     => 'GRE',
                'whatsapp_number' => '628123456789',
                'is_active'       => true,
                'password_mode'   => 'hash_plain',
            ],
        ]);
        $this->assertStringStartsWith('[Spreadsheet Baris #63] ', $createdSummary);
        $this->assertStringContainsString('Role: Staff', $createdSummary);
        $this->assertStringContainsString('Subdivisi: GRE', $createdSummary);
        $this->assertStringContainsString('Password: Password baru di-hash', $createdSummary);

        $updatedSummary = AuditSheetService::formatChangesSummary([
            'row'    => 57,
            'before' => [
                'name'       => 'Nama Lama',
                'staff_name' => 'Nama Lama',
                'email'      => 'WahyuPestControl@telunas.com',
                'role'       => 'staff',
                'is_active'  => true,
                'permissions' => ['can_delete_issues' => false],
            ],
            'after'  => [
                'name'           => 'Nama Baru',
                'staff_name'     => 'Nama Baru',
                'email'          => 'wahyupestcontrol@telunas.com',
                'role'           => 'admin',
                'is_active'      => false,
                'is_supervisor'  => false,
                'password_reset' => true,
                'permissions'    => ['can_delete_issues' => true],
            ],
        ]);
        $this->assertStringStartsWith('[Spreadsheet Baris #57] ', $updatedSummary);
        $this->assertStringContainsString('Nama Akun: Nama Lama -> Nama Baru', $updatedSummary);
        $this->assertStringNotContainsString('Nama Staf:', $updatedSummary);
        $this->assertStringNotContainsString('Email:', $updatedSummary);
        $this->assertStringNotContainsString('Is supervisor', $updatedSummary);
        $this->assertStringContainsString('Peran: Staff -> Administrator', $updatedSummary);
        $this->assertStringContainsString('Status Akun: Aktif -> Nonaktif', $updatedSummary);
        $this->assertStringContainsString('Password Akun: Diubah', $updatedSummary);
        $this->assertStringContainsString('Izin Hapus Isu: Nonaktif -> Aktif', $updatedSummary);

        $exportSummary = AuditSheetService::formatChangesSummary([
            'count'          => 61,
            'spreadsheet_id' => '1KM1AXSZS6-KXJdnKUfpfYaWypyKa8Homam4ce3t160M',
        ]);
        $this->assertStringContainsString('Ekspor 61 akun karyawan ke Google Spreadsheet', $exportSummary);

        $resetSummary = AuditSheetService::formatChangesSummary([
            'reset_to' => 'SuperSecret123!',
        ]);
        $this->assertStringNotContainsString('SuperSecret123!', $resetSummary);
        $this->assertStringContainsString('disembunyikan demi keamanan', $resetSummary);
    }

    public function test_web_user_create_and_update_audit_logs_have_complete_fields_and_no_phantom_is_supervisor_diff(): void
    {
        $admin = User::factory()->create([
            'role'       => 'admin',
            'department' => 'Admin',
            'staff_name' => 'Admin Web',
            'is_active'  => true,
        ]);

        $mockSheetService = $this->createMock(EmployeeSheetService::class);
        $mockSheetService->method('syncSingleEmployeeToSheet')->willReturn(true);
        $this->app->instance(EmployeeSheetService::class, $mockSheetService);

        $createRes = $this->actingAs($admin)->postJson('/api/users', [
            'name'            => 'Rina GRE',
            'staff_name'      => 'Rina GRE',
            'email'           => 'rina.gre@telunasresorts.com',
            'whatsapp_number' => '081288887777',
            'password'        => 'RinaPass2026!',
            'role'            => 'department',
            'department'      => 'GR',
            'subdivision'     => 'GRE',
        ]);
        $createRes->assertStatus(200);

        $createdLog = UserAuditLog::where('action', 'USER_CREATED')->latest()->first();
        $this->assertNotNull($createdLog);
        $this->assertEquals('GRE', $createdLog->changes['created_user']['subdivision']);
        $this->assertEquals('081288887777', $createdLog->changes['created_user']['whatsapp_number']);
        $this->assertTrue($createdLog->changes['created_user']['is_active']);
        $this->assertEquals('hash_plain', $createdLog->changes['created_user']['password_mode']);

        $createdUser = User::where('email', 'rina.gre@telunasresorts.com')->firstOrFail();

        $updateRes = $this->actingAs($admin)->patchJson("/api/users/{$createdUser->id}", [
            'name'            => 'Rina GRE Updated',
            'staff_name'      => 'Rina GRE Updated',
            'email'           => 'rina.gre@telunasresorts.com',
            'whatsapp_number' => '081288887777',
            'password'        => 'RinaNewPass2026!',
            'role'            => 'department',
            'department'      => 'GR',
            'subdivision'     => 'GRE',
        ]);
        $updateRes->assertStatus(200);

        $updateLog = UserAuditLog::where('action', 'USER_UPDATED')->latest()->first();
        $this->assertNotNull($updateLog);
        $this->assertArrayNotHasKey('is_supervisor', $updateLog->changes['after']);
        $this->assertTrue($updateLog->changes['after']['password_reset']);
        $this->assertEquals('Data & Password Diperbarui', AuditSheetService::formatActionLabel($updateLog->action, $updateLog->changes));
        $summary = AuditSheetService::formatChangesSummary($updateLog->changes);
        $this->assertStringContainsString('Nama Akun: Rina GRE -> Rina GRE Updated', $summary);
        $this->assertStringContainsString('Password Akun: Diubah', $summary);
        $this->assertStringNotContainsString('Is supervisor', $summary);

        // Verify password filter returns mixed USER_UPDATED with password_reset=true
        $filterPass = $this->actingAs($admin)->getJson('/api/user-audit-logs?action=password');
        $filterPass->assertStatus(200);
        $this->assertNotEmpty($filterPass->json('data'));
    }

    public function test_legacy_batch_sync_log_is_enriched_from_sibling_logs_without_mutating_database(): void
    {
        $admin = User::factory()->create([
            'role'       => 'admin',
            'department' => 'Admin',
            'staff_name' => 'Phillip',
            'is_active'  => true,
        ]);

        $sheetId = '1LEGACY_BATCH_SHEET_ID_TEST_1234567890';
        $t0 = now()->subDay();

        // Previous completely separate batch boundary (must NOT leak into the newer batch!)
        UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip',
            'target_user_name' => 'Wayan GRE',
            'action'           => 'PASSWORD_UPDATED_VIA_SHEET_SYNC',
            'created_at'       => $t0->copy()->subSeconds(10),
            'updated_at'       => $t0->copy()->subSeconds(10),
            'changes'          => [
                'row'            => 62,
                'source'         => 'Google Spreadsheet (Data Karyawan)',
                'spreadsheet_id' => $sheetId,
                'before'         => ['name' => 'Wayan GRE', 'department' => 'GR', 'role' => 'staff'],
                'after'          => ['name' => 'Wayan GRE', 'department' => 'GR', 'role' => 'staff', 'password_reset' => true],
            ],
        ]);
        UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip',
            'target_user_name' => 'Seluruh Karyawan (Baru: 0, Diubah: 1, Tetap: 60)',
            'action'           => 'BATCH_USERS_SYNCED_FROM_SHEET',
            'created_at'       => $t0->copy()->subSeconds(9),
            'updated_at'       => $t0->copy()->subSeconds(9),
            'changes'          => [
                'batch'            => true,
                'created_count'    => 0,
                'updated_count'    => 1,
                'skipped_count'    => 60,
                'hashed_passwords' => 1,
                'errors_count'     => 0,
                'spreadsheet_id'   => $sheetId,
            ],
        ]);

        // Target legacy batch matching the exact #126/#127/#128 -> #129 structure
        UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip',
            'target_user_name' => 'Wahyu Pest Control',
            'action'           => 'PASSWORD_UPDATED_VIA_SHEET_SYNC',
            'created_at'       => $t0->copy(),
            'updated_at'       => $t0->copy(),
            'changes'          => [
                'row'            => 57,
                'source'         => 'Google Spreadsheet (Data Karyawan)',
                'spreadsheet_id' => $sheetId,
                'before'         => ['name' => 'Wahyu Pest Control', 'department' => 'HK', 'role' => 'staff', 'is_active' => false],
                'after'          => ['name' => 'Wahyu Pest Control', 'department' => 'HK', 'role' => 'staff', 'is_active' => false, 'password_reset' => true],
            ],
        ]);
        UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip',
            'target_user_name' => 'Wayan GRE',
            'action'           => 'PASSWORD_UPDATED_VIA_SHEET_SYNC',
            'created_at'       => $t0->copy()->addSecond(),
            'updated_at'       => $t0->copy()->addSecond(),
            'changes'          => [
                'row'            => 62,
                'source'         => 'Google Spreadsheet (Data Karyawan)',
                'spreadsheet_id' => $sheetId,
                'before'         => ['name' => 'Wayan GRE', 'department' => 'GR', 'role' => 'staff', 'is_active' => true],
                'after'          => ['name' => 'Wayan GRE', 'department' => 'GR', 'role' => 'staff', 'is_active' => true, 'password_reset' => true],
            ],
        ]);
        UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip',
            'target_user_name' => 'yyyyyyyy',
            'action'           => 'USER_CREATED_VIA_SHEET_SYNC',
            'created_at'       => $t0->copy()->addSecond(),
            'updated_at'       => $t0->copy()->addSecond(),
            'changes'          => [
                'row'            => 63,
                'source'         => 'Google Spreadsheet (Data Karyawan)',
                'spreadsheet_id' => $sheetId,
                'created_user'   => [
                    'name'        => 'yyyyyyyy',
                    'email'       => 'anomali360@gmail.com',
                    'role'        => 'staff',
                    'department'  => 'IT',
                    'subdivision' => 'GRE',
                ],
            ],
        ]);

        $targetBatch = UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Phillip',
            'target_user_name' => 'Seluruh Karyawan (Baru: 1, Diubah: 2, Tetap: 59)',
            'action'           => 'BATCH_USERS_SYNCED_FROM_SHEET',
            'created_at'       => $t0->copy()->addSeconds(2),
            'updated_at'       => $t0->copy()->addSeconds(2),
            'changes'          => [
                'batch'            => true,
                'created_count'    => 1,
                'updated_count'    => 2,
                'skipped_count'    => 59,
                'hashed_passwords' => 3,
                'errors_count'     => 0,
                'spreadsheet_id'   => $sheetId,
            ],
        ]);

        // Verify Web API enriches the batch log cleanly without mutating DB
        $res = $this->actingAs($admin)->getJson('/api/user-audit-logs?limit=20');
        $res->assertStatus(200);
        $data = collect($res->json('data'));
        $apiBatch = $data->firstWhere('id', $targetBatch->id);

        $this->assertNotNull($apiBatch);
        $this->assertEquals(2, $apiBatch['changes']['password_updated_count']);
        $this->assertEquals(1, $apiBatch['changes']['new_account_passwords']);
        $this->assertTrue($apiBatch['changes']['reconstructed_from_logs']);
        $this->assertCount(3, $apiBatch['changes']['applied_changes']);

        // Verify AuditSheetService enrichment + formatting for Google Audit Spreadsheet
        $freshForSheet = UserAuditLog::where('id', $targetBatch->id)->get();
        AuditSheetService::enrichBatchSyncLogs($freshForSheet);
        $row = AuditSheetService::formatRow($freshForSheet->first());
        $this->assertSame('Pengguna', $row[2]);
        $this->assertStringContainsString('Total 3 password di-hash (2 ganti password akun lama + 1 password awal akun baru), 59 tetap', $row[6]);
        $this->assertStringContainsString('[Diubah #57] Wahyu Pest Control (Password: Diubah)', $row[6]);
        $this->assertStringContainsString('[Diubah #62] Wayan GRE (Password: Diubah)', $row[6]);
        $this->assertStringContainsString('[Baru #63] yyyyyyyy (Dept: IT, Subdivisi: GRE, Role: Staff, Password awal di-hash)', $row[6]);

        // Verify database row remained completely untouched (immutable audit log)
        $dbBatch = $targetBatch->fresh();
        $this->assertArrayNotHasKey('applied_changes', $dbBatch->changes);
        $this->assertArrayNotHasKey('password_updated_count', $dbBatch->changes);
    }

    public function test_audit_sheet_reconcile_soft_deletes_rows_removed_from_spreadsheet_and_keeps_forensic_copy(): void
    {
        $admin = User::factory()->create([
            'role'       => 'admin',
            'department' => 'Admin',
            'staff_name' => 'Admin Reconcile',
            'is_active'  => true,
        ]);

        $monthTab = AuditSheetService::getSheetTitleForDate(now()->subMinute()->toDateTimeString());

        // Old logs (>= 20s old): 1 kept in Sheet, 1 deleted from Sheet, plus 1 brand-new log (< 5s grace window)
        $keptLog = UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Admin Reconcile',
            'target_user_name' => 'Staff Kept',
            'action'           => 'USER_UPDATED',
            'created_at'       => now()->subMinutes(5),
            'updated_at'       => now()->subMinutes(5),
            'changes'          => ['before' => ['department' => 'HR'], 'after' => ['department' => 'IT']],
        ]);
        $removedLog = UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Admin Reconcile',
            'target_user_name' => 'Staff Removed From Sheet',
            'action'           => 'PASSWORD_RESET',
            'created_at'       => now()->subMinutes(4),
            'updated_at'       => now()->subMinutes(4),
            'changes'          => ['reset_to' => 'Temp123!'],
        ]);
        $brandNewLog = UserAuditLog::forceCreate([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Admin Reconcile',
            'target_user_name' => 'Brand New In Flight',
            'action'           => 'USER_CREATED',
            'created_at'       => now(),
            'updated_at'       => now(),
            'changes'          => ['created_user' => ['name' => 'Brand New']],
        ]);

        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);
        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        $sheetProp = new SheetProperties();
        $sheetProp->setTitle($monthTab);
        $sheetProp->setSheetId(11);
        $sheetObj = new Sheet();
        $sheetObj->setProperties($sheetProp);
        $spreadsheetObj = new Spreadsheet();
        $spreadsheetObj->setSheets([$sheetObj]);
        $mockSpreadsheets->method('get')->willReturn($spreadsheetObj);

        $vr = new ValueRange();
        $vr->setRange("'{$monthTab}'!A1:B2");
        $vr->setValues([
            AuditSheetService::getHeaders(),
            [(string) $keptLog->id, '2026-12-04 12:00:00 WIB'],
            // $removedLog->id was intentionally deleted by user from Google Sheet!
        ]);
        $batchGetResp = new BatchGetValuesResponse();
        $batchGetResp->setValueRanges([$vr]);
        $mockValues->method('batchGet')->willReturn($batchGetResp);

        $service = new AuditSheetService();
        $ref = new \ReflectionClass($service);
        $propSheets = $ref->getProperty('sheets');
        $propSheets->setAccessible(true);
        $propSheets->setValue($service, $mockSheets);

        $res = $service->reconcileDeletionsFromSheet(false, 20);

        $this->assertTrue($res['success']);
        $this->assertFalse($res['wipe_blocked']);
        $this->assertEquals(1, $res['deleted_count']);
        $this->assertEquals([$removedLog->id], $res['deleted_ids']);

        // Kept log and brand-new in-flight log remain active; removed log is soft-deleted (forensic copy stays withTrashed)
        $this->assertNotNull(UserAuditLog::find($keptLog->id));
        $this->assertNull(UserAuditLog::find($removedLog->id));
        $this->assertNotNull(UserAuditLog::withTrashed()->find($removedLog->id)?->deleted_at);
        $this->assertNotNull(UserAuditLog::find($brandNewLog->id));
    }

    public function test_audit_sheet_reconcile_blocks_accidental_full_wipe_unless_explicitly_confirmed(): void
    {
        $admin = User::factory()->create(['role' => 'admin', 'department' => 'Admin']);
        $monthTab = AuditSheetService::getSheetTitleForDate(now()->subMinute()->toDateTimeString());

        $logs = [];
        for ($i = 0; $i < 6; $i++) {
            $logs[] = UserAuditLog::forceCreate([
                'admin_id'         => $admin->id,
                'admin_name'       => 'Admin Guard',
                'target_user_name' => "User {$i}",
                'action'           => 'USER_UPDATED',
                'created_at'       => now()->subMinutes(10),
                'updated_at'       => now()->subMinutes(10),
                'changes'          => ['before' => ['department' => 'HR'], 'after' => ['department' => 'IT']],
            ]);
        }

        $mockSheets = $this->createMock(Sheets::class);
        $mockSpreadsheets = $this->createMock(Spreadsheets::class);
        $mockValues = $this->createMock(SpreadsheetsValues::class);
        $mockSheets->spreadsheets = $mockSpreadsheets;
        $mockSheets->spreadsheets_values = $mockValues;

        $sheetProp = new SheetProperties();
        $sheetProp->setTitle($monthTab);
        $sheetProp->setSheetId(22);
        $sheetObj = new Sheet();
        $sheetObj->setProperties($sheetProp);
        $spreadsheetObj = new Spreadsheet();
        $spreadsheetObj->setSheets([$sheetObj]);
        $mockSpreadsheets->method('get')->willReturn($spreadsheetObj);

        // Header row only — all data rows look empty/wiped in Sheet!
        $vr = new ValueRange();
        $vr->setRange("'{$monthTab}'!A1:B1");
        $vr->setValues([AuditSheetService::getHeaders()]);
        $batchGetResp = new BatchGetValuesResponse();
        $batchGetResp->setValueRanges([$vr]);
        $mockValues->method('batchGet')->willReturn($batchGetResp);
        $mockValues->method('clear')->willReturn(true);
        $mockValues->method('update')->willReturn(true);
        $mockSpreadsheets->method('batchUpdate')->willReturn(true);

        $service = new AuditSheetService();
        $ref = new \ReflectionClass($service);
        $propSheets = $ref->getProperty('sheets');
        $propSheets->setAccessible(true);
        $propSheets->setValue($service, $mockSheets);

        // 1. Automatic check MUST block full wipe and preserve all 6 logs
        $blocked = $service->reconcileDeletionsFromSheet(false, 20);
        $this->assertFalse($blocked['success']);
        $this->assertTrue($blocked['wipe_blocked']);
        $this->assertEquals(6, $blocked['candidate_count']);
        $this->assertEquals(6, UserAuditLog::count());

        // 2. Explicit confirmation ($allowWipeAll = true) proceeds cleanly
        $confirmed = $service->syncAllLogs(true, true);
        $this->assertTrue($confirmed['success']);
        $this->assertFalse($confirmed['wipe_blocked']);
        $this->assertEquals(6, $confirmed['deleted_count']);
        $this->assertEquals(0, UserAuditLog::count());
        $this->assertEquals(6, UserAuditLog::onlyTrashed()->count());
    }

    public function test_audit_sheet_reconcile_endpoint_respects_cooldown_and_returns_deleted_count(): void
    {
        $admin = User::factory()->create(['role' => 'admin', 'department' => 'Admin']);
        $monthTab = AuditSheetService::getSheetTitleForDate(now()->subMinute()->toDateTimeString());

        $deletedInSheet = UserAuditLog::create([
            'admin_id'         => $admin->id,
            'admin_name'       => 'Admin API',
            'target_user_name' => 'Removed Target',
            'action'           => 'USER_UPDATED',
            'created_at'       => now()->subMinutes(5),
            'updated_at'       => now()->subMinutes(5),
            'changes'          => ['before' => ['department' => 'HK'], 'after' => ['department' => 'IT']],
        ]);

        $mockAuditSheet = $this->createMock(AuditSheetService::class);
        $mockAuditSheet->expects($this->once())
            ->method('reconcileDeletionsFromSheet')
            ->with(false, 20)
            ->willReturn([
                'success'       => true,
                'wipe_blocked'  => false,
                'deleted_count' => 1,
                'deleted_ids'   => [$deletedInSheet->id],
                'valid_tabs'    => [$monthTab],
                'message'       => '1 log yang dihapus di Google Audit Spreadsheet ikut dihapus dari Web.',
            ]);
        $this->app->instance(AuditSheetService::class, $mockAuditSheet);

        \Illuminate\Support\Facades\Cache::forget('audit_sheet_reconcile_cooldown');

        // 1. First call runs reconciliation
        $res1 = $this->actingAs($admin)->postJson('/api/user-audit-logs/reconcile-sheet');
        $res1->assertStatus(200)
            ->assertJson([
                'success'          => true,
                'skipped_cooldown' => false,
                'deleted_count'    => 1,
                'deleted_ids'      => [$deletedInSheet->id],
            ]);

        // 2. Immediate second call without force hits 15s cooldown (0 Google API calls)
        $res2 = $this->actingAs($admin)->postJson('/api/user-audit-logs/reconcile-sheet');
        $res2->assertStatus(200)
            ->assertJson([
                'success'          => true,
                'skipped_cooldown' => true,
                'deleted_count'    => 0,
            ]);
    }
}
