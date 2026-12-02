<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Jobs\SendMonthlyFinanceReportJob;
use App\Services\AuditLogger;
use App\Services\FinanceReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class FinanceController extends Controller
{
    public function __construct(
        private readonly FinanceReportService $financeService,
        private readonly AuditLogger $audit,
    ) {}

    public function ledger(Request $request): JsonResponse
    {
        $query = $this->financeService->buildLedgerQuery($request);
        $summary = $this->financeService->getLedgerSummary($query);

        $allowedSorts = ['id', 'started_at', 'duration_seconds', 'cost_amount', 'revenue_amount', 'profit_amount'];
        $sortBy = in_array($request->string('sort_by')->toString(), $allowedSorts, true)
            ? $request->string('sort_by')->toString()
            : 'started_at';
        $sortDir = strtolower($request->string('sort_dir')->toString()) === 'asc' ? 'asc' : 'desc';

        $perPage = max(1, min(100, $request->integer('per_page', 20)));
        $paginator = $query->orderBy($sortBy, $sortDir)->paginate($perPage);

        return response()->json([
            'summary' => $summary,
            'data' => $paginator->items(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ]);
    }

    public function exportLedger(Request $request): StreamedResponse
    {
        $query = $this->financeService->buildLedgerQuery($request)->orderBy('id');

        return response()->streamDownload(function () use ($query): void {
            $handle = fopen('php://output', 'w');
            fputcsv($handle, [
                'ID',
                'Call UUID',
                'Organization',
                'Agent',
                'Direction',
                'Call Type',
                'From Number',
                'To Number',
                'Status',
                'Duration (s)',
                'Cost ($)',
                'Revenue ($)',
                'Profit/Loss ($)',
                'Credits Used',
                'Started At',
            ]);

            $query->chunkById(1000, function ($transactions) use ($handle): void {
                foreach ($transactions as $tx) {
                    fputcsv($handle, [
                        $tx->id,
                        $tx->call_uuid,
                        $tx->organization?->name ?? '',
                        $tx->agent?->name ?? '',
                        $tx->direction->value,
                        $tx->call_type->value,
                        $tx->from_number ?? '',
                        $tx->to_number ?? '',
                        $tx->status->value,
                        $tx->duration_seconds,
                        $tx->cost_amount,
                        $tx->revenue_amount,
                        $tx->profit_amount,
                        $tx->credits_used,
                        $tx->started_at?->toIso8601String() ?? '',
                    ]);
                }
            });

            fclose($handle);
        }, 'finance-call-ledger.csv', [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    public function organizations(Request $request): JsonResponse
    {
        $paginator = $this->financeService->getOrganizationTotals($request);

        return response()->json($paginator);
    }

    public function dispatchMonthlyReport(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'month' => ['nullable', 'date_format:Y-m'],
            'recipients' => ['nullable', 'array', 'max:20'],
            'recipients.*' => ['required', 'email'],
        ]);

        SendMonthlyFinanceReportJob::dispatch(
            $validated['month'] ?? null,
            $validated['recipients'] ?? null,
        );

        $this->audit->log('finance.monthly_report_queued', null, null, $validated);

        return response()->json([
            'message' => 'Monthly finance summary email has been queued.',
        ], Response::HTTP_ACCEPTED);
    }
}
