<?php

namespace Tests\Feature;

use App\Enums\AdminRole;
use App\Models\Agent;
use App\Models\Organization;
use App\Models\Package;
use App\Models\PaymentGateway;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RolePermissionTest extends TestCase
{
    use RefreshDatabase;

    public function test_unauthenticated_requests_are_rejected(): void
    {
        $this->getJson('/api/v1/dashboard')->assertUnauthorized();
        $this->getJson('/api/v1/organizations')->assertUnauthorized();
        $this->getJson('/api/v1/finance/ledger')->assertUnauthorized();
    }

    public function test_admin_can_login_and_inactive_admin_is_blocked(): void
    {
        $activeAdmin = User::factory()->superAdmin()->create([
            'email' => 'boss@callforce.test',
            'password' => 'SecretPass123!',
            'is_active' => true,
        ]);

        $inactiveAdmin = User::factory()->support()->create([
            'email' => 'disabled@callforce.test',
            'password' => 'SecretPass123!',
            'is_active' => false,
        ]);

        $loginResponse = $this->postJson('/api/v1/auth/login', [
            'email' => 'boss@callforce.test',
            'password' => 'SecretPass123!',
        ]);

        $loginResponse->assertOk()
            ->assertJsonPath('requires_2fa', false)
            ->assertJsonPath('user.role', AdminRole::SUPER_ADMIN->value)
            ->assertJsonStructure(['token', 'user' => ['id', 'email', 'role', 'permissions']]);

        $token = $loginResponse->json('token');
        $this->withToken($token)->getJson('/api/v1/auth/me')->assertOk()
            ->assertJsonPath('user.email', $activeAdmin->email);

        $this->postJson('/api/v1/auth/login', [
            'email' => 'disabled@callforce.test',
            'password' => 'SecretPass123!',
        ])->assertForbidden();

        // Even with an existing Sanctum token, inactive user middleware blocks access
        Sanctum::actingAs($inactiveAdmin);
        $this->getJson('/api/v1/dashboard')->assertForbidden();
    }

    public function test_super_admin_has_full_api_access(): void
    {
        $superAdmin = User::factory()->superAdmin()->create();
        Sanctum::actingAs($superAdmin);

        $this->getJson('/api/v1/dashboard')->assertOk();
        $this->getJson('/api/v1/staff')->assertOk();
        $this->getJson('/api/v1/audit-logs')->assertOk();
        $this->getJson('/api/v1/finance/ledger')->assertOk();

        $orgResponse = $this->postJson('/api/v1/organizations', [
            'name' => 'Apex Voice Corp',
            'email' => 'ops@apexvoice.test',
            'feature_sms' => true,
        ])->assertCreated();

        $orgId = $orgResponse->json('data.id');

        $this->postJson('/api/v1/agents', [
            'organization_id' => $orgId,
            'name' => 'Alpha Dialer',
            'direction' => 'outbound',
            'call_type' => 'sip',
            'phone_number' => '+14155550101',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ])->assertCreated();

        $this->postJson('/api/v1/packages', [
            'name' => 'Starter',
            'price_cents' => 4900,
            'credits' => 1000,
        ])->assertCreated();

        $this->putJson('/api/v1/payment-gateways/stripe', [
            'is_test_mode' => true,
            'publishable_key' => 'pk_test_1234567890abcdef',
            'secret_key' => 'sk_test_1234567890abcdef',
        ])->assertOk();
    }

    public function test_finance_role_permissions_are_enforced(): void
    {
        $finance = User::factory()->finance()->create();
        $org = Organization::create([
            'name' => 'Fin Test Org',
            'slug' => 'fin-test-org',
            'email' => 'fin@org.test',
        ]);
        PaymentGateway::create([
            'provider' => 'stripe',
            'display_name' => 'Stripe',
            'is_active' => true,
            'is_test_mode' => true,
        ]);

        Sanctum::actingAs($finance);

        // Allowed for Finance
        $this->getJson('/api/v1/dashboard')->assertOk();
        $this->getJson('/api/v1/organizations')->assertOk();
        $this->getJson("/api/v1/organizations/{$org->id}")->assertOk();
        $this->getJson('/api/v1/finance/ledger')->assertOk();
        $this->getJson('/api/v1/finance/organizations')->assertOk();
        $this->getJson('/api/v1/payment-gateways')->assertOk();
        $this->getJson('/api/v1/audit-logs')->assertOk();
        $this->postJson('/api/v1/packages', [
            'name' => 'Finance Pack',
            'price_cents' => 9900,
            'credits' => 2500,
        ])->assertCreated();

        // Forbidden for Finance
        $this->postJson('/api/v1/organizations', [
            'name' => 'Blocked Org',
            'email' => 'blocked@org.test',
        ])->assertForbidden();

        $this->postJson('/api/v1/organizations/bulk-action', [
            'ids' => [$org->id],
            'action' => 'deactivate',
        ])->assertForbidden();

        $this->postJson('/api/v1/agents', [
            'organization_id' => $org->id,
            'name' => 'Blocked Agent',
            'direction' => 'inbound',
            'call_type' => 'web',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ])->assertForbidden();

        $this->putJson('/api/v1/payment-gateways/stripe', [
            'secret_key' => 'sk_test_blocked123456',
        ])->assertForbidden();

        $this->getJson('/api/v1/staff')->assertForbidden();
    }

    public function test_support_role_permissions_are_enforced(): void
    {
        $support = User::factory()->support()->create();
        $org = Organization::create([
            'name' => 'Support Test Org',
            'slug' => 'support-test-org',
            'email' => 'support@org.test',
        ]);
        $agent = Agent::create([
            'organization_id' => $org->id,
            'name' => 'Support Agent',
            'direction' => 'outbound',
            'call_type' => 'sip',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ]);
        $package = Package::create([
            'name' => 'Support View Pack',
            'price_cents' => 2500,
            'credits' => 500,
        ]);

        Sanctum::actingAs($support);

        // Allowed for Support
        $this->getJson('/api/v1/dashboard')->assertOk();
        $this->postJson('/api/v1/organizations', [
            'name' => 'Support Created Org',
            'email' => 'created@org.test',
        ])->assertCreated();
        $this->putJson("/api/v1/agents/{$agent->id}", ['name' => 'Renamed Agent'])->assertOk();
        $this->getJson('/api/v1/packages')->assertOk();
        $this->getJson('/api/v1/campaigns')->assertOk();

        // Forbidden for Support
        $this->getJson('/api/v1/finance/ledger')->assertForbidden();
        $this->getJson('/api/v1/finance/organizations')->assertForbidden();
        $this->postJson('/api/v1/packages', [
            'name' => 'Forbidden Pack',
            'price_cents' => 1000,
            'credits' => 100,
        ])->assertForbidden();
        $this->putJson("/api/v1/packages/{$package->id}", ['name' => 'Hacked'])->assertForbidden();
        $this->getJson('/api/v1/payment-gateways')->assertForbidden();
        $this->getJson('/api/v1/audit-logs')->assertForbidden();
        $this->getJson('/api/v1/staff')->assertForbidden();
    }
}
