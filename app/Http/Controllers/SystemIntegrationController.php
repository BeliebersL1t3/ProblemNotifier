<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\UserAuditLog;
use App\Services\AuditSheetService;
use App\Services\GoogleServiceAccountManager;
use App\Services\SystemIntegrationService;
use App\Services\SystemSettingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SystemIntegrationController extends Controller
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
     * GET /api/system-integration/overview
     */
    public function overview(
        Request $request,
        SystemIntegrationService $integrationService,
        GoogleServiceAccountManager $googleManager,
        SystemSettingsService $settingsService,
        AuditSheetService $auditSheetService
    ): JsonResponse {
        if (!$this->ensureAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        return response()->json(array_merge(
            ['success' => true],
            $integrationService->getHealthOverview($googleManager, $settingsService, $auditSheetService)
        ));
    }

    /**
     * GET /api/system-integration/wa-groups
     */
    public function getWaGroups(Request $request, SystemIntegrationService $integrationService): JsonResponse
    {
        if (!$this->ensureAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        return response()->json([
            'success'   => true,
            'wa_groups' => $integrationService->getWhatsAppGroupsState(),
        ]);
    }

    /**
     * POST /api/system-integration/wa-groups
     */
    public function saveWaGroups(Request $request, SystemIntegrationService $integrationService): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $validated = $request->validate([
            'general_group_id'  => 'nullable|string|max:120',
            'department_groups' => 'nullable|array',
        ]);

        $result = $integrationService->saveWhatsAppGroupMapping(
            $validated['general_group_id'] ?? null,
            is_array($validated['department_groups'] ?? null) ? $validated['department_groups'] : [],
            $admin
        );

        return response()->json($result, !empty($result['success']) ? 200 : 422);
    }

    /**
     * POST /api/system-integration/wa-groups/test
     */
    public function testWaGroup(Request $request, SystemIntegrationService $integrationService): JsonResponse
    {
        if (!$this->ensureAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $validated = $request->validate([
            'group_id' => 'required|string|max:120',
            'label'    => 'nullable|string|max:80',
        ]);

        $result = $integrationService->testPingGroup(
            (string) $validated['group_id'],
            (string) ($validated['label'] ?? 'Grup')
        );

        return response()->json($result, !empty($result['success']) ? 200 : 422);
    }

    /**
     * POST /api/system-integration/escalation-phones
     */
    public function saveEscalationPhones(Request $request, SystemSettingsService $settingsService): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $validated = $request->validate([
            'phones' => 'present|array|max:10',
            'phones.*' => 'nullable|string|max:30',
        ]);

        $previous = $settingsService->getOwnerWhatsAppPhones();
        $saved = $settingsService->setOwnerWhatsAppPhones($validated['phones']);

        UserAuditLog::record(
            $admin,
            null,
            'escalation_phones_updated',
            [
                'before' => $previous,
                'after'  => $saved,
            ],
            customTargetName: 'Nomor WA Eskalasi 3 Jam'
        );

        return response()->json([
            'success'    => true,
            'message'    => count($saved) > 0
                ? 'Nomor WhatsApp eskalasi 3 jam berhasil disimpan (' . count($saved) . ' nomor).'
                : 'Daftar nomor WA eskalasi dikosongkan (peringatan eskalasi 3 jam ke owner dilewati).',
            'escalation' => [
                'phones' => $saved,
                'source' => $settingsService->getOwnerWhatsAppSource(),
            ],
        ]);
    }

    /**
     * POST /api/system-integration/escalation-phones/test
     */
    public function testEscalationPhones(
        Request $request,
        SystemIntegrationService $integrationService,
        SystemSettingsService $settingsService
    ): JsonResponse {
        if (!$this->ensureAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $phones = $settingsService->getOwnerWhatsAppPhones();
        $result = $integrationService->testEscalationPhones($phones);

        return response()->json($result, !empty($result['success']) ? 200 : 422);
    }

    /**
     * POST /api/system-integration/audit-sheet
     */
    public function updateAuditSheet(
        Request $request,
        AuditSheetService $auditSheetService,
        GoogleServiceAccountManager $googleManager
    ): JsonResponse {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json(['success' => false, 'message' => 'Akses ditolak. Khusus Administrator.'], 403);
        }

        $validated = $request->validate([
            'url' => 'required|string|max:500',
        ]);

        $previousId = $auditSheetService->getSpreadsheetId();
        $newId = $auditSheetService->setSpreadsheetId((string) $validated['url']);

        if (!$newId) {
            return response()->json([
                'success' => false,
                'message' => 'URL atau ID Google Spreadsheet tidak valid.',
            ], 422);
        }

        UserAuditLog::record(
            $admin,
            null,
            'audit_spreadsheet_updated',
            [
                'before_id' => $previousId !== '' ? $previousId : '(Belum Ada)',
                'after_id'  => $newId,
            ],
            customTargetName: 'Google Audit Spreadsheet'
        );

        $report = $googleManager->checkAllSheetsAccess();

        return response()->json([
            'success'       => true,
            'message'       => 'Link Audit Trail Spreadsheet berhasil diperbarui & izin akses telah diperiksa.',
            'audit_source'  => $auditSheetService->getSpreadsheetSource(),
            'credentials'   => $googleManager->getCredentialsSummary(),
            'access_report' => $report,
        ]);
    }
}
