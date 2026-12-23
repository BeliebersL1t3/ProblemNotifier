<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('departments', function (Blueprint $table) {
            $table->id();
            $table->string('name', 80)->unique();
            $table->string('display_label', 120);
            $table->string('short_code', 10);
            $table->string('color_bg', 20)->default('#607D8B');
            $table->string('color_text', 20)->default('#FFFFFF');
            $table->json('subdivisions')->nullable();
            $table->json('aliases')->nullable();
            $table->unsignedInteger('sort_order')->default(100);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        $now = now();
        $defaults = [
            [
                'name'          => 'HR',
                'display_label' => 'HR, Legal, L&D',
                'short_code'    => 'HR',
                'color_bg'      => '#737FCC',
                'color_text'    => '#FFFFFF',
                'subdivisions'  => ['HR', 'Legal', 'LnD', 'Transportasi', 'Tekong'],
                'aliases'       => ['human resources', 'hr, legal, l&d', 'hr, legal, lnd', 'learning & development'],
                'sort_order'    => 10,
            ],
            [
                'name'          => 'GR',
                'display_label' => 'GR',
                'short_code'    => 'GR',
                'color_bg'      => '#FDB256',
                'color_text'    => '#14130B',
                'subdivisions'  => ['GRE', 'Service', 'TIrek', 'Spa', 'Bar'],
                'aliases'       => ['guest relations'],
                'sort_order'    => 20,
            ],
            [
                'name'          => 'OE',
                'display_label' => 'OE',
                'short_code'    => 'OE',
                'color_bg'      => '#F09BFF',
                'color_text'    => '#14130B',
                'subdivisions'  => ['OE'],
                'aliases'       => ['operational excellence'],
                'sort_order'    => 30,
            ],
            [
                'name'          => 'Kitchen',
                'display_label' => 'Kitchen',
                'short_code'    => 'KIT',
                'color_bg'      => '#EE6E78',
                'color_text'    => '#FFFFFF',
                'subdivisions'  => ['Kitchen'],
                'aliases'       => ['f&b', 'fnb', 'food & beverage'],
                'sort_order'    => 40,
            ],
            [
                'name'          => 'HK',
                'display_label' => 'HK',
                'short_code'    => 'HK',
                'color_bg'      => '#8CEDAE',
                'color_text'    => '#14130B',
                'subdivisions'  => ['HK', 'Pest Control'],
                'aliases'       => ['housekeeping', 'pestcontrol'],
                'sort_order'    => 50,
            ],
            [
                'name'          => 'IT',
                'display_label' => 'IT',
                'short_code'    => 'IT',
                'color_bg'      => '#87DEF4',
                'color_text'    => '#14130B',
                'subdivisions'  => ['IT'],
                'aliases'       => ['it & technology', 'edp'],
                'sort_order'    => 60,
            ],
            [
                'name'          => 'Procurement',
                'display_label' => 'Procurement',
                'short_code'    => 'PRO',
                'color_bg'      => '#19A6ED',
                'color_text'    => '#FFFFFF',
                'subdivisions'  => ['Procurement'],
                'aliases'       => ['purchasing', 'logistic', 'logistik'],
                'sort_order'    => 70,
            ],
            [
                'name'          => 'Finance',
                'display_label' => 'Finance',
                'short_code'    => 'FIN',
                'color_bg'      => '#76E553',
                'color_text'    => '#14130B',
                'subdivisions'  => ['Finance'],
                'aliases'       => ['accounting'],
                'sort_order'    => 80,
            ],
            [
                'name'          => 'Reservasi',
                'display_label' => 'Sales, Marketing & Reservasi',
                'short_code'    => 'RES',
                'color_bg'      => '#0058FF',
                'color_text'    => '#FFFFFF',
                'subdivisions'  => ['Reservasi', 'Sales', 'Marketing'],
                'aliases'       => ['reservation', 'sales, marketing & reservasi', 'sales, marketing, reservasi', 'sales/marketing', 'sales marketing'],
                'sort_order'    => 90,
            ],
            [
                'name'          => 'Engineer',
                'display_label' => 'Engineer',
                'short_code'    => 'ENG',
                'color_bg'      => '#61A6F1',
                'color_text'    => '#14130B',
                'subdivisions'  => ['Engineer'],
                'aliases'       => ['engineering', 'maintenance'],
                'sort_order'    => 100,
            ],
            [
                'name'          => 'Fasilitas',
                'display_label' => 'Fasilitas',
                'short_code'    => 'FAS',
                'color_bg'      => '#F2CD5A',
                'color_text'    => '#14130B',
                'subdivisions'  => ['Fasilitas', 'Security'],
                'aliases'       => ['facility', 'facilities'],
                'sort_order'    => 110,
            ],
        ];

        foreach ($defaults as $dept) {
            DB::table('departments')->insert([
                'name'          => $dept['name'],
                'display_label' => $dept['display_label'],
                'short_code'    => $dept['short_code'],
                'color_bg'      => $dept['color_bg'],
                'color_text'    => $dept['color_text'],
                'subdivisions'  => json_encode($dept['subdivisions']),
                'aliases'       => json_encode($dept['aliases']),
                'sort_order'    => $dept['sort_order'],
                'is_active'     => true,
                'created_at'    => $now,
                'updated_at'    => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('departments');
    }
};
