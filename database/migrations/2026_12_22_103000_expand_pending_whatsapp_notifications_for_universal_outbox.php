<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pending_whatsapp_notifications', function (Blueprint $table) {
            if (!Schema::hasColumn('pending_whatsapp_notifications', 'channel')) {
                $table->string('channel', 16)->default('direct')->after('event_type')->index();
            }
            if (!Schema::hasColumn('pending_whatsapp_notifications', 'payload_json')) {
                $table->json('payload_json')->nullable()->after('message');
            }
        });

        Schema::table('pending_whatsapp_notifications', function (Blueprint $table) {
            $table->dropForeign(['lean_issue_id']);
        });

        Schema::table('pending_whatsapp_notifications', function (Blueprint $table) {
            $table->unsignedBigInteger('lean_issue_id')->nullable()->change();
            $table->string('phone', 32)->nullable()->change();
            $table->foreign('lean_issue_id')
                ->references('id')
                ->on('lean_issues')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('pending_whatsapp_notifications', function (Blueprint $table) {
            $table->dropForeign(['lean_issue_id']);
        });

        Schema::table('pending_whatsapp_notifications', function (Blueprint $table) {
            $table->unsignedBigInteger('lean_issue_id')->nullable(false)->change();
            $table->string('phone', 32)->nullable(false)->change();
            $table->foreign('lean_issue_id')
                ->references('id')
                ->on('lean_issues')
                ->cascadeOnDelete();

            if (Schema::hasColumn('pending_whatsapp_notifications', 'payload_json')) {
                $table->dropColumn('payload_json');
            }
            if (Schema::hasColumn('pending_whatsapp_notifications', 'channel')) {
                $table->dropIndex(['channel']);
                $table->dropColumn('channel');
            }
        });
    }
};
