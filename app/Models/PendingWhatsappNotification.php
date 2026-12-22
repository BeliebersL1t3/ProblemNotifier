<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PendingWhatsappNotification extends Model
{
    protected $fillable = [
        'lean_issue_id',
        'progress_log_id',
        'event_type',
        'channel',
        'phone',
        'message',
        'payload_json',
        'event_occurred_at',
        'status',
        'attempts',
        'last_error',
        'sent_at',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'event_occurred_at' => 'datetime',
            'sent_at'           => 'datetime',
            'expires_at'        => 'datetime',
            'attempts'          => 'integer',
            'payload_json'      => 'array',
        ];
    }

    public function issue(): BelongsTo
    {
        return $this->belongsTo(LeanIssue::class, 'lean_issue_id');
    }
}
