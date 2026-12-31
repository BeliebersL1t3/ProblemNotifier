<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\AuditSheetService;
use App\Services\GoogleServiceAccountManager;
use Google\Service\Sheets;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Tests\TestCase;

class GoogleIntegrationTest extends TestCase
{
    use RefreshDatabase;

    private string $credentialsPath;
    private string $backupPath;
    private ?string $originalCredentials = null;
    private ?string $originalBackup = null;

    protected function setUp(): void
    {
        parent::setUp();

        $this->credentialsPath = storage_path((string) config('services.google.credentials_path', 'app/google-credentials.json'));
        $this->backupPath = storage_path('app/google-credentials.backup.json');

        $this->originalCredentials = File::exists($this->credentialsPath) ? File::get($this->credentialsPath) : null;
        $this->originalBackup = File::exists($this->backupPath) ? File::get($this->backupPath) : null;

        Cache::forget(GoogleServiceAccountManager::ACCESS_CACHE_KEY);
    }

    protected function tearDown(): void
    {
        if ($this->originalCredentials !== null) {
            File::put($this->credentialsPath, $this->originalCredentials);
        } elseif (File::exists($this->credentialsPath)) {
            File::delete($this->credentialsPath);
        }

        if ($this->originalBackup !== null) {
            File::put($this->backupPath, $this->originalBackup);
        } elseif (File::exists($this->backupPath)) {
            File::delete($this->backupPath);
        }

        Cache::forget(GoogleServiceAccountManager::ACCESS_CACHE_KEY);

        parent::tearDown();
    }

