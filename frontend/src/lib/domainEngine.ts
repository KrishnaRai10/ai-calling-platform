import {
  calculateMarginPct,
  CAMPAIGN_MAX_CONTACTS,
  validateAndDeduplicateContacts,
  type ContactListValidationResult,
  type RawContactRow,
} from "@/lib/validators";
import type {
  CallTransaction,
  Campaign,
  CampaignContact,
  ContactStatus,
  CreditPackage,
  MonthlyRevenueCostPoint,
  OrgFinanceSummary,
  Organization,
  PackagePurchase,
} from "@/types";

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatMonthLabel(ym: string): string {
  const [yr, m] = ym.split("-");
  const idx = Number(m) - 1;
  return `${MONTH_NAMES[idx] ?? m} '${yr.slice(2)}`;
}

export function computeMonthlyRevenueCost(
  transactions: CallTransaction[]
): MonthlyRevenueCostPoint[] {
  const map = new Map<
    string,
    { revenue: number; cost: number; profit: number; calls: number }
  >();

  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    const ym = tx.created_at.slice(0, 7);
    let bucket = map.get(ym);
    if (!bucket) {
      bucket = { revenue: 0, cost: 0, profit: 0, calls: 0 };
      map.set(ym, bucket);
    }
    bucket.revenue += tx.revenue_usd;
    bucket.cost += tx.cost_usd;
    bucket.profit += tx.profit_usd;
    bucket.calls += 1;
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, agg]) => ({
      month,
      label: formatMonthLabel(month),
      revenue_usd: Number(agg.revenue.toFixed(2)),
      cost_usd: Number(agg.cost.toFixed(2)),
      profit_usd: Number(agg.profit.toFixed(2)),
      calls_count: agg.calls,
    }));
}

export function computeOrgFinanceSummaries(
  organizations: Organization[],
  transactions: CallTransaction[],
  options: {
    profitFilter?: "all" | "profit" | "loss";
    search?: string;
    sortBy?: "revenue" | "cost" | "profit" | "margin" | "calls";
    sortDir?: "asc" | "desc";
  } = {}
): OrgFinanceSummary[] {
  const {
    profitFilter = "all",
    search = "",
    sortBy = "profit",
    sortDir = "desc",
  } = options;

  const aggMap = new Map<
    string,
    { calls: number; cost: number; revenue: number; profit: number }
  >();

  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    let entry = aggMap.get(tx.organization_id);
    if (!entry) {
      entry = { calls: 0, cost: 0, revenue: 0, profit: 0 };
      aggMap.set(tx.organization_id, entry);
    }
    entry.calls += 1;
    entry.cost += tx.cost_usd;
    entry.revenue += tx.revenue_usd;
    entry.profit += tx.profit_usd;
  }

  const q = search.trim().toLowerCase();
  const summaries: OrgFinanceSummary[] = [];

  for (const org of organizations) {
    if (org.deleted_at !== null) continue;
    if (q && !org.name.toLowerCase().includes(q)) continue;

    const agg = aggMap.get(org.id) ?? {
      calls: 0,
      cost: 0,
      revenue: 0,
      profit: 0,
    };
    const totalCost = Number(agg.cost.toFixed(2));
    const totalRev = Number(agg.revenue.toFixed(2));
    const netProfit = Number((totalRev - totalCost).toFixed(2));
    const marginPct = calculateMarginPct(totalRev, netProfit);

    if (profitFilter === "profit" && netProfit <= 0) continue;
    if (profitFilter === "loss" && netProfit >= 0) continue;

    summaries.push({
      organization_id: org.id,
      organization_name: org.name,
      status: org.status,
      call_count: agg.calls,
      total_cost_usd: totalCost,
      total_revenue_usd: totalRev,
      net_profit_usd: netProfit,
      margin_pct: marginPct,
    });
  }

  const mult = sortDir === "asc" ? 1 : -1;
  summaries.sort((a, b) => {
    switch (sortBy) {
      case "revenue":
        return (a.total_revenue_usd - b.total_revenue_usd) * mult;
      case "cost":
        return (a.total_cost_usd - b.total_cost_usd) * mult;
      case "margin":
        return (a.margin_pct - b.margin_pct) * mult;
      case "calls":
        return (a.call_count - b.call_count) * mult;
      case "profit":
      default:
        return (a.net_profit_usd - b.net_profit_usd) * mult;
    }
  });

  return summaries;
}

