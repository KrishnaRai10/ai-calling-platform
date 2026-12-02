import { describe, expect, it } from "vitest";
import {
  computeMonthlyRevenueCost,
  computeOrgFinanceSummaries,
  getActiveCampaignForAgent,
  getCampaignStatusCounts,
  preflightCampaignContacts,
  processStripeWebhookIdempotent,
  tickCampaignDialer,
  transitionCampaignStatus,
} from "@/lib/domainEngine";
import { assertPermission, ForbiddenError, hasPermission } from "@/lib/rbac";
import { generateSeededDatabase } from "@/lib/seeder";
import { maskGatewayKey } from "@/lib/validators";

describe("1. RBAC Permissions Enforcement", () => {
  it("grants Super Admin all permissions including key rotation and soft delete", () => {
    expect(hasPermission("super_admin", "payments.keys_manage")).toBe(true);
    expect(hasPermission("super_admin", "organizations.delete")).toBe(true);
    expect(hasPermission("super_admin", "finance.view")).toBe(true);
    expect(() => assertPermission("super_admin", "audit_logs.view")).not.toThrow();
  });

  it("allows Finance to view/export finance and checkout, but blocks org mutations & key rotation", () => {
    expect(hasPermission("finance", "finance.view")).toBe(true);
    expect(hasPermission("finance", "finance.export")).toBe(true);
    expect(hasPermission("finance", "payments.checkout")).toBe(true);
    expect(hasPermission("finance", "organizations.delete")).toBe(false);
    expect(hasPermission("finance", "payments.keys_manage")).toBe(false);
    expect(hasPermission("finance", "campaigns.control")).toBe(false);
    expect(() => assertPermission("finance", "agents.create")).toThrow(ForbiddenError);
  });

  it("allows Support to manage orgs/agents/campaigns, but blocks finance ledger & gateway secrets", () => {
    expect(hasPermission("support", "organizations.edit")).toBe(true);
    expect(hasPermission("support", "agents.create")).toBe(true);
    expect(hasPermission("support", "campaigns.control")).toBe(true);
    expect(hasPermission("support", "finance.view")).toBe(false);
    expect(hasPermission("support", "payments.keys_manage")).toBe(false);
    expect(() => assertPermission("support", "finance.view")).toThrow(ForbiddenError);
  });
});

describe("2. Stripe Webhook Idempotency & Key Masking", () => {
  it("credits wallet on first webhook delivery and ignores duplicate delivery of same eventId", () => {
    const db = generateSeededDatabase(42);
    const targetOrg = db.organizations[0];
    const targetPkg = db.packages[1]; // 5,000 credits
    const startingBalance = targetOrg.wallet_balance_credits;

    const first = processStripeWebhookIdempotent(db, {
      eventId: "evt_test_unique_9991",
      sessionId: "cs_test_unique_9991",
      organizationId: targetOrg.id,
      packageId: targetPkg.id,
    });

    expect(first.outcome.credited).toBe(true);
    expect(first.outcome.idempotentReplay).toBe(false);
    expect(first.outcome.creditsAdded).toBe(targetPkg.credits);
    expect(first.outcome.newWalletBalance).toBe(startingBalance + targetPkg.credits);

    // Replay exact same Stripe webhook event ID a second time
    const replay = processStripeWebhookIdempotent(
      {
        ...db,
        organizations: first.organizations,
        purchases: first.purchases,
        processedWebhookEvents: first.processedWebhookEvents,
      },
      {
        eventId: "evt_test_unique_9991",
        sessionId: "cs_test_unique_9991",
        organizationId: targetOrg.id,
        packageId: targetPkg.id,
      }
    );

    expect(replay.outcome.credited).toBe(false);
    expect(replay.outcome.idempotentReplay).toBe(true);
    expect(replay.outcome.creditsAdded).toBe(0);
    expect(replay.outcome.newWalletBalance).toBe(startingBalance + targetPkg.credits);
    expect(replay.purchases[0].idempotency_hits).toBe(1);
  });

  it("never exposes full gateway secret keys", () => {
    const masked = maskGatewayKey("sk_test_51P9xSecretExampleValue7742");
    expect(masked).toBe("sk_test_••••••••••••7742");
    expect(masked).not.toContain("SecretExampleValue");
  });
});

