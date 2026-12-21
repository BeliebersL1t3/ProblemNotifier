<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

#[Hidden(['password', 'raw_password', 'remember_token', 'google_access_token', 'google_refresh_token'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable, SoftDeletes;

    protected $fillable = [
        'name',
        'email',
        'password',
        'role',
        'is_hod',
        'hod_title',
        'approval_status',
        'is_active',
        'rejection_reason',
        'rejected_by',
        'rejected_at',
        'notify_whatsapp_tickets',
        'department',
        'subdivision',
        'staff_name',
        'whatsapp_number',
        'permissions',
        'avatar',
    ];

    public const DEPARTMENT_SUBDIVISIONS = [
        'HR'          => ['HR', 'Legal', 'LnD', 'Transportasi', 'Tekong'],
        'GR'          => ['GRE', 'Service', 'TIrek', 'Spa', 'Bar'],
        'OE'          => ['OE'],
        'Kitchen'     => ['Kitchen'],
        'HK'          => ['HK', 'Pest Control'],
        'IT'          => ['IT'],
        'Procurement' => ['Procurement'],
        'Finance'     => ['Finance'],
        'Reservasi'   => ['Reservasi', 'Sales', 'Marketing'],
        'Engineer'    => ['Engineer'],
        'Fasilitas'   => ['Fasilitas', 'Security'],
    ];

    public static function getSubdivisionsForDepartment(?string $department): array
    {
        if (empty($department)) {
            return [];
        }
        $deptTrim = trim($department);
        foreach (self::DEPARTMENT_SUBDIVISIONS as $deptKey => $subs) {
            if (strcasecmp($deptKey, $deptTrim) === 0) {
                return $subs;
            }
        }
        return [];
    }

    protected $appends = [
        'avatar_url',
        'is_dummy_email',
    ];

    protected function casts(): array
    {
        return [
            'email_verified_at'       => 'datetime',
            'password'                => 'hashed',
            'permissions'             => 'array',
            'is_hod'                  => 'boolean',
            'is_active'               => 'boolean',
            'notify_whatsapp_tickets' => 'boolean',
            'rejected_at'             => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saved(function () {
            \Illuminate\Support\Facades\Cache::forget('active_staff_roster');
            \Illuminate\Support\Facades\Cache::forget('archived_staff_names');
            \Illuminate\Support\Facades\Cache::forget('lean_staff_directory_payload');
        });
        static::deleted(function () {
            \Illuminate\Support\Facades\Cache::forget('active_staff_roster');
            \Illuminate\Support\Facades\Cache::forget('archived_staff_names');
            \Illuminate\Support\Facades\Cache::forget('lean_staff_directory_payload');
        });
        static::restored(function () {
            \Illuminate\Support\Facades\Cache::forget('active_staff_roster');
            \Illuminate\Support\Facades\Cache::forget('archived_staff_names');
            \Illuminate\Support\Facades\Cache::forget('lean_staff_directory_payload');
        });
    }

    /**
     * Check if the account is currently using a placeholder or dummy email.
     */
    public function hasDummyEmail(): bool
    {
        if (empty($this->email)) {
            return true;
        }

        $email = strtolower(trim($this->email));
        $dummyDomains = ['telunas.com', 'example.com', 'test.com', 'dummy.com', 'localhost'];

        foreach ($dummyDomains as $domain) {
            if (str_ends_with($email, '@' . $domain)) {
                return true;
            }
        }

        return false;
    }

    public function getIsDummyEmailAttribute(): bool
    {
        return $this->hasDummyEmail();
    }


    public function isAdmin(): bool
    {
        return $this->role === 'admin';
    }

    public function isSupervisor(): bool
    {
        return (bool) $this->is_hod;
    }

    public function isHOD(): bool
    {
        return (bool) $this->is_hod;
    }

    public function isDepartmentUser(): bool
    {
        return $this->role !== 'admin';
    }


    public function isPendingApproval(): bool
    {
        return in_array($this->approval_status, ['pending_hod', 'pending_admin']);
    }

    public function isRejected(): bool
    {
        return $this->approval_status === 'rejected';
    }

    public function hasPermission(string $permission): bool
    {
        if ($this->isAdmin()) {
            return true;
        }

        $perms = $this->permissions ?? \App\Http\Controllers\UserController::getDefaultPermissions($this->role ?? 'department');
        return !empty($perms[$permission]);
    }

    public function canViewDepartment(string $department): bool
    {
        if ($this->isAdmin() || $this->hasPermission('can_view_all_departments')) {
            return true;
        }

        $myDept = strtolower(trim($this->department ?? ''));
        $targetDept = strtolower(trim($department));

        if ($myDept === $targetDept) {
            return true;
        }

        $perms = $this->permissions ?? \App\Http\Controllers\UserController::getDefaultPermissions($this->role ?? 'department');
        $allowed = $perms['allowed_departments'] ?? [];
        if (is_array($allowed)) {
            $allowedNorm = array_map('strtolower', array_map('trim', $allowed));
            return in_array($targetDept, $allowedNorm);
        }

        return false;
    }

    public function scopeWithPermission($query, string $permission)
    {
        return $query->where(function ($q) use ($permission) {
            $q->where('role', 'admin')
              ->orWhere('permissions->' . $permission, true);
        });
    }

    public function scopeSupervisorsOfDepartment($query, string $dept)
    {
        return $query->where('is_hod', true)
            ->where('is_active', true)
            ->where(function ($q) use ($dept) {
                $q->whereRaw('LOWER(department) = ?', [strtolower(trim($dept))])
                  ->orWhere('department', 'like', "%{$dept}%");
            });
    }

    public function scopeHodsOfDepartment($query, string $dept)
    {
        return $this->scopeSupervisorsOfDepartment($query, $dept);
    }

    public function scopeActiveApproved($query)
    {
        return $query->where('is_active', true)
            ->where('approval_status', 'approved');
    }

    public function auditLogs()
    {
        return $this->hasMany(UserAuditLog::class, 'target_user_id');
    }

    public function getAvatarUrlAttribute(): ?string
    {
        if (empty($this->avatar)) {
            return null;
        }
        if (str_starts_with($this->avatar, 'http://') || str_starts_with($this->avatar, 'https://') || str_starts_with($this->avatar, 'data:')) {
            return $this->avatar;
        }
        return asset('uploads/avatars/' . ltrim($this->avatar, '/'));
    }
}
