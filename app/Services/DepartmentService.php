<?php

namespace App\Services;

use App\Models\Department;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class DepartmentService
{
    public const CACHE_KEY = 'telunas_departments_catalog_v1';
    public const CACHE_TTL_SECONDS = 300;

    /**
     * Built-in fallback definitions matching the seeded official departments.
     *
     * @return array<int, array<string, mixed>>
     */
    public static function defaultDefinitions(): array
    {
        return [
            [
                'id'            => null,
                'name'          => 'HR',
                'display_label' => 'HR, Legal, L&D',
                'short_code'    => 'HR',
                'color_bg'      => '#737FCC',
                'color_text'    => '#FFFFFF',
                'subdivisions'  => ['HR', 'Legal', 'LnD', 'Transportasi', 'Tekong'],
                'aliases'       => ['human resources', 'hr, legal, l&d', 'hr, legal, lnd', 'learning & development'],
                'sort_order'    => 10,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'GR',
                'display_label' => 'GR',
                'short_code'    => 'GR',
                'color_bg'      => '#FDB256',
                'color_text'    => '#14130B',
                'subdivisions'  => ['GRE', 'Service', 'TIrek', 'Spa', 'Bar'],
                'aliases'       => ['guest relations'],
                'sort_order'    => 20,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'OE',
                'display_label' => 'OE',
                'short_code'    => 'OE',
                'color_bg'      => '#F09BFF',
                'color_text'    => '#14130B',
                'subdivisions'  => ['OE'],
                'aliases'       => ['operational excellence'],
                'sort_order'    => 30,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'Kitchen',
                'display_label' => 'Kitchen',
                'short_code'    => 'KIT',
                'color_bg'      => '#EE6E78',
                'color_text'    => '#FFFFFF',
                'subdivisions'  => ['Kitchen'],
                'aliases'       => ['f&b', 'fnb', 'food & beverage'],
                'sort_order'    => 40,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'HK',
                'display_label' => 'HK',
                'short_code'    => 'HK',
                'color_bg'      => '#8CEDAE',
                'color_text'    => '#14130B',
                'subdivisions'  => ['HK', 'Pest Control'],
                'aliases'       => ['housekeeping', 'pestcontrol'],
                'sort_order'    => 50,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'IT',
                'display_label' => 'IT',
                'short_code'    => 'IT',
                'color_bg'      => '#87DEF4',
                'color_text'    => '#14130B',
                'subdivisions'  => ['IT'],
                'aliases'       => ['it & technology', 'edp'],
                'sort_order'    => 60,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'Procurement',
                'display_label' => 'Procurement',
                'short_code'    => 'PRO',
                'color_bg'      => '#19A6ED',
                'color_text'    => '#FFFFFF',
                'subdivisions'  => ['Procurement'],
                'aliases'       => ['purchasing', 'logistic', 'logistik'],
                'sort_order'    => 70,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'Finance',
                'display_label' => 'Finance',
                'short_code'    => 'FIN',
                'color_bg'      => '#76E553',
                'color_text'    => '#14130B',
                'subdivisions'  => ['Finance'],
                'aliases'       => ['accounting'],
                'sort_order'    => 80,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'Reservasi',
                'display_label' => 'Sales, Marketing & Reservasi',
                'short_code'    => 'RES',
                'color_bg'      => '#0058FF',
                'color_text'    => '#FFFFFF',
                'subdivisions'  => ['Reservasi', 'Sales', 'Marketing'],
                'aliases'       => ['reservation', 'sales, marketing & reservasi', 'sales, marketing, reservasi', 'sales/marketing', 'sales marketing'],
                'sort_order'    => 90,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'Engineer',
                'display_label' => 'Engineer',
                'short_code'    => 'ENG',
                'color_bg'      => '#61A6F1',
                'color_text'    => '#14130B',
                'subdivisions'  => ['Engineer'],
                'aliases'       => ['engineering', 'maintenance'],
                'sort_order'    => 100,
                'is_active'     => true,
            ],
            [
                'id'            => null,
                'name'          => 'Fasilitas',
                'display_label' => 'Fasilitas',
                'short_code'    => 'FAS',
                'color_bg'      => '#F2CD5A',
                'color_text'    => '#14130B',
                'subdivisions'  => ['Fasilitas', 'Security'],
                'aliases'       => ['facility', 'facilities'],
                'sort_order'    => 110,
                'is_active'     => true,
            ],
        ];
    }

    public static function clearCache(): void
    {
        try {
            Cache::forget(self::CACHE_KEY);
        } catch (\Throwable $e) {
            Log::warning('DepartmentService: failed clearing cache: ' . $e->getMessage());
        }
    }

    /**
     * Load all departments from cache/DB, falling back safely to defaults on error or empty table.
     *
     * @return array<int, array<string, mixed>>
     */
    public static function all(bool $activeOnly = false): array
    {
        try {
            $rows = Cache::remember(self::CACHE_KEY, self::CACHE_TTL_SECONDS, static function () {
                $models = Department::query()
                    ->orderBy('sort_order')
                    ->orderBy('name')
                    ->get();

                if ($models->isEmpty()) {
                    return self::defaultDefinitions();
                }

                return $models->map(static function (Department $d) {
                    $subs = is_array($d->subdivisions)
                        ? array_values(array_filter(array_map(static fn ($s) => trim((string) $s), $d->subdivisions), static fn ($s) => $s !== ''))
                        : [];
                    if (empty($subs)) {
                        $subs = [$d->name];
                    }
                    $aliases = is_array($d->aliases)
                        ? array_values(array_filter(array_map(static fn ($a) => trim((string) $a), $d->aliases), static fn ($a) => $a !== ''))
                        : [];

                    return [
                        'id'            => (int) $d->id,
                        'name'          => (string) $d->name,
                        'display_label' => trim((string) $d->display_label) !== '' ? (string) $d->display_label : (string) $d->name,
                        'short_code'    => strtoupper(trim((string) $d->short_code)) ?: self::deriveShortCode((string) $d->name),
                        'color_bg'      => (string) ($d->color_bg ?: '#607D8B'),
                        'color_text'    => (string) ($d->color_text ?: self::computeAutoContrastText((string) ($d->color_bg ?: '#607D8B'))),
                        'subdivisions'  => $subs,
                        'aliases'       => $aliases,
                        'sort_order'    => (int) ($d->sort_order ?? 100),
                        'is_active'     => (bool) $d->is_active,
                    ];
                })->values()->all();
            });
        } catch (\Throwable $e) {
            Log::warning('DepartmentService: failed loading departments from DB, using defaults: ' . $e->getMessage());
            $rows = self::defaultDefinitions();
        }

        if ($activeOnly) {
            return array_values(array_filter($rows, static fn ($d) => !empty($d['is_active'])));
        }

        return $rows;
    }

    /**
     * @return array<int, string>
     */
    public static function activeNames(): array
    {
        return array_values(array_map(static fn ($d) => (string) $d['name'], self::all(true)));
    }

    /**
     * Derive a clean 2-4 char uppercase alphanumeric prefix from a department name.
     */
    public static function deriveShortCode(string $name): string
    {
        $clean = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', trim($name)) ?: '');
        if ($clean === '') {
            return 'GEN';
        }
        if (str_starts_with($clean, 'HOU')) {
            return 'HK';
        }
        return substr($clean, 0, min(3, strlen($clean)));
    }

    /**
     * Compute accessible foreground text color (#14130B or #FFFFFF) for a hex background.
     */
    public static function computeAutoContrastText(string $hex): string
    {
        $clean = ltrim(trim($hex), '#');
        if (strlen($clean) === 3) {
            $clean = $clean[0] . $clean[0] . $clean[1] . $clean[1] . $clean[2] . $clean[2];
        }
        if (strlen($clean) !== 6 || !ctype_xdigit($clean)) {
            return '#FFFFFF';
        }

        $r = hexdec(substr($clean, 0, 2));
        $g = hexdec(substr($clean, 2, 2));
        $b = hexdec(substr($clean, 4, 2));

        // Perceived luminance (WCAG-style sRGB approximation)
        $luminance = (0.299 * $r + 0.587 * $g + 0.114 * $b) / 255;
        return $luminance > 0.56 ? '#14130B' : '#FFFFFF';
    }

    /**
     * Normalize any department name, display label, subdivision, or alias to its canonical department name.
     */
    public static function normalizeDepartment(?string $dept): string
    {
        if (empty($dept)) {
            return '';
        }

        $trimmed = trim($dept);
        $clean = mb_strtolower($trimmed);

        if ($clean === 'admin' || $clean === 'administrator') {
            return 'Admin';
        }

        $catalog = self::all(false);

        // Pass 1: exact canonical name or display_label match
        foreach ($catalog as $d) {
            if (mb_strtolower((string) $d['name']) === $clean) {
                return (string) $d['name'];
            }
            if (mb_strtolower((string) $d['display_label']) === $clean) {
                return (string) $d['name'];
            }
        }

        // Pass 2: aliases and subdivisions match
        foreach ($catalog as $d) {
            foreach ($d['aliases'] ?? [] as $alias) {
                if (mb_strtolower((string) $alias) === $clean) {
                    return (string) $d['name'];
                }
            }
            foreach ($d['subdivisions'] ?? [] as $sub) {
                if (mb_strtolower((string) $sub) === $clean) {
                    return (string) $d['name'];
                }
            }
        }

        return $trimmed;
    }

    /**
     * Resolve display label for a canonical department name or alias.
     */
    public static function formatDepartmentDisplay(?string $dept): string
    {
        $trimmed = trim((string) ($dept ?? ''));
        if ($trimmed === '') {
            return '';
        }

        $canonical = self::normalizeDepartment($trimmed);
        $cleanCanonical = mb_strtolower($canonical);

        foreach (self::all(false) as $d) {
            if (mb_strtolower((string) $d['name']) === $cleanCanonical) {
                return (string) $d['display_label'];
            }
        }

        return $trimmed;
    }

    /**
     * Resolve uppercase ticket code prefix (e.g. ENG, HK, KIT, HR) for a department.
     */
    public static function getTicketCodePrefix(?string $dept): string
    {
        $trimmed = trim((string) ($dept ?? ''));
        if ($trimmed === '') {
            return 'GEN';
        }

        $canonical = self::normalizeDepartment($trimmed) ?: $trimmed;
        $cleanCanonical = mb_strtolower($canonical);

        foreach (self::all(false) as $d) {
            if (mb_strtolower((string) $d['name']) === $cleanCanonical) {
                $code = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) ($d['short_code'] ?? '')) ?: '');
                if ($code !== '') {
                    return $code;
                }
            }
        }

        return self::deriveShortCode($canonical);
    }

    /**
     * Return subdivisions configured for a given department name/display label.
     *
     * @return array<int, string>
     */
    public static function getSubdivisionsForDepartment(?string $department): array
    {
        if (empty($department)) {
            return [];
        }

        $deptTrim = trim($department);
        $deptLower = mb_strtolower($deptTrim);

        foreach (self::all(false) as $d) {
            if (
                mb_strtolower((string) $d['name']) === $deptLower
                || mb_strtolower((string) $d['display_label']) === $deptLower
            ) {
                return array_values($d['subdivisions'] ?? []);
            }
        }

        // Alias fallback (e.g. Engineering -> Engineer)
        $canonical = self::normalizeDepartment($deptTrim);
        $canonLower = mb_strtolower($canonical);
        foreach (self::all(false) as $d) {
            if (mb_strtolower((string) $d['name']) === $canonLower) {
                return array_values($d['subdivisions'] ?? []);
            }
        }

        return [];
    }

    /**
     * Lightweight frontend catalog for Inertia shared props and API responses.
     *
     * @return array<int, array<string, mixed>>
     */
    public static function catalogForFrontend(): array
    {
        return self::all(false);
    }

    /**
     * Active department catalog tailored for WhatsApp Bot V2 dynamic group routing.
     *
     * @return array<int, array<string, mixed>>
     */
    public static function catalogForBot(): array
    {
        return array_values(array_map(static function (array $d) {
            return [
                'key'           => mb_strtolower((string) $d['name']),
                'code'          => strtoupper((string) $d['short_code']),
                'name'          => (string) $d['name'],
                'display_label' => (string) $d['display_label'],
                'subdivisions'  => array_values($d['subdivisions'] ?? []),
                'aliases'       => array_values($d['aliases'] ?? []),
            ];
        }, self::all(true)));
    }
}
