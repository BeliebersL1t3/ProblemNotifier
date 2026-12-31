<?php

use App\Http\Controllers\ApprovalTicketController;
use App\Http\Controllers\Auth\EmailUpdateController;
use App\Http\Controllers\BotControlController;
use App\Http\Controllers\DepartmentController;
use App\Http\Controllers\GoogleIntegrationController;
use App\Http\Controllers\LeanController;
use App\Http\Controllers\SystemIntegrationController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\PushSubscriptionController;
use App\Http\Controllers\TelunasWifiBypassController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\WhatsAppTemplateController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/', [LeanController::class, 'index'])
    ->middleware(['auth', 'active'])
    ->name('dashboard');

Route::get('/csrf-token', function () {
    return response()->json([
        'csrf_token' => csrf_token(),
    ]);
})->middleware('throttle:csrf-refresh')->name('csrf.token');

// Legacy /dashboard deep links (Web Push / old bookmarks) redirect seamlessly to official '/' tracker
Route::get('/dashboard', function (Request $request) {
    $qs = $request->getQueryString();
    return redirect($qs ? '/?' . $qs : '/');
})->middleware(['auth', 'active']);

Route::middleware(['auth', 'active'])->group(function () {
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::patch('/profile/whatsapp', [ProfileController::class, 'updateWhatsApp'])
        ->middleware('throttle:notification-actions')
        ->name('profile.whatsapp');
    Route::patch('/profile/notification-preferences', [ProfileController::class, 'updateNotificationPreferences'])->name('profile.notificationPreferences');
    Route::post('/profile/avatar', [ProfileController::class, 'updateAvatar'])
        ->middleware('throttle:notification-actions')
        ->name('profile.avatar.update');
    Route::delete('/profile/avatar', [ProfileController::class, 'destroyAvatar'])->name('profile.avatar.destroy');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');
    Route::get('/users', [UserController::class, 'index'])->name('users.index');
    Route::get('/users/employee-sheet-config', [UserController::class, 'getEmployeeSheetConfig']);
    Route::post('/users/employee-sheet-config', [UserController::class, 'updateEmployeeSheetConfig']);
    Route::post('/users/sync-sheet', [UserController::class, 'syncEmployeeSheet'])->middleware('throttle:sheets-sync');
    Route::post('/users/export-sheet', [UserController::class, 'exportEmployeeSheet'])->middleware('throttle:sheets-sync');

    // Approval Tickets (controlled by config('telunas.approval_tickets_enabled', false))
    Route::get('/tickets', [ApprovalTicketController::class, 'index'])->name('tickets.index');
    Route::redirect('/approvals', '/tickets');
    Route::get('/tickets/export-data', [ApprovalTicketController::class, 'exportData'])->name('tickets.exportData');
    Route::post('/tickets/sync-sheet', [ApprovalTicketController::class, 'syncSheet'])
        ->middleware('throttle:sheets-sync')
        ->name('tickets.syncSheet');
    Route::post('/tickets/whatsapp', [ApprovalTicketController::class, 'storeWhatsappTicket'])
        ->middleware('throttle:notification-actions')
        ->name('tickets.whatsapp');
    Route::post('/tickets/password', [ApprovalTicketController::class, 'storePasswordResetTicket'])
        ->middleware('throttle:notification-actions')
        ->name('tickets.password');
    Route::post('/tickets/department-transfer', [ApprovalTicketController::class, 'storeDepartmentTransferTicket'])
        ->middleware('throttle:notification-actions')
        ->name('tickets.departmentTransfer');
    Route::post('/tickets/name-change', [ApprovalTicketController::class, 'storeNameChangeTicket'])
        ->middleware('throttle:notification-actions')
        ->name('tickets.nameChange');
    Route::post('/tickets/{id}/hod-action', [ApprovalTicketController::class, 'hodAction'])->name('tickets.hodAction');
    Route::post('/tickets/{id}/admin-action', [ApprovalTicketController::class, 'adminAction'])->name('tickets.adminAction');
    Route::post('/tickets/check-whatsapp', [ApprovalTicketController::class, 'checkWhatsAppNumber'])
        ->middleware('throttle:notification-actions')
        ->name('tickets.checkWhatsApp');

    // Dashboard Notifications Center
    Route::get('/notifications', [NotificationController::class, 'getNotifications'])->name('notifications.index');
    Route::post('/notifications/{id}/read', [NotificationController::class, 'markAsRead'])->name('notifications.read');
    Route::post('/notifications/read-all', [NotificationController::class, 'markAllAsRead'])->name('notifications.readAll');

    // Bot Status & Lifecycle Control (Admin Only for lifecycle actions)
    Route::get('/bot/status', [BotControlController::class, 'getBotStatus'])->name('bot.status');
    Route::post('/api/bot/start', [BotControlController::class, 'startBot'])->middleware('throttle:60,1');
    Route::post('/api/bot/stop', [BotControlController::class, 'stopBot'])->middleware('throttle:60,1');
    Route::post('/api/bot/restart', [BotControlController::class, 'restartBot'])->middleware('throttle:60,1');
    Route::get('/api/bot/logs', [BotControlController::class, 'getBotLogs'])->middleware('throttle:120,1');
    Route::get('/api/bot/auth-state', [BotControlController::class, 'getBotAuthState'])->middleware('throttle:120,1');
    Route::get('/api/bot/auth-stats', [BotControlController::class, 'getBotAuthStats'])->middleware('throttle:120,1');
    Route::post('/api/bot/cleanup', [BotControlController::class, 'cleanupBotAuth'])->middleware('throttle:30,1');
    Route::post('/api/bot/pair-phone', [BotControlController::class, 'pairBotPhone'])->middleware('throttle:30,1');
    Route::post('/api/bot/unlink', [BotControlController::class, 'unlinkBot'])->middleware('throttle:30,1');
    Route::get('/api/bot/public-contact', [BotControlController::class, 'getPublicBotContact'])->middleware('throttle:120,1');
});

