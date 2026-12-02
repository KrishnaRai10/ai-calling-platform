<?php

namespace App\Services;

use App\Enums\AgentStatus;
use App\Enums\OrganizationStatus;
use App\Models\Agent;
use App\Models\CallTransaction;
use App\Models\Organization;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class FinanceReportService
{
    /**
     * Build dashboard KPIs and monthly revenue vs cost chart in constant query count.
     *
     * @return array<string, mixed>
     */
    public function getDashboardStats(int $months = 12): array
    {
        $months = max(1, min(24, $months));
        $now = CarbonImmutable::now();
        $monthStart = $now->startOfMonth();
        $monthEnd = $now->endOfMonth();
        $chartStart = $now->subMonths($months - 1)->startOfMonth();

        $orgCounts = Organization::query()
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $activeOrgs = (int) ($orgCounts[OrganizationStatus::ACTIVE->value] ?? 0);
        $inactiveOrgs = (int) ($orgCounts[OrganizationStatus::INACTIVE->value] ?? 0);

        $agentCounts = Agent::query()
            ->selectRaw('status, COUNT(*) as total')
            ->groupBy('status')
            ->pluck('total', 'status');

        $activeAgents = (int) ($agentCounts[AgentStatus::ACTIVE->value] ?? 0);
        $inactiveAgents = (int) ($agentCounts[AgentStatus::INACTIVE->value] ?? 0);

        $currentMonthAgg = CallTransaction::query()
            ->whereBetween('started_at', [$monthStart, $monthEnd])
            ->selectRaw('
                COUNT(*) as calls_count,
                COALESCE(SUM(revenue_amount), 0) as total_revenue,
                COALESCE(SUM(cost_amount), 0) as total_cost,
                COALESCE(SUM(profit_amount), 0) as total_profit
            ')
            ->first();

        $revenue = round((float) ($currentMonthAgg->total_revenue ?? 0), 4);
        $cost = round((float) ($currentMonthAgg->total_cost ?? 0), 4);
        $profit = round((float) ($currentMonthAgg->total_profit ?? 0), 4);

        $monthExpr = $this->monthExpression('started_at');
        $monthlyRows = CallTransaction::query()
            ->where('started_at', '>=', $chartStart)
            ->selectRaw("
                {$monthExpr} as month_key,
                COUNT(*) as calls_count,
                COALESCE(SUM(revenue_amount), 0) as revenue,
                COALESCE(SUM(cost_amount), 0) as cost,
                COALESCE(SUM(profit_amount), 0) as profit
            ")
            ->groupByRaw($monthExpr)
            ->orderBy('month_key')
            ->get()
            ->keyBy('month_key');

        $chart = [];
        for ($i = 0; $i < $months; $i++) {
            $cursor = $chartStart->addMonths($i);
            $key = $cursor->format('Y-m');
            $row = $monthlyRows->get($key);

            $chart[] = [
                'month' => $key,
                'label' => $cursor->format('M Y'),
                'calls_count' => (int) ($row->calls_count ?? 0),
                'revenue' => round((float) ($row->revenue ?? 0), 2),
                'cost' => round((float) ($row->cost ?? 0), 2),
                'profit' => round((float) ($row->profit ?? 0), 2),
            ];
        }

        return [
            'organizations' => [
                'active' => $activeOrgs,
                'inactive' => $inactiveOrgs,
                'total' => $activeOrgs + $inactiveOrgs,
            ],
            'agents' => [
                'active' => $activeAgents,
                'inactive' => $inactiveAgents,
                'total' => $activeAgents + $inactiveAgents,
            ],
            'current_month' => [
                'period' => $now->format('Y-m'),
                'calls_count' => (int) ($currentMonthAgg->calls_count ?? 0),
                'revenue' => round($revenue, 2),
                'cost' => round($cost, 2),
                'profit' => round($profit, 2),
                'margin_percent' => $revenue > 0 ? round(($profit / $revenue) * 100, 2) : 0.0,
            ],
            'monthly_chart' => $chart,
        ];
    }

    public function buildLedgerQuery(Request $request): Builder
    {
        $query = CallTransaction::query()
            ->with(['organization:id,name,slug', 'agent:id,name,direction,call_type']);

        if ($request->filled('organization_id')) {
            $query->where('organization_id', $request->integer('organization_id'));
        }

        if ($request->filled('agent_id')) {
            $query->where('agent_id', $request->integer('agent_id'));
        }

        if ($request->filled('campaign_id')) {
            $query->where('campaign_id', $request->integer('campaign_id'));
        }

        if ($request->filled('direction')) {
            $query->where('direction', $request->string('direction')->toString());
        }

        if ($request->filled('call_type')) {
            $query->where('call_type', $request->string('call_type')->toString());
        }

        if ($request->filled('status')) {
            $query->where('status', $request->string('status')->toString());
        }

        $outcome = $request->string('outcome')->toString();
        if ($outcome === 'profit') {
            $query->where('profit_amount', '>', 0);
        } elseif ($outcome === 'loss') {
            $query->where('profit_amount', '<', 0);
        } elseif ($outcome === 'breakeven') {
            $query->where('profit_amount', '=', 0);
        }

        if ($request->filled('date_from')) {
            $query->where('started_at', '>=', CarbonImmutable::parse($request->string('date_from')->toString())->startOfDay());
        }

        if ($request->filled('date_to')) {
            $query->where('started_at', '<=', CarbonImmutable::parse($request->string('date_to')->toString())->endOfDay());
        }

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where(function (Builder $q) use ($search): void {
                $q->where('call_uuid', 'like', "%{$search}%")
                    ->orWhere('from_number', 'like', "%{$search}%")
                    ->orWhere('to_number', 'like', "%{$search}%")
                    ->orWhereHas('organization', fn (Builder $oq) => $oq->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('agent', fn (Builder $aq) => $aq->where('name', 'like', "%{$search}%"));
            });
        }

        return $query;
    }

    /**
     * @return array<string, mixed>
     */
    public function getLedgerSummary(Builder $baseQuery): array
    {
        $agg = (clone $baseQuery)
            ->toBase()
            ->selectRaw('
                COUNT(*) as total_calls,
                COALESCE(SUM(duration_seconds), 0) as total_duration_seconds,
                COALESCE(SUM(cost_amount), 0) as total_cost,
                COALESCE(SUM(revenue_amount), 0) as total_revenue,
                COALESCE(SUM(profit_amount), 0) as total_profit
            ')
            ->first();

        $revenue = (float) ($agg->total_revenue ?? 0);
        $profit = (float) ($agg->total_profit ?? 0);

        return [
            'total_calls' => (int) ($agg->total_calls ?? 0),
            'total_duration_seconds' => (int) ($agg->total_duration_seconds ?? 0),
            'total_cost' => round((float) ($agg->total_cost ?? 0), 4),
            'total_revenue' => round($revenue, 4),
            'total_profit' => round($profit, 4),
            'margin_percent' => $revenue > 0 ? round(($profit / $revenue) * 100, 2) : 0.0,
        ];
    }

    /**
     * Organization-wise totals with margin %, filterable to profit-only or loss-only.
     */
    public function getOrganizationTotals(Request $request): \Illuminate\Contracts\Pagination\LengthAwarePaginator
    {
        $query = DB::table('call_transactions')
            ->join('organizations', 'organizations.id', '=', 'call_transactions.organization_id')
            ->selectRaw('
                organizations.id as organization_id,
                organizations.name as organization_name,
                organizations.status as organization_status,
                COUNT(call_transactions.id) as total_calls,
                COALESCE(SUM(call_transactions.duration_seconds), 0) as total_duration_seconds,
                ROUND(COALESCE(SUM(call_transactions.cost_amount), 0), 4) as total_cost,
                ROUND(COALESCE(SUM(call_transactions.revenue_amount), 0), 4) as total_revenue,
                ROUND(COALESCE(SUM(call_transactions.profit_amount), 0), 4) as total_profit,
                CASE
                    WHEN COALESCE(SUM(call_transactions.revenue_amount), 0) > 0
                    THEN ROUND((SUM(call_transactions.profit_amount) * 100.0) / SUM(call_transactions.revenue_amount), 2)
                    ELSE 0
                END as margin_percent
            ')
            ->groupBy('organizations.id', 'organizations.name', 'organizations.status');

        if ($request->filled('date_from')) {
            $query->where('call_transactions.started_at', '>=', CarbonImmutable::parse($request->string('date_from')->toString())->startOfDay());
        }

        if ($request->filled('date_to')) {
            $query->where('call_transactions.started_at', '<=', CarbonImmutable::parse($request->string('date_to')->toString())->endOfDay());
        }

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where('organizations.name', 'like', "%{$search}%");
        }

        $profitFilter = $request->string('profit_filter')->toString();
        if ($profitFilter === 'profit_only') {
            $query->havingRaw('SUM(call_transactions.profit_amount) > 0');
        } elseif ($profitFilter === 'loss_only') {
            $query->havingRaw('SUM(call_transactions.profit_amount) < 0');
        }

        $allowedSorts = [
            'organization_name',
            'total_calls',
            'total_cost',
            'total_revenue',
            'total_profit',
            'margin_percent',
        ];
        $sortBy = in_array($request->string('sort_by')->toString(), $allowedSorts, true)
            ? $request->string('sort_by')->toString()
            : 'total_profit';
        $sortDir = strtolower($request->string('sort_dir')->toString()) === 'asc' ? 'asc' : 'desc';

        $perPage = max(1, min(100, $request->integer('per_page', 15)));

        $paginator = $query->orderBy($sortBy, $sortDir)->paginate($perPage);

        $paginator->through(function (object $row): array {
            $revenue = round((float) $row->total_revenue, 4);
            $profit = round((float) $row->total_profit, 4);

            return [
                'organization_id' => (int) $row->organization_id,
                'organization_name' => $row->organization_name,
                'organization_status' => $row->organization_status,
                'total_calls' => (int) $row->total_calls,
                'total_duration_seconds' => (int) $row->total_duration_seconds,
                'total_cost' => round((float) $row->total_cost, 4),
                'total_revenue' => $revenue,
                'total_profit' => $profit,
                'margin_percent' => $revenue > 0 ? round(($profit / $revenue) * 100, 2) : 0.0,
            ];
        });

        return $paginator;
    }

    /**
     * Build monthly summary payload for the queued monthly finance email.
     *
     * @return array<string, mixed>
     */
    public function buildMonthlyEmailSummary(CarbonImmutable $month): array
    {
        $start = $month->startOfMonth();
        $end = $month->endOfMonth();

        $totals = CallTransaction::query()
            ->whereBetween('started_at', [$start, $end])
            ->selectRaw('
                COUNT(*) as total_calls,
                COALESCE(SUM(cost_amount), 0) as total_cost,
                COALESCE(SUM(revenue_amount), 0) as total_revenue,
                COALESCE(SUM(profit_amount), 0) as total_profit
            ')
            ->first();

        $topOrgs = DB::table('call_transactions')
            ->join('organizations', 'organizations.id', '=', 'call_transactions.organization_id')
            ->whereBetween('call_transactions.started_at', [$start, $end])
            ->selectRaw('
                organizations.name,
                COUNT(call_transactions.id) as calls_count,
                ROUND(SUM(call_transactions.revenue_amount), 2) as revenue,
                ROUND(SUM(call_transactions.cost_amount), 2) as cost,
                ROUND(SUM(call_transactions.profit_amount), 2) as profit
            ')
            ->groupBy('organizations.id', 'organizations.name')
            ->orderByDesc('profit')
            ->limit(10)
            ->get()
            ->all();

        $revenue = (float) ($totals->total_revenue ?? 0);
        $profit = (float) ($totals->total_profit ?? 0);

        return [
            'period' => $month->format('F Y'),
            'total_calls' => (int) ($totals->total_calls ?? 0),
            'total_cost' => round((float) ($totals->total_cost ?? 0), 2),
            'total_revenue' => round($revenue, 2),
            'total_profit' => round($profit, 2),
            'margin_percent' => $revenue > 0 ? round(($profit / $revenue) * 100, 2) : 0.0,
            'top_organizations' => $topOrgs,
        ];
    }

    private function monthExpression(string $column): string
    {
        return match (DB::getDriverName()) {
            'pgsql' => "TO_CHAR({$column}, 'YYYY-MM')",
            'mysql', 'mariadb' => "DATE_FORMAT({$column}, '%Y-%m')",
            default => "strftime('%Y-%m', {$column})",
        };
    }
}
