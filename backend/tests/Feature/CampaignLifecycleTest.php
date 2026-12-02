<?php

namespace Tests\Feature;

use App\Enums\CampaignContactStatus;
use App\Enums\CampaignStatus;
use App\Jobs\ProcessCampaignBatchJob;
use App\Models\Agent;
use App\Models\CallTransaction;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Models\Organization;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use OpenSpout\Common\Entity\Row;
use OpenSpout\Writer\XLSX\Writer as XlsxWriter;
use Tests\TestCase;

class CampaignLifecycleTest extends TestCase
{
    use RefreshDatabase;

    public function test_csv_upload_validates_e164_deduplicates_caps_and_enforces_agent_and_org_number_locks(): void
    {
        config(['callforce.campaign_max_contacts' => 4]);

        $support = User::factory()->support()->create();
        Sanctum::actingAs($support);

        $org = Organization::create([
            'name' => 'Campaign Org A',
            'slug' => 'campaign-org-a',
            'email' => 'camp@orga.test',
            'concurrency_limit' => 2,
        ]);
        $otherOrg = Organization::create([
            'name' => 'Campaign Org B',
            'slug' => 'campaign-org-b',
            'email' => 'camp@orgb.test',
            'concurrency_limit' => 2,
        ]);

        $agent1 = Agent::create([
            'organization_id' => $org->id,
            'name' => 'Outbound One',
            'status' => 'active',
            'direction' => 'outbound',
            'call_type' => 'sip',
            'phone_number' => '+18005550001',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ]);
        $agent2 = Agent::create([
            'organization_id' => $org->id,
            'name' => 'Outbound Two',
            'status' => 'active',
            'direction' => 'outbound',
            'call_type' => 'sip',
            'phone_number' => '+18005550002',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ]);
        $otherOrgAgent = Agent::create([
            'organization_id' => $otherOrg->id,
            'name' => 'Other Org Agent',
            'status' => 'active',
            'direction' => 'outbound',
            'call_type' => 'sip',
            'phone_number' => '+18005550003',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ]);

        Queue::fake();

        // 1. Invalid E.164 rejected
        $badCsv = UploadedFile::fake()->createWithContent(
            'bad.csv',
            "phone,name,context\n555-1234,Bad Number,Hello\n"
        );
        $this->postJson('/api/v1/campaigns', [
            'organization_id' => $org->id,
            'agent_id' => $agent1->id,
            'name' => 'Bad List Campaign',
            'outbound_number' => '+18005550001',
            'contacts_file' => $badCsv,
        ])->assertUnprocessable();

        // 2. Cap enforcement (> 4 unique numbers rejected)
        $oversizedCsv = UploadedFile::fake()->createWithContent(
            'big.csv',
            "phone,name\n+14155550001,A\n+14155550002,B\n+14155550003,C\n+14155550004,D\n+14155550005,E\n"
        );
        $this->postJson('/api/v1/campaigns', [
            'organization_id' => $org->id,
            'agent_id' => $agent1->id,
            'name' => 'Oversized Campaign',
            'outbound_number' => '+18005550001',
            'contacts_file' => $oversizedCsv,
        ])->assertUnprocessable();

        // 3. Valid CSV with duplicate row & custom columns succeeds and deduplicates
        $validCsv = UploadedFile::fake()->createWithContent(
            'contacts.csv',
            "phone,name,context,tier,city\n+14155551111,Alice,Renewal call,enterprise,Austin\n+14155551111,Alice Duplicate,Dup,starter,Austin\n+14155552222,Bob,Intro call,growth,Boston\n"
        );

        $createRes = $this->postJson('/api/v1/campaigns', [
            'organization_id' => $org->id,
            'agent_id' => $agent1->id,
            'name' => 'Spring Outreach',
            'outbound_number' => '+18005550001',
            'contacts_file' => $validCsv,
        ])->assertCreated()
            ->assertJsonPath('import_summary.accepted', 2)
            ->assertJsonPath('import_summary.duplicates_removed', 1)
            ->assertJsonPath('data.total_contacts', 2);

        $campaignId = $createRes->json('data.id');
        Queue::assertPushed(ProcessCampaignBatchJob::class);

        $firstContact = CampaignContact::where('campaign_id', $campaignId)
            ->where('phone_number', '+14155551111')
            ->firstOrFail();
        $this->assertSame(['tier' => 'enterprise', 'city' => 'Austin'], $firstContact->custom_columns);

        // 4. Only one active campaign per agent allowed
        $this->postJson('/api/v1/campaigns', [
            'organization_id' => $org->id,
            'agent_id' => $agent1->id,
            'name' => 'Second Campaign Same Agent',
            'outbound_number' => '+18005550001',
            'contacts' => [['phone' => '+14155559999', 'name' => 'Charlie']],
        ])->assertUnprocessable();

        // 5. Block phone numbers already in another active campaign of the SAME organization (even with a different agent)
        $this->postJson('/api/v1/campaigns', [
            'organization_id' => $org->id,
            'agent_id' => $agent2->id,
            'name' => 'Conflicting Number Campaign',
            'outbound_number' => '+18005550002',
            'contacts' => [['phone' => '+14155551111', 'name' => 'Alice Again']],
        ])->assertUnprocessable();

        // 6. Same phone number IS allowed in a DIFFERENT organization
        $this->postJson('/api/v1/campaigns', [
            'organization_id' => $otherOrg->id,
            'agent_id' => $otherOrgAgent->id,
            'name' => 'Other Org Campaign',
            'outbound_number' => '+18005550003',
            'contacts' => [['phone' => '+14155551111', 'name' => 'Alice Cross Org']],
        ])->assertCreated();
    }

