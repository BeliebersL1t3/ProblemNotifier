<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Department extends Model
{
    protected $table = 'departments';

    protected $fillable = [
        'name',
        'display_label',
        'short_code',
        'color_bg',
        'color_text',
        'subdivisions',
        'aliases',
        'sort_order',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'subdivisions' => 'array',
            'aliases'      => 'array',
            'sort_order'   => 'integer',
            'is_active'    => 'boolean',
        ];
    }
}
