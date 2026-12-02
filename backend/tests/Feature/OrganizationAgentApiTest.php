<?php

namespace Tests\Feature;

use App\Models\Agent;
use App\Models\Organization;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OrganizationAgentApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_organizations_filtering_bulk_actions_soft_delete_detail_and_csv_export(): void
    {
        $support = User::factory()->support()->create();
        Sanctum::actingAs($support);

        $org1 = Organization::create([
            'name' => 'Delta Robotics',
            'slug' => 'delta-robotics',
            'email' => 'delta@robotics.test',
            'status' => 'active',
            'wallet_balance' => 420.50,
            'feature_sms' => true,
            'feature_call_transfer' => true,
            'feature_caller_memory' => false,
        ]);
        $org1->forceFill(['created_at' => CarbonImmutable::now()->subDays(5)])->save();

        $org2 = Organization::create([
            'name' => 'Echo Healthcare',
            'slug' => 'echo-healthcare',
            'email' => 'echo@health.test',
            'status' => 'inactive',
            'wallet_balance' => 100.00,
            'feature_sms' => false,
            'feature_call_transfer' => false,
            'feature_caller_memory' => true,
        ]);
        $org2->forceFill(['created_at' => CarbonImmutable::now()->subDays(40)])->save();

        Agent::create([
            'organization_id' => $org1->id,
            'name' => 'Delta Reception',
            'status' => 'active',
            'direction' => 'inbound',
            'call_type' => 'web',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
            'call_transfer_enabled' => true,
            'call_transfer_number' => '+14155550999',
        ]);

        // Feature + status + search filters
        $this->getJson('/api/v1/organizations?feature_sms=1&status=active&search=Delta')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $org1->id);

        // Date range filter
        $dateFrom = CarbonImmutable::now()->subDays(10)->toDateString();
        $this->getJson("/api/v1/organizations?date_from={$dateFrom}")
            ->assertOk()
            ->assertJsonCount(1, 'data');

        // Detail page returns agents, wallet balance, and transactions
        $this->getJson("/api/v1/organizations/{$org1->id}")
            ->assertOk()
            ->assertJsonPath('data.wallet_balance', 420.5)
            ->assertJsonCount(1, 'data.agents');

        // Bulk activate + soft delete + restore
        $this->postJson('/api/v1/organizations/bulk-action', [
            'ids' => [$org2->id],
            'action' => 'activate',
        ])->assertOk()->assertJsonPath('affected_count', 1);
        $this->assertSame('active', $org2->fresh()->status->value);

        $this->deleteJson("/api/v1/organizations/{$org2->id}")->assertOk();
        $this->assertSoftDeleted('organizations', ['id' => $org2->id]);

        $this->postJson("/api/v1/organizations/{$org2->id}/restore")->assertOk();
        $this->assertDatabaseHas('organizations', ['id' => $org2->id, 'deleted_at' => null]);

        // CSV Export
        $csv = $this->get('/api/v1/organizations/export?feature_sms=1')->assertOk()->streamedContent();
        $this->assertStringContainsString('Delta Robotics', $csv);
        $this->assertStringNotContainsString('Echo Healthcare', $csv);
    }

    public function test_agents_filtering_and_call_transfer_validation(): void
    {
        $support = User::factory()->support()->create();
        Sanctum::actingAs($support);

        $org = Organization::create([
            'name' => 'Voice Labs',
            'slug' => 'voice-labs',
            'email' => 'labs@voice.test',
        ]);

        // Requires call_transfer_number when call_transfer_enabled is true
        $this->postJson('/api/v1/agents', [
            'organization_id' => $org->id,
            'name' => 'Invalid Transfer Agent',
            'direction' => 'inbound',
            'call_type' => 'sip',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
            'call_transfer_enabled' => true,
        ])->assertUnprocessable();

        $this->postJson('/api/v1/agents', [
            'organization_id' => $org->id,
            'name' => 'SIP Inbound Agent',
            'direction' => 'inbound',
            'call_type' => 'sip',
            'phone_number' => '+14155550111',
            'voice' => 'aura-en-us',
            'languages' => ['en-US', 'es-ES'],
            'call_transfer_enabled' => true,
            'call_transfer_number' => '+14155550222',
            'call_transfer_conditions' => ['keywords' => ['human']],
        ])->assertCreated();

        $this->postJson('/api/v1/agents', [
            'organization_id' => $org->id,
            'name' => 'Web Outbound Agent',
            'direction' => 'outbound',
            'call_type' => 'web',
            'voice' => 'nova-es-es',
            'languages' => ['es-ES'],
        ])->assertCreated();

        $this->getJson("/api/v1/agents?organization_id={$org->id}&direction=inbound&call_type=sip")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'SIP Inbound Agent');
    }
}
