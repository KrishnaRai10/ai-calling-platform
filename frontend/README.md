# Call Force AI — Super-Admin Panel (Frontend)

Next.js 16 (App Router) + TypeScript + Tailwind CSS v4 staff operations console for **Call Force AI**.

## Quick Start

```bash
pnpm install
pnpm dev
```

Open `http://localhost:3000` in your browser.

## Verification Scripts

```bash
pnpm test   # Run Vitest domain, RBAC, webhook idempotency & campaign tests
pnpm lint   # Run ESLint
pnpm build  # Run TypeScript + Next.js production build
```

## Implemented Modules & Architecture

1. **Staff Authentication & RBAC (`/login`, `/settings`)**
   - Personas for **Super Admin**, **Finance**, and **Support** with optional 6-digit TOTP **2FA** verification (`424242` in demo).
   - Dual-enforced permissions via [`rbac.ts`](src/lib/rbac.ts): both route guards (`AppShell`) and service-layer policy assertions (`assertPermission`) reject unauthorized actions with `403 Forbidden`.
   - Quick Role Switcher in the top header bar lets you test permission boundaries instantly.

2. **Executive Dashboard (`/`)**
   - Active/inactive/soft-deleted organizations, active agents, calls this month, 12M revenue, cost, profit, margin %, and interactive SVG **Monthly Revenue vs Cost** chart (`RevenueCostChart`).
   - Financial metrics and chart are automatically masked/restricted for the **Support** role.

3. **Organizations (`/organizations`, `/organizations/[id]`)**
   - Server-style paginated table with search, status (`active`, `inactive`, `trashed`), date range, and feature flags (`SMS`, `Call Transfer`, `Caller Memory`).
   - Create, edit, activate/deactivate, soft delete/restore, bulk actions, and CSV export.
   - Detail view with wallet balance, agents, package purchases, paginated call transactions, and campaigns.

4. **AI Voice Agents (`/agents`)**
   - Filtered by organization, status, direction (`inbound` / `outbound` / `both`), and call type (`SIP` / `web`).
   - Create/edit modal with E.164 phone validation, voice selection, multi-language selection, and warm/cold call-transfer configuration.

5. **Packages & Stripe Test Mode Payments (`/packages`, `/payments`)**
   - Package CRUD and purchase history.
   - **Stripe Checkout Simulator & Webhook Idempotency Lab**: simulates `checkout.session.completed` webhook delivery and provides a **Replay Same Webhook** control proving duplicate `stripe_event_id` deliveries never credit a wallet twice.
   - **Encrypted Gateway Credentials**: displays masked values only (`pk_test_••••`, `sk_test_••••`, `whsec_••••`); full keys are never exposed in UI.

6. **Finance Ledger & Org Margin Totals (`/finance`)**
   - Powered by a deterministic seeded dataset ([`seeder.ts`](src/lib/seeder.ts)) with **56 organizations**, **224 agents**, and **20,500 call transactions**.
   - Per-call ledger with filters (organization, agent, date range, profit/loss, search) and CSV export.
   - Organization-wise totals with **Profit-Only** / **Loss-Only** filters, margin %, sorting, and queued monthly finance email dispatch modal.

7. **Outbound Campaigns & Live Queued Dialer (`/campaigns`, `/campaigns/[id]`)**
   - CSV & Excel (`.csv`, `.xlsx`, `.xls`) spreadsheet parsing via `xlsx` (SheetJS) with E.164 validation, deduplication, list cap (`500`), active same-org number conflict blocking, and 1-active-campaign-per-agent locking.
   - Live background dialer engine ticking every 1.4s within each organization's concurrency limit, updating all 8 contact statuses (`pending`, `dialing`, `in_progress`, `ended`, `declined`, `unanswered`, `failed`, `cancelled`) with Pause, Resume, Stop, and CSV/Excel report exports.

8. **Audit Logs (`/audit-logs`)**
   - Immutable action trail recording logins, role switches, org/agent/package mutations, webhook replays, key rotations, and campaign controls.
