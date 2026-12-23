<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\UserAuditLog;
use App\Models\WhatsAppMessageTemplate;
use App\Services\TicketNotificationService;
use App\Services\WhatsAppTemplateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WhatsAppTemplateController extends Controller
{
    private function ensureAdmin(Request $request): ?User
    {
        $user = $request->user();
        if (!$user || $user->is_active === false || !$user->isAdmin()) {
            return null;
        }
        return $user;
    }

    /**
     * GET /api/whatsapp-templates
     */
    public function index(Request $request): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang berhak mengakses pengaturan template WhatsApp.',
            ], 403);
        }

        $data = WhatsAppTemplateService::allForAdmin();

        return response()->json([
            'success'        => true,
            'categories'     => $data['categories'],
            'templates'      => $data['templates'],
            'admin_whatsapp' => $admin->whatsapp_number ?: null,
        ]);
    }

    /**
     * PUT /api/whatsapp-templates/{key}
     */
    public function update(Request $request, string $key): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $def = WhatsAppTemplateService::definition($key);
        if (!$def) {
            return response()->json([
                'success' => false,
                'message' => "Template '{$key}' tidak ditemukan.",
            ], 404);
        }

        $validated = $request->validate([
            'body'       => 'required|string|max:4000',
            'is_enabled' => 'sometimes|boolean',
        ]);

        $body = str_replace(["\r\n", "\r"], "\n", (string) $validated['body']);
        $validationError = WhatsAppTemplateService::validateTemplateBody($key, $body);
        if ($validationError !== null) {
            return response()->json([
                'success' => false,
                'message' => $validationError,
            ], 422);
        }

        $existing = WhatsAppMessageTemplate::where('key', $key)->first();
        $isEnabled = array_key_exists('is_enabled', $validated)
            ? (bool) $validated['is_enabled']
            : ($existing ? (bool) $existing->is_enabled : true);

        if (empty($def['can_disable']) && !$isEnabled) {
            return response()->json([
                'success' => false,
                'message' => 'Template keamanan/login ini tidak dapat dinonaktifkan.',
            ], 422);
        }

        $adminName = $admin->staff_name ?: $admin->name;
        $prevBody = $existing ? (string) $existing->body : (string) $def['default_body'];
        $prevEnabled = $existing ? (bool) $existing->is_enabled : true;

        WhatsAppMessageTemplate::updateOrCreate(
            ['key' => $key],
            [
                'body'            => $body,
                'is_enabled'      => $isEnabled,
                'updated_by'      => $admin->id,
                'updated_by_name' => $adminName,
            ]
        );

        WhatsAppTemplateService::clearCache();

        $changes = [];
        if ($prevBody !== $body) {
            $changes['body'] = [
                'from' => mb_strimwidth($prevBody, 0, 120, '...'),
                'to'   => mb_strimwidth($body, 0, 120, '...'),
            ];
        }
        if ($prevEnabled !== $isEnabled) {
            $changes['is_enabled'] = [
                'from' => $prevEnabled ? 'aktif' : 'nonaktif',
                'to'   => $isEnabled ? 'aktif' : 'nonaktif',
            ];
        }

        UserAuditLog::record(
            $admin,
            null,
            'wa_template_updated',
            $changes ?: ['key' => $key],
            customTargetName: "Template WA: {$def['name_id']} ({$key})"
        );

        return response()->json([
            'success'  => true,
            'message'  => "Template \"{$def['name_id']}\" berhasil disimpan.",
            'template' => WhatsAppTemplateService::formatItemForAdmin($key),
        ]);
    }

    /**
     * PATCH /api/whatsapp-templates/{key}/toggle
     */
    public function toggle(Request $request, string $key): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $def = WhatsAppTemplateService::definition($key);
        if (!$def) {
            return response()->json([
                'success' => false,
                'message' => "Template '{$key}' tidak ditemukan.",
            ], 404);
        }

        $validated = $request->validate([
            'is_enabled' => 'required|boolean',
        ]);
        $isEnabled = (bool) $validated['is_enabled'];

        if (empty($def['can_disable']) && !$isEnabled) {
            return response()->json([
                'success' => false,
                'message' => 'Template keamanan/login ini tidak dapat dinonaktifkan.',
            ], 422);
        }

        $existing = WhatsAppMessageTemplate::where('key', $key)->first();
        $adminName = $admin->staff_name ?: $admin->name;
        $prevEnabled = $existing ? (bool) $existing->is_enabled : true;

        WhatsAppMessageTemplate::updateOrCreate(
            ['key' => $key],
            [
                'body'            => $existing ? $existing->body : (string) $def['default_body'],
                'is_enabled'      => $isEnabled,
                'updated_by'      => $admin->id,
                'updated_by_name' => $adminName,
            ]
        );

        WhatsAppTemplateService::clearCache();

        UserAuditLog::record(
            $admin,
            null,
            'wa_template_toggled',
            [
                'is_enabled' => [
                    'from' => $prevEnabled ? 'aktif' : 'nonaktif',
                    'to'   => $isEnabled ? 'aktif' : 'nonaktif',
                ],
            ],
            customTargetName: "Template WA: {$def['name_id']} ({$key})"
        );

        return response()->json([
            'success'  => true,
            'message'  => $isEnabled
                ? "Notifikasi WA \"{$def['name_id']}\" diaktifkan."
                : "Notifikasi WA \"{$def['name_id']}\" dinonaktifkan.",
            'template' => WhatsAppTemplateService::formatItemForAdmin($key),
        ]);
    }

    /**
     * POST /api/whatsapp-templates/{key}/reset
     */
    public function reset(Request $request, string $key): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $def = WhatsAppTemplateService::definition($key);
        if (!$def) {
            return response()->json([
                'success' => false,
                'message' => "Template '{$key}' tidak ditemukan.",
            ], 404);
        }

        WhatsAppMessageTemplate::where('key', $key)->delete();
        WhatsAppTemplateService::clearCache();

        UserAuditLog::record(
            $admin,
            null,
            'wa_template_reset',
            ['key' => $key, 'action' => 'reset_to_default'],
            customTargetName: "Template WA: {$def['name_id']} ({$key})"
        );

        return response()->json([
            'success'  => true,
            'message'  => "Template \"{$def['name_id']}\" dikembalikan ke format bawaan.",
            'template' => WhatsAppTemplateService::formatItemForAdmin($key),
        ]);
    }

    /**
     * POST /api/whatsapp-templates/reset-all
     */
    public function resetAll(Request $request): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $count = WhatsAppMessageTemplate::query()->delete();
        WhatsAppTemplateService::clearCache();

        UserAuditLog::record(
            $admin,
            null,
            'wa_templates_reset_all',
            ['reset_count' => $count],
            customTargetName: 'Semua Template Pesan WA'
        );

        $data = WhatsAppTemplateService::allForAdmin();

        return response()->json([
            'success'   => true,
            'message'   => "Seluruh template pesan WA berhasil dikembalikan ke format bawaan ({$count} diubah).",
            'templates' => $data['templates'],
        ]);
    }

    /**
     * POST /api/whatsapp-templates/{key}/test-send
     */
    public function testSend(Request $request, string $key): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $def = WhatsAppTemplateService::definition($key);
        if (!$def) {
            return response()->json([
                'success' => false,
                'message' => "Template '{$key}' tidak ditemukan.",
            ], 404);
        }

        $validated = $request->validate([
            'body' => 'nullable|string|max:4000',
        ]);

        $phone = trim((string) ($admin->whatsapp_number ?? ''));
        if ($phone === '' || !TicketNotificationService::isValidIndonesianMobile($phone)) {
            return response()->json([
                'success' => false,
                'message' => 'Nomor WhatsApp Anda belum diatur atau tidak valid. Lengkapi di halaman Profil terlebih dahulu.',
            ], 422);
        }

        $draftBody = isset($validated['body']) && trim((string) $validated['body']) !== ''
            ? str_replace(["\r\n", "\r"], "\n", (string) $validated['body'])
            : null;

        $rendered = WhatsAppTemplateService::renderPreview($key, $draftBody);
        $previewMsg = "🧪 *[TES PREVIEW TEMPLATE — {$def['name_id']}]*\n\n" . $rendered;

        $res = TicketNotificationService::sendWhatsAppDetailed($phone, $previewMsg);
        if ($res['ok']) {
            return response()->json([
                'success' => true,
                'message' => "Contoh pesan berhasil dikirim ke WhatsApp Anda (+{$phone}).",
            ]);
        }

        $rawErrLower = strtolower((string) ($res['error'] ?? ''));
        $isBotOffline = empty($res['permanent']) && (
            ($res['status'] ?? null) === 503
            || ($res['status'] ?? null) === null
            || str_contains($rawErrLower, 'curl error 7')
            || str_contains($rawErrLower, 'connection refused')
            || str_contains($rawErrLower, 'could not connect')
            || str_contains($rawErrLower, 'not connected')
            || str_contains($rawErrLower, 'socket closed')
            || str_contains($rawErrLower, 'offline')
        );

        $friendlyErr = TicketNotificationService::humanizeDeliveryError($res['error'] ?? null, $res['status'] ?? null);
        return response()->json([
            'success'     => false,
            'bot_offline' => $isBotOffline,
            'message'     => "Gagal mengirim tes ke WhatsApp: {$friendlyErr}.",
        ], 200);
    }

    /**
     * POST /api/bot/render-template (Bot-only via X-Bot-Key)
     */
    public function botRender(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'key'  => 'required|string|in:bot_number_changed',
            'vars' => 'nullable|array',
        ]);

        $key = (string) $validated['key'];
        $vars = is_array($validated['vars'] ?? null) ? $validated['vars'] : [];
        $enabled = WhatsAppTemplateService::isEnabled($key);

        if (!$enabled) {
            return response()->json([
                'success' => true,
                'enabled' => false,
                'message' => null,
            ]);
        }

        $message = WhatsAppTemplateService::render($key, $vars, ignoreDisabled: true);

        return response()->json([
            'success' => true,
            'enabled' => true,
            'message' => $message,
        ]);
    }
}
