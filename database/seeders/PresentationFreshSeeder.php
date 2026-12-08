<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class PresentationFreshSeeder extends Seeder
{
    /**
     * Refuse accidental execution against the primary live database unless explicitly overridden.
     */
    public static function assertSafeTargetDatabase(string $databaseName): void
    {
        $normalized = strtolower(trim($databaseName));
        $allowPrimary = filter_var(env('ALLOW_FRESH_SEED_ON_PRIMARY', false), FILTER_VALIDATE_BOOLEAN);

        if ($normalized === 'telunas_issue_tracker' && !$allowPrimary) {
            throw new \RuntimeException(
                "Safety block: PresentationFreshSeeder refused to run against primary database '{$databaseName}'. "
                . "Target a dedicated presentation database (e.g. telunas_issue_tracker_fresh) or set ALLOW_FRESH_SEED_ON_PRIMARY=true."
            );
        }
    }

    /**
     * Normalize Indonesian WhatsApp numbers into local 08... digits.
     */
    public static function normalizeWhatsapp(?string $raw, string $fallback = '08113861133'): string
    {
        $digits = preg_replace('/[^0-9]/', '', (string) $raw);
        if ($digits === '' || $digits === null) {
            return $fallback;
        }
        if (str_starts_with($digits, '62')) {
            $digits = '0' . substr($digits, 2);
        } elseif (!str_starts_with($digits, '0')) {
            $digits = '0' . $digits;
        }

        return $digits;
    }

    /**
     * Seed a clean Day-1 presentation roster: 1 Admin + 11 Department Staff (1 per department), 0 issues.
     */
    public function run(): void
    {
        $databaseName = (string) DB::connection()->getDatabaseName();
        self::assertSafeTargetDatabase($databaseName);

        $defaultPassword = (string) (env('DEMO_DEFAULT_PASSWORD') ?: 'telunas123');
        $hashedPassword = Hash::make($defaultPassword);

        $adminEmail = trim((string) (env('DEMO_ADMIN_EMAIL') ?: 'admin.demo@telunasresorts.com'));
        $rawAdminWhatsapp = (string) (env('DEMO_ADMIN_WHATSAPP') ?: config('services.bot.owner_whatsapp', '08113861133'));
        $adminWhatsapp = self::normalizeWhatsapp($rawAdminWhatsapp, '08113861133');

        $rawStaffWhatsapp = trim((string) env('DEMO_STAFF_WHATSAPP', ''));
        $staffWhatsappOverride = $rawStaffWhatsapp !== '' ? self::normalizeWhatsapp($rawStaffWhatsapp) : null;

        $accounts = [
            [
                'name'            => 'Admin Telunas',
                'staff_name'      => 'Admin Telunas',
                'email'           => $adminEmail,
                'role'            => 'admin',
                'department'      => 'Admin',
                'subdivision'     => null,
                'whatsapp_number' => $adminWhatsapp,
                'permissions'     => [
                    'can_view_all_departments' => true,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Budi Engineer',
                'staff_name'      => 'Budi Engineer',
                'email'           => 'budi.engineer@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'Engineer',
                'subdivision'     => 'Engineer',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567101',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Siti Housekeeping',
                'staff_name'      => 'Siti Housekeeping',
                'email'           => 'siti.hk@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'HK',
                'subdivision'     => 'HK',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567102',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Joko Fasilitas',
                'staff_name'      => 'Joko Fasilitas',
                'email'           => 'joko.fasilitas@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'Fasilitas',
                'subdivision'     => 'Fasilitas',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567103',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Chef Ricky',
                'staff_name'      => 'Chef Ricky',
                'email'           => 'ricky.kitchen@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'Kitchen',
                'subdivision'     => 'Kitchen',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567104',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Rian IT',
                'staff_name'      => 'Rian IT',
                'email'           => 'rian.it@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'IT',
                'subdivision'     => 'IT',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567105',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Wayan GR',
                'staff_name'      => 'Wayan GR',
                'email'           => 'wayan.gr@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'GR',
                'subdivision'     => 'GRE',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567106',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Hendro HR',
                'staff_name'      => 'Hendro HR',
                'email'           => 'hendro.hr@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'HR',
                'subdivision'     => 'HR',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567107',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Dewi Finance',
                'staff_name'      => 'Dewi Finance',
                'email'           => 'dewi.finance@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'Finance',
                'subdivision'     => 'Finance',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567108',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Doni Procurement',
                'staff_name'      => 'Doni Procurement',
                'email'           => 'doni.procurement@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'Procurement',
                'subdivision'     => 'Procurement',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567109',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Maya Reservasi',
                'staff_name'      => 'Maya Reservasi',
                'email'           => 'maya.reservasi@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'Reservasi',
                'subdivision'     => 'Reservasi',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567110',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
            [
                'name'            => 'Hendra OE',
                'staff_name'      => 'Hendra OE',
                'email'           => 'hendra.oe@telunasresorts.com',
                'role'            => 'department',
                'department'      => 'OE',
                'subdivision'     => 'OE',
                'whatsapp_number' => $staffWhatsappOverride ?: '081234567111',
                'permissions'     => [
                    'can_view_all_departments' => false,
                    'can_manage_issues'        => true,
                    'can_export_reports'       => true,
                ],
            ],
        ];

        $now = now();
        foreach ($accounts as $account) {
            $user = User::updateOrCreate(
                ['email' => $account['email']],
                array_merge($account, [
                    'password'                => $hashedPassword,
                    'is_active'               => true,
                    'approval_status'         => 'approved',
                    'is_hod'                  => false,
                    'hod_title'               => null,
                    'notify_whatsapp_tickets' => true,
                ])
            );

            $user->email_verified_at = $user->email_verified_at ?: $now;
            $user->save();
        }
    }
}
