<?php

namespace Tests\Feature;

use App\Enums\AgentDirection;
use App\Enums\CallTransactionStatus;
use App\Enums\CallType;
use App\Models\Agent;
use App\Models\CallTransaction;
use App\Models\Organization;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FinanceTotalsTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_and_finance_totals_compute_accurate_cost_revenue_profit_and_margin(): void
    {
        $finance = User::factory()->finance()->create();
        Sanctum::actingAs($finance);

        $orgProfit = Organization::create([
            'name' => 'Profitable Voice LLC',
            'slug' => 'profitable-voice',
            'email' => 'profit@voice.test',
            'status' => 'active',
        ]);
        $orgLoss = Organization::create([
            'name' => 'Loss Leader Inc',
            'slug' => 'loss-leader',
            'email' => 'loss@voice.test',
            'status' => 'inactive',
        ]);

        $agentA = Agent::create([
            'organization_id' => $orgProfit->id,
            'name' => 'Agent A',
            'status' => 'active',
            'direction' => 'outbound',
            'call_type' => 'sip',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ]);
        $agentB = Agent::create([
            'organization_id' => $orgLoss->id,
            'name' => 'Agent B',
            'status' => 'inactive',
            'direction' => 'inbound',
            'call_type' => 'web',
            'voice' => 'solstice-en-gb',
            'languages' => ['en-GB'],
        ]);

        $now = CarbonImmutable::now();

        // Org Profit: 2 calls this month -> Revenue 10.00, Cost 4.00, Profit 6.00 (Margin 60%)
        CallTransaction::create([
            'call_uuid' => (string) Str::uuid(),
            'organization_id' => $orgProfit->id,
            'agent_id' => $agentA->id,
            'direction' => AgentDirection::OUTBOUND,
            'call_type' => CallType::SIP,
            'duration_seconds' => 120,
            'cost_amount' => 2.50,
            'revenue_amount' => 6.00,
            'profit_amount' => 3.50,
            'credits_used' => 600,
            'status' => CallTransactionStatus::COMPLETED,
            'started_at' => $now->subHours(2),
            'ended_at' => $now->subHours(2)->addMinutes(2),
        ]);
        CallTransaction::create([
            'call_uuid' => (string) Str::uuid(),
            'organization_id' => $orgProfit->id,
            'agent_id' => $agentA->id,
            'direction' => AgentDirection::OUTBOUND,
            'call_type' => CallType::SIP,
            'duration_seconds' => 90,
            'cost_amount' => 1.50,
            'revenue_amount' => 4.00,
            'profit_amount' => 2.50,
            'credits_used' => 400,
            'status' => CallTransactionStatus::COMPLETED,
            'started_at' => $now->subHour(),
            'ended_at' => $now->subHour()->addSeconds(90),
        ]);

        // Org Loss: 1 call last month -> Revenue 5.00, Cost 8.00, Profit -3.00 (Margin -60%)
        CallTransaction::create([
            'call_uuid' => (string) Str::uuid(),
            'organization_id' => $orgLoss->id,
            'agent_id' => $agentB->id,
            'direction' => AgentDirection::INBOUND,
            'call_type' => CallType::WEB,
            'duration_seconds' => 60,
            'cost_amount' => 8.00,
            'revenue_amount' => 5.00,
            'profit_amount' => -3.00,
            'credits_used' => 500,
            'status' => CallTransactionStatus::COMPLETED,
            'started_at' => $now->subMonth()->startOfMonth()->addDays(2),
            'ended_at' => $now->subMonth()->startOfMonth()->addDays(2)->addMinute(),
        ]);

        // Dashboard checks
        $dashboard = $this->getJson('/api/v1/dashboard?months=6')->assertOk();
        $dashboard->assertJsonPath('data.organizations.active', 1)
            ->assertJsonPath('data.organizations.inactive', 1)
            ->assertJsonPath('data.agents.active', 1)
            ->assertJsonPath('data.current_month.calls_count', 2)
            ->assertJsonPath('data.current_month.revenue', 10)
            ->assertJsonPath('data.current_month.cost', 4)
            ->assertJsonPath('data.current_month.profit', 6);
        $this->assertCount(6, $dashboard->json('data.monthly_chart'));

        // Ledger summary & outcome filter
        $ledgerAll = $this->getJson('/api/v1/finance/ledger')->assertOk();
        $ledgerAll->assertJsonPath('summary.total_calls', 3)
            ->assertJsonPath('summary.total_revenue', 15)
            ->assertJsonPath('summary.total_cost', 12)
            ->assertJsonPath('summary.total_profit', 3)
            ->assertJsonPath('summary.margin_percent', 20);

        $ledgerLoss = $this->getJson('/api/v1/finance/ledger?outcome=loss')->assertOk();
        $ledgerLoss->assertJsonPath('summary.total_calls', 1)
            ->assertJsonPath('summary.total_profit', -3);

        // Organization-wise totals with profit_only and loss_only filters
        $profitOnly = $this->getJson('/api/v1/finance/organizations?profit_filter=profit_only')->assertOk();
        $this->assertCount(1, $profitOnly->json('data'));
        $profitOnly->assertJsonPath('data.0.organization_id', $orgProfit->id)
            ->assertJsonPath('data.0.total_profit', 6)
            ->assertJsonPath('data.0.margin_percent', 60);

        $lossOnly = $this->getJson('/api/v1/finance/organizations?profit_filter=loss_only')->assertOk();
        $this->assertCount(1, $lossOnly->json('data'));
        $lossOnly->assertJsonPath('data.0.organization_id', $orgLoss->id)
            ->assertJsonPath('data.0.total_profit', -3)
            ->assertJsonPath('data.0.margin_percent', -60);

        // CSV Export
        $csvRes = $this->get('/api/v1/finance/ledger/export?outcome=profit')->assertOk();
        $csvContent = $csvRes->streamedContent();
        $this->assertStringContainsString('Profitable Voice LLC', $csvContent);
        $this->assertStringNotContainsString('Loss Leader Inc', $csvContent);
    }
}
