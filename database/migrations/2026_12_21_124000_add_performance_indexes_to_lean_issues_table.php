<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            $table->index(['deleted_at', 'created_at'], 'lean_issues_deleted_created_idx');
            $table->index(['deleted_at', 'updated_at'], 'lean_issues_deleted_updated_idx');
        });
    }

    public function down(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            $table->dropIndex('lean_issues_deleted_created_idx');
            $table->dropIndex('lean_issues_deleted_updated_idx');
        });
    }
};
