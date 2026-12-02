# Call Force AI — Super-Admin Panel Backend (Laravel API)

Backend REST API for **Call Force AI**, built with **Laravel 12** (PHP 8.2+), Sanctum token authentication, Stripe Test Mode Checkout & idempotent webhook crediting, queued outbound campaign dialing, financial analytics, TOTP 2FA, and audit logging.

---

## Architecture & Engineering Highlights

### 1. Role-Based Access Control (RBAC) + TOTP 2FA
- Backed enums [`AdminRole`](app/Enums/AdminRole.php) (`super_admin`, `finance`, `support`) and [`Permission`](app/Enums/Permission.php).
- Enforced on every API route via `auth:sanctum`, `active.admin` ([`EnsureUserIsActive`](app/Http/Middleware/EnsureUserIsActive.php)), and `permission:...` ([`RequirePermission`](app/Http/Middleware/RequirePermission.php)).
- **TOTP 2FA (Bonus):** Pure-PHP RFC 6238 TOTP implementation ([`TotpService`](app/Services/TotpService.php)) with encrypted `two_factor_secret` & `two_factor_recovery_codes`, login challenge tokens cached for 5 minutes, and setup/confirm/disable endpoints.

| Capability | Super Admin | Finance | Support |
|---|:---:|:---:|:---:|
| Dashboard KPIs & Chart | Yes | Yes | Yes |
| Organizations (Read / Export) | Yes | Yes | Yes |
| Organizations (Create / Edit / Delete / Bulk) | Yes | — | Yes |
| Agents (Read) | Yes | Yes | Yes |
| Agents (Create / Edit / Delete) | Yes | — | Yes |
| Packages (Read / Purchase History) | Yes | Yes | Yes |
| Packages (Create / Edit / Delete) | Yes | Yes | — |
| Stripe Checkout Initiation | Yes | Yes | Yes |
| Payment Gateways (Read Masked) | Yes | Yes | — |
| Payment Gateways (Update Encrypted Keys) | Yes | — | — |
| Finance Ledger / Org Totals / Export / Monthly Email | Yes | Yes | — |
| Campaigns (Read / Report) | Yes | Yes | Yes |
| Campaigns (Create / Pause / Resume / Stop) | Yes | — | Yes |
| Audit Logs | Yes | Yes | — |
| Staff Management | Yes | — | — |

### 2. Double-Layer Webhook Idempotency & Encrypted Gateway Keys
- Gateway keys (`publishable_key`, `secret_key`, `webhook_secret`) in [`PaymentGateway`](app/Models/PaymentGateway.php) use Laravel's `encrypted` cast and are hidden from serialization; API responses expose only masked previews via `toMaskedArray()`.
- [`StripeWebhookController`](app/Http/Controllers/Api/V1/StripeWebhookController.php) verifies `Stripe-Signature` via `\Stripe\Webhook::constructEvent`.
- [`WebhookProcessorService`](app/Services/WebhookProcessorService.php) guarantees **no double-crediting** even under concurrent duplicate delivery:
  1. Unique DB constraint on `webhook_events(gateway, event_id)` + `lockForUpdate()` inside `DB::transaction()`.
  2. Row lock (`lockForUpdate()`) on `package_purchases` checking `status !== 'completed'` before locking `organizations` and incrementing `wallet_balance` + inserting `wallet_transactions`.

### 3. Outbound Calling Campaigns & Concurrency Control
- [`ContactListParserService`](app/Services/ContactListParserService.php) uses `openspout/openspout` to parse `.csv` and `.xlsx` files, validates E.164 numbers (`^\+[1-9]\d{6,14}$`), removes duplicates, preserves custom columns as JSON, and enforces `CALLFORCE_CAMPAIGN_MAX_CONTACTS`.
- [`CampaignController`](app/Http/Controllers/Api/V1/CampaignController.php) locks the `Agent` row in a transaction to enforce:
  - **One active campaign (`running` or `paused`) per agent.**
  - **Phone number conflict blocking** against any open contact in another active campaign of the same organization.
- [`ProcessCampaignBatchJob`](app/Jobs/ProcessCampaignBatchJob.php) locks the `Organization` row, checks in-flight calls (`dialing`, `in_progress`) across all campaigns of that organization against `concurrency_limit`, and dispatches [`DialCampaignContactJob`](app/Jobs/DialCampaignContactJob.php) only up to available slots.
- [`FakeDialerService`](app/Services/FakeDialerService.php) simulates realistic outcomes (`ended`, `declined`, `unanswered`, `failed`), records duration, creates `CallTransaction` rows, and atomically debits the organization wallet.
- [`CampaignReportExporterService`](app/Services/CampaignReportExporterService.php) streams `.csv` or `.xlsx` campaign reports including custom columns.

### 4. Performance & Indexing (22,000+ Transactions)
- Composite indexes on `organizations`, `agents`, `call_transactions(organization_id, started_at)`, `call_transactions(agent_id, started_at)`, `call_transactions(organization_id, profit_amount)`, and `campaign_contacts(organization_id, phone_number, status)`.
- Zero N+1 queries across all paginated endpoints, dashboard charts (single driver-aware `GROUP BY` month query supporting MySQL, PostgreSQL, and SQLite), and campaign progress counts (single `GROUP BY campaign_id, status` query).

---

## Local Setup

```bash
composer install
cp .env.example .env
php artisan key:generate
# Configure MySQL / PostgreSQL (or keep SQLite for local evaluation) in .env
php artisan migrate --seed
```

### Seeded Data Summary (`DatabaseSeeder`)
- **3 active staff accounts** (password: `Password123!`):
  - `superadmin@callforce.test` (`super_admin`)
  - `finance@callforce.test` (`finance`)
  - `support@callforce.test` (`support`)
- **55 organizations**, **220 agents**, **5 packages**, **110 package purchases**, **8 campaigns**, and **22,000 call transactions** spanning 12 months.

### Running Server & Queue Worker

```bash
php artisan serve
php artisan queue:work
```

### Scheduled Monthly Finance Report (Bonus)
```bash
php artisan finance:send-monthly-report --month=2026-11
```

### Running Tests
```bash
php artisan test
```
Includes feature tests for:
- `RolePermissionTest` (login, inactive block, Super Admin / Finance / Support RBAC)
- `WebhookIdempotencyTest` (encrypted keys, masked responses, Stripe signature verification, duplicate webhook idempotency)
- `FinanceTotalsTest` (dashboard KPIs, monthly chart, ledger filters, CSV export, org profit/loss totals & margin %)
- `CampaignLifecycleTest` (CSV/XLSX import, E.164, deduplication, cap, single-agent & org-number locks, concurrency limit, pause/resume/stop, CSV/XLSX reports)
- `OrganizationAgentApiTest` (org filters, bulk actions, soft delete/restore, detail view, CSV export, agent filters/validation)
- `BonusFeaturesTest` (Admin TOTP 2FA, Audit Logs, Queued Monthly Finance Email)
