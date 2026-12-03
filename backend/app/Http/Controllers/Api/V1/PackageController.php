<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\PackageStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\StorePackageRequest;
use App\Http\Requests\Api\V1\UpdatePackageRequest;
use App\Models\Package;
use App\Models\PackagePurchase;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class PackageController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = Package::query()->withCount('purchases');

        if ($request->filled('status')) {
            $query->where('status', $request->string('status')->toString());
        }

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where('name', 'like', "%{$search}%");
        }

        $perPage = max(1, min(100, $request->integer('per_page', 20)));

        return response()->json($query->orderBy('price_cents')->paginate($perPage));
    }

    public function store(StorePackageRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $package = Package::create([
            'name' => $validated['name'],
            'description' => $validated['description'] ?? null,
            'price_cents' => $validated['price_cents'],
            'currency' => strtolower($validated['currency'] ?? 'usd'),
            'credits' => $validated['credits'],
            'status' => $validated['status'] ?? PackageStatus::ACTIVE->value,
            'stripe_price_id' => $validated['stripe_price_id'] ?? null,
        ]);

        $this->audit->log('package.created', $package, null, $package->toArray());

        return response()->json(['data' => $package], Response::HTTP_CREATED);
    }

    public function show(Package $package): JsonResponse
    {
        return response()->json(['data' => $package->loadCount('purchases')]);
    }

    public function update(UpdatePackageRequest $request, Package $package): JsonResponse
    {
        $validated = $request->validated();

        if (isset($validated['currency'])) {
            $validated['currency'] = strtolower($validated['currency']);
        }

        $old = $package->only(array_keys($validated));
        $package->update($validated);
        $this->audit->log('package.updated', $package, $old, $package->only(array_keys($validated)));

        return response()->json(['data' => $package->fresh()]);
    }

    public function destroy(Package $package): JsonResponse
    {
        if ($package->purchases()->exists()) {
            $package->update(['status' => PackageStatus::INACTIVE]);
            $this->audit->log('package.deactivated_on_delete', $package);

            return response()->json([
                'message' => 'Package has existing purchases and was marked inactive instead of deleted.',
                'data' => $package->fresh(),
            ]);
        }

        $package->delete();
        $this->audit->log('package.deleted', $package);

        return response()->json(['message' => 'Package deleted.']);
    }

    public function purchases(Request $request, ?Package $package = null): JsonResponse
    {
        $query = PackagePurchase::query()
            ->with([
                'organization:id,name,slug',
                'package:id,name,credits,price_cents,currency',
                'initiatedBy:id,name,email',
            ]);

        if ($package) {
            $query->where('package_id', $package->id);
        } elseif ($request->filled('package_id')) {
            $query->where('package_id', $request->integer('package_id'));
        }

        if ($request->filled('organization_id')) {
            $query->where('organization_id', $request->integer('organization_id'));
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

        $perPage = max(1, min(100, $request->integer('per_page', 15)));

        return response()->json($query->orderByDesc('id')->paginate($perPage));
    }
}
