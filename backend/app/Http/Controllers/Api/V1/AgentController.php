<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\AgentStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\StoreAgentRequest;
use App\Http\Requests\Api\V1\UpdateAgentRequest;
use App\Models\Agent;
use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class AgentController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Agent::query()
            ->with('organization:id,name,status');

        if ($request->filled('organization_id')) {
            $query->where('organization_id', $request->integer('organization_id'));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->string('status')->toString());
        }

        if ($request->filled('direction')) {
            $query->where('direction', $request->string('direction')->toString());
        }

        if ($request->filled('call_type')) {
            $query->where('call_type', $request->string('call_type')->toString());
        }

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where(function (Builder $q) use ($search): void {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('phone_number', 'like', "%{$search}%")
                    ->orWhere('voice', 'like', "%{$search}%")
                    ->orWhereHas('organization', fn (Builder $oq) => $oq->where('name', 'like', "%{$search}%"));
            });
        }

        $allowedSorts = ['id', 'name', 'status', 'direction', 'call_type', 'created_at'];
        $sortBy = in_array($request->string('sort_by')->toString(), $allowedSorts, true)
            ? $request->string('sort_by')->toString()
            : 'created_at';
        $sortDir = strtolower($request->string('sort_dir')->toString()) === 'asc' ? 'asc' : 'desc';

        $perPage = max(1, min(100, $request->integer('per_page', 15)));

        return response()->json(
            $query->orderBy($sortBy, $sortDir)->paginate($perPage)
        );
    }

    public function store(StoreAgentRequest $request): JsonResponse
    {
        $validated = $request->validated();
        if (! isset($validated['status'])) {
            $validated['status'] = AgentStatus::ACTIVE->value;
        }

        $agent = Agent::create($validated);
        $this->audit->log('agent.created', $agent, null, $agent->toArray());

        return response()->json([
            'data' => $agent->load('organization:id,name,status'),
        ], Response::HTTP_CREATED);
    }

    public function show(Agent $agent): JsonResponse
    {
        return response()->json([
            'data' => $agent->load('organization:id,name,status'),
        ]);
    }

    public function update(UpdateAgentRequest $request, Agent $agent): JsonResponse
    {
        $validated = $request->validated();

        $old = $agent->only(array_keys($validated));
        $agent->update($validated);
        $this->audit->log('agent.updated', $agent, $old, $agent->only(array_keys($validated)));

        return response()->json([
            'data' => $agent->fresh()->load('organization:id,name,status'),
        ]);
    }

    public function destroy(Agent $agent): JsonResponse
    {
        $agent->delete();
        $this->audit->log('agent.deleted', $agent);

        return response()->json(['message' => 'Agent deleted.']);
    }
}