export interface WebhookProcessInput {
  eventId: string;
  sessionId: string;
  organizationId: string;
  packageId: string;
}

export interface WebhookProcessOutcome {
  credited: boolean;
  idempotentReplay: boolean;
  creditsAdded: number;
  newWalletBalance: number;
  message: string;
  purchase?: PackagePurchase;
}

/**
 * Idempotent Stripe checkout.session.completed webhook handler.
 * Guarantees that delivering the same `eventId` twice never credits the wallet twice.
 */
export function processStripeWebhookIdempotent(
  state: {
    organizations: Organization[];
    packages: CreditPackage[];
    purchases: PackagePurchase[];
    processedWebhookEvents: string[];
  },
  input: WebhookProcessInput
): {
  organizations: Organization[];
  purchases: PackagePurchase[];
  processedWebhookEvents: string[];
  outcome: WebhookProcessOutcome;
} {
  const org = state.organizations.find((o) => o.id === input.organizationId);
  if (!org) {
    throw new Error(`Organization '${input.organizationId}' not found.`);
  }
  const pkg = state.packages.find((p) => p.id === input.packageId);
  if (!pkg) {
    throw new Error(`Package '${input.packageId}' not found.`);
  }

  const alreadyProcessed = state.processedWebhookEvents.includes(input.eventId);
  if (alreadyProcessed) {
    const updatedPurchases = state.purchases.map((pur) =>
      pur.stripe_event_id === input.eventId
        ? { ...pur, idempotency_hits: pur.idempotency_hits + 1 }
        : pur
    );
    return {
      organizations: state.organizations,
      purchases: updatedPurchases,
      processedWebhookEvents: state.processedWebhookEvents,
      outcome: {
        credited: false,
        idempotentReplay: true,
        creditsAdded: 0,
        newWalletBalance: org.wallet_balance_credits,
        message: `200 OK (Idempotent Replay): Event ${input.eventId} was already processed. Wallet balance remained ${org.wallet_balance_credits.toLocaleString()} credits.`,
      },
    };
  }

  const newBalance = org.wallet_balance_credits + pkg.credits;
  const updatedOrgs = state.organizations.map((o) =>
    o.id === org.id
      ? {
          ...o,
          wallet_balance_credits: newBalance,
          updated_at: new Date().toISOString(),
        }
      : o
  );

  const newPurchase: PackagePurchase = {
    id: `pur_${String(state.purchases.length + 1).padStart(4, "0")}`,
    organization_id: org.id,
    organization_name: org.name,
    package_id: pkg.id,
    package_name: pkg.name,
    amount_usd: pkg.price_usd,
    credits_added: pkg.credits,
    stripe_session_id: input.sessionId,
    stripe_event_id: input.eventId,
    status: "completed",
    idempotency_hits: 0,
    created_at: new Date().toISOString(),
  };

  return {
    organizations: updatedOrgs,
    purchases: [newPurchase, ...state.purchases],
    processedWebhookEvents: [...state.processedWebhookEvents, input.eventId],
    outcome: {
      credited: true,
      idempotentReplay: false,
      creditsAdded: pkg.credits,
      newWalletBalance: newBalance,
      message: `200 OK: Credited +${pkg.credits.toLocaleString()} credits to ${org.name} (Event ${input.eventId}).`,
      purchase: newPurchase,
    },
  };
}

export function isCampaignActive(campaign: Campaign): boolean {
  return campaign.status === "running" || campaign.status === "paused";
}

export function getActiveCampaignForAgent(
  campaigns: Campaign[],
  agentId: string
): Campaign | undefined {
  return campaigns.find(
    (c) => c.agent_id === agentId && isCampaignActive(c)
  );
}

export function getActiveNumbersInOrg(
  campaigns: Campaign[],
  organizationId: string,
  excludeCampaignId?: string
): Set<string> {
  const blocked = new Set<string>();
  for (const camp of campaigns) {
    if (camp.organization_id !== organizationId) continue;
    if (excludeCampaignId && camp.id === excludeCampaignId) continue;
    if (!isCampaignActive(camp)) continue;
    for (const contact of camp.contacts) {
      blocked.add(contact.phone);
    }
  }
  return blocked;
}

