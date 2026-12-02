<?php

namespace Tests\Feature;

use App\Enums\PurchaseStatus;
use App\Models\Organization;
use App\Models\Package;
use App\Models\PackagePurchase;
use App\Models\PaymentGateway;
use App\Models\User;
use App\Models\WalletTransaction;
use App\Models\WebhookEvent;
use App\Services\StripeGatewayService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Tests\TestCase;

class WebhookIdempotencyTest extends TestCase
{
    use RefreshDatabase;

    private string $webhookSecret = 'whsec_test_callforce_signing_secret_12345';

    public function test_gateway_keys_are_encrypted_at_rest_and_masked_in_api_responses(): void
    {
        $superAdmin = User::factory()->superAdmin()->create();
        Sanctum::actingAs($superAdmin);

        $plainSecret = 'sk_test_51CallForceSuperSecretKey9876';
        $plainPublishable = 'pk_test_51CallForcePublishableKey4321';
        $plainWebhook = 'whsec_51CallForceWebhookSecret5555';

        $response = $this->putJson('/api/v1/payment-gateways/stripe', [
            'is_active' => true,
            'is_test_mode' => true,
            'publishable_key' => $plainPublishable,
            'secret_key' => $plainSecret,
            'webhook_secret' => $plainWebhook,
        ])->assertOk();

        // Masked response never contains plaintext secrets
        $response->assertJsonMissing(['secret_key' => $plainSecret])
            ->assertJsonPath('data.has_secret_key', true)
            ->assertJsonPath('data.has_webhook_secret', true);

        $body = $response->getContent();
        $this->assertStringNotContainsString($plainSecret, $body);
        $this->assertStringNotContainsString($plainPublishable, $body);
        $this->assertStringNotContainsString($plainWebhook, $body);

        // Database raw column stores encrypted ciphertext, not plaintext
        $rawRow = DB::table('payment_gateways')->where('provider', 'stripe')->first();
        $this->assertNotNull($rawRow);
        $this->assertNotEquals($plainSecret, $rawRow->secret_key);
        $this->assertNotEquals($plainWebhook, $rawRow->webhook_secret);

        // Model decrypts properly in PHP
        $gateway = PaymentGateway::where('provider', 'stripe')->firstOrFail();
        $this->assertSame($plainSecret, $gateway->secret_key);
        $this->assertSame($plainWebhook, $gateway->webhook_secret);
    }

    public function test_checkout_creates_pending_purchase_and_stripe_webhook_credits_wallet_idempotently(): void
    {
        $finance = User::factory()->finance()->create();
        $org = Organization::create([
            'name' => 'Billing Org',
            'slug' => 'billing-org',
            'email' => 'billing@org.test',
            'wallet_balance' => 250.00,
        ]);
        $package = Package::create([
            'name' => 'Growth 5k',
            'price_cents' => 19900,
            'currency' => 'usd',
            'credits' => 5000.00,
        ]);

        PaymentGateway::create([
            'provider' => 'stripe',
            'display_name' => 'Stripe (Test Mode)',
            'is_active' => true,
            'is_test_mode' => true,
            'publishable_key' => 'pk_test_1234567890',
            'secret_key' => 'sk_test_1234567890',
            'webhook_secret' => $this->webhookSecret,
        ]);

        $mockStripe = Mockery::mock(StripeGatewayService::class)->makePartial();
        $mockStripe->shouldReceive('createCheckoutSession')
            ->once()
            ->andReturn([
                'id' => 'cs_test_session_001',
                'url' => 'https://checkout.stripe.com/c/pay/cs_test_session_001',
            ]);
        $this->app->instance(StripeGatewayService::class, $mockStripe);

        Sanctum::actingAs($finance);

        $checkoutRes = $this->postJson('/api/v1/payments/checkout', [
            'organization_id' => $org->id,
            'package_id' => $package->id,
        ])->assertCreated()
            ->assertJsonPath('data.checkout_session_id', 'cs_test_session_001');

        $purchaseId = $checkoutRes->json('data.purchase.id');

        // Wallet must NOT be credited before webhook arrives
        $this->assertEquals(250.00, (float) $org->fresh()->wallet_balance);

        // Build real signed Stripe webhook payload
        $payload = json_encode([
            'id' => 'evt_test_checkout_001',
            'object' => 'event',
            'type' => 'checkout.session.completed',
            'data' => [
                'object' => [
                    'id' => 'cs_test_session_001',
                    'object' => 'checkout.session',
                    'payment_intent' => 'pi_test_001',
                    'client_reference_id' => (string) $purchaseId,
                    'metadata' => [
                        'purchase_id' => (string) $purchaseId,
                    ],
                ],
            ],
        ], JSON_THROW_ON_ERROR);

        // Invalid signature must be rejected
        $this->call('POST', '/api/v1/webhooks/stripe', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_STRIPE_SIGNATURE' => 't=123,v1=invalid',
        ], $payload)->assertBadRequest();

        // First valid delivery credits wallet
        $sigHeader1 = $this->signStripePayload($payload, $this->webhookSecret);
        $this->call('POST', '/api/v1/webhooks/stripe', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_STRIPE_SIGNATURE' => $sigHeader1,
        ], $payload)->assertOk()
            ->assertJsonPath('result.status', 'credited')
            ->assertJsonPath('result.idempotent', false);

        $this->assertEquals(5250.00, (float) $org->fresh()->wallet_balance);
        $this->assertSame(PurchaseStatus::COMPLETED, PackagePurchase::find($purchaseId)->status);
        $this->assertSame(1, WalletTransaction::where('organization_id', $org->id)->count());

        // Second delivery of the exact same webhook event MUST NOT credit twice
        $sigHeader2 = $this->signStripePayload($payload, $this->webhookSecret);
        $this->call('POST', '/api/v1/webhooks/stripe', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_STRIPE_SIGNATURE' => $sigHeader2,
        ], $payload)->assertOk()
            ->assertJsonPath('result.status', 'already_processed')
            ->assertJsonPath('result.idempotent', true);

        $this->assertEquals(5250.00, (float) $org->fresh()->wallet_balance);
        $this->assertSame(1, WalletTransaction::where('organization_id', $org->id)->count());
        $this->assertSame(1, WebhookEvent::where('event_id', 'evt_test_checkout_001')->count());

        // Even a distinct Stripe event ID referencing the same already-completed purchase must NOT double-credit
        $payloadSecondEvent = json_encode([
            'id' => 'evt_test_checkout_002',
            'object' => 'event',
            'type' => 'checkout.session.async_payment_succeeded',
            'data' => [
                'object' => [
                    'id' => 'cs_test_session_001',
                    'object' => 'checkout.session',
                    'payment_intent' => 'pi_test_001',
                    'metadata' => [
                        'purchase_id' => (string) $purchaseId,
                    ],
                ],
            ],
        ], JSON_THROW_ON_ERROR);

        $this->call('POST', '/api/v1/webhooks/stripe', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_STRIPE_SIGNATURE' => $this->signStripePayload($payloadSecondEvent, $this->webhookSecret),
        ], $payloadSecondEvent)->assertOk()
            ->assertJsonPath('result.status', 'already_completed')
            ->assertJsonPath('result.idempotent', true);

        $this->assertEquals(5250.00, (float) $org->fresh()->wallet_balance);
        $this->assertSame(1, WalletTransaction::where('organization_id', $org->id)->count());
    }

    private function signStripePayload(string $payload, string $secret): string
    {
        $timestamp = time();
        $signature = hash_hmac('sha256', "{$timestamp}.{$payload}", $secret);

        return "t={$timestamp},v1={$signature}";
    }
}