// Telunas Issue Tracker API Endpoints
Route::prefix('api')->group(function () {
    // Strictly Bot-Only Endpoints
    Route::middleware('bot.key')->group(function () {
        Route::get('/staff-directory', [ProfileController::class, 'staffDirectory']);
    });

    // Bot Status endpoint accessible by Logged-in Web Users OR Authenticated WhatsApp Bot
    Route::middleware('bot.or.auth')->group(function () {
        Route::get('/bot/status', [BotControlController::class, 'getBotStatus']);
    });

    // Admin User Management, Audit Logs & Web Push Notifications
    Route::middleware(['auth', 'active'])->group(function () {
        Route::get('/users', [UserController::class, 'index']);
        Route::post('/users', [UserController::class, 'store']);
        Route::post('/users/batch-permissions', [UserController::class, 'batchUpdatePermissions']);
        Route::match(['post', 'delete'], '/users/batch-destroy', [UserController::class, 'batchDestroy']);
        Route::post('/users/batch-restore', [UserController::class, 'batchRestore']);

        // Employee Google Spreadsheet Master Sync (Option B) - Static routes first!
        Route::get('/users/employee-sheet-config', [UserController::class, 'getEmployeeSheetConfig']);
        Route::post('/users/employee-sheet-config', [UserController::class, 'updateEmployeeSheetConfig']);
        Route::post('/users/sync-sheet', [UserController::class, 'syncEmployeeSheet'])->middleware('throttle:sheets-sync');
        Route::post('/users/export-sheet', [UserController::class, 'exportEmployeeSheet'])->middleware('throttle:sheets-sync');

        Route::get('/user-audit-logs', [UserController::class, 'auditLogs']);
        Route::post('/user-audit-logs/sync-sheet', [UserController::class, 'syncAuditSheet'])->middleware('throttle:sheets-sync');

        // WhatsApp Message Templates Customization (Admin Only) - Static route first!
        Route::get('/whatsapp-templates', [WhatsAppTemplateController::class, 'index']);
        Route::post('/whatsapp-templates/reset-all', [WhatsAppTemplateController::class, 'resetAll']);
        Route::put('/whatsapp-templates/{key}', [WhatsAppTemplateController::class, 'update']);
        Route::patch('/whatsapp-templates/{key}/toggle', [WhatsAppTemplateController::class, 'toggle']);
        Route::post('/whatsapp-templates/{key}/reset', [WhatsAppTemplateController::class, 'reset']);
        Route::post('/whatsapp-templates/{key}/test-send', [WhatsAppTemplateController::class, 'testSend'])
            ->middleware('throttle:notification-actions');

        // Departments & Subdivisions Management (Admin Only)
        Route::get('/departments', [DepartmentController::class, 'index']);
        Route::post('/departments', [DepartmentController::class, 'store']);
        Route::put('/departments/{department}', [DepartmentController::class, 'update']);
        Route::delete('/departments/{department}', [DepartmentController::class, 'destroy']);
        Route::post('/departments/{department}/subdivisions', [DepartmentController::class, 'addSubdivision']);
        Route::patch('/departments/{department}/subdivisions', [DepartmentController::class, 'renameSubdivision']);
        Route::delete('/departments/{department}/subdivisions', [DepartmentController::class, 'removeSubdivision']);
        Route::post('/user-audit-logs/reconcile-sheet', [UserController::class, 'reconcileAuditSheet'])->middleware('throttle:sheets-auto');

        // Google Service Account & Sheet Editor Permission Checker (Admin Only)
        Route::get('/google-integration/status', [GoogleIntegrationController::class, 'status']);
        Route::post('/google-integration/check-sheets', [GoogleIntegrationController::class, 'checkSheets'])->middleware('throttle:sheets-sync');
        Route::post('/google-integration/credentials', [GoogleIntegrationController::class, 'updateCredentials'])->middleware('throttle:10,1');
        Route::post('/google-integration/credentials/rollback', [GoogleIntegrationController::class, 'rollbackCredentials'])->middleware('throttle:10,1');

        // System Health, WhatsApp Group Mapping, Escalation Numbers & Audit Sheet Switcher (Admin Only)
        Route::get('/system-integration/overview', [SystemIntegrationController::class, 'overview']);
        Route::get('/system-integration/wa-groups', [SystemIntegrationController::class, 'getWaGroups']);
        Route::post('/system-integration/wa-groups', [SystemIntegrationController::class, 'saveWaGroups'])->middleware('throttle:30,1');
        Route::post('/system-integration/wa-groups/test', [SystemIntegrationController::class, 'testWaGroup'])->middleware('throttle:notification-actions');
        Route::post('/system-integration/escalation-phones', [SystemIntegrationController::class, 'saveEscalationPhones'])->middleware('throttle:30,1');
        Route::post('/system-integration/escalation-phones/test', [SystemIntegrationController::class, 'testEscalationPhones'])->middleware('throttle:notification-actions');
        Route::post('/system-integration/audit-sheet', [SystemIntegrationController::class, 'updateAuditSheet'])->middleware('throttle:sheets-sync');

        // Wildcard numeric ID routes
        Route::match(['put', 'patch', 'post'], '/users/{id}', [UserController::class, 'update'])->whereNumber('id');
        Route::delete('/users/{id}', [UserController::class, 'destroy'])->whereNumber('id');
        Route::post('/users/{id}/restore', [UserController::class, 'restore'])->whereNumber('id');
        Route::post('/users/{id}/reset-password', [UserController::class, 'resetPassword'])->whereNumber('id');
        Route::post('/users/{id}/toggle-hod', [UserController::class, 'toggleHod'])->whereNumber('id');

        // Web Push Subscriptions & Mobile Pop-up Notifications
        Route::get('/push-subscriptions/vapid-public-key', [PushSubscriptionController::class, 'getVapidPublicKey']);
        Route::post('/push-subscriptions', [PushSubscriptionController::class, 'subscribe']);
        Route::post('/push-subscriptions/delete', [PushSubscriptionController::class, 'unsubscribe']);
        Route::post('/push-subscriptions/test', [PushSubscriptionController::class, 'sendTest'])->middleware('throttle:notification-actions');
    });
});

