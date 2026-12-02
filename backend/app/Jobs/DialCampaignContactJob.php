<?php

namespace App\Jobs;

use App\Enums\CampaignContactStatus;
use App\Enums\CampaignStatus;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Services\FakeDialerService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class DialCampaignContactJob implements ShouldQueue
{
    use Queueable;

    public function __construct(
        public readonly int $campaignContactId,
    ) {}

    public function handle(FakeDialerService $dialer): void
    {
        $contact = CampaignContact::find($this->campaignContactId);
        if (! $contact) {
            return;
        }

        $dialed = $dialer->dial($contact);

        if (config('queue.default') !== 'sync') {
            $campaign = Campaign::find($dialed->campaign_id);
            if ($campaign && $campaign->status === CampaignStatus::RUNNING) {
                $hasPending = CampaignContact::where('campaign_id', $campaign->id)
                    ->where('status', CampaignContactStatus::PENDING)
                    ->exists();

                if ($hasPending) {
                    ProcessCampaignBatchJob::dispatch($campaign->id);
                }
            }
        }
    }
}
