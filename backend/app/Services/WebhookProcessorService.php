<?php

namespace App\Services;

use App\Enums\PurchaseStatus;
use App\Models\Organization;
use App\Models\PackagePurchase;
use App\Models\WalletTransaction;
use App\Models\WebhookEvent;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Stripe\Event;

class WebhookProcessorService
{
    /**
     * Process a verified Stripe webhook event idempotently.
     *
     * Guarantee:
     * 1. Unique constraint on (gateway, event_id) in webhook_events prevents duplicate execution.
     * 2. Row-level lock on PackagePurchase & Organization prevents race conditions on wallet crediting.
     *
     * @return array{status: string, idempotent: bool, purchase_id?: int|null}
     */
    public function handleStripeEvent(Event $event, string $rawPayload): array
    {
        $payloadHash = hash('sha256', $rawPayload);

        return DB::transaction(function () use ($event, $payloadHash): array {
            $webhookEvent = $this->claimWebhookEvent('stripe', $event->id, $event->type, $payloadHash);

            if ($webhookEvent->status === 'processed') {
                return [
                    'status' => 'already_processed',
                    'idempotent' => true,
                    'purchase_id' => $webhookEvent->package_purchase_id,
                ];
            }

            $result = match ($event->type) {
                'checkout.session.completed',
                'checkout.session.async_payment_succeeded' => $this->handleCheckoutCompleted($event, $webhookEvent),
                'checkout.session.expired' => $this->handleCheckoutExpired($event, $webhookEvent),
                default => $this->markIgnored($webhookEvent),
            };

            return $result;
        });
    }

    private function claimWebhookEvent(
        string $gateway,
        string $eventId,
        string $eventType,
        string $payloadHash,
    ): WebhookEvent {
        $existing = WebhookEvent::where('gateway', $gateway)
            ->where('event_id', $eventId)
            ->lockForUpdate()
            ->first();

        if ($existing) {
            return $existing;
        }

        try {
            return WebhookEvent::create([
                'gateway' => $gateway,
                'event_id' => $eventId,
                'event_type' => $eventType,
                'payload_hash' => $payloadHash,
                'status' => 'processing',
            ]);
        } catch (UniqueConstraintViolationException|QueryException) {
            $locked = WebhookEvent::where('gateway', $gateway)
                ->where('event_id', $eventId)
                ->lockForUpdate()
                ->first();

            if (! $locked) {
                throw new RuntimeException('Unable to lock webhook event for idempotency.');
            }

            return $locked;
        }
    }

    /**
     * @return array{status: string, idempotent: bool, purchase_id: int|null}
     */
    private function handleCheckoutCompleted(Event $event, WebhookEvent $webhookEvent): array
    {
        $session = $event->data->object;
        $sessionId = $session->id ?? null;
        $purchaseIdFromMeta = $session->metadata->purchase_id ?? $session->client_reference_id ?? null;

        $purchaseQuery = PackagePurchase::query()->lockForUpdate();
        $purchase = $purchaseIdFromMeta
            ? $purchaseQuery->find((int) $purchaseIdFromMeta)
            : ($sessionId ? $purchaseQuery->where('stripe_checkout_session_id', $sessionId)->first() : null);

        if (! $purchase) {
            $webhookEvent->update([
                'status' => 'ignored',
                'processed_at' => now(),
                'error_message' => 'Matching package purchase not found.',
            ]);

            return [
                'status' => 'purchase_not_found',
                'idempotent' => false,
                'purchase_id' => null,
            ];
        }

        if ($purchase->status === PurchaseStatus::COMPLETED) {
            $webhookEvent->update([
                'status' => 'processed',
                'package_purchase_id' => $purchase->id,
                'processed_at' => now(),
            ]);

            return [
                'status' => 'already_completed',
                'idempotent' => true,
                'purchase_id' => $purchase->id,
            ];
        }

        $organization = Organization::withTrashed()
            ->whereKey($purchase->organization_id)
            ->lockForUpdate()
            ->firstOrFail();

        $creditsAwarded = (float) $purchase->credits_awarded;
        $newBalance = round((float) $organization->wallet_balance + $creditsAwarded, 2);

        $organization->update([
            'wallet_balance' => $newBalance,
        ]);

        $purchase->update([
            'status' => PurchaseStatus::COMPLETED,
            'stripe_payment_intent_id' => $session->payment_intent ?? $purchase->stripe_payment_intent_id,
            'paid_at' => now(),
        ]);

        WalletTransaction::create([
            'organization_id' => $organization->id,
            'type' => 'package_credit',
            'credits_delta' => $creditsAwarded,
            'balance_after' => $newBalance,
            'reference_type' => PackagePurchase::class,
            'reference_id' => $purchase->id,
            'description' => "Stripe checkout package purchase #{$purchase->id}",
            'created_at' => now(),
        ]);

        $webhookEvent->update([
            'status' => 'processed',
            'package_purchase_id' => $purchase->id,
            'processed_at' => now(),
        ]);

        return [
            'status' => 'credited',
            'idempotent' => false,
            'purchase_id' => $purchase->id,
        ];
    }

    /**
     * @return array{status: string, idempotent: bool, purchase_id: int|null}
     */
    private function handleCheckoutExpired(Event $event, WebhookEvent $webhookEvent): array
    {
        $session = $event->data->object;
        $purchaseIdFromMeta = $session->metadata->purchase_id ?? $session->client_reference_id ?? null;

        $purchase = $purchaseIdFromMeta
            ? PackagePurchase::lockForUpdate()->find((int) $purchaseIdFromMeta)
            : null;

        if ($purchase && $purchase->status === PurchaseStatus::PENDING) {
            $purchase->update(['status' => PurchaseStatus::FAILED]);
        }

        $webhookEvent->update([
            'status' => 'processed',
            'package_purchase_id' => $purchase?->id,
            'processed_at' => now(),
        ]);

        return [
            'status' => 'expired_recorded',
            'idempotent' => false,
            'purchase_id' => $purchase?->id,
        ];
    }

    /**
     * @return array{status: string, idempotent: bool, purchase_id: null}
     */
    private function markIgnored(WebhookEvent $webhookEvent): array
    {
        $webhookEvent->update([
            'status' => 'ignored',
            'processed_at' => now(),
        ]);

        return [
            'status' => 'ignored',
            'idempotent' => false,
            'purchase_id' => null,
        ];
    }
}
