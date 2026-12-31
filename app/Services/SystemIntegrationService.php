<?php

namespace App\Services;

use App\Models\PendingWhatsappNotification;
use App\Models\User;
use App\Models\UserAuditLog;
use Carbon\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class SystemIntegrationService
{
    public const SCHEDULER_HEARTBEAT_KEY = 'telunas_scheduler_heartbeat_at';

    private function getBotBaseUrl(): string
    {
        $port = (int) config('services.bot.port', 3000);
        return "http://127.0.0.1:{$port}";
    }

    /**
     * @return array<string, string>
     */
    private function getBotHeaders(): array
    {
        $apiKey = (string) config('services.bot.api_key', '');
        return $apiKey !== '' ? ['X-Bot-Key' => $apiKey] : [];
    }

    private function getBotConfigPath(): string
    {
        return base_path('whatsapp-bot/config.json');
    }

    /**
     * @return array{generalGroupId: ?string, departmentGroups: array<string, string>, lastKnownBotPhone: ?string}
     */
    private function readLocalBotConfigFallback(): array
    {
        $path = $this->getBotConfigPath();
        $default = [
            'generalGroupId'    => null,
            'departmentGroups'  => [],
            'lastKnownBotPhone' => null,
        ];

        if (!File::exists($path)) {
            return $default;
        }

        try {
            $decoded = json_decode(File::get($path), true);
            if (!is_array($decoded)) {
                return $default;
            }
            return [
                'generalGroupId'    => !empty($decoded['generalGroupId']) ? trim((string) $decoded['generalGroupId']) : null,
                'departmentGroups'  => is_array($decoded['departmentGroups'] ?? null) ? $decoded['departmentGroups'] : [],
                'lastKnownBotPhone' => !empty($decoded['lastKnownBotPhone']) ? trim((string) $decoded['lastKnownBotPhone']) : null,
            ];
        } catch (\Throwable $e) {
            Log::warning('SystemIntegrationService: Failed reading local bot config.json: ' . $e->getMessage());
            return $default;
        }
    }

    /**
     * Write config.json directly when Bot V2 is offline so admins can still configure groups.
     *
     * @param array<string, string> $departmentGroups
     */
    private function writeLocalBotConfig(?string $generalGroupId, array $departmentGroups): bool
    {
        $path = $this->getBotConfigPath();
        try {
            $existing = [];
            if (File::exists($path)) {
                $decoded = json_decode(File::get($path), true);
                if (is_array($decoded)) {
                    $existing = $decoded;
                }
            }
            $existing['generalGroupId'] = $generalGroupId ?: null;
            $existing['departmentGroups'] = array_merge(
                is_array($existing['departmentGroups'] ?? null) ? $existing['departmentGroups'] : [],
                $departmentGroups
            );
            File::ensureDirectoryExists(dirname($path));
            File::put($path, json_encode($existing, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . PHP_EOL);
            return true;
        } catch (\Throwable $e) {
            Log::warning('SystemIntegrationService: Failed writing local bot config.json: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Fetch WhatsApp groups state from Bot V2 (or local config fallback) merged with active departments.
     *
     * @return array<string, mixed>
     */
    public function getWhatsAppGroupsState(): array
    {
        $botReachable = false;
        $botConnected = false;
        $botPhone = null;
        $availableGroups = [];
        $fetchError = null;
        $config = $this->readLocalBotConfigFallback();

        try {
            $response = Http::withHeaders($this->getBotHeaders())
                ->timeout(4)
                ->get($this->getBotBaseUrl() . '/groups');

            if ($response->successful()) {
                $data = $response->json();
                if (is_array($data) && !empty($data['success'])) {
                    $botReachable = true;
                    $botConnected = !empty($data['connected']);
                    $botPhone = !empty($data['botPhone']) ? (string) $data['botPhone'] : $config['lastKnownBotPhone'];
                    $availableGroups = is_array($data['groups'] ?? null) ? $data['groups'] : [];
                    $fetchError = $data['fetchError'] ?? null;
                    if (is_array($data['config'] ?? null)) {
                        $config['generalGroupId'] = !empty($data['config']['generalGroupId'])
                            ? trim((string) $data['config']['generalGroupId'])
                            : null;
                        $config['departmentGroups'] = is_array($data['config']['departmentGroups'] ?? null)
                            ? $data['config']['departmentGroups']
                            : [];
                    }
                }
            }
        } catch (\Throwable $e) {
            $fetchError = null; // Bot offline is expected state, reported via bot_reachable=false
        }

        $groupSubjects = [];
        foreach ($availableGroups as $g) {
            if (!empty($g['id'])) {
                $groupSubjects[(string) $g['id']] = (string) ($g['subject'] ?? '');
            }
        }

        $deptGroupsLower = [];
        foreach ($config['departmentGroups'] as $k => $v) {
            $deptGroupsLower[mb_strtolower(trim((string) $k))] = trim((string) $v);
        }

        $activeDepts = DepartmentService::all(true);
        $departments = [];
        $mappedCount = 0;

        foreach ($activeDepts as $d) {
            $deptKey = mb_strtolower(trim((string) $d['name']));
            $mappedId = $deptGroupsLower[$deptKey] ?? '';
            if ($mappedId !== '') {
                $mappedCount++;
            }
            $departments[] = [
                'key'                  => $deptKey,
                'name'                 => (string) $d['name'],
                'display_label'        => (string) ($d['display_label'] ?? $d['name']),
                'short_code'           => (string) ($d['short_code'] ?? ''),
                'color_bg'             => (string) ($d['color_bg'] ?? '#64748B'),
                'color_text'           => (string) ($d['color_text'] ?? '#FFFFFF'),
                'mapped_group_id'      => $mappedId,
                'mapped_group_subject' => $mappedId !== '' ? ($groupSubjects[$mappedId] ?? '') : '',
            ];
        }

        $generalGroupId = $config['generalGroupId'] ?: '';

        return [
            'bot_reachable'         => $botReachable,
            'bot_connected'         => $botConnected,
            'bot_phone'             => $botPhone ?: $config['lastKnownBotPhone'],
            'general_group_id'      => $generalGroupId,
            'general_group_subject' => $generalGroupId !== '' ? ($groupSubjects[$generalGroupId] ?? '') : '',
            'departments'           => $departments,
            'mapped_count'          => $mappedCount,
            'total_departments'     => count($departments),
            'unmapped_count'        => max(0, count($departments) - $mappedCount),
            'available_groups'      => $availableGroups,
            'fetch_error'           => $fetchError,
        ];
    }

    /**
     * Save General & Department WhatsApp group mappings to Bot V2 (with offline config.json fallback).
     *
     * @param array<string, mixed> $departmentGroups
     * @return array<string, mixed>
     */
    public function saveWhatsAppGroupMapping(?string $generalGroupId, array $departmentGroups, User $admin): array
    {
        $cleanGeneral = $generalGroupId !== null ? trim($generalGroupId) : '';
        if ($cleanGeneral !== '' && !str_ends_with($cleanGeneral, '@g.us')) {
            return [
                'success' => false,
                'message' => 'ID Grup Pengumuman Umum harus berakhiran @g.us atau dikosongkan.',
            ];
        }

        $cleanDeptGroups = [];
        foreach ($departmentGroups as $rawKey => $rawVal) {
            $key = mb_strtolower(trim((string) $rawKey));
            if ($key === '') {
                continue;
            }
            $val = $rawVal === null ? '' : trim((string) $rawVal);
            if ($val !== '' && !str_ends_with($val, '@g.us')) {
                return [
                    'success' => false,
                    'message' => "ID grup untuk departemen \"{$key}\" harus berakhiran @g.us atau dikosongkan.",
                ];
            }
            $cleanDeptGroups[$key] = $val;
        }

        $previous = $this->readLocalBotConfigFallback();
        $savedViaBot = false;

        try {
            $response = Http::withHeaders($this->getBotHeaders())
                ->timeout(5)
                ->post($this->getBotBaseUrl() . '/groups/mapping', [
                    'generalGroupId'   => $cleanGeneral !== '' ? $cleanGeneral : null,
                    'departmentGroups' => $cleanDeptGroups,
                ]);
            if ($response->successful()) {
                $savedViaBot = true;
            }
        } catch (\Throwable $e) {
            Log::info('SystemIntegrationService: Bot offline during group mapping save, falling back to config.json.');
        }

        if (!$savedViaBot) {
            if (!$this->writeLocalBotConfig($cleanGeneral !== '' ? $cleanGeneral : null, $cleanDeptGroups)) {
                return [
                    'success' => false,
                    'message' => 'Gagal menyimpan pemetaan grup ke config.json bot.',
                ];
            }
        }

        $changedDepts = [];
        $prevDeptLower = [];
        foreach ($previous['departmentGroups'] as $k => $v) {
            $prevDeptLower[mb_strtolower(trim((string) $k))] = trim((string) $v);
        }
        foreach ($cleanDeptGroups as $k => $v) {
            if (($prevDeptLower[$k] ?? '') !== $v) {
                $changedDepts[] = $k;
            }
        }

        $generalChanged = ((string) ($previous['generalGroupId'] ?? '')) !== $cleanGeneral;

        UserAuditLog::record(
            $admin,
            null,
            'whatsapp_groups_updated',
            [
                'general_changed'     => $generalChanged,
                'before_general'      => $previous['generalGroupId'] ?? '',
                'after_general'       => $cleanGeneral,
                'updated_departments' => $changedDepts,
            ],
            customTargetName: 'Pemetaan Grup WhatsApp'
        );

        return [
            'success'       => true,
            'saved_via_bot' => $savedViaBot,
            'message'       => $savedViaBot
                ? 'Pemetaan grup WhatsApp berhasil disimpan & langsung aktif di Bot V2.'
                : 'Pemetaan grup disimpan ke config.json (otomatis terbaca saat Bot V2 dinyalakan).',
            'wa_groups'     => $this->getWhatsAppGroupsState(),
        ];
    }

    /**
     * Send a test confirmation message to one mapped WhatsApp group.
     *
     * @return array{success: bool, message: string}
     */
    public function testPingGroup(string $groupId, string $label): array
    {
        $cleanId = trim($groupId);
        if ($cleanId === '' || !str_ends_with($cleanId, '@g.us')) {
            return ['success' => false, 'message' => 'ID grup tidak valid (harus berakhiran @g.us).'];
        }

        try {
            $response = Http::withHeaders($this->getBotHeaders())
                ->timeout(10)
                ->post($this->getBotBaseUrl() . '/groups/test-ping', [
                    'groupId' => $cleanId,
                    'label'   => $label !== '' ? $label : 'Grup',
                ]);

            if ($response->successful()) {
                return ['success' => true, 'message' => "Pesan tes berhasil dikirim ke grup {$label}."];
            }

            $err = (string) ($response->json('error') ?? 'Bot menolak pengiriman.');
            return ['success' => false, 'message' => "Gagal kirim tes ke {$label}: {$err}"];
        } catch (\Throwable $e) {
            Log::warning('SystemIntegrationService: testPingGroup failed: ' . $e->getMessage());
            return ['success' => false, 'message' => 'WhatsApp Bot V2 sedang offline atau tidak merespons.'];
        }
    }

    /**
     * Send a test DM to each configured 3-hour SLA escalation phone number.
     *
     * @param array<int, string> $phones
     * @return array<string, mixed>
     */
    public function testEscalationPhones(array $phones): array
    {
        if (empty($phones)) {
            return [
                'success' => false,
                'results' => [],
                'message' => 'Belum ada nomor WA eskalasi yang dikonfigurasi.',
            ];
        }

        $sentCount = 0;
        $results = [];
        $text = "✅ *Tes Eskalasi SLA 3 Jam - Telunas Issue Tracker*\nNomor ini terdaftar sebagai penerima peringatan eskalasi tiket dari Panel Admin.";

        foreach ($phones as $phone) {
            try {
                $response = Http::withHeaders($this->getBotHeaders())
                    ->timeout(10)
                    ->post($this->getBotBaseUrl() . '/notify-direct', [
                        'phone'   => $phone,
                        'message' => $text,
                    ]);

                $ok = $response->successful();
                if ($ok) {
                    $sentCount++;
                }
                $results[] = [
                    'phone'   => $phone,
                    'success' => $ok,
                    'error'   => $ok ? null : (string) ($response->json('error') ?? 'Gagal mengirim'),
                ];
            } catch (\Throwable $e) {
                $results[] = [
                    'phone'   => $phone,
                    'success' => false,
                    'error'   => 'Bot V2 offline atau timeout.',
                ];
            }
        }

        $total = count($phones);
        return [
            'success' => $sentCount > 0,
            'results' => $results,
            'message' => $sentCount === $total
                ? "Pesan tes berhasil dikirim ke seluruh {$sentCount} nomor eskalasi."
                : "Terkirim ke {$sentCount} dari {$total} nomor eskalasi.",
        ];
    }

    /**
     * Build compact System Health & Integrations overview for the Admin Panel.
     *
     * @return array<string, mixed>
     */
    public function getHealthOverview(
        GoogleServiceAccountManager $googleManager,
        SystemSettingsService $settingsService,
        AuditSheetService $auditSheetService
    ): array {
        // 1. Scheduler / Cron Heartbeat
        $lastBeatIso = Cache::get(self::SCHEDULER_HEARTBEAT_KEY);
        $secondsAgo = null;
        $schedulerStatus = 'never_seen';

        if (is_string($lastBeatIso) && $lastBeatIso !== '') {
            try {
                $secondsAgo = max(0, (int) Carbon::parse($lastBeatIso)->diffInSeconds(now()));
                $schedulerStatus = $secondsAgo <= 150 ? 'healthy' : 'stale';
            } catch (\Throwable $e) {
                Log::warning('SystemIntegrationService: invalid heartbeat timestamp: ' . $e->getMessage());
            }
        }

        // 2. WhatsApp Outbox counts
        $pendingOutbox = 0;
        $failedOutbox = 0;
        try {
            $pendingOutbox = PendingWhatsappNotification::whereIn('status', ['pending', 'processing'])->count();
            $failedOutbox = PendingWhatsappNotification::where('status', 'failed')->count();
        } catch (\Throwable $e) {
            Log::warning('SystemIntegrationService: failed querying WA outbox counts: ' . $e->getMessage());
        }

        // 3. WhatsApp Bot & Group Mapping summary
        $waGroups = $this->getWhatsAppGroupsState();

        // 4. Cached Google Sheets permission summary (zero Google API calls)
        $googleReport = $googleManager->getCachedAccessReport();
        $googleNeedsAttention = (int) ($googleReport['summary']['needs_attention'] ?? 0);

        // 5. Escalation recipients
        $escalationPhones = $settingsService->getOwnerWhatsAppPhones();
        $escalationSource = $settingsService->getOwnerWhatsAppSource();

        $attentionCount = $googleNeedsAttention
            + (int) ($waGroups['unmapped_count'] ?? 0)
            + ($failedOutbox > 0 ? 1 : 0);

        return [
            'scheduler' => [
                'status'       => $schedulerStatus,
                'last_beat_at' => is_string($lastBeatIso) ? $lastBeatIso : null,
                'seconds_ago'  => $secondsAgo,
            ],
            'wa_outbox' => [
                'pending' => $pendingOutbox,
                'failed'  => $failedOutbox,
            ],
            'wa_groups' => $waGroups,
            'google_sheets' => [
                'credentials'  => $googleManager->getCredentialsSummary(),
                'access_report'=> $googleReport,
                'audit_source' => $auditSheetService->getSpreadsheetSource(),
            ],
            'escalation' => [
                'phones' => $escalationPhones,
                'source' => $escalationSource,
            ],
            'attention_count' => $attentionCount,
        ];
    }
}
