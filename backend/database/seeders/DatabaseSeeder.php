<?php

namespace Database\Seeders;

use App\Enums\AdminRole;
use App\Enums\AgentDirection;
use App\Enums\AgentStatus;
use App\Enums\CallTransactionStatus;
use App\Enums\CallType;
use App\Enums\CampaignContactStatus;
use App\Enums\CampaignStatus;
use App\Enums\OrganizationStatus;
use App\Enums\PackageStatus;
use App\Enums\PurchaseStatus;
use App\Models\Agent;
use App\Models\AuditLog;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Models\Organization;
use App\Models\Package;
use App\Models\PackagePurchase;
use App\Models\PaymentGateway;
use App\Models\User;
use App\Models\WalletTransaction;
use Carbon\CarbonImmutable;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    public function run(): void
    {
        $faker = fake();
        $now = CarbonImmutable::now();

        // 1. Staff Users
        $superAdmin = User::create([
            'name' => 'Elena Vance',
            'email' => 'superadmin@callforce.test',
            'password' => Hash::make('Password123!'),
            'role' => AdminRole::SUPER_ADMIN,
            'is_active' => true,
        ]);

        $financeAdmin = User::create([
            'name' => 'Marcus Sterling',
            'email' => 'finance@callforce.test',
            'password' => Hash::make('Password123!'),
            'role' => AdminRole::FINANCE,
            'is_active' => true,
        ]);

        $supportAdmin = User::create([
            'name' => 'Priya Nair',
            'email' => 'support@callforce.test',
            'password' => Hash::make('Password123!'),
            'role' => AdminRole::SUPPORT,
            'is_active' => true,
        ]);

        // 2. Payment Gateway (encrypted keys, test mode)
        PaymentGateway::create([
            'provider' => 'stripe',
            'display_name' => 'Stripe (Test Mode)',
            'is_active' => true,
            'is_test_mode' => true,
            'publishable_key' => 'pk_test_51FakeCallForcePublishableKey0001',
            'secret_key' => 'sk_test_51FakeCallForceSecretKey0001',
            'webhook_secret' => 'whsec_FakeCallForceWebhookSecret0001',
        ]);

        // 3. Packages
        $packages = collect([
            [
                'name' => 'Starter Pack',
                'description' => '1,000 AI voice minutes / credits for pilot teams.',
                'price_cents' => 4900,
                'currency' => 'usd',
                'credits' => 1000.00,
                'status' => PackageStatus::ACTIVE,
            ],
            [
                'name' => 'Growth Pack',
                'description' => '5,500 AI calling credits for scaling operations.',
                'price_cents' => 19900,
                'currency' => 'usd',
                'credits' => 5500.00,
                'status' => PackageStatus::ACTIVE,
            ],
            [
                'name' => 'Scale Pack',
                'description' => '25,000 credits with high-volume unit economics.',
                'price_cents' => 79900,
                'currency' => 'usd',
                'credits' => 25000.00,
                'status' => PackageStatus::ACTIVE,
            ],
            [
                'name' => 'Enterprise Bundle',
                'description' => '100,000 credits for multi-region call centers.',
                'price_cents' => 249900,
                'currency' => 'usd',
                'credits' => 100000.00,
                'status' => PackageStatus::ACTIVE,
            ],
            [
                'name' => 'Legacy Trial Bundle',
                'description' => 'Retired promotional package.',
                'price_cents' => 1500,
                'currency' => 'usd',
                'credits' => 300.00,
                'status' => PackageStatus::INACTIVE,
            ],
        ])->map(fn (array $data): Package => Package::create($data));

        // 4. 55 Organizations
        $organizations = [];
        for ($i = 1; $i <= 55; $i++) {
            $companyName = $faker->unique()->company();
            $createdAt = $now->subDays(random_int(1, 360));
            $org = Organization::create([
                'name' => $companyName,
                'slug' => Str::slug($companyName).'-'.$i,
                'email' => "billing+org{$i}@example.test",
                'phone' => '+1415'.str_pad((string) (5000000 + $i), 7, '0', STR_PAD_LEFT),
                'status' => $i <= 44 ? OrganizationStatus::ACTIVE : OrganizationStatus::INACTIVE,
                'wallet_balance' => round(random_int(500, 35000) / 1, 2),
                'concurrency_limit' => random_int(3, 15),
                'feature_sms' => $i % 2 === 0,
                'feature_call_transfer' => $i % 3 === 0,
                'feature_caller_memory' => $i % 4 === 0,
                'created_at' => $createdAt,
                'updated_at' => $createdAt,
            ]);

            if ($i > 53) {
                $org->delete();
            }

            $organizations[] = $org;
        }

        // 5. 220 Agents (4 per organization)
        $voices = ['aura-en-us', 'solstice-en-gb', 'nova-es-es', 'cedar-en-au', 'lyra-fr-fr'];
        $languageSets = [
            ['en-US'],
            ['en-US', 'es-ES'],
            ['en-GB', 'fr-FR'],
            ['en-US', 'de-DE'],
        ];

        $agentsByOrg = [];
        $allAgents = [];
        $agentSeq = 1;

        foreach ($organizations as $org) {
            $agentsByOrg[$org->id] = [];
            for ($j = 1; $j <= 4; $j++) {
                $direction = $j <= 2 ? AgentDirection::OUTBOUND : AgentDirection::INBOUND;
                $callType = $j % 2 === 0 ? CallType::WEB : CallType::SIP;
                $transferEnabled = $org->feature_call_transfer && $j === 1;

                $agent = Agent::create([
                    'organization_id' => $org->id,
                    'name' => ($direction === AgentDirection::OUTBOUND ? 'Outreach' : 'Concierge')." Agent {$agentSeq}",
                    'status' => ($org->status === OrganizationStatus::ACTIVE && $j <= 3)
                        ? AgentStatus::ACTIVE
                        : AgentStatus::INACTIVE,
                    'direction' => $direction,
                    'call_type' => $callType,
                    'phone_number' => $callType === CallType::SIP
                        ? '+1800'.str_pad((string) (1000000 + $agentSeq), 7, '0', STR_PAD_LEFT)
                        : null,
                    'voice' => $voices[$agentSeq % count($voices)],
                    'languages' => $languageSets[$agentSeq % count($languageSets)],
                    'call_transfer_enabled' => $transferEnabled,
                    'call_transfer_number' => $transferEnabled ? '+1415999'.str_pad((string) $agentSeq, 4, '0', STR_PAD_LEFT) : null,
                    'call_transfer_conditions' => $transferEnabled ? ['keywords' => ['supervisor', 'billing'], 'max_turns' => 8] : null,
                    'system_prompt' => 'You are a helpful AI voice assistant representing the business.',
                ]);

                $agentsByOrg[$org->id][] = $agent;
                $allAgents[] = $agent;
                $agentSeq++;
            }
        }

        // 6. 110 Package Purchases + Wallet Transactions
        $purchaseRows = [];
        $walletRows = [];
        for ($p = 1; $p <= 110; $p++) {
            $org = $organizations[$p % 50];
            $pkg = $packages[$p % 4];
            $paidAt = $now->subDays(random_int(1, 320));
            $status = $p <= 98 ? PurchaseStatus::COMPLETED : PurchaseStatus::PENDING;

            $purchaseRows[] = [
                'organization_id' => $org->id,
                'package_id' => $pkg->id,
                'initiated_by_user_id' => $p % 2 === 0 ? $superAdmin->id : $financeAdmin->id,
                'gateway' => 'stripe',
                'stripe_checkout_session_id' => 'cs_test_seed_'.Str::random(24),
                'stripe_payment_intent_id' => $status === PurchaseStatus::COMPLETED ? 'pi_test_seed_'.Str::random(20) : null,
                'amount_cents' => $pkg->price_cents,
                'currency' => $pkg->currency,
                'credits_awarded' => $pkg->credits,
                'status' => $status->value,
                'paid_at' => $status === PurchaseStatus::COMPLETED ? $paidAt : null,
                'metadata' => json_encode(['seeded' => true]),
                'created_at' => $paidAt,
                'updated_at' => $paidAt,
            ];

            if ($status === PurchaseStatus::COMPLETED) {
                $walletRows[] = [
                    'organization_id' => $org->id,
                    'type' => 'package_credit',
                    'credits_delta' => $pkg->credits,
                    'balance_after' => $org->wallet_balance,
                    'reference_type' => PackagePurchase::class,
                    'reference_id' => $p,
                    'description' => "Seeded {$pkg->name} purchase",
                    'created_at' => $paidAt,
                ];
            }
        }

        DB::table('package_purchases')->insert($purchaseRows);
        DB::table('wallet_transactions')->insert($walletRows);

        // 7. 8 Campaigns with contacts across all 8 statuses
        $campaigns = [];
        $campaignTemplates = [
            ['status' => CampaignStatus::COMPLETED, 'name' => 'Q1 Renewal Outreach'],
            ['status' => CampaignStatus::COMPLETED, 'name' => 'Appointment Reminders Batch A'],
            ['status' => CampaignStatus::RUNNING, 'name' => 'Spring Product Demo Follow-up'],
            ['status' => CampaignStatus::RUNNING, 'name' => 'VIP Customer Check-in'],
            ['status' => CampaignStatus::PAUSED, 'name' => 'Invoice Reminder Wave 2'],
            ['status' => CampaignStatus::STOPPED, 'name' => 'Legacy Promo Dialing'],
            ['status' => CampaignStatus::COMPLETED, 'name' => 'Feedback Survey Callout'],
            ['status' => CampaignStatus::DRAFT, 'name' => 'Upcoming Onboarding Calls'],
        ];

        $allStatuses = CampaignContactStatus::cases();
        $contactBatch = [];

        foreach ($campaignTemplates as $idx => $tpl) {
            $org = $organizations[$idx];
            $outboundAgent = collect($agentsByOrg[$org->id])
                ->first(fn (Agent $a): bool => $a->direction === AgentDirection::OUTBOUND);

            $campStatus = $tpl['status'];
            $startedAt = $campStatus !== CampaignStatus::DRAFT ? $now->subDays(10 - $idx) : null;

            $campaign = Campaign::create([
                'organization_id' => $org->id,
                'agent_id' => $outboundAgent->id,
                'created_by_user_id' => $supportAdmin->id,
                'name' => $tpl['name'],
                'outbound_number' => $outboundAgent->phone_number ?? '+18005550100',
                'status' => $campStatus,
                'concurrency_limit' => $org->concurrency_limit,
                'total_contacts' => 25,
                'started_at' => $startedAt,
                'paused_at' => $campStatus === CampaignStatus::PAUSED ? $now->subHours(4) : null,
                'stopped_at' => $campStatus === CampaignStatus::STOPPED ? $now->subDays(2) : null,
                'completed_at' => $campStatus === CampaignStatus::COMPLETED ? $now->subDays(1) : null,
            ]);

            $campaigns[] = $campaign;

            for ($c = 1; $c <= 25; $c++) {
                $contactStatus = match ($campStatus) {
                    CampaignStatus::COMPLETED => $allStatuses[3 + ($c % 4)], // ended, declined, unanswered, failed
                    CampaignStatus::STOPPED => $c <= 10 ? CampaignContactStatus::ENDED : CampaignContactStatus::CANCELLED,
                    CampaignStatus::DRAFT => CampaignContactStatus::PENDING,
                    CampaignStatus::PAUSED => $c <= 12 ? CampaignContactStatus::ENDED : CampaignContactStatus::PENDING,
                    CampaignStatus::RUNNING => $allStatuses[$c % count($allStatuses)],
                };

                $duration = $contactStatus === CampaignContactStatus::ENDED ? random_int(25, 240) : 0;

                $contactBatch[] = [
                    'campaign_id' => $campaign->id,
                    'organization_id' => $org->id,
                    'phone_number' => '+1415'.str_pad((string) (7000000 + ($idx * 100) + $c), 7, '0', STR_PAD_LEFT),
                    'name' => $faker->name(),
                    'context' => 'Follow up on trial onboarding and schedule walkthrough.',
                    'custom_columns' => json_encode(['plan_tier' => $c % 2 === 0 ? 'growth' : 'starter', 'region' => 'NA']),
                    'status' => $contactStatus->value,
                    'attempts' => $contactStatus === CampaignContactStatus::PENDING ? 0 : 1,
                    'duration_seconds' => $duration,
                    'last_error' => $contactStatus === CampaignContactStatus::FAILED ? 'SIP 503 Unavailable' : null,
                    'dialed_at' => $contactStatus !== CampaignContactStatus::PENDING ? $now->subHours(random_int(1, 72)) : null,
                    'ended_at' => in_array($contactStatus, [
                        CampaignContactStatus::ENDED,
                        CampaignContactStatus::DECLINED,
                        CampaignContactStatus::UNANSWERED,
                        CampaignContactStatus::FAILED,
                        CampaignContactStatus::CANCELLED,
                    ], true) ? $now->subHours(random_int(1, 70)) : null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            }
        }

        foreach (array_chunk($contactBatch, 200) as $chunk) {
            CampaignContact::insert($chunk);
        }

        // 8. 22,000 Call Transactions across 12 months (chunked bulk insert for speed)
        // Intentionally make ~15% of organizations (index % 7 === 0) net-loss so loss_only filter has rich data.
        $txStatuses = [
            CallTransactionStatus::COMPLETED->value,
            CallTransactionStatus::COMPLETED->value,
            CallTransactionStatus::COMPLETED->value,
            CallTransactionStatus::NO_ANSWER->value,
            CallTransactionStatus::DECLINED->value,
            CallTransactionStatus::FAILED->value,
        ];

        $totalTransactions = 22000;
        $chunkSize = 1000;
        $agentCount = count($allAgents);
        $campaignIds = array_map(static fn (Campaign $c): int => $c->id, $campaigns);

        for ($offset = 0; $offset < $totalTransactions; $offset += $chunkSize) {
            $batch = [];
            $limit = min($chunkSize, $totalTransactions - $offset);

            for ($k = 0; $k < $limit; $k++) {
                $agent = $allAgents[($offset + $k) % $agentCount];
                $isLossProfile = ($agent->organization_id % 7 === 0);
                $status = $txStatuses[($offset + $k) % count($txStatuses)];
                $duration = $status === CallTransactionStatus::COMPLETED ? random_int(20, 360) : 0;

                if ($duration > 0) {
                    $minutes = $duration / 60;
                    $cost = round($minutes * ($isLossProfile ? 0.115 : 0.042), 4);
                    $revenue = round($minutes * ($isLossProfile ? 0.085 : 0.125), 4);
                } else {
                    $cost = 0.0060;
                    $revenue = 0.0000;
                }

                $profit = round($revenue - $cost, 4);
                $creditsUsed = round($revenue * 100, 4);

                // Weight slightly toward recent months while spanning full 12 months
                $daysAgo = (($offset + $k) % 5 === 0) ? random_int(0, 28) : random_int(0, 364);
                $startedAt = $now->subDays($daysAgo)->subMinutes(random_int(0, 1400));
                $endedAt = $startedAt->addSeconds($duration);

                $batch[] = [
                    'call_uuid' => (string) Str::uuid(),
                    'organization_id' => $agent->organization_id,
                    'agent_id' => $agent->id,
                    'campaign_id' => ($agent->direction === AgentDirection::OUTBOUND && ($k % 4 === 0))
                        ? $campaignIds[$k % count($campaignIds)]
                        : null,
                    'direction' => $agent->direction->value,
                    'call_type' => $agent->call_type->value,
                    'from_number' => $agent->phone_number ?? '+18005550199',
                    'to_number' => '+1415'.str_pad((string) (1000000 + (($offset + $k) % 8999999)), 7, '0', STR_PAD_LEFT),
                    'duration_seconds' => $duration,
                    'cost_amount' => $cost,
                    'revenue_amount' => $revenue,
                    'profit_amount' => $profit,
                    'credits_used' => $creditsUsed,
                    'status' => $status,
                    'started_at' => $startedAt->format('Y-m-d H:i:s'),
                    'ended_at' => $endedAt->format('Y-m-d H:i:s'),
                    'created_at' => $endedAt->format('Y-m-d H:i:s'),
                    'updated_at' => $endedAt->format('Y-m-d H:i:s'),
                ];
            }

            DB::table('call_transactions')->insert($batch);
        }

        // 9. Sample Audit Logs
        AuditLog::create([
            'user_id' => $superAdmin->id,
            'action' => 'system.seeded',
            'new_values' => [
                'organizations' => count($organizations),
                'agents' => count($allAgents),
                'call_transactions' => $totalTransactions,
                'campaigns' => count($campaigns),
            ],
            'ip_address' => '127.0.0.1',
            'user_agent' => 'ArtisanSeeder',
            'created_at' => $now,
        ]);
    }
}