// Telunas Wi-Fi Restriction & Leader Bypass Routes
Route::get('/telunas-wifi-required', [TelunasWifiBypassController::class, 'show'])->name('telunas.wifi.required');
Route::post('/telunas-wifi-bypass', [TelunasWifiBypassController::class, 'verify'])->middleware('throttle:5,1')->name('telunas.wifi.bypass');

// Official Issue Tracker Routes — Mandatory Authentication & Active Account
Route::middleware(['auth', 'active'])->group(function () {
    Route::get('/lapangan', [LeanController::class, 'index'])->name('lean.index');
    Route::get('/lapangan/peta', [LeanController::class, 'map'])->name('lean.map');
    Route::get('/lapangan/analisis', [LeanController::class, 'analytics'])->name('lean.analytics');
    Route::get('/lapangan/issues-version', [LeanController::class, 'issuesVersion'])->name('lean.issues.version');
    Route::redirect('/peta', '/lapangan/peta');
    Route::redirect('/analisis', '/lapangan/analisis');
    Route::middleware('throttle:issue-mutations')->group(function () {
        Route::post('/lapangan/issues', [LeanController::class, 'store'])->name('lean.store');
        Route::post('/lapangan/issues/{issue}/edit', [LeanController::class, 'updateByReporter'])->name('lean.edit');
        Route::post('/lapangan/issues/{issue}/claim', [LeanController::class, 'claim'])->name('lean.claim');
        Route::post('/lapangan/issues/{issue}/progress', [LeanController::class, 'updateProgress'])->name('lean.progress');
        Route::post('/lapangan/issues/{issue}/pending', [LeanController::class, 'pending'])->name('lean.pending');
        Route::post('/lapangan/issues/{issue}/resolve', [LeanController::class, 'resolve'])->name('lean.resolve');
        Route::post('/lapangan/issues/{issue}/reopen', [LeanController::class, 'reopen'])->name('lean.reopen');
        Route::post('/lapangan/issues/{issue}/transfer', [LeanController::class, 'transfer'])->name('lean.transfer');
        Route::post('/lapangan/issues/{issue}/transfer/accept', [LeanController::class, 'acceptTransfer'])->name('lean.transfer.accept');
        Route::post('/lapangan/issues/{issue}/transfer/reject', [LeanController::class, 'rejectTransfer'])->name('lean.transfer.reject');
        Route::post('/lapangan/issues/{issue}/transfer/cancel', [LeanController::class, 'cancelTransfer'])->name('lean.transfer.cancel');
        Route::post('/lapangan/issues/{issue}/pin', [LeanController::class, 'updateLocationPin'])->name('lean.pin');
        Route::post('/lapangan/issues/{issue}/request-delete', [LeanController::class, 'requestDelete'])->name('lean.requestDelete');
        Route::post('/lapangan/issues/{issue}/reject-delete-request', [LeanController::class, 'rejectDeleteRequest'])->name('lean.rejectDeleteRequest');
        Route::delete('/lapangan/issues/{issue}', [LeanController::class, 'destroy'])->name('lean.destroy');
    });
    Route::post('/lapangan/issues/{issue}/notifications/{notification}/retry', [LeanController::class, 'retryReporterNotification'])
        ->middleware('throttle:30,1')
        ->name('lean.notifications.retry');
    Route::post('/lapangan/sync-sheets', [LeanController::class, 'syncGoogleSheets'])
        ->middleware('throttle:sheets-sync')
        ->name('lean.sync.sheets');
    Route::post('/lapangan/auto-sync', [LeanController::class, 'autoSyncSheets'])
        ->middleware('throttle:sheets-auto')
        ->name('lean.auto.sync');
    Route::get('/lapangan/spreadsheets', [LeanController::class, 'getSpreadsheetsConfig'])->name('lean.spreadsheets.index');
    Route::post('/lapangan/spreadsheets/connect', [LeanController::class, 'connectSpreadsheet'])
        ->middleware('throttle:sheets-sync')
        ->name('lean.spreadsheets.connect');
    Route::post('/lapangan/spreadsheets/pull-edits', [LeanController::class, 'pullSpreadsheetEdits'])
        ->middleware('throttle:sheets-sync')
        ->name('lean.spreadsheets.pullEdits');
    Route::get('/lapangan/spreadsheets/drift-status', [LeanController::class, 'getSpreadsheetDriftStatus'])
        ->middleware('throttle:sheets-auto')
        ->name('lean.spreadsheets.driftStatus');
});

