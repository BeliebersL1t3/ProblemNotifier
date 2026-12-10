<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            if (!Schema::hasColumn('lean_issues', 'reporter_user_id')) {
                $table->unsignedBigInteger('reporter_user_id')->nullable()->after('target_departments');
                $table->index('reporter_user_id', 'lean_issues_reporter_user_id_idx');
                $table->foreign('reporter_user_id', 'lean_issues_reporter_user_id_foreign')
                    ->references('id')
                    ->on('users')
                    ->nullOnDelete();
            }

            if (!Schema::hasColumn('lean_issues', 'edit_count')) {
                $table->unsignedTinyInteger('edit_count')->default(0)->after('reopen_history');
            }

            if (!Schema::hasColumn('lean_issues', 'edit_history')) {
                $table->json('edit_history')->nullable()->after('edit_count');
            }
        });
    }

    public function down(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            if (Schema::hasColumn('lean_issues', 'reporter_user_id')) {
                $table->dropForeign('lean_issues_reporter_user_id_foreign');
                $table->dropIndex('lean_issues_reporter_user_id_idx');
                $table->dropColumn('reporter_user_id');
            }

            if (Schema::hasColumn('lean_issues', 'edit_history')) {
                $table->dropColumn('edit_history');
            }

            if (Schema::hasColumn('lean_issues', 'edit_count')) {
                $table->dropColumn('edit_count');
            }
        });
    }
};