export function preflightCampaignContacts(
  campaigns: Campaign[],
  organizationId: string,
  rows: RawContactRow[],
  maxCap = CAMPAIGN_MAX_CONTACTS
): ContactListValidationResult {
  const activeNumbers = getActiveNumbersInOrg(campaigns, organizationId);
  return validateAndDeduplicateContacts(rows, activeNumbers, maxCap);
}

export function getCampaignStatusCounts(
  contacts: CampaignContact[]
): Record<ContactStatus, number> {
  const counts: Record<ContactStatus, number> = {
    pending: 0,
    dialing: 0,
    in_progress: 0,
    ended: 0,
    declined: 0,
    unanswered: 0,
    failed: 0,
    cancelled: 0,
  };
  for (const c of contacts) {
    counts[c.status] += 1;
  }
  return counts;
}

export function transitionCampaignStatus(
  campaign: Campaign,
  action: "pause" | "resume" | "stop"
): Campaign {
  const now = new Date().toISOString();
  if (action === "pause") {
    if (campaign.status !== "running") return campaign;
    return {
      ...campaign,
      status: "paused",
    };
  }
  if (action === "resume") {
    if (campaign.status !== "paused") return campaign;
    return {
      ...campaign,
      status: "running",
    };
  }
  // action === "stop"
  if (campaign.status === "completed" || campaign.status === "stopped") {
    return campaign;
  }
  return {
    ...campaign,
    status: "stopped",
    completed_at: now,
    contacts: campaign.contacts.map((cnt) =>
      cnt.status === "pending" ||
      cnt.status === "dialing" ||
      cnt.status === "in_progress"
        ? { ...cnt, status: "cancelled", updated_at: now }
        : cnt
    ),
  };
}

/**
 * Advances one tick of the fake queued dialer for a running campaign,
 * honoring the organization's concurrency limit.
 */
export function tickCampaignDialer(
  campaign: Campaign,
  randomFn: () => number = Math.random
): Campaign {
  if (campaign.status !== "running") return campaign;
  const now = new Date().toISOString();
  let changed = false;

  const updatedContacts = campaign.contacts.map((cnt) => ({ ...cnt }));

  // 1. Advance `in_progress` -> `ended`
  for (const cnt of updatedContacts) {
    if (cnt.status === "in_progress") {
      if (randomFn() < 0.65) {
        cnt.status = "ended";
        cnt.duration_sec = Math.max(
          28,
          cnt.duration_sec + 25 + Math.floor(randomFn() * 140)
        );
        cnt.outcome_note = "Call completed by AI agent";
        cnt.updated_at = now;
        changed = true;
      } else {
        cnt.duration_sec += 12;
        changed = true;
      }
    }
  }

  // 2. Advance `dialing` -> `in_progress` (answered) or `declined` / `unanswered` / `failed`
  for (const cnt of updatedContacts) {
    if (cnt.status === "dialing") {
      const roll = randomFn();
      if (roll < 0.56) {
        cnt.status = "in_progress";
        cnt.duration_sec = 8;
        cnt.outcome_note = "Answered — AI conversation active";
      } else if (roll < 0.74) {
        cnt.status = "unanswered";
        cnt.outcome_note = "No answer after 4 rings";
      } else if (roll < 0.9) {
        cnt.status = "declined";
        cnt.outcome_note = "Recipient declined call";
      } else {
        cnt.status = "failed";
        cnt.outcome_note = "SIP 503 carrier congestion";
      }
      cnt.updated_at = now;
      changed = true;
    }
  }

  // 3. Respect concurrency_limit and promote `pending` -> `dialing`
  const activeLines = updatedContacts.filter(
    (c) => c.status === "dialing" || c.status === "in_progress"
  ).length;
  let availableSlots = Math.max(0, campaign.concurrency_limit - activeLines);

  if (availableSlots > 0) {
    for (const cnt of updatedContacts) {
      if (availableSlots <= 0) break;
      if (cnt.status === "pending") {
        cnt.status = "dialing";
        cnt.attempts += 1;
        cnt.outcome_note = "Dialing outbound via SIP trunk";
        cnt.updated_at = now;
        availableSlots -= 1;
        changed = true;
      }
    }
  }

  const anyOpen = updatedContacts.some(
    (c) =>
      c.status === "pending" ||
      c.status === "dialing" ||
      c.status === "in_progress"
  );

  if (!changed && anyOpen) return campaign;

  return {
    ...campaign,
    contacts: updatedContacts,
    status: anyOpen ? "running" : "completed",
    completed_at: anyOpen ? null : now,
  };
}
