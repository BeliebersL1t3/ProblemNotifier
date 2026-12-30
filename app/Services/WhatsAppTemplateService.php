<?php

namespace App\Services;

use App\Models\WhatsAppMessageTemplate;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class WhatsAppTemplateService
{
    public const CACHE_KEY = 'wa_message_templates_v1';
    public const CACHE_TTL_SECONDS = 300;

    /**
     * Ordered list of template categories for Admin UI grouping.
     *
     * @return array<int, array<string, string>>
     */
    public static function categories(): array
    {
        return [
            [
                'id'       => 'reporter_dm',
                'label_id' => 'DM ke Pelapor',
                'label_en' => 'Reporter DMs',
            ],
            [
                'id'       => 'group_broadcast',
                'label_id' => 'Broadcast Grup WA',
                'label_en' => 'Group Broadcasts',
            ],
            [
                'id'       => 'escalation_moderation',
                'label_id' => 'Eskalasi, Pengingat & Hapus',
                'label_en' => 'Escalations & Deletion',
            ],
            [
                'id'       => 'account_system',
                'label_id' => 'Akun, Keamanan & Sistem',
                'label_en' => 'Account, Security & System',
            ],
        ];
    }

    /**
     * Central registry of all 42 active WhatsApp message templates.
     *
     * @return array<string, array<string, mixed>>
     */
    public static function registry(): array
    {
        $sampleBase = rtrim((string) (config('telunas.public_url') ?: config('app.url', 'http://localhost')), '/');
        $sampleLink = "{$sampleBase}/lapangan?focus=ENG-261223-401";
        $sampleMap = "{$sampleBase}/lapangan/peta?focus_map=401";
        $sampleAudit = "{$sampleBase}/users";
        $sampleLogin = "{$sampleBase}/login";
        $sampleProfile = "{$sampleBase}/profile";

        return [
            // ══════════════════════════════════════════════════════════════════
            // 1. DM KE PELAPOR (11 template)
            // ══════════════════════════════════════════════════════════════════
            'reporter_created' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Laporan Diterima',
                'name_en'        => 'Report Received',
                'description_id' => 'Dikirim ke nomor WA pelapor saat laporan isu baru berhasil tercatat.',
                'description_en' => 'Sent to reporter WhatsApp when a new issue report is submitted.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'target_department', 'label' => 'Dept Penangan', 'sample' => 'Engineer'],
                    ['key' => 'assigned_workers', 'label' => 'Petugas Awal', 'sample' => 'Wawan, Anto', 'optional' => true],
                    ['key' => 'status_text', 'label' => 'Status Awal', 'sample' => '🕒 *Open (Menunggu Penanganan)*'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "📋 *Laporan Diterima - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Laporan perbaikan Anda telah resmi dikirim dan masuk ke sistem:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "🏢 *Departemen Penangan:* {{target_department}}\n"
                    . "{{#assigned_workers}}🔧 *Ditugaskan Kepada:* {{assigned_workers}}\n{{/assigned_workers}}"
                    . "📊 *Status Awal:* {{status_text}}\n\n"
                    . "Kami akan terus mengabari perkembangan status laporan Anda (*dikerjakan, progress, pending, pengalihan,* hingga *selesai*) melalui WhatsApp ini. Terima kasih!\n\n"
                    . "🔗 *Pantau Laporan:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_claimed' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Mulai Dikerjakan',
                'name_en'        => 'Work Started',
                'description_id' => 'Dikirim ke pelapor saat tiket berstatus Open mulai diambil/dikerjakan tim.',
                'description_en' => 'Sent to reporter when an open ticket is claimed and started.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'workers', 'label' => 'Pekerja', 'sample' => 'Wawan, Anto'],
                    ['key' => 'note', 'label' => 'Catatan', 'sample' => 'Teknisi menuju lokasi', 'optional' => true],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "⚡ *Laporan Mulai Dikerjakan - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Isu Anda kini berstatus *In Progress*:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "🏢 *Departemen:* {{department}}\n"
                    . "👷 *Dikerjakan Oleh:* {{workers}}"
                    . "{{#note}}\n📝 *Catatan:* {{note}}{{/note}}\n\n"
                    . "Kami akan terus mengabari perkembangan penanganannya melalui WhatsApp ini.\n\n"
                    . "🔗 *Pantau Progres:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_resumed' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Dilanjutkan dari Pending',
                'name_en'        => 'Resumed from Pending',
                'description_id' => 'Dikirim ke pelapor saat tiket Pending dilanjutkan kembali ke tahap Progress.',
                'description_en' => 'Sent to reporter when a pending ticket resumes to In Progress.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'workers', 'label' => 'Pekerja', 'sample' => 'Wawan, Anto'],
                    ['key' => 'note', 'label' => 'Alasan Lanjut', 'sample' => 'Sparepart sudah tiba di pulau', 'optional' => true],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "🔄 *Laporan Dilanjutkan ke Tahap Progress - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Laporan Anda kini kembali dalam tahap *Progress*:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "🏢 *Departemen:* {{department}}\n"
                    . "👷 *Dikerjakan Oleh:* {{workers}}"
                    . "{{#note}}\n📝 *Catatan:* {{note}}{{/note}}\n\n"
                    . "Kami akan terus mengabari perkembangan penanganannya melalui WhatsApp ini.\n\n"
                    . "🔗 *Pantau Progres:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_progress' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Update Progress',
                'name_en'        => 'Progress Update',
                'description_id' => 'Dikirim ke pelapor saat petugas menambahkan catatan progress atau perubahan tim.',
                'description_en' => 'Sent to reporter when staff posts a progress comment or team change.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'workers', 'label' => 'Tim Aktif', 'sample' => 'Wawan, Anto'],
                    ['key' => 'comment', 'label' => 'Catatan Progress', 'sample' => 'Pembersihan evaporator selesai, lanjut cek freon', 'optional' => true],
                    ['key' => 'team_changes', 'label' => 'Perubahan Tim', 'sample' => '+Ditambah: Anto', 'optional' => true],
                    ['key' => 'actor_name', 'label' => 'Diperbarui Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "🔧 *Update Progress Laporan - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Berikut informasi terbaru dari tim yang menangani laporan Anda:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "👷 *Tim Aktif ({{department}}):* {{workers}}"
                    . "{{#comment}}\n💬 *Update Progress:* {{comment}}{{/comment}}"
                    . "{{#team_changes}}\n🔄 *Perubahan Tim:* {{team_changes}}{{/team_changes}}\n"
                    . "👤 *Diperbarui Oleh:* {{actor_name}}\n\n"
                    . "🔗 *Lihat Progres:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_pending' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Ditandai Pending',
                'name_en'        => 'Marked Pending',
                'description_id' => 'Dikirim ke pelapor saat pengerjaan ditunda sementara (Pending).',
                'description_en' => 'Sent to reporter when work is paused and marked Pending.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan Pending', 'sample' => 'Menunggu pengiriman kapasitor dari Batam'],
                    ['key' => 'actor_name', 'label' => 'Dicatat Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "⏳ *Laporan Ditunda Sementara (Pending) - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Penanganan laporan Anda saat ini berstatus *Pending*:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "🏢 *Departemen:* {{department}}\n"
                    . "📝 *Alasan Pending:* {{reason}}\n"
                    . "👤 *Dicatat Oleh:* {{actor_name}}\n\n"
                    . "Tim akan kembali melanjutkan pengerjaan begitu kendala di atas teratasi.\n\n"
                    . "🔗 *Lihat Status:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_pending_updated' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Update Alasan Pending',
                'name_en'        => 'Pending Reason Updated',
                'description_id' => 'Dikirim ke pelapor saat alasan Pending yang aktif diperbarui.',
                'description_en' => 'Sent to reporter when the active pending reason is updated.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan Terbaru', 'sample' => 'Kapal logistik tertunda cuaca sampai besok pagi'],
                    ['key' => 'actor_name', 'label' => 'Dicatat Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "⏳ *Update Alasan Pending - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Penanganan laporan Anda saat ini berstatus *Pending*:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "🏢 *Departemen:* {{department}}\n"
                    . "📝 *Alasan Pending:* {{reason}}\n"
                    . "👤 *Dicatat Oleh:* {{actor_name}}\n\n"
                    . "Tim akan kembali melanjutkan pengerjaan begitu kendala di atas teratasi.\n\n"
                    . "🔗 *Lihat Status:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_resolved' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Laporan Selesai',
                'name_en'        => 'Report Resolved',
                'description_id' => 'Dikirim ke pelapor saat perbaikan dinyatakan selesai (Resolved).',
                'description_en' => 'Sent to reporter when the issue is marked resolved.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'solver_name', 'label' => 'Penyelesai', 'sample' => 'Wawan, Anto'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'note', 'label' => 'Catatan Selesai', 'sample' => 'Kapasitor diganti, suhu kembali normal 18°C', 'optional' => true],
                    ['key' => 'link', 'label' => 'Link Bukti', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "✅ *Laporan Selesai Ditangani - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Laporan perbaikan Anda telah *SELESAI* dikerjakan:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "🔧 *Diselesaikan Oleh:* {{solver_name}} ({{department}})"
                    . "{{#note}}\n📝 *Catatan:* {{note}}{{/note}}\n\n"
                    . "Terima kasih atas bantuan Anda dalam menjaga kenyamanan Telunas Resorts!\n\n"
                    . "🔗 *Lihat Bukti Selesai:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_transfer_requested' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Pengajuan Pengalihan (Menunggu ACC)',
                'name_en'        => 'Transfer Requested',
                'description_id' => 'Dikirim ke pelapor saat departemen mengajukan alih tiket ke departemen lain.',
                'description_en' => 'Sent to reporter when a transfer request is awaiting target dept approval.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'from_department', 'label' => 'Dept Asal', 'sample' => 'Housekeeping'],
                    ['key' => 'to_department', 'label' => 'Dept Tujuan', 'sample' => 'Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan Alih', 'sample' => 'Perlu pengecekan kelistrikan unit outdoor'],
                    ['key' => 'actor_name', 'label' => 'Diajukan Oleh', 'sample' => 'Sari Housekeeping'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "⏳ *Pengajuan Pengalihan Departemen (Menunggu ACC) - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Tim *{{from_department}}* mengajukan pengalihan penanganan laporan Anda ke departemen *{{to_department}}* (sedang menunggu konfirmasi ACC):\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "➡️ *Rencana Alih:* {{from_department}} ➔ *{{to_department}}*\n"
                    . "📝 *Alasan Pengalihan:* {{reason}}\n"
                    . "👤 *Diajukan Oleh:* {{actor_name}}\n\n"
                    . "Kami akan mengabari kembali setelah departemen *{{to_department}}* menerima (ACC) atau menolak pengalihan ini.\n\n"
                    . "🔗 *Lihat Laporan:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_transferred' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Pengalihan Diterima (ACC)',
                'name_en'        => 'Transfer Accepted',
                'description_id' => 'Dikirim ke pelapor saat departemen tujuan resmi menerima (ACC) pengalihan tiket.',
                'description_en' => 'Sent to reporter when the target department accepts a ticket transfer.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket Baru', 'sample' => 'ENG-261223-401'],
                    ['key' => 'from_department', 'label' => 'Dept Asal', 'sample' => 'Housekeeping'],
                    ['key' => 'to_department', 'label' => 'Dept Tujuan', 'sample' => 'Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan Alih', 'sample' => 'Perlu pengecekan kelistrikan unit outdoor'],
                    ['key' => 'actor_name', 'label' => 'Diajukan Oleh', 'sample' => 'Sari Housekeeping'],
                    ['key' => 'decided_by', 'label' => 'Di-ACC Oleh', 'sample' => 'Wawan Engineer', 'optional' => true],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "🔀 *Pengalihan Departemen Penangan (Resmi Diterima) - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Pengalihan laporan Anda telah resmi *di-ACC* oleh departemen *{{to_department}}*:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket Baru:* #{{issue_code}}\n"
                    . "➡️ *Dialihkan:* {{from_department}} ➔ *{{to_department}}*\n"
                    . "📝 *Alasan Pengalihan:* {{reason}}\n"
                    . "👤 *Diajukan Oleh:* {{actor_name}}"
                    . "{{#decided_by}}\n✅ *Di-ACC Oleh:* {{decided_by}} ({{to_department}}){{/decided_by}}\n\n"
                    . "Status tiket kembali *Open* untuk ditangani oleh departemen *{{to_department}}*.\n\n"
                    . "🔗 *Lihat Laporan:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_transfer_rejected' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Pengalihan Ditolak',
                'name_en'        => 'Transfer Rejected',
                'description_id' => 'Dikirim ke pelapor saat departemen tujuan menolak pengalihan tiket.',
                'description_en' => 'Sent to reporter when the target department rejects a transfer request.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'from_department', 'label' => 'Dept Asal', 'sample' => 'Housekeeping'],
                    ['key' => 'to_department', 'label' => 'Dept Tujuan', 'sample' => 'Engineer'],
                    ['key' => 'decided_by', 'label' => 'Ditolak Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'rejection_reason', 'label' => 'Alasan Penolakan', 'sample' => 'Filter hanya perlu dibersihkan rutin'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "❌ *Pengalihan Isu Ditolak Departemen ({{to_department}}) - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Isu #{{issue_code}} yang ditransfer ke departemen *{{to_department}}* ditolak oleh *{{decided_by}}* ({{to_department}}).\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "💬 *Alasan Penolakan:* {{rejection_reason}}\n\n"
                    . "Penanganan tiket tetap aktif dan dilanjutkan oleh departemen *{{from_department}}*.\n\n"
                    . "🔗 *Lihat Laporan:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],
            'reporter_deleted' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Laporan Dihapus Admin',
                'name_en'        => 'Report Deleted by Admin',
                'description_id' => 'Dikirim ke pelapor saat Admin menghapus tiket lintas departemen.',
                'description_en' => 'Sent to reporter when an Admin deletes a cross-department ticket.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'target_department', 'label' => 'Dept Diisukan', 'sample' => 'Engineer'],
                    ['key' => 'status_before', 'label' => 'Status Terakhir', 'sample' => 'OPEN'],
                    ['key' => 'deleted_by', 'label' => 'Dihapus Oleh', 'sample' => 'Phillip'],
                    ['key' => 'deletion_reason', 'label' => 'Alasan Hapus', 'sample' => 'Laporan duplikat dengan tiket #ENG-261223-400'],
                ],
                'default_body'   => "🗑️ *Laporan Dihapus oleh Admin - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Laporan Anda telah dihapus (soft delete) oleh Administrator:\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "🏢 *Departemen Diisukan:* {{target_department}}\n"
                    . "📊 *Status Terakhir:* {{status_before}}\n"
                    . "👤 *Dihapus Oleh:* {{deleted_by}} (Admin)\n"
                    . "📝 *Alasan:* \"{{deletion_reason}}\"",
            ],
            'reporter_reopened' => [
                'category'       => 'reporter_dm',
                'name_id'        => 'Laporan Dibuka Kembali',
                'name_en'        => 'Report Reopened',
                'description_id' => 'Dikirim ke pelapor saat tiket selesai dibuka kembali (Reopen).',
                'description_en' => 'Sent to reporter when a resolved ticket is reopened.',
                'recipient_id'   => 'Pelapor (DM)',
                'recipient_en'   => 'Reporter (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'target_department', 'label' => 'Dept Penangan', 'sample' => 'Engineer'],
                    ['key' => 'reopen_count', 'label' => 'Pengulangan ke-', 'sample' => '1'],
                    ['key' => 'actor_name', 'label' => 'Dibuka Oleh', 'sample' => 'Phillip'],
                    ['key' => 'actor_dept', 'label' => 'Dept Pembuka', 'sample' => 'Admin'],
                    ['key' => 'reason', 'label' => 'Alasan Reopen', 'sample' => 'Masalah kambuh kembali setelah 2 jam'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "🔁 *Laporan Dibuka Kembali ({{reopen_count}}x) - Telunas Tracker*\n\n"
                    . "Halo *{{reporter_name}}*,\n"
                    . "Tiket laporan Anda yang sebelumnya selesai telah *dibuka kembali* (status kembali *Open*):\n\n"
                    . "📌 *Masalah:* {{title}}\n"
                    . "📍 *Lokasi:* {{location}}\n"
                    . "🏷️ *Kode Tiket:* #{{issue_code}}\n"
                    . "🏢 *Departemen Penangan:* {{target_department}}\n"
                    . "👤 *Dibuka Oleh:* {{actor_name}} ({{actor_dept}})\n"
                    . "📝 *Alasan:* \"{{reason}}\"\n\n"
                    . "Tim {{target_department}} akan segera menindaklanjuti kembali laporan Anda.\n\n"
                    . "🔗 *Pantau Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Lihat di Peta:* {{map_link}}{{/map_link}}",
            ],

            // ══════════════════════════════════════════════════════════════════
            // 2. BROADCAST GRUP WA (15 template)
            // ══════════════════════════════════════════════════════════════════
            'group_created' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Laporan Baru',
                'name_en'        => 'New Issue Report',
                'description_id' => 'Dikirim ke Grup Utama, Lokasi, dan Departemen saat laporan baru dibuat di Dashboard.',
                'description_en' => 'Broadcast to General, Location, and Department groups on new dashboard report.',
                'recipient_id'   => 'Grup Utama, Lokasi & Dept',
                'recipient_en'   => 'General, Location & Dept',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'target_department', 'label' => 'Dept Penangan', 'sample' => 'Engineer'],
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'reporter_dept', 'label' => 'Dept Pelapor', 'sample' => 'Front Office', 'optional' => true],
                    ['key' => 'recorder_name', 'label' => 'Dicatat Oleh', 'sample' => 'Phillip', 'optional' => true],
                    ['key' => 'status_text', 'label' => 'Status Awal', 'sample' => '🕒 *Open (Menunggu Penanganan)*'],
                    ['key' => 'description', 'label' => 'Deskripsi', 'sample' => 'AC hanya mengeluarkan angin biasa sejak pukul 10.00.'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "📢 *LAPORAN MASALAH BARU (DASHBOARD)* 📢\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen Penangan:* {{target_department}}\n"
                    . "• *Pelapor:* {{reporter_name}}{{#reporter_dept}} ({{reporter_dept}}){{/reporter_dept}}\n"
                    . "{{#recorder_name}}• *Dicatat Oleh:* {{recorder_name}}\n{{/recorder_name}}"
                    . "• *Status Awal:* {{status_text}}\n"
                    . "• *Deskripsi:* {{description}}\n\n"
                    . "🔗 *Detail Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_edited' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Laporan Diedit Pelapor',
                'name_en'        => 'Report Edited by Reporter',
                'description_id' => 'Dikirim ke Grup Utama, Lokasi, dan Departemen terkait saat pelapor mengedit tiket Open.',
                'description_en' => 'Sent to General, Location, and related Dept groups when reporter edits an Open ticket.',
                'recipient_id'   => 'Grup Utama, Lokasi & Dept',
                'recipient_en'   => 'General, Location & Dept',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'edit_number', 'label' => 'Edit ke-', 'sample' => '1'],
                    ['key' => 'max_edits', 'label' => 'Batas Edit', 'sample' => '3'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'target_department', 'label' => 'Dept Penangan', 'sample' => 'Engineer'],
                    ['key' => 'actor_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'actor_dept', 'label' => 'Dept Pelapor', 'sample' => 'Front Office'],
                    ['key' => 'changes_list', 'label' => 'Daftar Perubahan', 'sample' => "  - *Lokasi:* Villa 01 ➔ *Villa Terapung 01*"],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "✏️ *LAPORAN DIEDIT PELAPOR (EDIT {{edit_number}}/{{max_edits}})* ✏️\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Departemen Penangan:* {{target_department}}\n"
                    . "• *Pelapor:* {{actor_name}} ({{actor_dept}})\n"
                    . "• *Perubahan:*\n{{changes_list}}\n\n"
                    . "🔗 *Lihat Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_claimed' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Tiket Mulai Dikerjakan',
                'name_en'        => 'Ticket Started',
                'description_id' => 'Dikirim ke grup departemen penangan saat tiket mulai dikerjakan.',
                'description_en' => 'Sent to assigned department group(s) when ticket work starts.',
                'recipient_id'   => 'Grup Departemen',
                'recipient_en'   => 'Department Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'workers', 'label' => 'Pekerja', 'sample' => 'Wawan, Anto'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'note', 'label' => 'Catatan', 'sample' => 'Teknisi membawa alat ukur freon', 'optional' => true],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "⚡ *TIKET MULAI DIKERJAKAN* ⚡\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Dikerjakan Oleh:* {{workers}} ({{department}})\n"
                    . "• *Status:* 🟡 In Progress"
                    . "{{#note}}\n• *Catatan:* {{note}}{{/note}}\n\n"
                    . "🔗 *Pantau Progres:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_resumed' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Tiket Dilanjutkan dari Pending',
                'name_en'        => 'Ticket Resumed from Pending',
                'description_id' => 'Dikirim ke grup departemen penangan saat tiket Pending kembali ke Progress.',
                'description_en' => 'Sent to assigned department group(s) when a pending ticket resumes.',
                'recipient_id'   => 'Grup Departemen',
                'recipient_en'   => 'Department Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'workers', 'label' => 'Pekerja', 'sample' => 'Wawan, Anto'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'note', 'label' => 'Alasan Lanjut', 'sample' => 'Sparepart sudah tiba di pulau', 'optional' => true],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "🔄 *TIKET DILANJUTKAN KE PROGRESS* 🔄\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Dikerjakan Oleh:* {{workers}} ({{department}})\n"
                    . "• *Status:* 🟡 Progress"
                    . "{{#note}}\n• *Catatan:* {{note}}{{/note}}\n\n"
                    . "🔗 *Pantau Progres:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_progress' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Update Progress Pekerjaan',
                'name_en'        => 'Progress Update',
                'description_id' => 'Dikirim ke grup departemen penangan saat ada update komentar/perubahan pekerja.',
                'description_en' => 'Sent to assigned department group(s) on progress comment or team update.',
                'recipient_id'   => 'Grup Departemen',
                'recipient_en'   => 'Department Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'workers', 'label' => 'Tim Aktif', 'sample' => 'Wawan, Anto'],
                    ['key' => 'comment', 'label' => 'Catatan Progress', 'sample' => 'Pembersihan evaporator selesai', 'optional' => true],
                    ['key' => 'team_changes', 'label' => 'Perubahan Tim', 'sample' => '+Ditambah: Anto', 'optional' => true],
                    ['key' => 'actor_name', 'label' => 'Diperbarui Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "🔧 *UPDATE PROGRESS PEKERJAAN* 🔧\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Tim Aktif ({{department}}):* {{workers}}"
                    . "{{#comment}}\n• *Catatan Progress:* {{comment}}{{/comment}}"
                    . "{{#team_changes}}\n• *Perubahan Tim:* {{team_changes}}{{/team_changes}}\n"
                    . "• *Diperbarui Oleh:* {{actor_name}}\n\n"
                    . "🔗 *Detail Progres:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_pending' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Tiket Ditandai Pending',
                'name_en'        => 'Ticket Marked Pending',
                'description_id' => 'Dikirim ke grup departemen penangan saat tiket ditandai Pending.',
                'description_en' => 'Sent to assigned department group(s) when a ticket is marked Pending.',
                'recipient_id'   => 'Grup Departemen',
                'recipient_en'   => 'Department Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan Pending', 'sample' => 'Menunggu pengiriman kapasitor dari Batam'],
                    ['key' => 'actor_name', 'label' => 'Dicatat Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "⏸️ *TIKET DITANDAI PENDING / TERTUNDA* ⏸️\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen:* {{department}}\n"
                    . "• *Alasan Pending:* {{reason}}\n"
                    . "• *Dicatat Oleh:* {{actor_name}}\n\n"
                    . "🔗 *Detail Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_pending_updated' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Update Alasan Pending',
                'name_en'        => 'Pending Reason Updated',
                'description_id' => 'Dikirim ke grup departemen penangan saat alasan Pending diperbarui.',
                'description_en' => 'Sent to assigned department group(s) when pending reason is updated.',
                'recipient_id'   => 'Grup Departemen',
                'recipient_en'   => 'Department Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan Terbaru', 'sample' => 'Kapal logistik tertunda cuaca'],
                    ['key' => 'actor_name', 'label' => 'Dicatat Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "⏸️ *UPDATE ALASAN PENDING TIKET* ⏸️\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen:* {{department}}\n"
                    . "• *Alasan Pending:* {{reason}}\n"
                    . "• *Dicatat Oleh:* {{actor_name}}\n\n"
                    . "🔗 *Detail Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_resolved' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Tiket Selesai Ditangani',
                'name_en'        => 'Ticket Resolved',
                'description_id' => 'Dikirim ke Grup Utama, Lokasi, dan Departemen beserta foto bukti selesai.',
                'description_en' => 'Broadcast to General, Location, and Dept groups with proof photo when resolved.',
                'recipient_id'   => 'Grup Utama, Lokasi & Dept',
                'recipient_en'   => 'General, Location & Dept',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'solver_name', 'label' => 'Penyelesai', 'sample' => 'Wawan, Anto'],
                    ['key' => 'contributors', 'label' => 'Seluruh Kontributor', 'sample' => 'Wawan, Anto, Budi'],
                    ['key' => 'note', 'label' => 'Deskripsi Selesai', 'sample' => 'Kapasitor diganti, suhu kembali normal 18°C', 'optional' => true],
                    ['key' => 'link', 'label' => 'Link Verifikasi', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "✅ *TIKET TELAH SELESAI DITANGANI* ✅\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen:* {{department}}\n"
                    . "• *Diselesaikan Oleh:* {{solver_name}}\n"
                    . "• *Seluruh Kontributor:* {{contributors}}"
                    . "{{#note}}\n• *Deskripsi Penyelesaian:* {{note}}{{/note}}\n"
                    . "• *Status:* 🟢 Selesai (Resolved)\n\n"
                    . "🔗 *Verifikasi Hasil:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_transfer_requested' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Pengajuan Pengalihan (Grup Tujuan)',
                'name_en'        => 'Transfer Request (Target Group)',
                'description_id' => 'Dikirim ke grup departemen tujuan agar meninjau & ACC/Tolak pengalihan.',
                'description_en' => 'Sent to target department group awaiting transfer ACC or rejection.',
                'recipient_id'   => 'Grup Dept Tujuan',
                'recipient_en'   => 'Target Dept Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'from_department', 'label' => 'Dept Asal', 'sample' => 'Housekeeping'],
                    ['key' => 'to_department', 'label' => 'Dept Tujuan', 'sample' => 'Engineer'],
                    ['key' => 'actor_name', 'label' => 'Diajukan Oleh', 'sample' => 'Sari Housekeeping'],
                    ['key' => 'reason', 'label' => 'Alasan', 'sample' => 'Perlu pengecekan kelistrikan unit outdoor'],
                    ['key' => 'link', 'label' => 'Link Tinjau', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "⏳ *PENGAJUAN PENGALIHAN TIKET (MENUNGGU ACC)* ⏳\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Dari Departemen:* {{from_department}} ➔ *{{to_department}}*\n"
                    . "• *Diajukan Oleh:* {{actor_name}}\n"
                    . "• *Alasan:* {{reason}}\n\n"
                    . "_Silakan buka Web Dashboard untuk ACC Terima atau Tolak pengalihan ini._\n\n"
                    . "🔗 *Tinjau Pengalihan:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_transfer_old_dept' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Pengalihan Diterima — Grup Asal',
                'name_en'        => 'Transfer Accepted — Source Group',
                'description_id' => 'Memberi tahu grup departemen asal bahwa tiket resmi dilepaskan.',
                'description_en' => 'Notifies source department group that the ticket has been handed off.',
                'recipient_id'   => 'Grup Dept Asal',
                'recipient_en'   => 'Source Dept Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'from_department', 'label' => 'Dept Asal', 'sample' => 'Housekeeping'],
                    ['key' => 'to_department', 'label' => 'Dept Tujuan', 'sample' => 'Engineer'],
                    ['key' => 'actor_name', 'label' => 'Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan', 'sample' => 'Perlu pengecekan kelistrikan unit outdoor'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "🔄 *TIKET DIALIHKAN KE DEPARTEMEN LAIN* 🔄\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Dialihkan:* {{from_department}} ➔ *{{to_department}}*\n"
                    . "• *Oleh:* {{actor_name}}\n"
                    . "• *Alasan:* {{reason}}\n\n"
                    . "_Tiket telah resmi dilepaskan dari antrean {{from_department}} dan diteruskan ke grup {{to_department}}._\n\n"
                    . "🔗 *Pantau Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_transfer_new_dept' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Pengalihan Diterima — Grup Tujuan',
                'name_en'        => 'Transfer Accepted — Target Group',
                'description_id' => 'Memberi tahu grup departemen tujuan ada tiket masuk hasil pengalihan.',
                'description_en' => 'Notifies target department group about an incoming transferred ticket.',
                'recipient_id'   => 'Grup Dept Tujuan',
                'recipient_en'   => 'Target Dept Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'from_department', 'label' => 'Dept Asal', 'sample' => 'Housekeeping'],
                    ['key' => 'to_department', 'label' => 'Dept Tujuan', 'sample' => 'Engineer'],
                    ['key' => 'actor_name', 'label' => 'Dialihkan Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan Alih', 'sample' => 'Perlu pengecekan kelistrikan unit outdoor'],
                    ['key' => 'description', 'label' => 'Deskripsi Asal', 'sample' => 'AC hanya mengeluarkan angin biasa.'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "📥 *TIKET MASUK (DIALIHKAN DARI {{from_department}})* 📥\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Dialihkan Dari:* {{from_department}}\n"
                    . "• *Dialihkan Oleh:* {{actor_name}}\n"
                    . "• *Alasan Pengalihan:* {{reason}}\n"
                    . "• *Deskripsi Asal:* {{description}}\n"
                    . "• *Status:* 🕒 Open (Menunggu Penanganan {{to_department}})\n\n"
                    . "🔗 *Buka Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_transfer_general' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Pengalihan Diterima — Grup Utama',
                'name_en'        => 'Transfer Accepted — General Group',
                'description_id' => 'Update operasional ke Grup Utama setelah pengalihan tiket resmi di-ACC.',
                'description_en' => 'Operational update to General group after a ticket transfer is accepted.',
                'recipient_id'   => 'Grup Utama',
                'recipient_en'   => 'General Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'from_department', 'label' => 'Dept Asal', 'sample' => 'Housekeeping'],
                    ['key' => 'to_department', 'label' => 'Dept Tujuan', 'sample' => 'Engineer'],
                    ['key' => 'actor_name', 'label' => 'Dialihkan Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'reason', 'label' => 'Alasan Alih', 'sample' => 'Perlu pengecekan kelistrikan unit outdoor'],
                    ['key' => 'link', 'label' => 'Link Dashboard', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "📢 *PENGALIHAN TIKET (UPDATE OPERASIONAL)* 📢\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Alur:* {{from_department}} ➔ *{{to_department}}*\n"
                    . "• *Dialihkan Oleh:* {{actor_name}}\n"
                    . "• *Alasan Pengalihan:* {{reason}}\n"
                    . "• *Status Terkini:* 🕒 Open ({{to_department}})\n\n"
                    . "🔗 *Buka Tiket di Dashboard:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_transfer_rejected' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Pengalihan Ditolak (Grup Asal)',
                'name_en'        => 'Transfer Rejected (Source Group)',
                'description_id' => 'Hanya dikirim ke grup departemen asal saat pengalihan ditolak.',
                'description_en' => 'Sent only to source department group(s) when transfer is rejected.',
                'recipient_id'   => 'Grup Dept Asal',
                'recipient_en'   => 'Source Dept Group',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'from_department', 'label' => 'Dept Asal', 'sample' => 'Housekeeping'],
                    ['key' => 'to_department', 'label' => 'Dept Tujuan', 'sample' => 'Engineer'],
                    ['key' => 'decided_by', 'label' => 'Ditolak Oleh', 'sample' => 'Wawan Engineer'],
                    ['key' => 'rejection_reason', 'label' => 'Alasan Penolakan', 'sample' => 'Filter hanya perlu dibersihkan rutin'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "❌ *PENGALIHAN ISU DITOLAK DEPARTEMEN ({{to_department}})* ❌\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Ditolak Oleh:* {{decided_by}} ({{to_department}})\n"
                    . "• *Alasan Penolakan:* {{rejection_reason}}\n\n"
                    . "_Isu yang ditransfer ke {{to_department}} ditolak. Tiket tetap aktif dan ditangani departemen {{from_department}}._\n\n"
                    . "🔗 *Pantau Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],
            'group_deleted' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Tiket Dihapus Admin',
                'name_en'        => 'Ticket Deleted by Admin',
                'description_id' => 'Dikirim ke grup departemen penangan & pelapor saat Admin menghapus tiket.',
                'description_en' => 'Sent to assigned and reporter department groups when Admin deletes a ticket.',
                'recipient_id'   => 'Grup Dept Terkait',
                'recipient_en'   => 'Related Dept Groups',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'target_department', 'label' => 'Dept Diisukan', 'sample' => 'Engineer'],
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'reporter_dept', 'label' => 'Dept Pelapor', 'sample' => 'Front Office', 'optional' => true],
                    ['key' => 'status_before', 'label' => 'Status Terakhir', 'sample' => 'OPEN'],
                    ['key' => 'deleted_by', 'label' => 'Dihapus Oleh', 'sample' => 'Phillip'],
                    ['key' => 'deletion_reason', 'label' => 'Alasan Hapus', 'sample' => 'Laporan duplikat'],
                    ['key' => 'audit_url', 'label' => 'Link Audit Log', 'sample' => $sampleAudit],
                ],
                'default_body'   => "🗑️ *TIKET DIHAPUS OLEH ADMIN* 🗑️\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen Diisukan:* {{target_department}}\n"
                    . "• *Pelapor:* {{reporter_name}}{{#reporter_dept}} ({{reporter_dept}}){{/reporter_dept}}\n"
                    . "• *Status Terakhir:* {{status_before}}\n"
                    . "• *Dihapus Oleh:* {{deleted_by}} (Admin)\n"
                    . "• *Alasan Penghapusan:* \"{{deletion_reason}}\"\n\n"
                    . "🔎 *Audit Log:* {{audit_url}}",
            ],
            'group_reopened' => [
                'category'       => 'group_broadcast',
                'name_id'        => 'Tiket Dibuka Kembali',
                'name_en'        => 'Ticket Reopened',
                'description_id' => 'Dikirim ke Grup Utama, Lokasi, dan Departemen penangan saat tiket selesai dibuka kembali.',
                'description_en' => 'Broadcast to General, Location, and Dept groups when a resolved ticket is reopened.',
                'recipient_id'   => 'Grup Utama, Lokasi & Dept',
                'recipient_en'   => 'General, Location & Dept',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'target_department', 'label' => 'Dept Penangan', 'sample' => 'Engineer'],
                    ['key' => 'reporter_name', 'label' => 'Nama Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'reporter_dept', 'label' => 'Dept Pelapor', 'sample' => 'Front Office', 'optional' => true],
                    ['key' => 'reopen_count', 'label' => 'Pengulangan ke-', 'sample' => '1'],
                    ['key' => 'actor_name', 'label' => 'Dibuka Oleh', 'sample' => 'Phillip'],
                    ['key' => 'actor_dept', 'label' => 'Dept Pembuka', 'sample' => 'Admin'],
                    ['key' => 'reason', 'label' => 'Alasan Reopen', 'sample' => 'Masalah kambuh kembali setelah 2 jam'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                    ['key' => 'map_link', 'label' => 'Link Peta', 'sample' => $sampleMap, 'optional' => true],
                ],
                'default_body'   => "🔁 *TIKET DIBUKA KEMBALI (REOPEN {{reopen_count}}x)* 🔁\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen Penangan:* {{target_department}}\n"
                    . "• *Pelapor:* {{reporter_name}}{{#reporter_dept}} ({{reporter_dept}}){{/reporter_dept}}\n"
                    . "• *Dibuka Oleh:* {{actor_name}} ({{actor_dept}})\n"
                    . "• *Alasan Reopen:* \"{{reason}}\"\n"
                    . "• *Status Terkini:* 🕒 Open (Perlu Ditindaklanjuti Kembali)\n\n"
                    . "🔗 *Buka Tiket:* {{link}}"
                    . "{{#map_link}}\n🗺️ *Buka di Peta:* {{map_link}}{{/map_link}}",
            ],

            // ══════════════════════════════════════════════════════════════════
            // 3. ESKALASI, PENGINGAT & HAPUS (6 template)
            // ══════════════════════════════════════════════════════════════════
            'escalation_supervisor_1h' => [
                'category'       => 'escalation_moderation',
                'name_id'        => 'Eskalasi 1 Jam ke Supervisor',
                'name_en'        => '1h Escalation to Supervisor',
                'description_id' => 'Dikirim otomatis via DM ke Supervisor (atau Admin failover) bila tiket tanpa kabar 1 jam.',
                'description_en' => 'Sent via DM to Supervisor (or Admin failover) when ticket has no update for 1h.',
                'recipient_id'   => 'Supervisor / Admin (DM)',
                'recipient_en'   => 'Supervisor / Admin (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'spv_name', 'label' => 'Nama Supervisor', 'sample' => 'Pak Aan'],
                    ['key' => 'spv_title', 'label' => 'Jabatan', 'sample' => 'Supervisor Engineer'],
                    ['key' => 'target_department', 'label' => 'Dept Target', 'sample' => 'Engineer'],
                    ['key' => 'idle_formatted', 'label' => 'Durasi Tanpa Update', 'sample' => '1 jam 12 menit'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'all_departments', 'label' => 'Semua Dept', 'sample' => 'Engineer'],
                    ['key' => 'reporter_name', 'label' => 'Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'reporter_dept', 'label' => 'Dept Pelapor', 'sample' => 'Front Office', 'optional' => true],
                    ['key' => 'status_label', 'label' => 'Status', 'sample' => 'Open (Belum Ditangani)'],
                    ['key' => 'workers', 'label' => 'Petugas', 'sample' => 'Wawan, Anto', 'optional' => true],
                    ['key' => 'last_update_wib', 'label' => 'Kabar Terakhir', 'sample' => '23 Des 2026, 13:00 WIB'],
                    ['key' => 'fallback_reason', 'label' => 'Catatan Failover', 'sample' => 'Dialihkan otomatis ke Admin karena belum ada Supervisor aktif.', 'optional' => true],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                ],
                'default_body'   => "⏰ *ESKALASI SUPERVISOR (1 JAM TANPA KABAR)* ⏰\n\n"
                    . "Halo *{{spv_name}}* ({{spv_title}}),\n"
                    . "Isu pada departemen *{{target_department}}* berikut belum mendapatkan pembaruan progres selama *{{idle_formatted}}*:\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen:* {{all_departments}}\n"
                    . "• *Pelapor:* {{reporter_name}}{{#reporter_dept}} ({{reporter_dept}}){{/reporter_dept}}\n"
                    . "• *Status:* {{status_label}}"
                    . "{{#workers}}\n• *Petugas:* {{workers}}{{/workers}}\n"
                    . "• *Kabar Terakhir:* {{last_update_wib}} ({{idle_formatted}} lalu)\n\n"
                    . "{{#fallback_reason}}⚠️ *[AUTO-FAILOVER]*\n_{{fallback_reason}}_\n\n{{/fallback_reason}}"
                    . "Mohon segera arahkan tim untuk memperbarui *Update Progres*, menandai *Pending* jika terkendala, atau *Selesai* di Telunas Issue Tracker. Jika masih tanpa kabar hingga *3 jam*, laporan akan otomatis diteruskan ke Owner.\n\n"
                    . "🔗 *Buka Tiket:* {{link}}",
            ],
            'escalation_owner_3h' => [
                'category'       => 'escalation_moderation',
                'name_id'        => 'Eskalasi 3 Jam ke Owner',
                'name_en'        => '3h Escalation to Owner',
                'description_id' => 'Dikirim otomatis via DM ke nomor WA Owner bila tiket tanpa update ≥ 3 jam.',
                'description_en' => 'Sent via DM to Owner WhatsApp when ticket has no update for ≥ 3 hours.',
                'recipient_id'   => 'Owner (DM)',
                'recipient_en'   => 'Owner (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'reporter_name', 'label' => 'Pelapor', 'sample' => 'Budi Santoso'],
                    ['key' => 'status_label', 'label' => 'Status', 'sample' => 'Open (Belum Ditangani)'],
                    ['key' => 'workers', 'label' => 'Petugas', 'sample' => 'Wawan, Anto', 'optional' => true],
                    ['key' => 'created_wib', 'label' => 'Waktu Dibuat', 'sample' => '23 Des 2026, 10:00 WIB'],
                    ['key' => 'last_update_wib', 'label' => 'Kabar Terakhir', 'sample' => '23 Des 2026, 10:00 WIB'],
                    ['key' => 'idle_formatted', 'label' => 'Durasi Tanpa Update', 'sample' => '3 jam 15 menit'],
                    ['key' => 'link', 'label' => 'Link Tinjau', 'sample' => $sampleLink],
                ],
                'default_body'   => "🚨 *ESKALASI OWNER (3 JAM TANPA KABAR)* 🚨\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen:* {{department}}\n"
                    . "• *Pelapor:* {{reporter_name}}\n"
                    . "• *Status:* {{status_label}}"
                    . "{{#workers}}\n• *Petugas:* {{workers}}{{/workers}}\n"
                    . "• *Dibuat:* {{created_wib}}\n"
                    . "• *Kabar Terakhir:* {{last_update_wib}} (*{{idle_formatted}}* tanpa update)\n\n"
                    . "Tiket ini telah melewati batas *3 jam* tanpa pembaruan progres maupun status Pending dari departemen terkait.\n\n"
                    . "🔗 *Tinjau Tiket:* {{link}}",
            ],
            'pending_reminder_24h' => [
                'category'       => 'escalation_moderation',
                'name_id'        => 'Pengingat Pending ≥ 24 Jam',
                'name_en'        => 'Stale Pending Reminder (24h)',
                'description_id' => 'Dikirim otomatis setiap 24 jam ke Supervisor bila tiket masih Pending.',
                'description_en' => 'Sent every 24h to Supervisor while a ticket remains in Pending status.',
                'recipient_id'   => 'Supervisor / Admin (DM)',
                'recipient_en'   => 'Supervisor / Admin (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'pending_hours', 'label' => 'Durasi (Jam)', 'sample' => '28'],
                    ['key' => 'spv_name', 'label' => 'Nama Supervisor', 'sample' => 'Pak Aan'],
                    ['key' => 'target_department', 'label' => 'Dept Target', 'sample' => 'Engineer'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'all_departments', 'label' => 'Semua Dept', 'sample' => 'Engineer'],
                    ['key' => 'pending_since_wib', 'label' => 'Sejak Pending', 'sample' => '22 Des 2026, 09:00 WIB'],
                    ['key' => 'pending_reason', 'label' => 'Alasan Pending', 'sample' => 'Menunggu pengiriman kapasitor dari Batam'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                ],
                'default_body'   => "⏸️ *PENGINGAT TIKET PENDING ({{pending_hours}} JAM)* ⏸️\n\n"
                    . "Halo *{{spv_name}}*,\n"
                    . "Tiket pada departemen *{{target_department}}* berikut masih berstatus *Pending* selama *{{pending_hours}} jam*:\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen:* {{all_departments}}\n"
                    . "• *Sejak Pending:* {{pending_since_wib}}\n"
                    . "• *Alasan Pending:* \"{{pending_reason}}\"\n\n"
                    . "Mohon tinjau kembali apakah kendala sudah teratasi agar tim bisa *Lanjutkan Progress*, perbarui alasan pending, atau tandai *Selesai*.\n\n"
                    . "🔗 *Buka Tiket:* {{link}}",
            ],
            'delete_request_admin' => [
                'category'       => 'escalation_moderation',
                'name_id'        => 'Pengajuan Hapus ke Admin',
                'name_en'        => 'Delete Request to Admin',
                'description_id' => 'Dikirim ke WA Admin saat staf/pelapor mengajukan penghapusan tiket.',
                'description_en' => 'Sent to Admin WhatsApp when staff/reporter requests ticket deletion.',
                'recipient_id'   => 'Administrator (DM)',
                'recipient_en'   => 'Administrator (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'target_department', 'label' => 'Dept Diisukan', 'sample' => 'Engineer'],
                    ['key' => 'status_upper', 'label' => 'Status', 'sample' => 'OPEN'],
                    ['key' => 'actor_name', 'label' => 'Diajukan Oleh', 'sample' => 'Budi Santoso'],
                    ['key' => 'actor_dept', 'label' => 'Dept Pemohon', 'sample' => 'Front Office'],
                    ['key' => 'role_label', 'label' => 'Peran', 'sample' => 'Pelapor'],
                    ['key' => 'reason', 'label' => 'Alasan Pengajuan', 'sample' => 'Salah input lokasi, laporan sudah dibuat ulang'],
                    ['key' => 'link', 'label' => 'Link Tinjau', 'sample' => $sampleLink],
                ],
                'default_body'   => "🗑️ *PENGAJUAN HAPUS TIKET KE ADMIN* 🗑️\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen Diisukan:* {{target_department}}\n"
                    . "• *Status Saat Ini:* {{status_upper}}\n"
                    . "• *Diajukan Oleh:* {{actor_name}} ({{actor_dept}}) — {{role_label}}\n"
                    . "• *Alasan Pengajuan:* \"{{reason}}\"\n\n"
                    . "🔗 *Tinjau & Hapus Tiket:* {{link}}",
            ],
            'delete_request_rejected' => [
                'category'       => 'escalation_moderation',
                'name_id'        => 'Pengajuan Hapus Ditolak',
                'name_en'        => 'Delete Request Rejected',
                'description_id' => 'Dikirim ke pemohon saat Admin menolak pengajuan penghapusan tiket.',
                'description_en' => 'Sent to requester when Admin rejects a ticket deletion request.',
                'recipient_id'   => 'Pemohon (DM)',
                'recipient_en'   => 'Requester (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'admin_name', 'label' => 'Admin Penolak', 'sample' => 'Phillip'],
                    ['key' => 'reason', 'label' => 'Alasan Penolakan', 'sample' => 'Masalah masih perlu ditindaklanjuti di lapangan'],
                    ['key' => 'link', 'label' => 'Link Tiket', 'sample' => $sampleLink],
                ],
                'default_body'   => "❌ *PENGAJUAN HAPUS TIKET DITOLAK ADMIN* ❌\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Ditolak Oleh:* {{admin_name}} (Admin)\n"
                    . "• *Alasan Penolakan:* \"{{reason}}\"\n\n"
                    . "Tiket tetap aktif dan dapat ditindaklanjuti atau diajukan ulang dengan klarifikasi.\n"
                    . "🔗 *Buka Tiket:* {{link}}",
            ],
            'audit_ticket_deleted' => [
                'category'       => 'escalation_moderation',
                'name_id'        => 'Peringatan Audit Tiket Aktif Dihapus',
                'name_en'        => 'Audit Alert: Active Ticket Deleted',
                'description_id' => 'Dikirim ke Supervisor/Admin saat tiket lama atau tereskalasi dihapus non-Admin.',
                'description_en' => 'Sent to Supervisor/Admin when an aged or escalated ticket is soft-deleted.',
                'recipient_id'   => 'Supervisor / Admin (DM)',
                'recipient_en'   => 'Supervisor / Admin (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'spv_name', 'label' => 'Nama Penerima', 'sample' => 'Pak Aan'],
                    ['key' => 'issue_code', 'label' => 'Kode Tiket', 'sample' => 'ENG-261223-401'],
                    ['key' => 'title', 'label' => 'Judul Masalah', 'sample' => 'AC kamar tidak dingin'],
                    ['key' => 'location', 'label' => 'Lokasi', 'sample' => 'Villa Terapung 01'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'status_before', 'label' => 'Status Terakhir', 'sample' => 'IN_PROGRESS'],
                    ['key' => 'actor_name', 'label' => 'Dihapus Oleh', 'sample' => 'Budi Santoso'],
                    ['key' => 'actor_dept', 'label' => 'Dept Pelaku', 'sample' => 'Front Office'],
                    ['key' => 'deletion_reason', 'label' => 'Alasan Hapus', 'sample' => 'Tiket duplikat'],
                    ['key' => 'flag_text', 'label' => 'Keterangan Usia', 'sample' => 'Tiket ini sudah masuk eskalasi (95 menit sejak dibuat).'],
                    ['key' => 'audit_url', 'label' => 'Link Audit Trail', 'sample' => $sampleAudit],
                ],
                'default_body'   => "🗑️ *PERINGATAN AUDIT: TIKET AKTIF DIHAPUS* 🗑️\n\n"
                    . "Halo *{{spv_name}}*,\n"
                    . "Tiket berikut baru saja dihapus (Soft Delete) dari dashboard:\n\n"
                    . "• *ID Tiket:* #{{issue_code}}\n"
                    . "• *Masalah:* {{title}}\n"
                    . "• *Lokasi:* {{location}}\n"
                    . "• *Departemen:* {{department}}\n"
                    . "• *Status Terakhir:* {{status_before}}\n"
                    . "• *Dihapus Oleh:* {{actor_name}} ({{actor_dept}})\n"
                    . "• *Alasan Penghapusan:* \"{{deletion_reason}}\"\n\n"
                    . "⚠️ _{{flag_text}}_\n\n"
                    . "🔎 *Cek Audit Trail:* {{audit_url}}",
            ],

            // ══════════════════════════════════════════════════════════════════
            // 4. AKUN, KEAMANAN & SISTEM (8 template)
            // ══════════════════════════════════════════════════════════════════
            'login_otp' => [
                'category'       => 'account_system',
                'name_id'        => 'Kode OTP Login',
                'name_en'        => 'Login OTP Code',
                'description_id' => 'Dikirim saat staf login dengan verifikasi OTP WhatsApp. Tidak dapat dinonaktifkan.',
                'description_en' => 'Sent during WhatsApp OTP login verification. Cannot be disabled.',
                'recipient_id'   => 'Pengguna Login (DM)',
                'recipient_en'   => 'Logging-in User (DM)',
                'can_disable'    => false,
                'required_vars'  => ['otp'],
                'variables'      => [
                    ['key' => 'staff_name', 'label' => 'Nama Staf', 'sample' => 'Budi Santoso'],
                    ['key' => 'otp', 'label' => 'Kode OTP (Wajib)', 'sample' => '482913', 'required' => true],
                    ['key' => 'ttl_minutes', 'label' => 'Masa Berlaku (Menit)', 'sample' => '5'],
                ],
                'default_body'   => "🔐 *KODE OTP LOGIN — TELUNAS ISSUE TRACKER*\n\n"
                    . "Halo *{{staff_name}}*,\n\n"
                    . "Kode verifikasi login Anda adalah:\n"
                    . "*{{otp}}*\n\n"
                    . "⏱️ Berlaku selama *{{ttl_minutes}} menit*.\n"
                    . "⚠️ *RAHASIA:* Jangan berikan kode ini kepada siapa pun, termasuk staf IT/Admin.",
            ],
            'user_credentials_new' => [
                'category'       => 'account_system',
                'name_id'        => 'Kredensial Akun Baru',
                'name_en'        => 'New Account Credentials',
                'description_id' => 'Dikirim ke staf baru saat Admin membuat akun di halaman Users.',
                'description_en' => 'Sent to a new staff member when Admin creates their account.',
                'recipient_id'   => 'Pengguna Baru (DM)',
                'recipient_en'   => 'New User (DM)',
                'can_disable'    => true,
                'required_vars'  => ['email', 'password'],
                'variables'      => [
                    ['key' => 'user_name', 'label' => 'Nama Pengguna', 'sample' => 'Budi Santoso'],
                    ['key' => 'email', 'label' => 'Email (Wajib)', 'sample' => 'budi@telunas.com', 'required' => true],
                    ['key' => 'password', 'label' => 'Password (Wajib)', 'sample' => 'Telunas#2026', 'required' => true],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Front Office', 'optional' => true],
                    ['key' => 'login_url', 'label' => 'Link Login', 'sample' => $sampleLogin],
                ],
                'default_body'   => "🔐 *KREDENSIAL LOGIN WEB TELUNAS* 🔐\n\n"
                    . "Halo *{{user_name}}*,\n"
                    . "Akun Web Dashboard Anda telah berhasil dibuat oleh Administrator:\n\n"
                    . "• *Email:* {{email}}\n"
                    . "• *Password:* *{{password}}*\n"
                    . "{{#department}}• *Departemen:* {{department}}\n{{/department}}"
                    . "\n🌐 *Link Login:* {{login_url}}\n\n"
                    . "💡 _Demi keamanan, segera ganti password ini setelah berhasil login jika diperlukan._",
            ],
            'user_credentials_reset' => [
                'category'       => 'account_system',
                'name_id'        => 'Reset Password Kredensial',
                'name_en'        => 'Password Reset Credentials',
                'description_id' => 'Dikirim ke staf saat Admin mereset password akunnya.',
                'description_en' => 'Sent to staff when Admin resets their login password.',
                'recipient_id'   => 'Pengguna Terkait (DM)',
                'recipient_en'   => 'Affected User (DM)',
                'can_disable'    => true,
                'required_vars'  => ['email', 'password'],
                'variables'      => [
                    ['key' => 'user_name', 'label' => 'Nama Pengguna', 'sample' => 'Budi Santoso'],
                    ['key' => 'email', 'label' => 'Email (Wajib)', 'sample' => 'budi@telunas.com', 'required' => true],
                    ['key' => 'password', 'label' => 'Password Baru (Wajib)', 'sample' => 'Reset#9182', 'required' => true],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Front Office', 'optional' => true],
                    ['key' => 'login_url', 'label' => 'Link Login', 'sample' => $sampleLogin],
                ],
                'default_body'   => "🔐 *KREDENSIAL LOGIN WEB TELUNAS* 🔐\n\n"
                    . "Halo *{{user_name}}*,\n"
                    . "Administrator baru saja memperbarui kredensial login Dashboard Anda:\n\n"
                    . "• *Email:* {{email}}\n"
                    . "• *Password:* *{{password}}*\n"
                    . "{{#department}}• *Departemen:* {{department}}\n{{/department}}"
                    . "\n🌐 *Link Login:* {{login_url}}\n\n"
                    . "💡 _Demi keamanan, segera ganti password ini setelah berhasil login jika diperlukan._",
            ],
            'hod_status_granted' => [
                'category'       => 'account_system',
                'name_id'        => 'Pengangkatan HOD',
                'name_en'        => 'HOD Role Granted',
                'description_id' => 'Dikirim ke staf saat diangkat menjadi Head of Department (HOD).',
                'description_en' => 'Sent to staff when granted Head of Department (HOD) status.',
                'recipient_id'   => 'Pengguna Terkait (DM)',
                'recipient_en'   => 'Affected User (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'user_name', 'label' => 'Nama Pengguna', 'sample' => 'Pak Aan'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'hod_title', 'label' => 'Jabatan HOD', 'sample' => 'Chief Engineer', 'optional' => true],
                    ['key' => 'admin_name', 'label' => 'Admin Penetap', 'sample' => 'Phillip'],
                    ['key' => 'profile_url', 'label' => 'Link Profil', 'sample' => $sampleProfile],
                ],
                'default_body'   => "👑 *PEMBERITAHUAN HOD TELUNAS* 👑\n\n"
                    . "Halo *{{user_name}}*,\n\n"
                    . "Akun Anda telah *DIANGKAT* menjadi *Head of Department (HOD)* untuk departemen *{{department}}*{{#hod_title}} ({{hod_title}}){{/hod_title}}.\n\n"
                    . "• *Ditetapkan oleh Admin:* {{admin_name}}\n"
                    . "• *Wewenang:* Anda kini dapat meninjau & menyetujui tiket permohonan staf dan akun baru di departemen Anda.\n\n"
                    . "🔗 *Buka Profil & Wewenang:* {{profile_url}}",
            ],
            'hod_status_revoked' => [
                'category'       => 'account_system',
                'name_id'        => 'Pencabutan HOD',
                'name_en'        => 'HOD Role Revoked',
                'description_id' => 'Dikirim ke staf saat status Head of Department (HOD) dicabut.',
                'description_en' => 'Sent to staff when Head of Department (HOD) status is revoked.',
                'recipient_id'   => 'Pengguna Terkait (DM)',
                'recipient_en'   => 'Affected User (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'user_name', 'label' => 'Nama Pengguna', 'sample' => 'Pak Aan'],
                    ['key' => 'department', 'label' => 'Departemen', 'sample' => 'Engineer'],
                    ['key' => 'admin_name', 'label' => 'Admin Pencabut', 'sample' => 'Phillip'],
                    ['key' => 'profile_url', 'label' => 'Link Profil', 'sample' => $sampleProfile],
                ],
                'default_body'   => "⚠️ *PEMBERITAHUAN HOD TELUNAS* ⚠️\n\n"
                    . "Halo *{{user_name}}*,\n\n"
                    . "Status *Head of Department (HOD)* Anda untuk departemen *{{department}}* telah *DICABUT*.\n\n"
                    . "• *Dicabut oleh Admin:* {{admin_name}}\n"
                    . "• *Status Terkini:* Anggota Staf Biasa\n\n"
                    . "🔗 *Buka Profil:* {{profile_url}}",
            ],
            'admin_privilege_alert_target' => [
                'category'       => 'account_system',
                'name_id'        => 'Peringatan Akses Admin (Target)',
                'name_en'        => 'Admin Privilege Alert (Target)',
                'description_id' => 'Peringatan keamanan ke Admin yang hak aksesnya dicabut/diubah. Tidak dapat dinonaktifkan.',
                'description_en' => 'Security alert sent to the affected Admin before privilege change. Cannot be disabled.',
                'recipient_id'   => 'Admin Target (DM)',
                'recipient_en'   => 'Target Admin (DM)',
                'can_disable'    => false,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'target_name', 'label' => 'Nama Target', 'sample' => 'Phillip'],
                    ['key' => 'type_title', 'label' => 'Jenis Kejadian', 'sample' => 'Pencabutan Hak Akses Administrator'],
                    ['key' => 'target_email', 'label' => 'Email Target', 'sample' => 'phillip@telunas.com'],
                    ['key' => 'target_department', 'label' => 'Departemen', 'sample' => 'Admin'],
                    ['key' => 'change_detail', 'label' => 'Detail Perubahan', 'sample' => 'Role: admin → staff'],
                    ['key' => 'actor_name', 'label' => 'Dilakukan Oleh', 'sample' => 'Super Admin'],
                    ['key' => 'actor_ip', 'label' => 'Alamat IP', 'sample' => '100.64.0.12', 'optional' => true],
                    ['key' => 'source', 'label' => 'Sumber', 'sample' => 'Web Manajemen User'],
                    ['key' => 'timestamp', 'label' => 'Waktu', 'sample' => '23 Des 2026, 14:15 WIB'],
                    ['key' => 'audit_url', 'label' => 'Link Audit Trail', 'sample' => $sampleAudit],
                ],
                'default_body'   => "🚨 *PERINGATAN KEAMANAN AKSES ADMIN* 🚨\n\n"
                    . "⚠️ *Pemberitahuan Khusus untuk Anda ({{target_name}}):*\n"
                    . "Hak akses *Administrator* pada akun Anda sedang diubah / dicabut. Pesan ini dikirim sebelum status Administrator Anda berakhir.\n\n"
                    . "• *Kejadian:* {{type_title}}\n"
                    . "• *Akun Target:* {{target_name}} ({{target_email}})\n"
                    . "• *Departemen:* {{target_department}}\n"
                    . "• *Perubahan:* {{change_detail}}\n"
                    . "• *Dilakukan Oleh:* {{actor_name}}{{#actor_ip}} (IP: {{actor_ip}}){{/actor_ip}}\n"
                    . "• *Sumber:* {{source}}\n"
                    . "• *Waktu:* {{timestamp}}\n\n"
                    . "🔎 *Cek Audit Trail:* {{audit_url}}\n"
                    . "_Jika perubahan ini tidak Anda kenali atau tidak sah, segera periksa Audit Trail dan hubungi tim IT._",
            ],
            'admin_privilege_alert_broadcast' => [
                'category'       => 'account_system',
                'name_id'        => 'Peringatan Akses Admin (Semua Admin)',
                'name_en'        => 'Admin Privilege Alert (Broadcast)',
                'description_id' => 'Peringatan keamanan ke seluruh Admin aktif saat ada perubahan role Admin. Tidak dapat dinonaktifkan.',
                'description_en' => 'Security alert broadcast to active Admins on Admin privilege change. Cannot be disabled.',
                'recipient_id'   => 'Semua Admin Aktif (DM)',
                'recipient_en'   => 'All Active Admins (DM)',
                'can_disable'    => false,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'type_title', 'label' => 'Jenis Kejadian', 'sample' => 'Promosi Hak Akses ke Administrator'],
                    ['key' => 'target_name', 'label' => 'Nama Target', 'sample' => 'Budi Santoso'],
                    ['key' => 'target_email', 'label' => 'Email Target', 'sample' => 'budi@telunas.com'],
                    ['key' => 'target_department', 'label' => 'Departemen', 'sample' => 'IT'],
                    ['key' => 'change_detail', 'label' => 'Detail Perubahan', 'sample' => 'Role: staff → admin'],
                    ['key' => 'actor_name', 'label' => 'Dilakukan Oleh', 'sample' => 'Phillip'],
                    ['key' => 'actor_ip', 'label' => 'Alamat IP', 'sample' => '100.64.0.12', 'optional' => true],
                    ['key' => 'source', 'label' => 'Sumber', 'sample' => 'Web Manajemen User'],
                    ['key' => 'timestamp', 'label' => 'Waktu', 'sample' => '23 Des 2026, 14:15 WIB'],
                    ['key' => 'audit_url', 'label' => 'Link Audit Trail', 'sample' => $sampleAudit],
                ],
                'default_body'   => "🚨 *PERINGATAN KEAMANAN AKSES ADMIN* 🚨\n\n"
                    . "🔔 *Pemberitahuan Keamanan untuk Seluruh Administrator Aktif:*\n"
                    . "Terdeteksi perubahan penting pada hak akses *Administrator* di sistem Telunas Issue Tracker.\n\n"
                    . "• *Kejadian:* {{type_title}}\n"
                    . "• *Akun Target:* {{target_name}} ({{target_email}})\n"
                    . "• *Departemen:* {{target_department}}\n"
                    . "• *Perubahan:* {{change_detail}}\n"
                    . "• *Dilakukan Oleh:* {{actor_name}}{{#actor_ip}} (IP: {{actor_ip}}){{/actor_ip}}\n"
                    . "• *Sumber:* {{source}}\n"
                    . "• *Waktu:* {{timestamp}}\n\n"
                    . "🔎 *Cek Audit Trail:* {{audit_url}}\n"
                    . "_Jika perubahan ini tidak Anda kenali atau tidak sah, segera periksa Audit Trail dan hubungi tim IT._",
            ],
            'bot_number_changed' => [
                'category'       => 'account_system',
                'name_id'        => 'Broadcast Ganti Nomor Bot',
                'name_en'        => 'Bot Number Changed Broadcast',
                'description_id' => 'Disiarkan otomatis oleh bot-v2.js ke semua grup saat nomor WA bot berganti.',
                'description_en' => 'Broadcast automatically by bot-v2.js to all groups when bot phone changes.',
                'recipient_id'   => 'Grup Utama & Semua Dept',
                'recipient_en'   => 'General & All Dept Groups',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'new_phone', 'label' => 'Nomor Baru', 'sample' => '6281234567890'],
                    ['key' => 'previous_phone', 'label' => 'Nomor Lama', 'sample' => '6289876543210', 'optional' => true],
                ],
                'default_body'   => "📢 *PEMBERITAHUAN NOMOR BOT WHATSAPP TELUNAS* 📢\n\n"
                    . "Halo Tim Telunas! WhatsApp Bot V2 kini aktif menggunakan nomor:\n"
                    . "📱 *+{{new_phone}}*\n"
                    . "{{#previous_phone}}_(Sebelumnya: +{{previous_phone}})_\n{{/previous_phone}}"
                    . "\nMohon simpan nomor ini agar notifikasi & perintah bot berjalan lancar.",
            ],
            'admin_sheet_drift_alert' => [
                'category'       => 'account_system',
                'name_id'        => 'Peringatan Perubahan Google Sheet',
                'name_en'        => 'Google Sheet Drift Alert',
                'description_id' => 'Dikirim ke semua Admin aktif saat sistem mendeteksi header kolom bergeser, kolom terkunci diubah, atau edit teks belum ditarik di Google Sheet.',
                'description_en' => 'Sent to active Admins when shifted headers, locked-column tampering, or unpulled safe text edits are detected in Google Sheet.',
                'recipient_id'   => 'Semua Admin Aktif (DM)',
                'recipient_en'   => 'All Active Admins (DM)',
                'can_disable'    => true,
                'required_vars'  => [],
                'variables'      => [
                    ['key' => 'admin_name', 'label' => 'Nama Admin', 'sample' => 'Phillip Admin'],
                    ['key' => 'severity_label', 'label' => 'Tingkat Peringatan', 'sample' => '⚠️ PERINGATAN KOLOM TERKUNCI'],
                    ['key' => 'years_summary', 'label' => 'Ringkasan Tahun', 'sample' => '2026 (2 kolom terkunci diubah, 1 edit teks belum ditarik)'],
                    ['key' => 'header_error_summary', 'label' => 'Detail Header Rusak', 'sample' => '• 2026: Tab Desember (3 kolom header bergeser)', 'optional' => true],
                    ['key' => 'locked_count', 'label' => 'Jumlah Baris Terkunci', 'sample' => '2'],
                    ['key' => 'allowed_count', 'label' => 'Jumlah Edit Teks', 'sample' => '1'],
                    ['key' => 'header_error_count', 'label' => 'Jumlah Tab Header Rusak', 'sample' => '0'],
                    ['key' => 'dashboard_url', 'label' => 'Link Tinjau Sheet', 'sample' => "{$sampleBase}/lapangan?open_sheet_pull=1"],
                    ['key' => 'checked_at', 'label' => 'Waktu Pengecekan', 'sample' => '30 Des 2026 12:00 WIB'],
                ],
                'default_body'   => "{{severity_label}}\n\n"
                    . "Halo *{{admin_name}}*,\n"
                    . "Sistem pemantauan mendeteksi ketidaksesuaian pada Google Spreadsheet isu:\n\n"
                    . "📊 *Ringkasan:* {{years_summary}}\n"
                    . "• Header Kolom Bermasalah: *{{header_error_count}}* tab\n"
                    . "• Baris Kolom Terkunci Diubah: *{{locked_count}}* baris\n"
                    . "• Edit Teks Belum Ditarik: *{{allowed_count}}* baris\n"
                    . "{{#header_error_summary}}\n🚨 *Detail Header Bergeser:*\n{{header_error_summary}}\n{{/header_error_summary}}"
                    . "\n🕒 *Dicek pada:* {{checked_at}}\n\n"
                    . "Silakan tinjau, tarik edit yang diizinkan, atau pulihkan kolom terkunci langsung dari Dashboard:\n"
                    . "🔗 {{dashboard_url}}",
            ],
        ];
    }

    public static function exists(string $key): bool
    {
        return array_key_exists($key, self::registry());
    }

    public static function definition(string $key): ?array
    {
        return self::registry()[$key] ?? null;
    }

    public static function clearCache(): void
    {
        try {
            Cache::forget(self::CACHE_KEY);
        } catch (\Throwable $e) {
            Log::warning('WhatsAppTemplateService: failed clearing cache: ' . $e->getMessage());
        }
    }

    /**
     * Load database overrides from cache, returning [] gracefully if table is unavailable.
     *
     * @return array<string, array{body: string, is_enabled: bool, updated_by_name: ?string, updated_at: ?string}>
     */
    public static function getOverrides(): array
    {
        try {
            return Cache::remember(self::CACHE_KEY, self::CACHE_TTL_SECONDS, static function () {
                $rows = WhatsAppMessageTemplate::all();
                $map = [];
                foreach ($rows as $row) {
                    $map[$row->key] = [
                        'body'            => (string) $row->body,
                        'is_enabled'      => (bool) $row->is_enabled,
                        'updated_by_name' => $row->updated_by_name,
                        'updated_at'      => $row->updated_at ? $row->updated_at->toIso8601String() : null,
                    ];
                }
                return $map;
            });
        } catch (\Throwable $e) {
            Log::warning('WhatsAppTemplateService: failed loading overrides, using defaults: ' . $e->getMessage());
            return [];
        }
    }

    public static function isEnabled(string $key): bool
    {
        $def = self::definition($key);
        if (!$def) {
            return false;
        }
        if (empty($def['can_disable'])) {
            return true;
        }
        $override = self::getOverrides()[$key] ?? null;
        if ($override === null) {
            return true;
        }
        return (bool) $override['is_enabled'];
    }

    /**
     * Render a raw template body with optional blocks ({{#var}}...{{/var}}) and single-pass {{var}} substitution.
     *
     * @param array<string, mixed> $vars
     */
    public static function renderBody(string $templateBody, array $vars = []): string
    {
        $text = str_replace(["\r\n", "\r"], "\n", $templateBody);

        // 1. Standalone full-line optional blocks whose variable is empty: remove entire line cleanly
        $text = (string) preg_replace_callback(
            '/^[ \t]*\{\{#([a-zA-Z0-9_]+)\}\}([^\n]*?)\{\{\/\1\}\}[ \t]*\n?/m',
            static function (array $m) use ($vars): string {
                $val = $vars[$m[1]] ?? '';
                if (trim((string) $val) === '') {
                    return '';
                }
                return $m[2] . "\n";
            },
            $text
        );

        // 2. Remaining (inline or multi-line) optional blocks
        $text = (string) preg_replace_callback(
            '/\{\{#([a-zA-Z0-9_]+)\}\}(.*?)\{\{\/\1\}\}/s',
            static function (array $m) use ($vars): string {
                $val = $vars[$m[1]] ?? '';
                if (trim((string) $val) === '') {
                    return '';
                }
                return $m[2];
            },
            $text
        );

        // 3. Single-pass placeholder replacement (prevents double-substitution if a value contains {{...}})
        $text = (string) preg_replace_callback(
            '/\{\{([a-zA-Z0-9_]+)\}\}/',
            static function (array $m) use ($vars): string {
                if (array_key_exists($m[1], $vars)) {
                    return (string) ($vars[$m[1]] ?? '');
                }
                return $m[0];
            },
            $text
        );

        // 4. Collapse excessive blank lines & trim outer whitespace
        $text = (string) preg_replace("/\n{3,}/", "\n\n", $text);
        return trim($text);
    }

    /**
     * Render a registered template by key. Returns null when disabled by Admin (unless $ignoreDisabled is true).
     *
     * @param array<string, mixed> $vars
     */
    public static function render(string $key, array $vars = [], bool $ignoreDisabled = false): ?string
    {
        $def = self::definition($key);
        if (!$def) {
            Log::warning("WhatsAppTemplateService: unknown template key '{$key}'");
            return null;
        }

        if (!$ignoreDisabled && !self::isEnabled($key)) {
            return null;
        }

        $override = self::getOverrides()[$key] ?? null;
        $body = ($override !== null && trim($override['body']) !== '')
            ? $override['body']
            : (string) $def['default_body'];

        return self::renderBody($body, $vars);
    }

    /**
     * Render a template preview using its registered sample data (optionally from an unsaved draft body).
     */
    public static function renderPreview(string $key, ?string $draftBody = null): string
    {
        $def = self::definition($key);
        if (!$def) {
            return '';
        }

        $sampleVars = [];
        foreach ($def['variables'] as $var) {
            $sampleVars[$var['key']] = (string) ($var['sample'] ?? '');
        }

        $override = self::getOverrides()[$key] ?? null;
        $body = $draftBody !== null && trim($draftBody) !== ''
            ? $draftBody
            : (($override !== null && trim($override['body']) !== '') ? $override['body'] : (string) $def['default_body']);

        return self::renderBody($body, $sampleVars);
    }

    /**
     * Validate that all required variables for a template remain present in the body.
     */
    public static function validateTemplateBody(string $key, string $body): ?string
    {
        $def = self::definition($key);
        if (!$def) {
            return 'Template tidak ditemukan.';
        }

        $missing = [];
        foreach ($def['required_vars'] ?? [] as $reqVar) {
            if (!str_contains($body, '{{' . $reqVar . '}}')) {
                $missing[] = '{{' . $reqVar . '}}';
            }
        }

        if (!empty($missing)) {
            return 'Variabel wajib tidak boleh dihapus: ' . implode(', ', $missing);
        }

        return null;
    }

    /**
     * Build a single template item payload for the Admin API.
     *
     * @return array<string, mixed>|null
     */
    public static function formatItemForAdmin(string $key): ?array
    {
        $def = self::definition($key);
        if (!$def) {
            return null;
        }

        $override = self::getOverrides()[$key] ?? null;
        $defaultBody = (string) $def['default_body'];
        $effectiveBody = ($override !== null && trim($override['body']) !== '')
            ? $override['body']
            : $defaultBody;
        $isCustomized = $override !== null && trim(str_replace("\r\n", "\n", $override['body'])) !== trim(str_replace("\r\n", "\n", $defaultBody));
        $isEnabled = !empty($def['can_disable'])
            ? ($override !== null ? (bool) $override['is_enabled'] : true)
            : true;

        $sampleVars = [];
        foreach ($def['variables'] as $var) {
            $sampleVars[$var['key']] = (string) ($var['sample'] ?? '');
        }

        return [
            'key'             => $key,
            'category'        => $def['category'],
            'name_id'         => $def['name_id'],
            'name_en'         => $def['name_en'],
            'description_id'  => $def['description_id'],
            'description_en'  => $def['description_en'],
            'recipient_id'    => $def['recipient_id'],
            'recipient_en'    => $def['recipient_en'],
            'can_disable'     => (bool) $def['can_disable'],
            'required_vars'   => array_values($def['required_vars'] ?? []),
            'variables'       => array_values($def['variables'] ?? []),
            'body'            => $effectiveBody,
            'default_body'    => $defaultBody,
            'is_customized'   => $isCustomized,
            'is_enabled'      => $isEnabled,
            'sample_preview'  => self::renderBody($effectiveBody, $sampleVars),
            'updated_at'      => $override['updated_at'] ?? null,
            'updated_by_name' => $override['updated_by_name'] ?? null,
        ];
    }

    /**
     * Return all categories & templates formatted for the Admin UI.
     *
     * @return array{categories: array<int, array<string, string>>, templates: array<int, array<string, mixed>>}
     */
    public static function allForAdmin(): array
    {
        $templates = [];
        foreach (array_keys(self::registry()) as $key) {
            $item = self::formatItemForAdmin($key);
            if ($item !== null) {
                $templates[] = $item;
            }
        }

        return [
            'categories' => self::categories(),
            'templates'  => $templates,
        ];
    }
}
