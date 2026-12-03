<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\AgentDirection;
use App\Enums\AgentStatus;
use App\Enums\CampaignContactStatus;
use App\Enums\CampaignStatus;
use App\Enums\OrganizationStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\CampaignReportRequest;
use App\Http\Requests\Api\V1\StoreCampaignRequest;
use App\Jobs\ProcessCampaignBatchJob;
use App\Models\Agent;
use App\Models\Campaign;
use App\Models\CampaignContact;
use App\Models\Organization;
use App\Services\AuditLogger;
use App\Services\CampaignReportExporterService;
use App\Services\ContactListParserService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class CampaignController extends Controller
{
    public function __construct(
        private readonly ContactListParserService $parser,
        private readonly CampaignReportExporterService $exporter,
        private readonly AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Campaign::query()
            ->with([
                'organization:id,name,status,concurrency_limit',
                'agent:id,name,direction,call_type,phone_number',
                'createdBy:id,name,email',
            ]);

        if ($request->filled('organization_id')) {
            $query->where('organization_id', $request->integer('organization_id'));
        }

        if ($request->filled('agent_id')) {
            $query->where('agent_id', $request->integer('agent_id'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->string('status')->toString());
        }

        if ($request->filled('date_from')) {
            $query->where('created_at', '>=', CarbonImmutable::parse($request->string('date_from')->toString())->startOfDay());
        }

        if ($request->filled('date_to')) {
            $query->where('created_at', '<=', CarbonImmutable::parse($request->string('date_to')->toString())->endOfDay());
        }

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where(function (Builder $q) use ($search): void {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('outbound_number', 'like', "%{$search}%")
                    ->orWhereHas('organization', fn (Builder $oq) => $oq->where('name', 'like', "%{$search}%"));
            });
        }

        $perPage = max(1, min(100, $request->integer('per_page', 15)));
        $paginator = $query->orderByDesc('id')->paginate($perPage);

        $campaignIds = $paginator->getCollection()->pluck('id')->all();
        $progressByCampaign = $this->getProgressMapForCampaignIds($campaignIds);

        $paginator->through(function (Campaign $campaign) use ($progressByCampaign): array {
            $data = $campaign->toArray();
            $data['progress'] = $progressByCampaign[$campaign->id] ?? $this->emptyProgressCounts();

            return $data;
        });

        return response()->json($paginator);
    }

    public function store(StoreCampaignRequest $request): JsonResponse
    {
        $validated = $request->validated();

        if (! $request->hasFile('contacts_file') && empty($validated['contacts'])) {
            throw ValidationException::withMessages([
                'contacts_file' => ['Either contacts_file (.csv/.xlsx) or contacts array is required.'],
            ]);
        }

        $organization = Organization::findOrFail($validated['organization_id']);
        if ($organization->status !== OrganizationStatus::ACTIVE) {
            throw ValidationException::withMessages([
                'organization_id' => ['Campaigns can only be created for active organizations.'],
            ]);
        }

        $agent = Agent::findOrFail($validated['agent_id']);
        if ($agent->organization_id !== $organization->id) {
            throw ValidationException::withMessages([
                'agent_id' => ['Selected agent does not belong to the chosen organization.'],
            ]);
        }
        if ($agent->status !== AgentStatus::ACTIVE) {
            throw ValidationException::withMessages([
                'agent_id' => ['Selected agent is currently inactive.'],
            ]);
        }
        if ($agent->direction !== AgentDirection::OUTBOUND) {
            throw ValidationException::withMessages([
                'agent_id' => ['Campaigns require an outbound AI voice agent.'],
            ]);
        }

        $maxContacts = (int) config('callforce.campaign_max_contacts', 1000);
        $parsed = $request->hasFile('contacts_file')
            ? $this->parser->parseUploadedFile($request->file('contacts_file'), $maxContacts)
            : $this->parser->parseStructuredArray($validated['contacts'], $maxContacts);

        $contacts = $parsed['contacts'];
        $phoneList = array_column($contacts, 'phone_number');
        $startImmediately = (bool) ($validated['start_immediately'] ?? true);

        $campaign = DB::transaction(function () use ($organization, $agent, $validated, $contacts, $phoneList, $startImmediately, $request): Campaign {
            // Lock agent row to prevent concurrent creation of two active campaigns for the same agent.
            Agent::whereKey($agent->id)->lockForUpdate()->first();

            $agentHasActiveCampaign = Campaign::query()
                ->where('agent_id', $agent->id)
                ->whereIn('status', CampaignStatus::activeValues())
                ->exists();

            if ($agentHasActiveCampaign) {
                throw ValidationException::withMessages([
                    'agent_id' => ['This agent already has an active campaign (running or paused). Stop or finish it first.'],
                ]);
            }

            $conflictingPhones = $this->findConflictingActiveNumbers($organization->id, $phoneList);
            if ($conflictingPhones !== []) {
                throw ValidationException::withMessages([
                    'contacts' => [
                        'Some phone numbers are already in another active campaign for this organization: '
                        .implode(', ', array_slice($conflictingPhones, 0, 10)),
                    ],
                ]);
            }

            $campaign = Campaign::create([
                'organization_id' => $organization->id,
                'agent_id' => $agent->id,
                'created_by_user_id' => $request->user()?->id,
                'name' => $validated['name'],
                'outbound_number' => $validated['outbound_number'],
                'status' => $startImmediately ? CampaignStatus::RUNNING : CampaignStatus::DRAFT,
                'concurrency_limit' => $validated['concurrency_limit'] ?? $organization->concurrency_limit,
                'total_contacts' => count($contacts),
                'started_at' => $startImmediately ? now() : null,
            ]);

            $now = now();
            $rows = array_map(static fn (array $contact): array => [
                'campaign_id' => $campaign->id,
                'organization_id' => $organization->id,
                'phone_number' => $contact['phone_number'],
                'name' => $contact['name'],
                'context' => $contact['context'],
                'custom_columns' => json_encode($contact['custom_columns']),
                'status' => CampaignContactStatus::PENDING->value,
                'attempts' => 0,
                'duration_seconds' => 0,
                'created_at' => $now,
                'updated_at' => $now,
            ], $contacts);

            foreach (array_chunk($rows, 500) as $chunk) {
                CampaignContact::insert($chunk);
            }

            return $campaign;
        });

        $this->audit->log('campaign.created', $campaign, null, [
            'name' => $campaign->name,
            'organization_id' => $campaign->organization_id,
            'agent_id' => $campaign->agent_id,
            'total_contacts' => $campaign->total_contacts,
            'status' => $campaign->status->value,
        ]);

        if ($campaign->status === CampaignStatus::RUNNING) {
            ProcessCampaignBatchJob::dispatch($campaign->id);
        }

        return response()->json([
            'data' => $campaign->fresh()->load(['organization:id,name', 'agent:id,name,direction,call_type']),
            'import_summary' => $parsed['summary'],
            'progress' => $this->getProgressMapForCampaignIds([$campaign->id])[$campaign->id] ?? $this->emptyProgressCounts(),
        ], Response::HTTP_CREATED);
    }

    public function show(Request $request, Campaign $campaign): JsonResponse
    {
        $campaign->load([
            'organization:id,name,concurrency_limit',
            'agent:id,name,direction,call_type,phone_number',
            'createdBy:id,name,email',
        ]);

        $contactsQuery = $campaign->contacts();

        if ($request->filled('contact_status')) {
            $contactsQuery->where('status', $request->string('contact_status')->toString());
        }

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $contactsQuery->where(function (Builder $q) use ($search): void {
                $q->where('phone_number', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%");
            });
        }

        $perPage = max(1, min(100, $request->integer('per_page', 25)));

        return response()->json([
            'data' => $campaign,
            'progress' => $this->getProgressMapForCampaignIds([$campaign->id])[$campaign->id] ?? $this->emptyProgressCounts(),
            'contacts' => $contactsQuery->orderBy('id')->paginate($perPage),
        ]);
    }

    public function pause(Campaign $campaign): JsonResponse
    {
        $updated = DB::transaction(function () use ($campaign): Campaign {
            $locked = Campaign::lockForUpdate()->findOrFail($campaign->id);

            // If already completed or stopped, do nothing and return the locked model
Log::info('CampaignController@pause: checking status', [
    'campaign_id' => $locked->id,
    'current_status' => $locked->status?->value,
    'allowed_terminal_statuses' => [
        CampaignStatus::PAUSED->value,
        CampaignStatus::COMPLETED->value,
        CampaignStatus::STOPPED->value,
    ],
]);
            if (in_array($locked->status, [
                CampaignStatus::PAUSED,
                CampaignStatus::COMPLETED,
                CampaignStatus::STOPPED,
            ], true)) {
                return $locked;
            }
            // Still reject invalid pre-start states (e.g., DRAFT) with 422
            if ($locked->status !== CampaignStatus::RUNNING) {
                throw ValidationException::withMessages([
                    'status' => ['Only a running campaign can be paused.'],
                ]);
            }

            $locked->update([
                'status' => CampaignStatus::PAUSED,
                'paused_at' => now(),
            ]);

            return $locked->fresh();
        });

        $this->audit->log('campaign.paused', $updated);

        return response()->json([
            'data' => $updated,
            'progress' => $this->getProgressMapForCampaignIds([$updated->id])[$updated->id] ?? $this->emptyProgressCounts(),
        ]);
    }

    public function resume(Campaign $campaign): JsonResponse
    {
        $updated = DB::transaction(function () use ($campaign): Campaign {
            $locked = Campaign::lockForUpdate()->findOrFail($campaign->id);

            if (! in_array($locked->status, [CampaignStatus::PAUSED, CampaignStatus::DRAFT], true)) {
                throw ValidationException::withMessages([
                    'status' => ['Only a paused or draft campaign can be resumed/started.'],
                ]);
            }

            $otherActive = Campaign::query()
                ->where('agent_id', $locked->agent_id)
                ->where('id', '!=', $locked->id)
                ->whereIn('status', CampaignStatus::activeValues())
                ->exists();

            if ($otherActive) {
                throw ValidationException::withMessages([
                    'agent_id' => ['This agent currently has another active campaign.'],
                ]);
            }

            $locked->update([
                'status' => CampaignStatus::RUNNING,
                'started_at' => $locked->started_at ?? now(),
                'paused_at' => null,
            ]);

            return $locked->fresh();
        });

        $this->audit->log('campaign.resumed', $updated);
        ProcessCampaignBatchJob::dispatch($updated->id);

        return response()->json([
            'data' => $updated,
            'progress' => $this->getProgressMapForCampaignIds([$updated->id])[$updated->id] ?? $this->emptyProgressCounts(),
        ]);
    }

    public function stop(Campaign $campaign): JsonResponse
    {
        $result = DB::transaction(function () use ($campaign): array {
            $locked = Campaign::lockForUpdate()->findOrFail($campaign->id);

            if (in_array($locked->status, [CampaignStatus::STOPPED, CampaignStatus::COMPLETED], true)) {
                throw ValidationException::withMessages([
                    'status' => ['Campaign is already stopped or completed.'],
                ]);
            }

            $locked->update([
                'status' => CampaignStatus::STOPPED,
                'stopped_at' => now(),
            ]);

            $cancelledCount = CampaignContact::query()
                ->where('campaign_id', $locked->id)
                ->whereIn('status', [
                    CampaignContactStatus::PENDING->value,
                    CampaignContactStatus::DIALING->value,
                ])
                ->update([
                    'status' => CampaignContactStatus::CANCELLED->value,
                    'ended_at' => now(),
                ]);

            return [
                'campaign' => $locked->fresh(),
                'cancelled_count' => $cancelledCount,
            ];
        });

        $this->audit->log('campaign.stopped', $result['campaign'], null, [
            'cancelled_contacts' => $result['cancelled_count'],
        ]);

        return response()->json([
            'data' => $result['campaign'],
            'cancelled_contacts' => $result['cancelled_count'],
            'progress' => $this->getProgressMapForCampaignIds([$result['campaign']->id])[$result['campaign']->id] ?? $this->emptyProgressCounts(),
        ]);
    }

    public function report(CampaignReportRequest $request, Campaign $campaign): StreamedResponse
    {
        $validated = $request->validated();

        return $this->exporter->streamReport($campaign, $validated['format'] ?? 'csv');
    }

    /**
     * @param  list<string>  $phones
     * @return list<string>
     */
    private function findConflictingActiveNumbers(int $organizationId, array $phones): array
    {
        $conflicts = [];

        foreach (array_chunk($phones, 250) as $chunk) {
            $found = CampaignContact::query()
                ->join('campaigns', 'campaigns.id', '=', 'campaign_contacts.campaign_id')
                ->where('campaign_contacts.organization_id', $organizationId)
                ->whereIn('campaigns.status', CampaignStatus::activeValues())
                ->whereIn('campaign_contacts.status', CampaignContactStatus::openValues())
                ->whereIn('campaign_contacts.phone_number', $chunk)
                ->distinct()
                ->pluck('campaign_contacts.phone_number')
                ->all();

            array_push($conflicts, ...$found);
        }

        return array_values(array_unique($conflicts));
    }

    /**
     * @param  list<int>  $campaignIds
     * @return array<int, array<string, int|float>>
     */
    private function getProgressMapForCampaignIds(array $campaignIds): array
    {
        if ($campaignIds === []) {
            return [];
        }

        $rows = CampaignContact::query()
            ->whereIn('campaign_id', $campaignIds)
            ->selectRaw('campaign_id, status, COUNT(*) as total, COALESCE(SUM(duration_seconds), 0) as total_duration')
            ->groupBy('campaign_id', 'status')
            ->get();

        $map = [];
        foreach ($campaignIds as $id) {
            $map[$id] = $this->emptyProgressCounts();
        }

        foreach ($rows as $row) {
            $cid = (int) $row->campaign_id;
            $statusKey = $row->status instanceof CampaignContactStatus ? $row->status->value : (string) $row->status;
            $count = (int) $row->total;
            $map[$cid][$statusKey] = $count;
            $map[$cid]['total'] += $count;
            $map[$cid]['total_duration_seconds'] += (int) $row->total_duration;
        }

        foreach ($map as $cid => $counts) {
            $total = $counts['total'];
            $finalized = $total - $counts['pending'] - $counts['dialing'] - $counts['in_progress'];
            $map[$cid]['completion_percent'] = $total > 0 ? round(($finalized / $total) * 100, 2) : 0.0;
        }

        return $map;
    }

    /**
     * @return array<string, int|float>
     */
    private function emptyProgressCounts(): array
    {
        $counts = [
            'total' => 0,
            'total_duration_seconds' => 0,
            'completion_percent' => 0.0,
        ];

        foreach (CampaignContactStatus::cases() as $case) {
            $counts[$case->value] = 0;
        }

        return $counts;
    }
}
