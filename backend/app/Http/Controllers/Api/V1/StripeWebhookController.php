<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\StripeGatewayService;
use App\Services\WebhookProcessorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Stripe\Exception\SignatureVerificationException;
use Symfony\Component\HttpFoundation\Response;
use UnexpectedValueException;

class StripeWebhookController extends Controller
{
    public function __construct(
        private readonly StripeGatewayService $stripe,
        private readonly WebhookProcessorService $processor,
    ) {}

    public function handle(Request $request): JsonResponse
    {
        $payload = $request->getContent();
        $signatureHeader = (string) $request->header('Stripe-Signature', '');

        if ($signatureHeader === '') {
            return response()->json([
                'message' => 'Missing Stripe-Signature header.',
            ], Response::HTTP_BAD_REQUEST);
        }

        try {
            if (
                app()->environment('local')
                && $signatureHeader === 'sim_local_test'
                && str_contains($this->stripe->resolveWebhookSecret(), 'FakeCallForce')
            ) {
                $decoded = json_decode($payload, true);
                if (! is_array($decoded)) {
                    throw new UnexpectedValueException('Invalid JSON payload.');
                }
                $event = \Stripe\Event::constructFrom($decoded);
            } else {
                $event = $this->stripe->constructWebhookEvent($payload, $signatureHeader);
            }
        } catch (UnexpectedValueException|SignatureVerificationException $e) {
            return response()->json([
                'message' => 'Invalid Stripe webhook payload or signature.',
                'error' => $e->getMessage(),
            ], Response::HTTP_BAD_REQUEST);
        } catch (\RuntimeException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], Response::HTTP_INTERNAL_SERVER_ERROR);
        }

        $result = $this->processor->handleStripeEvent($event, $payload);

        return response()->json([
            'received' => true,
            'event_id' => $event->id,
            'event_type' => $event->type,
            'result' => $result,
        ]);
    }
}
