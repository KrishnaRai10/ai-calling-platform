<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\FinanceReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function __construct(
        private readonly FinanceReportService $financeService,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $months = $request->integer('months', 12);

        return response()->json([
            'data' => $this->financeService->getDashboardStats($months),
        ]);
    }
}
