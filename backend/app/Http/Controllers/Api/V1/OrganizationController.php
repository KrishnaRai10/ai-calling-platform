<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\OrganizationStatus;
use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class OrganizationController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = $this->buildFilteredQuery($request)
            ->withCount(['agents', 'campaigns']);

        $allowedSorts = ['id', 'name', 'email', 'status', 'wallet_balance', 'created_at'];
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
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255', 'unique:organizations,slug'],
            'email' => ['required', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'regex:/^\+[1-9]\d{6,14}$/'],
            'status' => ['sometimes', Rule::enum(OrganizationStatus::class)],
            'wallet_balance' => ['sometimes', 'numeric', 'min:0'],
            'concurrency_limit' => ['sometimes', 'integer', 'min:1', 'max:200'],
            'feature_sms' => ['sometimes', 'boolean'],
            'feature_call_transfer' => ['sometimes', 'boolean'],
            'feature_caller_memory' => ['sometimes', 'boolean'],
        ]);

        $slug = $validated['slug'] ?? $this->generateUniqueSlug($validated['name']);

        $organization = Organization::create([
            'name' => $validated['name'],
            'slug' => $slug,
            'email' => $validated['email'],
            'phone' => $validated['phone'] ?? null,
            'status' => $validated['status'] ?? OrganizationStatus::ACTIVE->value,
            'wallet_balance' => $validated['wallet_balance'] ?? 0,
            'concurrency_limit' => $validated['concurrency_limit'] ?? config('callforce.default_org_concurrency_limit', 5),
            'feature_sms' => $validated['feature_sms'] ?? false,
            'feature_call_transfer' => $validated['feature_call_transfer'] ?? false,
            'feature_caller_memory' => $validated['feature_caller_memory'] ?? false,
        ]);

        $this->audit->log('organization.created', $organization, null, $organization->toArray());

        return response()->json([
            'data' => $organization->loadCount(['agents', 'campaigns']),
        ], Response::HTTP_CREATED);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $organization = Organization::withTrashed()
            ->withCount(['agents', 'campaigns', 'callTransactions'])
            ->findOrFail($id);

        $agents = $organization->agents()
            ->orderByDesc('id')
            ->get();

        $walletTransactions = $organization->walletTransactions()
            ->orderByDesc('id')
            ->limit(25)
            ->get();

        $callTransactions = $organization->callTransactions()
            ->with('agent:id,name,direction,call_type')
            ->orderByDesc('started_at')
            ->paginate(max(1, min(50, $request->integer('transactions_per_page', 15))));

        $packagePurchases = $organization->packagePurchases()
            ->with('package:id,name,credits,price_cents,currency')
            ->orderByDesc('id')
            ->limit(25)
            ->get();

        return response()->json([
            'data' => [
                'organization' => $organization,
                'wallet_balance' => (float) $organization->wallet_balance,
                'agents' => $agents,
                'wallet_transactions' => $walletTransactions,
                'package_purchases' => $packagePurchases,
                'call_transactions' => $callTransactions,
            ],
        ]);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $organization = Organization::withTrashed()->findOrFail($id);

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'slug' => ['sometimes', 'string', 'max:255', Rule::unique('organizations', 'slug')->ignore($organization->id)],
            'email' => ['sometimes', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'regex:/^\+[1-9]\d{6,14}$/'],
            'status' => ['sometimes', Rule::enum(OrganizationStatus::class)],
            'concurrency_limit' => ['sometimes', 'integer', 'min:1', 'max:200'],
            'feature_sms' => ['sometimes', 'boolean'],
            'feature_call_transfer' => ['sometimes', 'boolean'],
            'feature_caller_memory' => ['sometimes', 'boolean'],
        ]);

        $old = $organization->only(array_keys($validated));
        $organization->update($validated);

        $this->audit->log('organization.updated', $organization, $old, $organization->only(array_keys($validated)));

        return response()->json([
            'data' => $organization->fresh()->loadCount(['agents', 'campaigns']),
        ]);
    }

    public function activate(int $id): JsonResponse
    {
        $organization = Organization::withTrashed()->findOrFail($id);
        $oldStatus = $organization->status->value;

        $organization->update(['status' => OrganizationStatus::ACTIVE]);
        $this->audit->log('organization.activated', $organization, ['status' => $oldStatus], ['status' => 'active']);

        return response()->json(['data' => $organization->fresh()]);
    }

    public function deactivate(int $id): JsonResponse
    {
        $organization = Organization::withTrashed()->findOrFail($id);
        $oldStatus = $organization->status->value;

        $organization->update(['status' => OrganizationStatus::INACTIVE]);
        $this->audit->log('organization.deactivated', $organization, ['status' => $oldStatus], ['status' => 'inactive']);

        return response()->json(['data' => $organization->fresh()]);
    }

    public function destroy(int $id): JsonResponse
    {
        $organization = Organization::findOrFail($id);
        $organization->delete();

        $this->audit->log('organization.soft_deleted', $organization, null, ['deleted_at' => $organization->deleted_at]);

        return response()->json(['message' => 'Organization soft deleted.']);
    }

    public function restore(int $id): JsonResponse
    {
        $organization = Organization::onlyTrashed()->findOrFail($id);
        $organization->restore();

        $this->audit->log('organization.restored', $organization);

        return response()->json(['data' => $organization->fresh()]);
    }

    public function bulkAction(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:200'],
            'ids.*' => ['integer'],
            'action' => ['required', Rule::in(['activate', 'deactivate', 'delete', 'restore'])],
        ]);

        $ids = array_values(array_unique($validated['ids']));
        $action = $validated['action'];

        $affected = DB::transaction(function () use ($ids, $action): int {
            return match ($action) {
                'activate' => Organization::withTrashed()->whereIn('id', $ids)->update(['status' => OrganizationStatus::ACTIVE->value]),
                'deactivate' => Organization::withTrashed()->whereIn('id', $ids)->update(['status' => OrganizationStatus::INACTIVE->value]),
                'delete' => Organization::whereIn('id', $ids)->delete(),
                'restore' => Organization::onlyTrashed()->whereIn('id', $ids)->restore(),
            };
        });

        $this->audit->log("organization.bulk_{$action}", null, null, [
            'ids' => $ids,
            'affected' => $affected,
        ]);

        return response()->json([
            'message' => "Bulk action '{$action}' completed.",
            'affected_count' => $affected,
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $query = $this->buildFilteredQuery($request)->withCount('agents')->orderBy('id');

        return response()->streamDownload(function () use ($query): void {
            $handle = fopen('php://output', 'w');
            fputcsv($handle, [
                'ID',
                'Name',
                'Slug',
                'Email',
                'Phone',
                'Status',
                'Wallet Balance',
                'Concurrency Limit',
                'SMS',
                'Call Transfer',
                'Caller Memory',
                'Agents Count',
                'Created At',
            ]);

            $query->chunkById(500, function ($organizations) use ($handle): void {
                foreach ($organizations as $org) {
                    fputcsv($handle, [
                        $org->id,
                        $org->name,
                        $org->slug,
                        $org->email,
                        $org->phone ?? '',
                        $org->status->value,
                        $org->wallet_balance,
                        $org->concurrency_limit,
                        $org->feature_sms ? 'Yes' : 'No',
                        $org->feature_call_transfer ? 'Yes' : 'No',
                        $org->feature_caller_memory ? 'Yes' : 'No',
                        $org->agents_count,
                        $org->created_at?->toIso8601String() ?? '',
                    ]);
                }
            });

            fclose($handle);
        }, 'organizations-export.csv', [
            'Content-Type' => 'text/csv; charset=UTF-8',
        ]);
    }

    private function buildFilteredQuery(Request $request): Builder
    {
        $query = Organization::query();

        $trashed = $request->string('trashed')->toString();
        if ($trashed === 'with') {
            $query->withTrashed();
        } elseif ($trashed === 'only') {
            $query->onlyTrashed();
        }

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where(function (Builder $q) use ($search): void {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('slug', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%");
            });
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

        foreach (['feature_sms', 'feature_call_transfer', 'feature_caller_memory'] as $feature) {
            if ($request->has($feature) && $request->input($feature) !== null && $request->input($feature) !== '') {
                $query->where($feature, $request->boolean($feature));
            }
        }

        return $query;
    }

    private function generateUniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'organization';
        $slug = $base;
        $counter = 1;

        while (Organization::withTrashed()->where('slug', $slug)->exists()) {
            $slug = "{$base}-{$counter}";
            $counter++;
        }

        return $slug;
    }
}
