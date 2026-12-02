<?php

use App\Http\Controllers\Api\V1\AgentController;
use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\CampaignController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\FinanceController;
use App\Http\Controllers\Api\V1\OrganizationController;
use App\Http\Controllers\Api\V1\PackageController;
use App\Http\Controllers\Api\V1\PaymentController;
use App\Http\Controllers\Api\V1\StaffController;
use App\Http\Controllers\Api\V1\StripeWebhookController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    // Public Auth, Shareable Checkout & Webhook Routes
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::post('/auth/2fa/verify', [AuthController::class, 'verifyTwoFactor']);
    Route::post('/webhooks/stripe', [StripeWebhookController::class, 'handle']);
    Route::get('/checkout/{purchase}', [PaymentController::class, 'showPublicCheckout']);
    Route::post('/checkout/{purchase}/pay', [PaymentController::class, 'completePublicCheckout']);

    // Authenticated Admin Staff Routes
    Route::middleware(['auth:sanctum', 'active.admin'])->group(function (): void {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::post('/auth/2fa/setup', [AuthController::class, 'setupTwoFactor']);
        Route::post('/auth/2fa/confirm', [AuthController::class, 'confirmTwoFactor']);
        Route::post('/auth/2fa/disable', [AuthController::class, 'disableTwoFactor']);

        // Dashboard
        Route::get('/dashboard', [DashboardController::class, 'index'])
            ->middleware('permission:dashboard.view');

        // Staff Management (Super Admin only)
        Route::middleware('permission:staff.manage')->group(function (): void {
            Route::get('/staff', [StaffController::class, 'index']);
            Route::post('/staff', [StaffController::class, 'store']);
            Route::match(['put', 'patch'], '/staff/{staff}', [StaffController::class, 'update']);
        });

        // Organizations
        Route::get('/organizations/export', [OrganizationController::class, 'export'])
            ->middleware('permission:organizations.view');
        Route::get('/organizations', [OrganizationController::class, 'index'])
            ->middleware('permission:organizations.view');
        Route::get('/organizations/{id}', [OrganizationController::class, 'show'])
            ->whereNumber('id')
            ->middleware('permission:organizations.view');

        Route::middleware('permission:organizations.manage')->group(function (): void {
            Route::post('/organizations/bulk-action', [OrganizationController::class, 'bulkAction']);
            Route::post('/organizations', [OrganizationController::class, 'store']);
            Route::match(['put', 'patch'], '/organizations/{id}', [OrganizationController::class, 'update'])->whereNumber('id');
            Route::post('/organizations/{id}/activate', [OrganizationController::class, 'activate'])->whereNumber('id');
            Route::post('/organizations/{id}/deactivate', [OrganizationController::class, 'deactivate'])->whereNumber('id');
            Route::delete('/organizations/{id}', [OrganizationController::class, 'destroy'])->whereNumber('id');
            Route::post('/organizations/{id}/restore', [OrganizationController::class, 'restore'])->whereNumber('id');
        });

        // Agents
        Route::get('/agents', [AgentController::class, 'index'])
            ->middleware('permission:agents.view');
        Route::get('/agents/{agent}', [AgentController::class, 'show'])
            ->middleware('permission:agents.view');

        Route::middleware('permission:agents.manage')->group(function (): void {
            Route::post('/agents', [AgentController::class, 'store']);
            Route::match(['put', 'patch'], '/agents/{agent}', [AgentController::class, 'update']);
            Route::delete('/agents/{agent}', [AgentController::class, 'destroy']);
        });

        // Packages & Purchase History
        Route::get('/packages/purchases', [PackageController::class, 'purchases'])
            ->middleware('permission:packages.view');
        Route::get('/packages', [PackageController::class, 'index'])
            ->middleware('permission:packages.view');
        Route::get('/packages/{package}', [PackageController::class, 'show'])
            ->middleware('permission:packages.view');
        Route::get('/packages/{package}/purchases', [PackageController::class, 'purchases'])
            ->middleware('permission:packages.view');

        Route::middleware('permission:packages.manage')->group(function (): void {
            Route::post('/packages', [PackageController::class, 'store']);
            Route::match(['put', 'patch'], '/packages/{package}', [PackageController::class, 'update']);
            Route::delete('/packages/{package}', [PackageController::class, 'destroy']);
        });

        // Payments & Gateway Credentials
        Route::post('/payments/checkout', [PaymentController::class, 'checkout'])
            ->middleware('permission:payments.checkout');
        Route::get('/payment-gateways', [PaymentController::class, 'gateways'])
            ->middleware('permission:payments.gateways.view');
        Route::get('/payments/webhooks', [PaymentController::class, 'webhookLogs'])
            ->middleware('permission:payments.gateways.view');
        Route::put('/payment-gateways/{provider}', [PaymentController::class, 'updateGateway'])
            ->middleware('permission:payments.gateways.manage');

        // Finance
        Route::middleware('permission:finance.view')->group(function (): void {
            Route::get('/finance/ledger/export', [FinanceController::class, 'exportLedger']);
            Route::get('/finance/ledger', [FinanceController::class, 'ledger']);
            Route::get('/finance/organizations', [FinanceController::class, 'organizations']);
        });
        Route::post('/finance/monthly-report/dispatch', [FinanceController::class, 'dispatchMonthlyReport'])
            ->middleware('permission:finance.report.send');

        // Outbound Calling Campaigns
        Route::get('/campaigns', [CampaignController::class, 'index'])
            ->middleware('permission:campaigns.view');
        Route::get('/campaigns/{campaign}', [CampaignController::class, 'show'])
            ->middleware('permission:campaigns.view');
        Route::get('/campaigns/{campaign}/report', [CampaignController::class, 'report'])
            ->middleware('permission:campaigns.view');

        Route::middleware('permission:campaigns.manage')->group(function (): void {
            Route::post('/campaigns', [CampaignController::class, 'store']);
            Route::post('/campaigns/{campaign}/pause', [CampaignController::class, 'pause']);
            Route::post('/campaigns/{campaign}/resume', [CampaignController::class, 'resume']);
            Route::post('/campaigns/{campaign}/stop', [CampaignController::class, 'stop']);
        });

        // Audit Logs
        Route::get('/audit-logs', [AuditLogController::class, 'index'])
            ->middleware('permission:audit_logs.view');
    });
});
