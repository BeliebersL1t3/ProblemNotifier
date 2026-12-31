<?php

namespace App\Services;

use Carbon\Carbon;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Log;

class SystemSettingsService
{
    public function getConfigPath(): string
    {
        return storage_path('app/system_settings.json');
    }

    /**
     * @return array<string, mixed>
     */
    private function loadSettings(): array
    {
        $path = $this->getConfigPath();
        if (!File::exists($path)) {
            return [];
        }

        try {
            $decoded = json_decode(File::get($path), true);
            return is_array($decoded) ? $decoded : [];
        } catch (\Throwable $e) {
            Log::warning('SystemSettingsService: Failed reading system_settings.json: ' . $e->getMessage());
            return [];
        }
    }

    /**
     * @param array<string, mixed> $settings
     */
    private function saveSettings(array $settings): void
    {
        $path = $this->getConfigPath();
        $settings['updated_at'] = Carbon::now('Asia/Jakarta')->toIso8601String();
        File::ensureDirectoryExists(dirname($path));
        File::put($path, json_encode($settings, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . PHP_EOL);
    }

    /**
     * Normalize a WhatsApp phone number to digits (62xxxxxxxxxx for Indonesian leading-0 numbers).
     */
    public static function normalizePhone(string $raw): ?string
    {
        $digits = preg_replace('/\D+/', '', trim($raw)) ?? '';
        if ($digits === '') {
            return null;
        }
        if (str_starts_with($digits, '0')) {
            $digits = '62' . substr($digits, 1);
        } elseif (str_starts_with($digits, '8')) {
            $digits = '62' . $digits;
        }
        return strlen($digits) >= 8 ? $digits : null;
    }

    /**
     * Resolve configured 3-hour SLA escalation WhatsApp recipient numbers.
     *
     * @return array<int, string>
     */
    public function getOwnerWhatsAppPhones(): array
    {
        $settings = $this->loadSettings();
        if (array_key_exists('owner_whatsapp_numbers', $settings) && is_array($settings['owner_whatsapp_numbers'])) {
            return array_values(array_unique(array_filter(
                array_map(static fn ($v) => self::normalizePhone((string) $v), $settings['owner_whatsapp_numbers']),
                static fn ($v) => $v !== null && $v !== ''
            )));
        }

        $raw = (string) config('services.bot.owner_whatsapp', '');
        if (trim($raw) === '') {
            return [];
        }

        $parts = array_map(static fn ($v) => self::normalizePhone($v), explode(',', $raw));
        return array_values(array_unique(array_filter($parts, static fn ($v) => $v !== null && $v !== '')));
    }

    public function getOwnerWhatsAppSource(): string
    {
        $settings = $this->loadSettings();
        if (array_key_exists('owner_whatsapp_numbers', $settings) && is_array($settings['owner_whatsapp_numbers'])) {
            return 'admin_panel';
        }

        return trim((string) config('services.bot.owner_whatsapp', '')) !== '' ? 'env' : 'none';
    }

    /**
     * Persist owner/escalation WhatsApp phone numbers (empty array clears override cleanly).
     *
     * @param array<int, string> $rawPhones
     * @return array<int, string>
     */
    public function setOwnerWhatsAppPhones(array $rawPhones): array
    {
        $normalized = [];
        foreach ($rawPhones as $raw) {
            $phone = self::normalizePhone((string) $raw);
            if ($phone !== null && !in_array($phone, $normalized, true)) {
                $normalized[] = $phone;
            }
        }

        $settings = $this->loadSettings();
        $settings['owner_whatsapp_numbers'] = $normalized;
        $this->saveSettings($settings);

        return $normalized;
    }
}
