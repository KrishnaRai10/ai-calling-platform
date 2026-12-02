<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\AgentDirection;
use App\Enums\AgentStatus;
use App\Enums\CallType;
use App\Http\Controllers\Controller;
use App\Models\Agent;
use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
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

    public function store(Request $request): JsonResponse
    {
        $validated = $this->validateAgent($request, isCreate: true);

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

    public function update(Request $request, Agent $agent): JsonResponse
    {
        $validated = $this->validateAgent($request, isCreate: false, existing: $agent);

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

    /**
     * @return array<string, mixed>
     */
    private function validateAgent(Request $request, bool $isCreate, ?Agent $existing = null): array
    {
        $req = $isCreate ? 'required' : 'sometimes';

        $validated = $request->validate([
            'organization_id' => [$req, 'integer', Rule::exists('organizations', 'id')->whereNull('deleted_at')],
            'name' => [$req, 'string', 'max:255'],
            'status' => ['sometimes', Rule::enum(AgentStatus::class)],
            'direction' => [$req, Rule::enum(AgentDirection::class)],
            'call_type' => [$req, Rule::enum(CallType::class)],
            'phone_number' => ['nullable', 'string', 'regex:/^\+[1-9]\d{6,14}$/'],
            'voice' => [$req, 'string', 'max:100'],
            'languages' => [$req, 'array', 'min:1'],
            'languages.*' => ['required', 'string', 'max:24'],
            'call_transfer_enabled' => ['sometimes', 'boolean'],
            'call_transfer_number' => ['nullable', 'string', 'regex:/^\+[1-9]\d{6,14}$/'],
            'call_transfer_conditions' => ['nullable', 'array'],
            'system_prompt' => ['nullable', 'string', 'max:5000'],
        ]);

        $transferEnabled = array_key_exists('call_transfer_enabled', $validated)
            ? (bool) $validated['call_transfer_enabled']
            : ($existing?->call_transfer_enabled ?? false);

        $transferNumber = array_key_exists('call_transfer_number', $validated)
            ? $validated['call_transfer_number']
            : $existing?->call_transfer_number;

        if ($transferEnabled && empty($transferNumber)) {
            abort(response()->json([
                'message' => 'A valid E.164 call_transfer_number is required when call_transfer_enabled is true.',
                'errors' => [
                    'call_transfer_number' => ['Call transfer number is required when call transfer is enabled.'],
                ],
            ], Response::HTTP_UNPROCESSABLE_ENTITY));
        }

        if ($isCreate && ! isset($validated['status'])) {
            $validated['status'] = AgentStatus::ACTIVE->value;
        }

        return $validated;
    }
}
