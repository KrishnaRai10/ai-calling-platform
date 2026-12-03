<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\StoreStaffRequest;
use App\Http\Requests\Api\V1\UpdateStaffRequest;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class StaffController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $query = User::query();

        if ($request->filled('role')) {
            $query->where('role', $request->string('role')->toString());
        }

        if ($request->filled('is_active')) {
            $query->where('is_active', $request->boolean('is_active'));
        }

        if ($request->filled('search')) {
            $search = trim($request->string('search')->toString());
            $query->where(function ($q) use ($search): void {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        $perPage = max(1, min(100, $request->integer('per_page', 15)));

        return response()->json($query->latest('id')->paginate($perPage));
    }

    public function store(StoreStaffRequest $request): JsonResponse
    {
        $validated = $request->validated();

        $staff = User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'password' => $validated['password'],
            'role' => $validated['role'],
            'is_active' => $validated['is_active'] ?? true,
        ]);

        $this->audit->log('staff.created', $staff, null, $staff->only(['name', 'email', 'role', 'is_active']));

        return response()->json(['data' => $staff], Response::HTTP_CREATED);
    }

    public function update(UpdateStaffRequest $request, User $staff): JsonResponse
    {
        $validated = $request->validated();

        $old = $staff->only(['name', 'email', 'role', 'is_active']);
        $staff->update($validated);

        $this->audit->log('staff.updated', $staff, $old, $staff->only(['name', 'email', 'role', 'is_active']));

        return response()->json(['data' => $staff->fresh()]);
    }
}
