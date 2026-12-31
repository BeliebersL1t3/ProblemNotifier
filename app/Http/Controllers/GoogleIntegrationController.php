<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\GoogleServiceAccountManager;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GoogleIntegrationController extends Controller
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
     * GET /api/google-integration/status
     * Returns safe credentials metadata + cached permission report (or refreshes live when ?refresh=1).
     */
    public function status(Request $request, GoogleServiceAccountManager $manager): JsonResponse
    {
        if (!$this->ensureAdmin($request)) {
            return response()->json([
                'success' => false,
                'message' => 'Hanya Administrator yang dapat mengakses konfigurasi Integrasi Google.',
            ], 403);
        }

        $report = $request->boolean('refresh')
            ? $manager->checkAllSheetsAccess()
            : $manager->getCachedAccessReport();

        return response()->json([
            'success'       => true,
            'credentials'   => $manager->getCredentialsSummary(),
            'access_report' => $report,
        ]);
    }

    /**
     * POST /api/google-integration/check-sheets
     * Performs a live zero-impact Editor probe across every connected Google Spreadsheet.
     */
    public function checkSheets(Request $request, GoogleServiceAccountManager $manager): JsonResponse
    {
        if (!$this->ensureAdmin($request)) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $report = $manager->checkAllSheetsAccess();

        return response()->json([
            'success'       => true,
            'credentials'   => $manager->getCredentialsSummary(),
            'access_report' => $report,
        ]);
    }

    /**
     * POST /api/google-integration/credentials
     * Validates, live-verifies OAuth, backs up previous JSON, replaces active Service Account key,
     * and immediately checks Editor access across all configured spreadsheets.
     */
    public function updateCredentials(Request $request, GoogleServiceAccountManager $manager): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $request->validate([
            'credentials_file' => 'nullable|file|max:100',
            'credentials_json' => 'nullable|string|max:65536',
        ]);

        $rawJson = '';
        if ($request->hasFile('credentials_file')) {
            $file = $request->file('credentials_file');
            $content = $file ? @file_get_contents($file->getRealPath()) : false;
            if ($content === false) {
                return response()->json([
                    'success' => false,
                    'message' => 'Gagal membaca file JSON yang diunggah.',
                ], 422);
            }
            $rawJson = $content;
        } else {
            $rawJson = (string) $request->input('credentials_json', '');
        }

        if (trim($rawJson) === '') {
            return response()->json([
                'success' => false,
                'message' => 'Unggah file .json Service Account atau tempel isi JSON terlebih dahulu.',
            ], 422);
        }

        $result = $manager->replaceCredentials($rawJson, $admin);
        if (empty($result['success'])) {
            return response()->json($result, 422);
        }

        return response()->json($result);
    }

    /**
     * POST /api/google-integration/credentials/rollback
     * Restores the previous backed-up Google Service Account JSON file.
     */
    public function rollbackCredentials(Request $request, GoogleServiceAccountManager $manager): JsonResponse
    {
        $admin = $this->ensureAdmin($request);
        if (!$admin) {
            return response()->json([
                'success' => false,
                'message' => 'Akses ditolak. Khusus Administrator.',
            ], 403);
        }

        $result = $manager->rollbackCredentials($admin);
        if (empty($result['success'])) {
            return response()->json($result, 422);
        }

        return response()->json($result);
    }
}
