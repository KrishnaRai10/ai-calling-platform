<?php

namespace Tests\Feature;

use App\Enums\AgentDirection;
use App\Enums\CallTransactionStatus;
use App\Enums\CallType;
use App\Jobs\SendMonthlyFinanceReportJob;
use App\Mail\MonthlyFinanceReportMail;
use App\Models\Agent;
use App\Models\AuditLog;
use App\Models\CallTransaction;
use App\Models\Organization;
use App\Models\User;
use App\Services\TotpService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BonusFeaturesTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_2fa_setup_confirm_and_login_challenge_flow(): void
    {
        $admin = User::factory()->superAdmin()->create([
            'email' => '2fa-admin@callforce.test',
            'password' => 'StrongPass123!',
        ]);

        Sanctum::actingAs($admin);

        $setup = $this->postJson('/api/v1/auth/2fa/setup')->assertOk();
        $secret = $setup->json('secret');
        $this->assertNotEmpty($secret);
        $this->assertStringContainsString('otpauth://totp/', $setup->json('provisioning_uri'));

        $totp = app(TotpService::class);
        $validCode = $totp->generateCode($secret);

        $this->postJson('/api/v1/auth/2fa/confirm', [
            'code' => '000000',
        ])->assertUnprocessable();

        $this->postJson('/api/v1/auth/2fa/confirm', [
            'code' => $validCode,
        ])->assertOk()->assertJsonPath('two_factor_enabled', true);

        // Now logging in must issue a 2FA challenge instead of an immediate token
        $login = $this->postJson('/api/v1/auth/login', [
            'email' => '2fa-admin@callforce.test',
            'password' => 'StrongPass123!',
        ])->assertOk()
            ->assertJsonPath('requires_2fa', true);

        $challengeToken = $login->json('challenge_token');
        $this->assertNotEmpty($challengeToken);

        $this->postJson('/api/v1/auth/2fa/verify', [
            'challenge_token' => $challengeToken,
            'code' => '999999',
        ])->assertUnprocessable();

        $verify = $this->postJson('/api/v1/auth/2fa/verify', [
            'challenge_token' => $challengeToken,
            'code' => $totp->generateCode($secret),
        ])->assertOk()
            ->assertJsonPath('requires_2fa', false);

        $this->assertNotEmpty($verify->json('token'));
    }

    public function test_audit_log_records_admin_actions(): void
    {
        $admin = User::factory()->superAdmin()->create();
        Sanctum::actingAs($admin);

        $this->postJson('/api/v1/organizations', [
            'name' => 'Audited Org',
            'email' => 'audit@org.test',
        ])->assertCreated();

        $this->assertTrue(
            AuditLog::where('user_id', $admin->id)->where('action', 'organization.created')->exists()
        );

        $this->getJson('/api/v1/audit-logs?action=organization.created')
            ->assertOk()
            ->assertJsonPath('data.0.action', 'organization.created');
    }

    public function test_queued_monthly_finance_email_dispatch_and_delivery(): void
    {
        $superAdmin = User::factory()->superAdmin()->create(['email' => 'sa@callforce.test']);
        $finance = User::factory()->finance()->create(['email' => 'fin@callforce.test']);
        User::factory()->support()->create(['email' => 'sup@callforce.test']);

        $org = Organization::create([
            'name' => 'Monthly Org',
            'slug' => 'monthly-org',
            'email' => 'm@org.test',
        ]);
        $agent = Agent::create([
            'organization_id' => $org->id,
            'name' => 'Monthly Agent',
            'direction' => 'outbound',
            'call_type' => 'sip',
            'voice' => 'aura-en-us',
            'languages' => ['en-US'],
        ]);

        $targetMonth = CarbonImmutable::now()->subMonth();
        CallTransaction::create([
            'call_uuid' => (string) Str::uuid(),
            'organization_id' => $org->id,
            'agent_id' => $agent->id,
            'direction' => AgentDirection::OUTBOUND,
            'call_type' => CallType::SIP,
            'duration_seconds' => 60,
            'cost_amount' => 1.00,
            'revenue_amount' => 3.00,
            'profit_amount' => 2.00,
            'credits_used' => 300,
            'status' => CallTransactionStatus::COMPLETED,
            'started_at' => $targetMonth->startOfMonth()->addDay(),
            'ended_at' => $targetMonth->startOfMonth()->addDay()->addMinute(),
        ]);

        Sanctum::actingAs($finance);

        Queue::fake();
        $this->postJson('/api/v1/finance/monthly-report/dispatch', [
            'month' => $targetMonth->format('Y-m'),
        ])->assertAccepted();
        Queue::assertPushed(SendMonthlyFinanceReportJob::class);

        // Execute job with Mail::fake()
        Mail::fake();
        app()->call([new SendMonthlyFinanceReportJob($targetMonth->format('Y-m')), 'handle']);

        Mail::assertSent(MonthlyFinanceReportMail::class, 2);
        Mail::assertSent(MonthlyFinanceReportMail::class, fn (MonthlyFinanceReportMail $mail) => $mail->hasTo($superAdmin->email));
        Mail::assertSent(MonthlyFinanceReportMail::class, fn (MonthlyFinanceReportMail $mail) => $mail->hasTo($finance->email));
        Mail::assertNotSent(MonthlyFinanceReportMail::class, fn (MonthlyFinanceReportMail $mail) => $mail->hasTo('sup@callforce.test'));
    }
}
