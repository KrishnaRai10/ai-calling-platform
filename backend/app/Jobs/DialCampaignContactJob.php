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
        //for testing purposes, we can simulate a delay to mimic the time taken for a call to complete. This is useful for testing the behavior of the system when calls are in progress.
//         if (app()->environment('local')) {
//     sleep(1); // Simulates a 3-second call duration so you can interact with the UI
// }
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
