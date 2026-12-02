<?php

namespace App\Services;

use App\Enums\AgentDirection;
use App\Enums\CallTransactionStatus;
use App\Enums\CampaignContactStatus;
use App\Enums\CampaignStatus;
use App\Models\CallTransaction;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Models\Organization;
use App\Models\WalletTransaction;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class FakeDialerService
{
    /**
     * Simulate dialing a campaign contact, recording call outcome, duration,
     * per-call financial transaction, and organization wallet debit.
     */
    public function dial(CampaignContact $contact): CampaignContact
    {
        return DB::transaction(function () use ($contact): CampaignContact {
            $lockedContact = CampaignContact::query()
                ->whereKey($contact->id)
                ->lockForUpdate()
                ->firstOrFail();

            $campaign = Campaign::with('agent')->lockForUpdate()->findOrFail($lockedContact->campaign_id);

            if ($campaign->status === CampaignStatus::STOPPED) {
                $lockedContact->update([
                    'status' => CampaignContactStatus::CANCELLED,
                    'ended_at' => now(),
                ]);

                return $lockedContact;
            }

            if ($campaign->status === CampaignStatus::PAUSED) {
                $lockedContact->update([
                    'status' => CampaignContactStatus::PENDING,
                ]);

                return $lockedContact;
            }

            $lockedContact->update([
                'status' => CampaignContactStatus::IN_PROGRESS,
            ]);

            $outcome = $this->pickRandomOutcome();
            $durationSeconds = $outcome['status'] === CampaignContactStatus::ENDED
                ? random_int(15, 240)
                : 0;

            $endedAt = now();
            $startedAt = $lockedContact->dialed_at ?? $endedAt->copy()->subSeconds($durationSeconds);

            $lockedContact->update([
                'status' => $outcome['status'],
                'duration_seconds' => $durationSeconds,
                'last_error' => $outcome['error'],
                'ended_at' => $endedAt,
            ]);

            $this->recordCallTransaction($campaign, $lockedContact, $outcome['call_status'], $durationSeconds, $startedAt, $endedAt);

            $this->finalizeCampaignIfComplete($campaign);

            return $lockedContact->fresh();
        });
    }

    /**
     * @return array{status: CampaignContactStatus, call_status: CallTransactionStatus, error: ?string}
     */
    protected function pickRandomOutcome(): array
    {
        $roll = random_int(1, 100);

        return match (true) {
            $roll <= 55 => [
                'status' => CampaignContactStatus::ENDED,
                'call_status' => CallTransactionStatus::COMPLETED,
                'error' => null,
            ],
            $roll <= 72 => [
                'status' => CampaignContactStatus::DECLINED,
                'call_status' => CallTransactionStatus::DECLINED,
                'error' => 'Recipient rejected the call.',
            ],
            $roll <= 88 => [
                'status' => CampaignContactStatus::UNANSWERED,
                'call_status' => CallTransactionStatus::NO_ANSWER,
                'error' => 'Ring timeout with no answer.',
            ],
            default => [
                'status' => CampaignContactStatus::FAILED,
                'call_status' => CallTransactionStatus::FAILED,
                'error' => 'Simulated SIP carrier failure (503).',
            ],
        };
    }

    private function recordCallTransaction(
        Campaign $campaign,
        CampaignContact $contact,
        CallTransactionStatus $callStatus,
        int $durationSeconds,
        \DateTimeInterface $startedAt,
        \DateTimeInterface $endedAt,
    ): void {
        $minutes = $durationSeconds / 60;
        $costPerMin = (float) config('callforce.default_cost_per_minute', 0.045);
        $revenuePerMin = (float) config('callforce.default_revenue_per_minute', 0.120);

        // Even failed/unanswered attempts incur small signaling cost; answered calls bill full duration.
        $cost = $durationSeconds > 0
            ? round($minutes * $costPerMin, 4)
            : 0.0050;
        $revenue = $durationSeconds > 0
            ? round($minutes * $revenuePerMin, 4)
            : 0.0000;
        $profit = round($revenue - $cost, 4);
        $creditsUsed = round($revenue * (float) config('callforce.credits_per_dollar', 100.0), 4);

        $transaction = CallTransaction::create([
            'call_uuid' => (string) Str::uuid(),
            'organization_id' => $campaign->organization_id,
            'agent_id' => $campaign->agent_id,
            'campaign_id' => $campaign->id,
            'direction' => AgentDirection::OUTBOUND,
            'call_type' => $campaign->agent->call_type,
            'from_number' => $campaign->outbound_number,
            'to_number' => $contact->phone_number,
            'duration_seconds' => $durationSeconds,
            'cost_amount' => $cost,
            'revenue_amount' => $revenue,
            'profit_amount' => $profit,
            'credits_used' => $creditsUsed,
            'status' => $callStatus,
            'started_at' => $startedAt,
            'ended_at' => $endedAt,
        ]);

        if ($creditsUsed > 0) {
            $org = Organization::withTrashed()
                ->whereKey($campaign->organization_id)
                ->lockForUpdate()
                ->firstOrFail();

            $newBalance = round((float) $org->wallet_balance - $creditsUsed, 2);
            $org->update(['wallet_balance' => $newBalance]);

            WalletTransaction::create([
                'organization_id' => $org->id,
                'type' => 'call_debit',
                'credits_delta' => -round($creditsUsed, 2),
                'balance_after' => $newBalance,
                'reference_type' => CallTransaction::class,
                'reference_id' => $transaction->id,
                'description' => "Campaign #{$campaign->id} call to {$contact->phone_number}",
                'created_at' => now(),
            ]);
        }
    }

    private function finalizeCampaignIfComplete(Campaign $campaign): void
    {
        if ($campaign->status !== CampaignStatus::RUNNING) {
            return;
        }

        $remainingOpen = CampaignContact::where('campaign_id', $campaign->id)
            ->whereIn('status', CampaignContactStatus::openValues())
            ->exists();

        if (! $remainingOpen) {
            $campaign->update([
                'status' => CampaignStatus::COMPLETED,
                'completed_at' => now(),
            ]);
        }
    }
}
