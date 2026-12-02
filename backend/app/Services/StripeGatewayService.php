<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\Package;
use App\Models\PackagePurchase;
use App\Models\PaymentGateway;
use RuntimeException;
use Stripe\Event;
use Stripe\StripeClient;
use Stripe\Webhook;

class StripeGatewayService
{
    public function resolveSecretKey(): string
    {
        $gateway = PaymentGateway::where('provider', 'stripe')->first();

        if ($gateway && ! $gateway->is_active) {
            throw new RuntimeException('Stripe payment gateway is currently disabled.');
        }

        $key = $gateway?->secret_key ?: config('services.stripe.secret');
        if (! is_string($key) || $key === '') {
            throw new RuntimeException('Stripe secret key is not configured.');
        }

        return $key;
    }

    public function resolveWebhookSecret(): string
    {
        $gateway = PaymentGateway::where('provider', 'stripe')->first();
        $secret = $gateway?->webhook_secret ?: config('services.stripe.webhook_secret');

        if (! is_string($secret) || $secret === '') {
            throw new RuntimeException('Stripe webhook secret is not configured.');
        }

        return $secret;
    }

    /**
     * @return array{id: string, url: string}
     */
    public function createCheckoutSession(
        PackagePurchase $purchase,
        Organization $organization,
        Package $package,
        string $successUrl,
        string $cancelUrl,
    ): array {
        $secretKey = $this->resolveSecretKey();

        if (app()->environment('local', 'testing') && str_contains($secretKey, 'FakeCallForce')) {
            $sessionId = 'cs_test_sim_'.$purchase->id.'_'.bin2hex(random_bytes(6));
            $parsed = parse_url($successUrl);
            $origin = isset($parsed['scheme'], $parsed['host'])
                ? $parsed['scheme'].'://'.$parsed['host'].(isset($parsed['port']) ? ':'.$parsed['port'] : '')
                : 'http://localhost:3000';

            return [
                'id' => $sessionId,
                'url' => "{$origin}/checkout/{$purchase->id}?session_id={$sessionId}",
            ];
        }

        $client = new StripeClient($secretKey);

        $session = $client->checkout->sessions->create([
            'mode' => 'payment',
            'customer_email' => $organization->email,
            'success_url' => $successUrl,
            'cancel_url' => $cancelUrl,
            'client_reference_id' => (string) $purchase->id,
            'metadata' => [
                'purchase_id' => (string) $purchase->id,
                'organization_id' => (string) $organization->id,
                'package_id' => (string) $package->id,
                'credits' => (string) $package->credits,
            ],
            'line_items' => [
                [
                    'price_data' => [
                        'currency' => strtolower($package->currency),
                        'unit_amount' => $package->price_cents,
                        'product_data' => [
                            'name' => "{$package->name} ({$package->credits} AI Calling Credits)",
                            'description' => $package->description ?: 'Call Force AI credit package',
                        ],
                    ],
                    'quantity' => 1,
                ],
            ],
        ]);

        return [
            'id' => $session->id,
            'url' => $session->url ?? '',
        ];
    }

    public function constructWebhookEvent(string $payload, string $signatureHeader): Event
    {
        return Webhook::constructEvent(
            $payload,
            $signatureHeader,
            $this->resolveWebhookSecret()
        );
    }
}
