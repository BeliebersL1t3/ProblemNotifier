<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            $table->string('reporter_name', 255)->change();
            $table->text('claimed_by_name')->nullable()->change();
            $table->text('resolved_by_name')->nullable()->change();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('lean_issues', function (Blueprint $table) {
            $table->string('reporter_name', 100)->change();
            $table->string('claimed_by_name', 100)->nullable()->change();
            $table->string('resolved_by_name', 100)->nullable()->change();
        });
    }
};
