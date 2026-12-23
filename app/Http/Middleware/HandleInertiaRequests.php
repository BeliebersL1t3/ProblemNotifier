<?php

namespace App\Http\Middleware;

use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    /**
     * The root template that is loaded on the first page visit.
     *
     * @var string
     */
    protected $rootView = 'app';

    /**
     * Determine the current asset version.
     */
    public function version(Request $request): ?string
    {
        return (parent::version($request) ?? 'v1') . '-v7';
    }

    /**
     * Define the props that are shared by default.
     *
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        return [
            ...parent::share($request),
            'locale' => app()->getLocale(),
            'features' => [
                'web_notifications' => (bool) config('telunas.web_notifications_enabled', false),
                'approval_tickets' => (bool) config('telunas.approval_tickets_enabled', false),
            ],
            'auth' => [
                'user' => ($user = $request->user()) ? [
                    'id'                      => $user->id,
                    'name'                    => $user->name,
                    'email'                   => $user->email,
                    'email_verified_at'       => $user->email_verified_at,
                    'role'                    => $user->role,
                    'is_hod'                  => (bool) $user->is_hod,
                    'hod_title'               => $user->hod_title,
                    'department'              => $user->department,
                    'subdivision'             => $user->subdivision,
                    'staff_name'              => $user->staff_name,
                    'whatsapp_number'         => $user->whatsapp_number,
                    'avatar'                  => $user->avatar,
                    'avatar_url'              => $user->avatar_url,
                    'permissions'             => $user->permissions ?? [],
                    'notify_whatsapp_tickets' => (bool) $user->notify_whatsapp_tickets,
                ] : null,
            ],
            'departments_catalog' => function () {
                return \App\Services\DepartmentService::catalogForFrontend();
            },
            'active_staff_roster' => function () use ($request) {
                if (!$request->user()) {
                    return null;
                }
                return \Illuminate\Support\Facades\Cache::remember('active_staff_roster', 120, function () {
                    return \App\Models\User::where('is_active', true)
                        ->where(function ($q) {
                            $q->whereNull('approval_status')
                              ->orWhere('approval_status', 'approved');
                        })
                        ->whereNotNull('department')
                        ->where('department', '!=', '')
                        ->select('id', 'name', 'staff_name', 'department', 'subdivision')
                        ->get()
                        ->groupBy(function ($u) {
                            return trim($u->department);
                        })
                        ->map(function ($users) {
                            return $users->map(function ($u) {
                                return trim($u->staff_name ?: $u->name);
                            })->filter()->unique()->values()->all();
                        })
                        ->toArray();
                });
            },
            'archived_staff_names' => function () use ($request) {
                if (!$request->user()) {
                    return [];
                }
                return \Illuminate\Support\Facades\Cache::remember('archived_staff_names', 120, function () {
                    return \App\Models\User::withTrashed()
                        ->where(function ($q) {
                            $q->whereNotNull('deleted_at')
                              ->orWhere('is_active', false)
                              ->orWhere('approval_status', '!=', 'approved');
                        })
                        ->select('name', 'staff_name', 'department')
                        ->get()
                        ->flatMap(function ($u) {
                            $names = [trim($u->name ?? ''), trim($u->staff_name ?? '')];
                            $dept = trim($u->department ?? '');
                            $expanded = [];
                            foreach ($names as $n) {
                                if (!$n) continue;
                                $expanded[] = $n;
                                // Expand variations like "Dani IT" -> "Dani", "Dani (IT)"
                                if ($dept && preg_match('/\s+' . preg_quote($dept, '/') . '$/i', $n)) {
                                    $base = trim(preg_replace('/\s+' . preg_quote($dept, '/') . '$/i', '', $n));
                                    if ($base) {
                                        $expanded[] = $base;
                                        $expanded[] = "{$base} ({$dept})";
                                    }
                                }
                            }
                            return $expanded;
                        })
                        ->filter()
                        ->unique()
                        ->values()
                        ->all();
                });
            },
            'tickets_sheet_url' => ($request->user()?->isAdmin() && config('telunas.approval_tickets_enabled', false) && config('services.google.tickets_spreadsheet_id'))
                ? 'https://docs.google.com/spreadsheets/d/' . config('services.google.tickets_spreadsheet_id') . '/edit?usp=sharing'
                : null,
        ];
    }
}
