<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\TotpService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class AuthController extends Controller
{
    public function __construct(
        private readonly TotpService $totp,
        private readonly AuditLogger $audit,
    ) {}

    public function login(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);

        $user = User::where('email', $validated['email'])->first();

        if (! $user || ! Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => 'Invalid credentials.',
            ], Response::HTTP_UNAUTHORIZED);
        }

        if (! $user->is_active) {
            return response()->json([
                'message' => 'Your admin account has been deactivated.',
            ], Response::HTTP_FORBIDDEN);
        }

        if ($user->two_factor_enabled) {
            $challengeToken = Str::random(64);
            Cache::put("2fa_challenge:{$challengeToken}", [
                'user_id' => $user->id,
                'device_name' => $validated['device_name'] ?? 'admin-panel',
            ], now()->addMinutes(5));

            return response()->json([
                'requires_2fa' => true,
                'challenge_token' => $challengeToken,
                'message' => 'Two-factor authentication code required.',
            ]);
        }

        return $this->issueTokenResponse($user, $validated['device_name'] ?? 'admin-panel', $request);
    }

    public function verifyTwoFactor(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'challenge_token' => ['required', 'string'],
            'code' => ['required', 'string'],
        ]);

        $challenge = Cache::get("2fa_challenge:{$validated['challenge_token']}");
        if (! is_array($challenge) || empty($challenge['user_id'])) {
            return response()->json([
                'message' => 'Invalid or expired two-factor challenge.',
            ], Response::HTTP_UNAUTHORIZED);
        }

        $user = User::find($challenge['user_id']);
        if (! $user || ! $user->is_active || ! $user->two_factor_secret) {
            return response()->json([
                'message' => 'Unable to verify two-factor challenge.',
            ], Response::HTTP_FORBIDDEN);
        }

        $code = trim($validated['code']);
        $verified = $this->totp->verifyCode($user->two_factor_secret, $code);

        if (! $verified) {
            $recoveryCodes = $user->two_factor_recovery_codes ?? [];
            $matchIndex = array_search(strtoupper($code), $recoveryCodes, true);
            if ($matchIndex !== false) {
                unset($recoveryCodes[$matchIndex]);
                $user->update(['two_factor_recovery_codes' => array_values($recoveryCodes)]);
                $verified = true;
            }
        }

        if (! $verified) {
            return response()->json([
                'message' => 'Invalid two-factor authentication code.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        Cache::forget("2fa_challenge:{$validated['challenge_token']}");

        return $this->issueTokenResponse($user, $challenge['device_name'] ?? 'admin-panel', $request, 'auth.2fa_login');
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json([
            'user' => $this->serializeUser($user),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $user->currentAccessToken()?->delete();

        $this->audit->log('auth.logout', $user, null, null, $user, $request);

        return response()->json([
            'message' => 'Logged out successfully.',
        ]);
    }

    public function setupTwoFactor(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $secret = $this->totp->generateSecret();
        $recoveryCodes = $this->totp->generateRecoveryCodes();

        $user->update([
            'two_factor_enabled' => false,
            'two_factor_secret' => $secret,
            'two_factor_recovery_codes' => $recoveryCodes,
        ]);

        return response()->json([
            'secret' => $secret,
            'provisioning_uri' => $this->totp->getProvisioningUri($user->email, $secret),
            'recovery_codes' => $recoveryCodes,
        ]);
    }

    public function confirmTwoFactor(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'code' => ['required', 'string'],
        ]);

        /** @var User $user */
        $user = $request->user();
        if (! $user->two_factor_secret) {
            return response()->json([
                'message' => 'Two-factor setup has not been initiated.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        if (! $this->totp->verifyCode($user->two_factor_secret, $validated['code'])) {
            return response()->json([
                'message' => 'Invalid verification code.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user->update(['two_factor_enabled' => true]);
        $this->audit->log('auth.2fa_enabled', $user, null, ['two_factor_enabled' => true], $user, $request);

        return response()->json([
            'message' => 'Two-factor authentication enabled.',
            'two_factor_enabled' => true,
        ]);
    }

    public function disableTwoFactor(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'password' => ['required', 'string'],
        ]);

        /** @var User $user */
        $user = $request->user();
        if (! Hash::check($validated['password'], $user->password)) {
            return response()->json([
                'message' => 'Password is incorrect.',
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $user->update([
            'two_factor_enabled' => false,
            'two_factor_secret' => null,
            'two_factor_recovery_codes' => null,
        ]);

        $this->audit->log('auth.2fa_disabled', $user, null, ['two_factor_enabled' => false], $user, $request);

        return response()->json([
            'message' => 'Two-factor authentication disabled.',
            'two_factor_enabled' => false,
        ]);
    }

    private function issueTokenResponse(
        User $user,
        string $deviceName,
        Request $request,
        string $auditAction = 'auth.login',
    ): JsonResponse {
        $user->forceFill(['last_login_at' => now()])->save();
        $token = $user->createToken($deviceName)->plainTextToken;

        $this->audit->log($auditAction, $user, null, ['email' => $user->email], $user, $request);

        return response()->json([
            'requires_2fa' => false,
            'token' => $token,
            'token_type' => 'Bearer',
            'user' => $this->serializeUser($user),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeUser(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role->value,
            'role_label' => $user->role->label(),
            'is_active' => $user->is_active,
            'two_factor_enabled' => $user->two_factor_enabled,
            'permissions' => $user->permissionNames(),
            'last_login_at' => $user->last_login_at,
        ];
    }
}
