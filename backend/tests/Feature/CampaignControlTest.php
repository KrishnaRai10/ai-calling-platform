<?php

namespace Tests\Feature;

use App\Enums\CampaignContactStatus;
use App\Enums\CampaignStatus;
use App\Models\User;
use App\Models\Agent;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Models\Organization;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class CampaignControlTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private Organization $organization;
    private Agent $agent;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create(['role' => 'super_admin']);
$this->organization = Organization::create([
            'name' => 'Test Org',
            'slug' => 'test-org',
            'email' => 'org@example.com',
            'wallet_balance' => 500.00,
            'status' => 'active',
        ]);

       $this->agent = Agent::create([
    'organization_id' => $this->organization->id,
    'name' => 'Outbound Bot',
    'direction' => 'outbound',
    'call_type' => 'sip',
    'status' => 'active',
    'voice' => 'alloy',
    'languages' => ['en'],
]);
    }

    public function test_running_campaign_can_be_paused_and_resumed(): void
    {
        Queue::fake();

        $campaign = Campaign::create([
    'organization_id' => $this->organization->id,
    'agent_id' => $this->agent->id,
    'created_by_user_id' => $this->user->id,
    'name' => 'Q4 Outreach',
    'outbound_number' => '+15551234567',
    'status' => CampaignStatus::RUNNING,
    'concurrency_limit' => 2,
    'total_contacts' => 10,
]);

        // 1. Pause the running campaign
        $pauseResponse = $this->actingAs($this->user, 'sanctum')
            ->postJson("/api/v1/campaigns/{$campaign->id}/pause");

        $pauseResponse->assertStatus(200)
            ->assertJsonPath('data.status', 'paused');

        $this->assertDatabaseHas('campaigns', [
            'id' => $campaign->id,
            'status' => 'paused',
        ]);

        // 2. Resume the paused campaign
        $resumeResponse = $this->actingAs($this->user, 'sanctum')
            ->postJson("/api/v1/campaigns/{$campaign->id}/resume");

        $resumeResponse->assertStatus(200)
            ->assertJsonPath('data.status', 'running');

        $this->assertDatabaseHas('campaigns', [
            'id' => $campaign->id,
            'status' => 'running',
        ]);
    }

  public function test_pausing_an_already_completed_campaign_does_not_throw_error(): void
    {
        $campaign = Campaign::create([
            'organization_id' => $this->organization->id,
            'agent_id' => $this->agent->id,
            'created_by_user_id' => $this->user->id,
            'name' => 'Q4 Outreach',
            'outbound_number' => '+15551234567',
            'status' => CampaignStatus::COMPLETED,
            'concurrency_limit' => 2,
            'total_contacts' => 10,
            'completed_at' => now(),
        ]);

        // Simulates clicking Pause on a stale frontend right after the background job finishes
        $response = $this->actingAs($this->user, 'sanctum')
            ->postJson("/api/v1/campaigns/{$campaign->id}/pause");

        $response->assertStatus(200)
            ->assertJsonPath('data.status', CampaignStatus::COMPLETED->value);

        // Ensure status remained 'completed' and was not overwritten to 'paused'
        $this->assertDatabaseHas('campaigns', [
            'id' => $campaign->id,
            'status' => 'completed',
        ]);
    }

    public function test_stopping_a_campaign_cancels_all_remaining_pending_contacts(): void
    {
        $campaign = Campaign::create([
    'organization_id' => $this->organization->id,
    'agent_id' => $this->agent->id,
    'created_by_user_id' => $this->user->id,
    'name' => 'Q4 Outreach',
    'outbound_number' => '+15551234567',
    'status' => CampaignStatus::RUNNING,
    'concurrency_limit' => 2,
    'total_contacts' => 10,
]);

        $endedContact = CampaignContact::create([
    'campaign_id' => $campaign->id,
    'organization_id' => $this->organization->id,
    'phone_number' => '+15550000001',
    'name' => 'John Doe',
    'status' => CampaignContactStatus::ENDED,
]);

$pendingContact = CampaignContact::create([
    'campaign_id' => $campaign->id,
    'organization_id' => $this->organization->id,
    'phone_number' => '+15550000002',
    'name' => 'Jane Doe',
    'status' => CampaignContactStatus::PENDING,
]);

        $response = $this->actingAs($this->user, 'sanctum')
            ->postJson("/api/v1/campaigns/{$campaign->id}/stop");

$response->assertStatus(200)
    ->assertJsonPath('data.status', 'stopped')
    ->assertJsonPath('cancelled_contacts', 1);

        // Completed calls stay 'ended', uncalled contacts become 'cancelled'
        $this->assertDatabaseHas('campaign_contacts', [
            'id' => $endedContact->id,
            'status' => 'ended',
        ]);

        $this->assertDatabaseHas('campaign_contacts', [
            'id' => $pendingContact->id,
            'status' => 'cancelled',
        ]);
    }
}