    public function test_campaign_pause_resume_stop_concurrency_limit_and_xlsx_upload_and_report(): void
    {
        $support = User::factory()->support()->create();
        Sanctum::actingAs($support);

        $org = Organization::create([
            'name' => 'Concurrency Org',
            'slug' => 'concurrency-org',
            'email' => 'conc@org.test',
            'wallet_balance' => 1000.00,
            'concurrency_limit' => 2,
        ]);
        $agent = Agent::create([
            'organization_id' => $org->id,
            'name' => 'Dialer Pro',
            'status' => 'active',
            'direction' => 'outbound',
            'call_type' => 'sip',
            'phone_number' => '+18005550123',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ]);

        // Build real XLSX contact upload using OpenSpout
        $xlsxPath = tempnam(sys_get_temp_dir(), 'cf_upload_').'.xlsx';
        $writer = new XlsxWriter();
        $writer->openToFile($xlsxPath);
        $writer->addRow(Row::fromValues(['phone', 'name', 'context', 'plan']));
        for ($i = 1; $i <= 5; $i++) {
            $writer->addRow(Row::fromValues(["+1415555300{$i}", "Contact {$i}", 'Demo', 'pro']));
        }
        $writer->close();

        $xlsxUpload = new UploadedFile(
            $xlsxPath,
            'contacts.xlsx',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            null,
            true
        );

        Queue::fake([ProcessCampaignBatchJob::class]);

        $res = $this->post('/api/v1/campaigns', [
            'organization_id' => $org->id,
            'agent_id' => $agent->id,
            'name' => 'XLSX Dial Batch',
            'outbound_number' => '+18005550123',
            'contacts_file' => $xlsxUpload,
        ], ['Accept' => 'application/json'])->assertCreated();

        @unlink($xlsxPath);

        $campaignId = $res->json('data.id');
        $campaign = Campaign::findOrFail($campaignId);

        // Run one batch manually: concurrency limit = 2, so 2 dialed, 3 remain pending!
        (new ProcessCampaignBatchJob($campaign->id))->handle();

        $dialedCount = CampaignContact::where('campaign_id', $campaign->id)
            ->where('attempts', 1)
            ->count();
        $pendingCount = CampaignContact::where('campaign_id', $campaign->id)
            ->where('status', CampaignContactStatus::PENDING)
            ->count();

        $this->assertSame(2, $dialedCount);
        $this->assertSame(3, $pendingCount);
        $this->assertSame(2, CallTransaction::where('campaign_id', $campaign->id)->count());

        // Pause campaign -> batch job must NOT dial while paused
        $this->postJson("/api/v1/campaigns/{$campaign->id}/pause")
            ->assertOk()
            ->assertJsonPath('data.status', CampaignStatus::PAUSED->value);

        (new ProcessCampaignBatchJob($campaign->id))->handle();
        $this->assertSame(3, CampaignContact::where('campaign_id', $campaign->id)->where('status', CampaignContactStatus::PENDING)->count());

        // Resume campaign -> queues batch and allows dialing again
        Queue::fake();
        $this->postJson("/api/v1/campaigns/{$campaign->id}/resume")
            ->assertOk()
            ->assertJsonPath('data.status', CampaignStatus::RUNNING->value);
        Queue::assertPushed(ProcessCampaignBatchJob::class);

        // Stop campaign -> remaining pending contacts become cancelled
        $this->postJson("/api/v1/campaigns/{$campaign->id}/stop")
            ->assertOk()
            ->assertJsonPath('data.status', CampaignStatus::STOPPED->value)
            ->assertJsonPath('cancelled_contacts', 3)
            ->assertJsonPath('progress.cancelled', 3);

        $this->assertSame(0, CampaignContact::where('campaign_id', $campaign->id)->where('status', CampaignContactStatus::PENDING)->count());

        // Live progress & report exports (CSV and XLSX)
        $this->getJson("/api/v1/campaigns/{$campaign->id}")
            ->assertOk()
            ->assertJsonPath('progress.total', 5)
            ->assertJsonPath('progress.cancelled', 3);

        $csvReport = $this->get("/api/v1/campaigns/{$campaign->id}/report?format=csv")->assertOk();
        $this->assertStringContainsString('+14155553001', $csvReport->streamedContent());

        $xlsxReport = $this->get("/api/v1/campaigns/{$campaign->id}/report?format=xlsx")->assertOk();
        $this->assertStringContainsString('spreadsheetml', (string) $xlsxReport->headers->get('Content-Type'));
    }
}
