<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pending_whatsapp_notifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('lean_issue_id')->constrained('lean_issues')->cascadeOnDelete();
            $table->string('progress_log_id', 64)->nullable()->index();
            $table->string('event_type', 32)->index();
            $table->string('phone', 32);
            $table->text('message');
            $table->timestamp('event_occurred_at')->index();
            $table->string('status', 20)->default('pending')->index();
            $table->unsignedInteger('attempts')->default(0);
            $table->text('last_error')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('expires_at')->nullable()->index();
            $table->timestamps();

            $table->index(['status', 'event_occurred_at', 'id'], 'pending_wa_fifo_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pending_whatsapp_notifications');
    }
};