// Dedicated API endpoints for WhatsApp Bot V2 (Strictly protected by X-Bot-Key)
Route::middleware(['bot.key', 'throttle:bot-api'])->group(function () {
    Route::get('/api/lean/issues', [LeanController::class, 'apiIndex'])->name('lean.api.index');
    Route::post('/api/lean/issues', [LeanController::class, 'apiStore'])->name('lean.api.store');
    Route::post('/api/lean/issues/{id}/claim', [LeanController::class, 'apiClaim'])->name('lean.api.claim');
    Route::post('/api/lean/issues/{id}/resolve', [LeanController::class, 'apiResolve'])->name('lean.api.resolve');
    Route::post('/api/lean/issues/{id}/transfer', [LeanController::class, 'apiTransfer'])->name('lean.api.transfer');
    Route::post('/api/lean/issues/{id}/pending', [LeanController::class, 'apiPending'])->name('lean.api.pending');
    Route::post('/api/lean/notifications/flush-pending', [LeanController::class, 'apiFlushPendingNotifications'])->name('lean.api.notifications.flush');
    Route::post('/api/bot/render-template', [WhatsAppTemplateController::class, 'botRender'])->name('bot.render-template');
    Route::get('/api/bot/departments', [DepartmentController::class, 'botCatalog'])->name('bot.departments');
});

require __DIR__.'/auth.php';