    private function makeFakeServiceAccountJson(string $email, string $projectId): string
    {
        $options = [
            'private_key_bits' => 2048,
            'private_key_type' => OPENSSL_KEYTYPE_RSA,
        ];

        $winCnf = dirname(PHP_BINARY) . '/extras/ssl/openssl.cnf';
        if (is_file($winCnf)) {
            $options['config'] = $winCnf;
        }

        $res = openssl_pkey_new($options);
        if ($res === false) {
            throw new \RuntimeException('Failed generating ephemeral RSA key: ' . (openssl_error_string() ?: 'unknown error'));
        }

        $exportArgs = isset($options['config']) ? ['config' => $options['config']] : null;
        if (!openssl_pkey_export($res, $privateKey, null, $exportArgs)) {
            throw new \RuntimeException('Failed exporting ephemeral RSA key: ' . (openssl_error_string() ?: 'unknown error'));
        }

        return json_encode([
            'type'                        => 'service_account',
            'project_id'                  => $projectId,
            'private_key_id'              => 'fake-key-id-' . substr(md5($email), 0, 8),
            'private_key'                 => $privateKey,
            'client_email'                => $email,
            'client_id'                   => '100000000000000000001',
            'auth_uri'                    => 'https://accounts.google.com/o/oauth2/auth',
            'token_uri'                   => 'https://oauth2.googleapis.com/token',
            'auth_provider_x509_cert_url' => 'https://www.googleapis.com/oauth2/v1/certs',
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    }

    private function bindTestableManager(array $configuredSheets = [], array $probeResultsById = []): void
    {
        $manager = new class($configuredSheets, $probeResultsById) extends GoogleServiceAccountManager {
            /** @var array<int, array<string, mixed>> */
            private array $configured;
            /** @var array<string, array<string, mixed>> */
            private array $probeMap;

            public function __construct(array $configured, array $probeMap)
            {
                $this->configured = $configured;
                $this->probeMap = $probeMap;
            }

            public function collectConfiguredSheets(): array
            {
                return !empty($this->configured) ? $this->configured : parent::collectConfiguredSheets();
            }

            protected function verifyTokenWithGoogle(array $credentialsData): array
            {
                return ['ok' => true];
            }

            protected function buildSheetsClientFromFile(string $credentialsPath): Sheets
            {
                return \Mockery::mock(Sheets::class);
            }

            protected function probeSpreadsheetAccess(Sheets $sheetsService, string $spreadsheetId): array
            {
                return $this->probeMap[$spreadsheetId] ?? [
                    'status'     => 'editable',
                    'can_read'   => true,
                    'can_edit'   => true,
                    'http_code'  => 200,
                    'live_title' => 'Mock Sheet',
                    'message'    => 'Akses Editor aktif — siap baca & tulis otomatis.',
                ];
            }
        };

        $this->app->instance(GoogleServiceAccountManager::class, $manager);
    }

    public function test_non_admin_cannot_access_google_integration_endpoints(): void
    {
        $staff = User::factory()->create([
            'role'            => 'department',
            'department'      => 'IT',
            'subdivision'     => 'IT',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->actingAs($staff)->getJson('/api/google-integration/status')->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/google-integration/check-sheets')->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/google-integration/credentials', [])->assertStatus(403);
        $this->actingAs($staff)->postJson('/api/google-integration/credentials/rollback')->assertStatus(403);
    }

    public function test_status_endpoint_never_exposes_private_key(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $initialJson = $this->makeFakeServiceAccountJson('old-bot@telunas-test.iam.gserviceaccount.com', 'telunas-test-old');
        File::ensureDirectoryExists(dirname($this->credentialsPath));
        File::put($this->credentialsPath, $initialJson);

        $res = $this->actingAs($admin)->getJson('/api/google-integration/status')->assertOk();
        $res->assertJsonPath('success', true);
        $res->assertJsonPath('credentials.client_email', 'old-bot@telunas-test.iam.gserviceaccount.com');
        $res->assertJsonPath('credentials.project_id', 'telunas-test-old');

        $rawBody = $res->getContent();
        $this->assertStringNotContainsString('private_key', $rawBody);
        $this->assertStringNotContainsString('BEGIN PRIVATE KEY', $rawBody);
    }

    public function test_invalid_credentials_payload_is_rejected(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $this->actingAs($admin)
            ->postJson('/api/google-integration/credentials', ['credentials_json' => 'not-valid-json'])
            ->assertStatus(422)
            ->assertJsonPath('success', false);

        $this->actingAs($admin)
            ->postJson('/api/google-integration/credentials', [
                'credentials_json' => json_encode([
                    'type'         => 'authorized_user',
                    'client_email' => 'wrong@example.com',
                ]),
            ])
            ->assertStatus(422)
            ->assertJsonPath('success', false);

        $this->actingAs($admin)
            ->postJson('/api/google-integration/credentials', [
                'credentials_json' => json_encode([
                    'type'         => 'service_account',
                    'project_id'   => 'proj-1',
                    'client_email' => 'bot@proj-1.iam.gserviceaccount.com',
                    'private_key'  => 'not-a-pem-key',
                ]),
            ])
            ->assertStatus(422)
            ->assertJsonPath('success', false);
    }

    public function test_admin_can_replace_credentials_check_sheets_and_rollback(): void
    {
        $admin = User::factory()->create([
            'role'            => 'admin',
            'is_active'       => true,
            'approval_status' => 'approved',
        ]);

        $empId = '1DUMMY_EMP_SHEET_ID_123456789012345';
        $auditId = '1DUMMY_AUDIT_SHEET_ID_1234567890123';
        $leanId = '1DUMMY_LEAN_SHEET_ID_12345678901234';

        $oldJson = $this->makeFakeServiceAccountJson('old-bot@telunas-old.iam.gserviceaccount.com', 'telunas-old');
        $newJson = $this->makeFakeServiceAccountJson('new-bot@telunas-new.iam.gserviceaccount.com', 'telunas-new');

        File::ensureDirectoryExists(dirname($this->credentialsPath));
        File::put($this->credentialsPath, $oldJson);
        if (File::exists($this->backupPath)) {
            File::delete($this->backupPath);
        }

        $configuredSheets = [
            [
                'key' => 'employee_master', 'category' => 'employee', 'year' => null, 'is_default' => true,
                'label' => 'Master Data Karyawan', 'label_en' => 'Master Employee Sheet',
                'configured_title' => 'Data Karyawan', 'spreadsheet_id' => $empId,
                'url' => "https://docs.google.com/spreadsheets/d/{$empId}/edit",
            ],
            [
                'key' => 'audit_trail', 'category' => 'audit', 'year' => null, 'is_default' => true,
                'label' => 'Audit Trail Keamanan & Operasional', 'label_en' => 'Security & Operations Audit Sheet',
                'configured_title' => 'Audit Trail', 'spreadsheet_id' => $auditId,
                'url' => "https://docs.google.com/spreadsheets/d/{$auditId}/edit",
            ],
            [
                'key' => 'issues_2026', 'category' => 'issues', 'year' => 2026, 'is_default' => true,
                'label' => 'Sheet Isu Tahunan (2026)', 'label_en' => 'Yearly Issues Sheet (2026)',
                'configured_title' => 'Issues 2026', 'spreadsheet_id' => $leanId,
                'url' => "https://docs.google.com/spreadsheets/d/{$leanId}/edit",
            ],
        ];

        $this->bindTestableManager($configuredSheets, [
            $empId => [
                'status'     => 'editable',
                'can_read'   => true,
                'can_edit'   => true,
                'http_code'  => 200,
                'live_title' => 'Master Karyawan',
                'message'    => 'Akses Editor aktif — siap baca & tulis otomatis.',
            ],
            $auditId => [
                'status'     => 'read_only',
                'can_read'   => true,
                'can_edit'   => false,
                'http_code'  => 403,
                'live_title' => 'Audit Trail',
                'message'    => 'Hanya bisa membaca (Viewer). Ubah izin email Service Account menjadi Editor di menu Share.',
            ],
            $leanId => [
                'status'     => 'denied',
                'can_read'   => false,
                'can_edit'   => false,
                'http_code'  => 403,
                'live_title' => '',
                'message'    => 'Email Service Account belum ditambahkan di menu Share spreadsheet ini.',
            ],
        ]);

        // Replace credentials
        $replaceRes = $this->actingAs($admin)
            ->postJson('/api/google-integration/credentials', ['credentials_json' => $newJson])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('credentials.client_email', 'new-bot@telunas-new.iam.gserviceaccount.com')
            ->assertJsonPath('credentials.has_backup', true)
            ->assertJsonPath('credentials.backup_email', 'old-bot@telunas-old.iam.gserviceaccount.com')
            ->assertJsonPath('access_report.summary.editable', 1)
            ->assertJsonPath('access_report.summary.read_only', 1)
            ->assertJsonPath('access_report.summary.denied', 1)
            ->assertJsonPath('access_report.summary.needs_attention', 2);

        $this->assertStringNotContainsString('private_key', $replaceRes->getContent());
        $this->assertFileExists($this->backupPath);

        $updateLog = UserAuditLog::where('action', 'google_credentials_updated')->latest()->first();
        $this->assertNotNull($updateLog);
        $this->assertSame('old-bot@telunas-old.iam.gserviceaccount.com', $updateLog->changes['before']['client_email']);
        $this->assertSame('new-bot@telunas-new.iam.gserviceaccount.com', $updateLog->changes['after']['client_email']);
        $this->assertStringNotContainsString('private_key', json_encode($updateLog->changes));

        // Verify AuditSheetService formats google credentials logs under Keamanan
        $this->assertSame('Keamanan', AuditSheetService::formatCategoryLabel('google_credentials_updated'));
        $this->assertSame('Kredensial Google Diperbarui', AuditSheetService::formatActionLabel('google_credentials_updated'));
        $summary = AuditSheetService::formatChangesSummary($updateLog->changes, 'google_credentials_updated');
        $this->assertStringContainsString('Email Service Account: old-bot@telunas-old.iam.gserviceaccount.com -> new-bot@telunas-new.iam.gserviceaccount.com', $summary);

        // Rollback credentials
        $rollbackRes = $this->actingAs($admin)
            ->postJson('/api/google-integration/credentials/rollback')
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('credentials.client_email', 'old-bot@telunas-old.iam.gserviceaccount.com');

        $this->assertStringNotContainsString('private_key', $rollbackRes->getContent());

        $rollbackLog = UserAuditLog::where('action', 'google_credentials_rolled_back')->latest()->first();
        $this->assertNotNull($rollbackLog);
        $this->assertSame('Keamanan', AuditSheetService::formatCategoryLabel('google_credentials_rolled_back'));
        $this->assertSame('Kredensial Google Dikembalikan', AuditSheetService::formatActionLabel('google_credentials_rolled_back'));
    }
}
