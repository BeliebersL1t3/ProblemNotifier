<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            if (!Schema::hasColumn('lean_issues', 'total_pending_minutes')) {
                $table->unsignedInteger('total_pending_minutes')->default(0);
            }
            if (!Schema::hasColumn('lean_issues', 'pending_history')) {
                $table->json('pending_history')->nullable();
            }
            if (!Schema::hasColumn('lean_issues', 'pending_reminded_at')) {
                $table->timestamp('pending_reminded_at')->nullable();
            }
            if (!Schema::hasColumn('lean_issues', 'reopen_count')) {
                $table->unsignedInteger('reopen_count')->default(0);
            }
            if (!Schema::hasColumn('lean_issues', 'reopen_history')) {
                $table->json('reopen_history')->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            foreach (['reopen_history', 'reopen_count', 'pending_reminded_at', 'pending_history', 'total_pending_minutes'] as $col) {
                if (Schema::hasColumn('lean_issues', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
