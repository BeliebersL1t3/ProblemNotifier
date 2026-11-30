<?php

use App\Models\User;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Standardize department = 'Admin' for all existing Administrator accounts
     * whose department was previously empty, null, or 'Umum'.
     */
    public function up(): void
    {
        User::withTrashed()
            ->where('role', 'admin')
            ->where(function ($q) {
                $q->whereNull('department')
                    ->orWhere('department', '')
                    ->orWhere('department', 'Umum');
            })
            ->update([
                'department'  => 'Admin',
                'subdivision' => null,
            ]);
    }

    /**
     * Reverse is a no-op to avoid wiping legitimately assigned admin departments.
     */
    public function down(): void
    {
        // Intentionally left non-destructive
    }
};
