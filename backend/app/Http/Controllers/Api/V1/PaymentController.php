<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\OrganizationStatus;
use App\Enums\PackageStatus;
use App\Enums\PurchaseStatus;
use App\Http\Controllers\Controller;
use App\Models\Organization;
use App\Models\Package;
use App\Models\PackagePurchase;
use App\Models\PaymentGateway;
use App\Models\WebhookEvent;
use App\Services\AuditLogger;
use App\Services\StripeGatewayService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class PaymentController extends Controller
{
    public function __construct(
        private readonly StripeGatewayService $stripe,
        private readonly AuditLogger $audit,
    ) {}

    public function gateways(): JsonResponse
    {
        $gateways = PaymentGateway::query()
            ->orderBy('provider')
            ->get()
            ->map(static fn (PaymentGateway $gateway): array => $gateway->toMaskedArray());

        return response()->json(['data' => $gateways]);
    }

    public function updateGateway(Request $request, string $provider): JsonResponse
    {
        if ($provider !== 'stripe') {
            return response()->json(['message' => 'Unsupported payment gateway provider.'], Response::HTTP_NOT_FOUND);
        }

        $validated = $request->validate([
            'display_name' => ['sometimes', 'string', 'max:100'],
            'is_active' => ['sometimes', 'boolean'],
            'is_test_mode' => ['sometimes', 'boolean'],
            'publishable_key' => ['nullable', 'string', 'max:255'],
            'secret_key' => ['nullable', 'string', 'max:255'],
            'webhook_secret' => ['nullable', 'string', 'max:255'],
        ]);

        $gateway = PaymentGateway::firstOrNew(['provider' => 'stripe'], [
            'display_name' => 'Stripe (Test Mode)',
            'is_active' => true,
            'is_test_mode' => true,
        ]);

        $isTestMode = array_key_exists('is_test_mode', $validated)
            ? (bool) $validated['is_test_mode']
            : (bool) $gateway->is_test_mode;

        if ($isTestMode) {
            if (! empty($validated['publishable_key']) && ! str_starts_with($validated['publishable_key'], 'pk_test_')) {
                throw ValidationException::withMessages([
                    'publishable_key' => ['Test mode publishable key must start with pk_test_.'],
                ]);
            }
            if (! empty($validated['secret_key']) && ! str_starts_with($validated['secret_key'], 'sk_test_')) {
                throw ValidationException::withMessages([
                    'secret_key' => ['Test mode secret key must start with sk_test_.'],
                ]);
            }
        }

        $payload = [];
        foreach (['display_name', 'is_active', 'is_test_mode', 'publishable_key', 'secret_key', 'webhook_secret'] as $field) {
            if (array_key_exists($field, $validated)) {
                $payload[$field] = $validated[$field];
            }
        }

        $gateway->fill($payload)->save();
        $this->audit->log('payment_gateway.updated', $gateway, null, $gateway->toMaskedArray());

        return response()->json([
            'data' => $gateway->fresh()->toMaskedArray(),
        ]);
    }

    public function checkout(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'organization_id' => ['required', 'integer', 'exists:organizations,id'],
            'package_id' => ['required', 'integer', 'exists:packages,id'],
            'success_url' => ['nullable', 'url', 'max:500'],
            'cancel_url' => ['nullable', 'url', 'max:500'],
        ]);

        $organization = Organization::findOrFail($validated['organization_id']);
        if ($organization->status !== OrganizationStatus::ACTIVE) {
            return response()->json([
                'message' => 'Cannot create checkout for an inactive organization.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $package = Package::findOrFail($validated['package_id']);
        if ($package->status !== PackageStatus::ACTIVE) {
            return response()->json([
                'message' => 'Cannot purchase an inactive package.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $purchase = PackagePurchase::create([
            'organization_id' => $organization->id,
            'package_id' => $package->id,
            'initiated_by_user_id' => $request->user()?->id,
            'gateway' => 'stripe',
            'amount_cents' => $package->price_cents,
            'currency' => $package->currency,
            'credits_awarded' => $package->credits,
            'status' => PurchaseStatus::PENDING,
        ]);

        try {
            $session = $this->stripe->createCheckoutSession(
                purchase: $purchase,
                organization: $organization,
                package: $package,
                successUrl: $validated['success_url'] ?? config('callforce.checkout_success_url'),
                cancelUrl: $validated['cancel_url'] ?? config('callforce.checkout_cancel_url'),
            );
        } catch (Throwable $e) {
            $purchase->update([
                'status' => PurchaseStatus::FAILED,
                'metadata' => ['error' => $e->getMessage()],
            ]);

            return response()->json([
                'message' => 'Failed to initialize Stripe Checkout session.',
                'error' => $e->getMessage(),
            ], Response::HTTP_BAD_GATEWAY);
        }

        $purchase->update([
            'stripe_checkout_session_id' => $session['id'],
        ]);

        $this->audit->log('payment.checkout_created', $purchase, null, [
            'organization_id' => $organization->id,
            'package_id' => $package->id,
            'session_id' => $session['id'],
        ]);

        return response()->json([
            'data' => [
                'purchase' => $purchase->fresh(),
                'checkout_session_id' => $session['id'],
                'checkout_url' => $session['url'],
            ],
        ], Response::HTTP_CREATED);
    }

    public function webhookLogs(Request $request): JsonResponse
    {
        $perPage = max(1, min(100, $request->integer('per_page', 20)));

        $logs = WebhookEvent::query()
            ->with('packagePurchase:id,organization_id,package_id,amount_cents,credits_awarded,status')
            ->orderByDesc('id')
            ->paginate($perPage);

        return response()->json($logs);
    }
}