describe("3. Seeder Scale & Finance Totals / Margin Aggregation", () => {
  const db = generateSeededDatabase();

  it("seeds at least 50 orgs, 200 agents, 20,000 transactions, and multiple campaigns", () => {
    expect(db.organizations.length).toBeGreaterThanOrEqual(50);
    expect(db.agents.length).toBeGreaterThanOrEqual(200);
    expect(db.transactions.length).toBeGreaterThanOrEqual(20000);
    expect(db.campaigns.length).toBeGreaterThanOrEqual(5);
  });

  it("computes organization totals and accurately filters profit-only vs loss-only", () => {
    const allSummaries = computeOrgFinanceSummaries(db.organizations, db.transactions, {
      profitFilter: "all",
    });
    const profitOnly = computeOrgFinanceSummaries(db.organizations, db.transactions, {
      profitFilter: "profit",
    });
    const lossOnly = computeOrgFinanceSummaries(db.organizations, db.transactions, {
      profitFilter: "loss",
    });

    expect(allSummaries.length).toBeGreaterThan(0);
    expect(profitOnly.length).toBeGreaterThan(0);
    expect(lossOnly.length).toBeGreaterThan(0);
    expect(profitOnly.every((s) => s.net_profit_usd > 0 && s.margin_pct > 0)).toBe(true);
    expect(lossOnly.every((s) => s.net_profit_usd < 0 && s.margin_pct < 0)).toBe(true);
  });

  it("computes monthly revenue vs cost chart series", () => {
    const series = computeMonthlyRevenueCost(db.transactions);
    expect(series.length).toBeGreaterThanOrEqual(12);
    for (const pt of series) {
      expect(pt.revenue_usd).toBeGreaterThan(0);
      expect(pt.cost_usd).toBeGreaterThan(0);
      expect(pt.profit_usd).toBeCloseTo(pt.revenue_usd - pt.cost_usd, 1);
    }
  });
});

describe("4. Campaign Validation, Concurrency, Agent Lock, and Pause/Stop", () => {
  const db = generateSeededDatabase();

  it("validates E.164, deduplicates numbers, blocks numbers in active same-org campaigns, and enforces cap", () => {
    const runningOrg1 = db.campaigns.find(
      (c) => c.organization_id === db.organizations[0].id && c.status === "running"
    )!;
    const activePhone = runningOrg1.contacts[0].phone;

    const result = preflightCampaignContacts(
      db.campaigns,
      db.organizations[0].id,
      [
        { rowNumber: 2, phone: "+14155550101", name: "Valid One", context: "Quote", custom_fields: { tier: "Pro" } },
        { rowNumber: 3, phone: "+1 415 555 0101", name: "Dup Normalized", context: "Quote", custom_fields: {} },
        { rowNumber: 4, phone: "4155550199", name: "Missing Plus", context: "Bad", custom_fields: {} },
        { rowNumber: 5, phone: activePhone, name: "Busy Same Org", context: "Blocked", custom_fields: {} },
        { rowNumber: 6, phone: "+14155550102", name: "Valid Two", context: "Checkin", custom_fields: { tier: "Std" } },
        { rowNumber: 7, phone: "+14155550103", name: "Over Cap", context: "Cap", custom_fields: {} },
      ],
      2
    );

    expect(result.validContacts).toHaveLength(2);
    expect(result.duplicateRows).toHaveLength(1);
    expect(result.invalidRows).toHaveLength(1);
    expect(result.blockedActiveRows).toHaveLength(1);
    expect(result.cappedRows).toHaveLength(1);
    expect(result.customColumns).toContain("tier");
  });

  it("detects active campaign lock per agent", () => {
    const runningCampaign = db.campaigns.find((c) => c.status === "running")!;
    const lock = getActiveCampaignForAgent(db.campaigns, runningCampaign.agent_id);
    expect(lock?.id).toBe(runningCampaign.id);
  });

  it("supports pause, resume, and stop (cancelling pending/active contacts)", () => {
    const running = db.campaigns.find((c) => c.status === "running")!;
    const paused = transitionCampaignStatus(running, "pause");
    expect(paused.status).toBe("paused");

    const resumed = transitionCampaignStatus(paused, "resume");
    expect(resumed.status).toBe("running");

    const stopped = transitionCampaignStatus(resumed, "stop");
    expect(stopped.status).toBe("stopped");
    const counts = getCampaignStatusCounts(stopped.contacts);
    expect(counts.pending).toBe(0);
    expect(counts.dialing).toBe(0);
    expect(counts.in_progress).toBe(0);
    expect(counts.cancelled).toBeGreaterThan(0);
  });

  it("respects per-organization concurrency limit during dialer ticks", () => {
    const running = db.campaigns.find((c) => c.status === "running")!;
    const ticked = tickCampaignDialer(running, () => 0.25);
    const activeLines = ticked.contacts.filter(
      (c) => c.status === "dialing" || c.status === "in_progress"
    ).length;
    expect(activeLines).toBeLessThanOrEqual(ticked.concurrency_limit);
  });
});
