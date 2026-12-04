<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class UserAuditLog extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'admin_id',
        'admin_name',
        'target_user_id',
        'target_user_name',
        'action',
        'changes',
        'ip_address',
        'user_agent',
    ];

    protected function casts(): array
    {
        return [
            'changes' => 'array',
        ];
    }

    public function admin()
    {
        return $this->belongsTo(User::class, 'admin_id')->withTrashed();
    }

    public function targetUser()
    {
        return $this->belongsTo(User::class, 'target_user_id')->withTrashed();
    }

    /**
     * Helper to log an audit event cleanly.
     */
    public static function record(
        ?User $admin,
        ?User $targetUser,
        string $action,
        array $changes = [],
        ?string $ipAddress = null,
        ?string $userAgent = null,
        ?string $customTargetName = null,
        bool $syncSheet = true
    ): self {
        $rawIp = $ipAddress ?? request()?->ip();
        $normalizedIp = ($rawIp === '::1') ? '127.0.0.1' : $rawIp;
        $targetName = $customTargetName ?? ($targetUser?->staff_name ?: ($targetUser?->name ?: 'N/A'));

        $log = self::create([
            'admin_id'         => $admin?->id,
            'admin_name'       => $admin?->staff_name ?: ($admin?->name ?: 'System'),
            'target_user_id'   => $targetUser?->id,
            'target_user_name' => $targetName,
            'action'           => $action,
            'changes'          => $changes,
            'ip_address'       => $normalizedIp,
            'user_agent'       => $userAgent ?? request()?->userAgent(),
        ]);

        if ($syncSheet) {
            app()->terminating(static function () use ($log) {
                try {
                    app(\App\Services\AuditSheetService::class)->appendLog($log);
                } catch (\Throwable $e) {
                    \Illuminate\Support\Facades\Log::warning(
                        "UserAuditLog: failed syncing audit log #{$log->id} to Google Sheet: " . $e->getMessage()
                    );
                }
            });
        }

        return $log;
    }
}
