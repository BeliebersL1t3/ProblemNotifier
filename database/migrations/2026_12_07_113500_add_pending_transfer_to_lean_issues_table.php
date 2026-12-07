<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            $table->json('pending_transfer')->nullable()->after('transfer_history');
        });
    }

    public function down(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            $table->dropColumn('pending_transfer');
        });
    }
};
