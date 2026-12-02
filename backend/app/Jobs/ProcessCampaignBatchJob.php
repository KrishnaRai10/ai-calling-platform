<?php

namespace App\Jobs;

use App\Enums\CampaignContactStatus;
use App\Enums\CampaignStatus;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Models\Organization;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;

class ProcessCampaignBatchJob implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public readonly int $campaignId,
    ) {}

    public function handle(): void
    {
        $claimedContactIds = DB::transaction(function (): array {
            $campaign = Campaign::find($this->campaignId);

            if (! $campaign || $campaign->status !== CampaignStatus::RUNNING) {
                return [];
            }

            $organization = Organization::withTrashed()
                ->whereKey($campaign->organization_id)
                ->lockForUpdate()
                ->first();

            if (! $organization) {
                return [];
            }

            $concurrencyLimit = max(
                1,
                (int) ($campaign->concurrency_limit ?: $organization->concurrency_limit ?: config('callforce.default_org_concurrency_limit', 5))
            );

            $inFlightCount = CampaignContact::query()
                ->where('organization_id', $organization->id)
                ->whereIn('status', CampaignContactStatus::inFlightValues())
                ->count();

            $availableSlots = max(0, $concurrencyLimit - $inFlightCount);
            if ($availableSlots === 0) {
                return [];
            }

            $contacts = CampaignContact::query()
                ->where('campaign_id', $campaign->id)
                ->where('status', CampaignContactStatus::PENDING)
                ->orderBy('id')
                ->limit($availableSlots)
                ->lockForUpdate()
                ->get();

            if ($contacts->isEmpty()) {
                $stillOpen = CampaignContact::query()
                    ->where('campaign_id', $campaign->id)
                    ->whereIn('status', CampaignContactStatus::openValues())
                    ->exists();

                if (! $stillOpen) {
                    $campaign->update([
                        'status' => CampaignStatus::COMPLETED,
                        'completed_at' => now(),
                    ]);
                }

                return [];
            }

            $now = now();
            $ids = [];
            foreach ($contacts as $contact) {
                $contact->update([
                    'status' => CampaignContactStatus::DIALING,
                    'attempts' => $contact->attempts + 1,
                    'dialed_at' => $now,
                ]);
                $ids[] = $contact->id;
            }

            return $ids;
        });

        foreach ($claimedContactIds as $contactId) {
            DialCampaignContactJob::dispatch($contactId);
        }

        // Under async queue workers, if slots were busy, schedule a short retry check.
        if ($claimedContactIds === [] && config('queue.default') !== 'sync') {
            $campaign = Campaign::find($this->campaignId);
            if ($campaign && $campaign->status === CampaignStatus::RUNNING) {
                $hasPending = CampaignContact::where('campaign_id', $campaign->id)
                    ->where('status', CampaignContactStatus::PENDING)
                    ->exists();

                if ($hasPending) {
                    self::dispatch($campaign->id)->delay(now()->addSeconds(2));
                }
            }
        }
    }
}
