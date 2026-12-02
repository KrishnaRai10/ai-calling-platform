import type {
  Agent,
  AgentCallType,
  AgentDirection,
  AuditLogEntry,
  CallTransaction,
  Campaign,
  CampaignContact,
  ContactStatus,
  CreditPackage,
  GatewayConfig,
  Organization,
  PackagePurchase,
} from "@/types";

function createPrng(seed: number) {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ORG_PREFIXES = [
  "Northstar",
  "Vanguard",
  "Harborline",
  "Crestview",
  "Beacon",
  "Meridian",
  "Silverleaf",
  "Kestrel",
  "Bluewave",
  "Ironwood",
  "Summit",
  "Clearwater",
  "Redwood",
  "Evergreen",
  "Oakridge",
  "Cobalt",
  "Solstice",
  "Pinnacle",
  "Horizon",
  "Bridgeway",
  "Keystone",
  "Aether",
  "Alder",
  "Brightpath",
  "Copperfield",
  "Daybreak",
  "Elmhurst",
  "Fairmont",
];

const ORG_SUFFIXES = [
  "Health Group",
  "Logistics",
  "Financial",
  "Realty Partners",
  "Insurance",
  "Care Clinic",
  "Cloud Systems",
  "Solar Co",
  "Mobility",
  "Diagnostics",
  "Home Services",
  "Supply Chain",
  "Freight",
  "Advisory",
];

const INDUSTRIES = [
  "Healthcare",
  "Logistics",
  "Fintech",
  "Real Estate",
  "Insurance",
  "E-Commerce",
  "Home Services",
  "B2B SaaS",
];

const VOICES = [
  "Aria (Warm Neural)",
  "Marcus (Executive Deep)",
  "Elena (Multilingual Crisp)",
  "Liam (Conversational)",
  "Nadia (Calm Concierge)",
  "Soren (Direct Pro)",
];

const LANGUAGE_SETS = [
  ["en-US"],
  ["en-US", "es-ES"],
  ["en-GB", "fr-FR"],
  ["en-US", "de-DE"],
  ["en-US", "es-ES", "pt-BR"],
  ["en-IN", "hi-IN"],
];

const AGENT_FIRST_NAMES = [
  "Atlas",
  "Nova",
  "Echo",
  "Pulse",
  "Vera",
  "Orion",
  "Lyra",
  "Cyrus",
  "Iris",
  "Juno",
  "Milo",
  "Sora",
  "Zara",
  "Kael",
  "Freya",
  "Theo",
];

const AGENT_ROLES = [
  "Intake Concierge",
  "Dispatch Desk",
  "Renewal Specialist",
  "Appointment Setter",
  "Billing Triage",
  "Follow-up Desk",
  "Order Verifier",
  "Lead Qualifier",
];

const CONTACT_FIRST = [
  "Jordan",
  "Taylor",
  "Morgan",
  "Riley",
  "Casey",
  "Avery",
  "Cameron",
  "Quinn",
  "Drew",
  "Skyler",
  "Rowan",
  "Kendall",
  "Parker",
  "Reese",
  "Emerson",
  "Blake",
];

const CONTACT_LAST = [
  "Patel",
  "Rivera",
  "Chen",
  "Kowalski",
  "Okafor",
  "Bennett",
  "Morales",
  "Sato",
  "Lindqvist",
  "Gallagher",
  "Alvarez",
  "Brooks",
  "Nair",
  "Fischer",
  "Rossi",
  "Kim",
];

// 13 months from 2025-12 to 2026-12 (current date 2026-12-02)
const MONTHS = [
  "2025-12",
  "2026-01",
  "2026-02",
  "2026-03",
  "2026-04",
  "2026-05",
  "2026-06",
  "2026-07",
  "2026-08",
  "2026-09",
  "2026-10",
  "2026-11",
  "2026-12",
];

export interface SeededDatabase {
  organizations: Organization[];
  agents: Agent[];
  packages: CreditPackage[];
  purchases: PackagePurchase[];
  transactions: CallTransaction[];
  campaigns: Campaign[];
  auditLogs: AuditLogEntry[];
  gatewayConfig: GatewayConfig;
  processedWebhookEvents: string[];
}

export function generateSeededDatabase(seed = 20261202): SeededDatabase {
  const rand = createPrng(seed);
  const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

  // 1. Organizations (56 total)
  const organizations: Organization[] = [];
  const usedNames = new Set<string>();
  for (let i = 0; i < 56; i++) {
    let name = `${ORG_PREFIXES[i % ORG_PREFIXES.length]} ${
      ORG_SUFFIXES[(i * 3 + Math.floor(i / 7)) % ORG_SUFFIXES.length]
    }`;
    if (usedNames.has(name)) {
      name = `${name} ${i + 1}`;
    }
    usedNames.add(name);
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const isTrashed = i === 54 || i === 55;
    const isInactive = !isTrashed && i % 6 === 5;
    const monthIdx = Math.floor(rand() * 11);
    const day = 1 + Math.floor(rand() * 27);
    const createdAt = `${MONTHS[monthIdx]}-${pad2(day)}T${pad2(
      8 + Math.floor(rand() * 10)
    )}:${pad2(Math.floor(rand() * 59))}:00Z`;

    organizations.push({
      id: `org_${String(i + 1).padStart(3, "0")}`,
      name,
      slug,
      contact_email: `ops@${slug}.example.com`,
      industry: INDUSTRIES[i % INDUSTRIES.length],
      status: isInactive ? "inactive" : "active",
      deleted_at: isTrashed ? "2026-11-18T14:22:00Z" : null,
      wallet_balance_credits: Math.round(500 + rand() * 48000),
      concurrency_limit: 2 + (i % 5),
      features: {
        sms: rand() > 0.25,
        call_transfer: rand() > 0.35,
        caller_memory: rand() > 0.4,
      },
      created_at: createdAt,
      updated_at: "2026-12-01T10:00:00Z",
    });
  }

  // 2. Agents (224 total, 4 per org)
  const agents: Agent[] = [];
  const directions: AgentDirection[] = ["inbound", "outbound", "both"];
  const callTypes: AgentCallType[] = ["sip", "web"];
  let agentCounter = 1;
  for (let o = 0; o < organizations.length; o++) {
    const org = organizations[o];
    for (let k = 0; k < 4; k++) {
      const idNum = agentCounter++;
      const dir = directions[(o + k) % 3];
      const cType = callTypes[(o + k) % 2];
      const active = org.status === "active" && org.deleted_at === null && rand() > 0.14;
      const areaCode = 210 + ((o * 17 + k * 7) % 700);
      const lineNum = 1000 + ((o * 131 + k * 41) % 8999);
      const transferEnabled = org.features.call_transfer && rand() > 0.3;

      agents.push({
        id: `agt_${String(idNum).padStart(3, "0")}`,
        organization_id: org.id,
        organization_name: org.name,
        name: `${AGENT_FIRST_NAMES[(o + k) % AGENT_FIRST_NAMES.length]} · ${
          AGENT_ROLES[(o * 2 + k) % AGENT_ROLES.length]
        }`,
        phone_number: `+1${areaCode}555${lineNum}`,
        direction: dir,
        call_type: cType,
        status: active ? "active" : "inactive",
        voice: VOICES[(o + k) % VOICES.length],
        languages: LANGUAGE_SETS[(o + k) % LANGUAGE_SETS.length],
        call_transfer: {
          enabled: transferEnabled,
          target_number: transferEnabled
            ? `+1${312 + (o % 400)}555${pad2(10 + k)}${pad2(20 + (o % 70))}`
            : "",
          mode: rand() > 0.45 ? "warm" : "cold",
          trigger_condition: transferEnabled
            ? "Caller requests live supervisor or billing dispute"
            : "",
        },
        created_at: org.created_at,
      });
    }
  }

  // 3. Packages (8 tiers)
  const packages: CreditPackage[] = [
    {
      id: "pkg_001",
      name: "Starter Voice 1K",
      description: "1,000 AI voice minutes/credits for pilot deployments.",
      price_usd: 99,
      credits: 1000,
      status: "active",
      created_at: "2026-01-10T09:00:00Z",
    },
    {
      id: "pkg_002",
      name: "Growth Fleet 5K",
      description: "5,000 credits with priority SIP trunk routing.",
      price_usd: 449,
      credits: 5000,
      status: "active",
      created_at: "2026-01-10T09:05:00Z",
    },
    {
      id: "pkg_003",
      name: "Scale Operations 15K",
      description: "15,000 credits tailored for multi-campaign outbound teams.",
      price_usd: 1199,
      credits: 15000,
      status: "active",
      created_at: "2026-02-01T11:00:00Z",
    },
    {
      id: "pkg_004",
      name: "Enterprise Pulse 50K",
      description: "50,000 high-volume credits with caller memory included.",
      price_usd: 3499,
      credits: 50000,
      status: "active",
      created_at: "2026-03-15T12:00:00Z",
    },
    {
      id: "pkg_005",
      name: "Burst Top-Up 2.5K",
      description: "Quick mid-month credit top-up without commitment.",
      price_usd: 239,
      credits: 2500,
      status: "active",
      created_at: "2026-04-20T08:30:00Z",
    },
    {
      id: "pkg_006",
      name: "Global Carrier 100K",
      description: "100,000 multilingual carrier-grade voice credits.",
      price_usd: 6499,
      credits: 100000,
      status: "active",
      created_at: "2026-05-12T10:15:00Z",
    },
    {
      id: "pkg_007",
      name: "Legacy Trial 500",
      description: "Deprecated onboarding bundle from Q1.",
      price_usd: 59,
      credits: 500,
      status: "inactive",
      created_at: "2026-01-02T08:00:00Z",
    },
    {
      id: "pkg_008",
      name: "Holiday Overflow 10K",
      description: "Seasonal spike capacity bundle.",
      price_usd: 829,
      credits: 10000,
      status: "active",
      created_at: "2026-11-01T09:00:00Z",
    },
  ];

  // 4. Package Purchases & Webhook Idempotency Log (90 purchases)
  const purchases: PackagePurchase[] = [];
  const processedWebhookEvents: string[] = [];
  for (let p = 0; p < 90; p++) {
    const org = organizations[p % 50];
    const pkg = packages[p % 6];
    const mIdx = 1 + (p % 12);
    const day = 1 + ((p * 3) % 27);
    const monthStr = MONTHS[mIdx];
    const safeDay = monthStr === "2026-12" ? Math.min(day, 2) : day;
    const evtId = `evt_test_${String(100400 + p)}`;
    processedWebhookEvents.push(evtId);

    purchases.push({
      id: `pur_${String(p + 1).padStart(4, "0")}`,
      organization_id: org.id,
      organization_name: org.name,
      package_id: pkg.id,
      package_name: pkg.name,
      amount_usd: pkg.price_usd,
      credits_added: pkg.credits,
      stripe_session_id: `cs_test_a1${String(80000 + p)}xyz`,
      stripe_event_id: evtId,
      status: "completed",
      idempotency_hits: p % 11 === 0 ? 1 : 0,
      created_at: `${monthStr}-${pad2(safeDay)}T${pad2(9 + (p % 11))}:${pad2(
        (p * 7) % 59
      )}:00Z`,
    });
  }

  // 5. Call Transactions (20,500 records!)
  // Designate 6 organizations as negative-margin / loss-making so "Loss-only" filter works cleanly.
  const lossMakingOrgIndices = new Set([4, 13, 21, 29, 38, 46]);
  const transactions: CallTransaction[] = new Array(20500);
  const monthWeights = [
    1150, 1280, 1320, 1450, 1520, 1610, 1740, 1820, 1910, 2050, 2190, 2240, 220,
  ]; // Sums to 20,500; 2026-12 has 220 calls in first 2 days of Dec!
  let txIdx = 0;

  for (let m = 0; m < MONTHS.length; m++) {
    const count = monthWeights[m];
    const monthStr = MONTHS[m];
    const maxDay = monthStr === "2026-12" ? 2 : 28;

    for (let j = 0; j < count; j++) {
      const orgIdx = (txIdx * 7 + j * 3) % 54;
      const org = organizations[orgIdx];
      const agtOffset = (txIdx + j) % 4;
      const agent = agents[orgIdx * 4 + agtOffset];
      const durationSec = 22 + Math.floor(rand() * 340);
      const minutes = durationSec / 60;

      // Carrier + LLM + TTS cost per minute ~$0.045 - $0.075
      const costPerMin = 0.048 + rand() * 0.028;
      const isLossOrg = lossMakingOrgIndices.has(orgIdx);
      // Loss orgs had discounted legacy contracts below cost; normal orgs earn 35%-62% gross margin
      const revPerMin = isLossOrg
        ? costPerMin * (0.72 + rand() * 0.21)
        : costPerMin * (1.42 + rand() * 0.78);

      const costUsd = Math.round(minutes * costPerMin * 10000) / 10000;
      const revenueUsd = Math.round(minutes * revPerMin * 10000) / 10000;
      const profitUsd = Math.round((revenueUsd - costUsd) * 10000) / 10000;

      const day = 1 + (j % maxDay);
      const hr = (j * 5) % 24;
      const min = (j * 13) % 60;
      const sec = (j * 19) % 60;

      transactions[txIdx] = {
        id: `call_${String(txIdx + 1).padStart(6, "0")}`,
        organization_id: org.id,
        organization_name: org.name,
        agent_id: agent.id,
        agent_name: agent.name,
        direction: agent.direction === "inbound" ? "inbound" : "outbound",
        call_type: agent.call_type,
        duration_sec: durationSec,
        cost_usd: costUsd,
        revenue_usd: revenueUsd,
        profit_usd: profitUsd,
        created_at: `${monthStr}-${pad2(day)}T${pad2(hr)}:${pad2(min)}:${pad2(sec)}Z`,
      };
      txIdx++;
    }
  }

  // Sort newest first so page 1 of the ledger shows 2026-12-02 at the top
  transactions.reverse();

  // 6. Campaigns (8 campaigns: 2 running, 1 paused, 4 completed, 1 stopped)
  const buildContacts = (
    campaignId: string,
    orgIdx: number,
    total: number,
    statusMode: "running" | "paused" | "completed" | "stopped"
  ): CampaignContact[] => {
    const list: CampaignContact[] = [];
    for (let c = 0; c < total; c++) {
      const first = CONTACT_FIRST[(c + orgIdx) % CONTACT_FIRST.length];
      const last = CONTACT_LAST[(c * 3 + orgIdx) % CONTACT_LAST.length];
      const area = 201 + ((orgIdx * 37 + c) % 700);
      const phone = `+1${area}555${String(1000 + ((c * 19 + orgIdx * 11) % 8999))}`;

      let status: ContactStatus = "pending";
      let attempts = 0;
      let durationSec = 0;

      if (statusMode === "completed") {
        const roll = rand();
        status =
          roll < 0.56
            ? "ended"
            : roll < 0.72
            ? "unanswered"
            : roll < 0.88
            ? "declined"
            : "failed";
        attempts = status === "unanswered" ? 2 : 1;
        durationSec = status === "ended" ? 45 + Math.floor(rand() * 190) : 0;
      } else if (statusMode === "stopped") {
        if (c < Math.floor(total * 0.45)) {
          status = c % 4 === 0 ? "declined" : "ended";
          attempts = 1;
          durationSec = status === "ended" ? 62 + Math.floor(rand() * 120) : 0;
        } else {
          status = "cancelled";
        }
      } else if (statusMode === "paused") {
        if (c < Math.floor(total * 0.4)) {
          status = c % 5 === 0 ? "unanswered" : "ended";
          attempts = 1;
          durationSec = status === "ended" ? 54 + Math.floor(rand() * 140) : 0;
        } else {
          status = "pending";
        }
      } else {
        // running
        if (c < Math.floor(total * 0.38)) {
          const r = rand();
          status =
            r < 0.62
              ? "ended"
              : r < 0.78
              ? "unanswered"
              : r < 0.9
              ? "declined"
              : "failed";
          attempts = 1;
          durationSec = status === "ended" ? 40 + Math.floor(rand() * 180) : 0;
        } else if (c === Math.floor(total * 0.38)) {
          status = "in_progress";
          attempts = 1;
          durationSec = 18;
        } else if (c === Math.floor(total * 0.38) + 1) {
          status = "dialing";
          attempts = 1;
        } else {
          status = "pending";
        }
      }

      list.push({
        id: `${campaignId}_cnt_${String(c + 1).padStart(3, "0")}`,
        campaign_id: campaignId,
        phone,
        name: `${first} ${last}`,
        context: `Follow up on ${
          c % 2 === 0 ? "annual renewal quote" : "onboarding check-in"
        }`,
        custom_fields: {
          account_tier: c % 3 === 0 ? "Enterprise" : "Growth",
          region: c % 2 === 0 ? "US-East" : "US-West",
        },
        status,
        attempts,
        duration_sec: durationSec,
        updated_at: "2026-12-02T11:45:00Z",
      });
    }
    return list;
  };

  const campaigns: Campaign[] = [
    {
      id: "cmp_001",
      name: "Q4 Renewal Outreach — East",
      organization_id: organizations[0].id,
      organization_name: organizations[0].name,
      agent_id: agents[1].id, // outbound/both
      agent_name: agents[1].name,
      outbound_number: agents[1].phone_number,
      status: "running",
      concurrency_limit: organizations[0].concurrency_limit,
      custom_columns: ["account_tier", "region"],
      contacts: buildContacts("cmp_001", 0, 28, "running"),
      created_at: "2026-12-02T09:10:00Z",
      started_at: "2026-12-02T09:12:00Z",
      completed_at: null,
    },
    {
      id: "cmp_002",
      name: "Freight Slot Confirmation Wave",
      organization_id: organizations[1].id,
      organization_name: organizations[1].name,
      agent_id: agents[5].id,
      agent_name: agents[5].name,
      outbound_number: agents[5].phone_number,
      status: "running",
      concurrency_limit: organizations[1].concurrency_limit,
      custom_columns: ["account_tier", "region"],
      contacts: buildContacts("cmp_002", 1, 24, "running"),
      created_at: "2026-12-02T10:30:00Z",
      started_at: "2026-12-02T10:31:00Z",
      completed_at: null,
    },
    {
      id: "cmp_003",
      name: "Policy Reminder Batch #14",
      organization_id: organizations[2].id,
      organization_name: organizations[2].name,
      agent_id: agents[9].id,
      agent_name: agents[9].name,
      outbound_number: agents[9].phone_number,
      status: "paused",
      concurrency_limit: organizations[2].concurrency_limit,
      custom_columns: ["account_tier", "region"],
      contacts: buildContacts("cmp_003", 2, 22, "paused"),
      created_at: "2026-12-01T15:00:00Z",
      started_at: "2026-12-01T15:04:00Z",
      completed_at: null,
    },
    {
      id: "cmp_004",
      name: "November Appointment Confirmations",
      organization_id: organizations[3].id,
      organization_name: organizations[3].name,
      agent_id: agents[13].id,
      agent_name: agents[13].name,
      outbound_number: agents[13].phone_number,
      status: "completed",
      concurrency_limit: organizations[3].concurrency_limit,
      custom_columns: ["account_tier", "region"],
      contacts: buildContacts("cmp_004", 3, 30, "completed"),
      created_at: "2026-11-28T09:00:00Z",
      started_at: "2026-11-28T09:02:00Z",
      completed_at: "2026-11-28T10:15:00Z",
    },
    {
      id: "cmp_005",
      name: "Solar Site Survey Follow-ups",
      organization_id: organizations[6].id,
      organization_name: organizations[6].name,
      agent_id: agents[25].id,
      agent_name: agents[25].name,
      outbound_number: agents[25].phone_number,
      status: "completed",
      concurrency_limit: organizations[6].concurrency_limit,
      custom_columns: ["account_tier", "region"],
      contacts: buildContacts("cmp_005", 6, 20, "completed"),
      created_at: "2026-11-24T13:00:00Z",
      started_at: "2026-11-24T13:05:00Z",
      completed_at: "2026-11-24T14:00:00Z",
    },
    {
      id: "cmp_006",
      name: "Dormant Lead Re-engagement",
      organization_id: organizations[7].id,
      organization_name: organizations[7].name,
      agent_id: agents[29].id,
      agent_name: agents[29].name,
      outbound_number: agents[29].phone_number,
      status: "stopped",
      concurrency_limit: organizations[7].concurrency_limit,
      custom_columns: ["account_tier", "region"],
      contacts: buildContacts("cmp_006", 7, 18, "stopped"),
      created_at: "2026-11-20T11:00:00Z",
      started_at: "2026-11-20T11:05:00Z",
      completed_at: "2026-11-20T11:32:00Z",
    },
  ];

  // 7. Initial Audit Logs
  const auditLogs: AuditLogEntry[] = [
    {
      id: "aud_001",
      actor_name: "Aria Vance",
      actor_email: "aria.vance@callforce.ai",
      actor_role: "super_admin",
      action: "gateway.keys_rotated",
      resource_type: "GatewayConfig",
      resource_id: "stripe_test",
      summary: "Rotated encrypted Stripe webhook signing secret (whsec_••••3nQp)",
      ip_address: "198.51.100.14",
      created_at: "2026-12-02T09:20:00Z",
    },
    {
      id: "aud_002",
      actor_name: "Maya Lin",
      actor_email: "maya.support@callforce.ai",
      actor_role: "support",
      action: "campaign.paused",
      resource_type: "Campaign",
      resource_id: "cmp_003",
      summary: "Paused 'Policy Reminder Batch #14' per customer ops request",
      ip_address: "203.0.113.42",
      created_at: "2026-12-01T16:10:00Z",
    },
    {
      id: "aud_003",
      actor_name: "Devon Sterling",
      actor_email: "devon.finance@callforce.ai",
      actor_role: "finance",
      action: "finance.ledger_exported",
      resource_type: "CallTransaction",
      resource_id: "2026-11",
      summary: "Exported November 2026 per-call margin ledger CSV (2,240 rows)",
      ip_address: "198.51.100.88",
      created_at: "2026-12-01T11:05:00Z",
    },
    {
      id: "aud_004",
      actor_name: "Aria Vance",
      actor_email: "aria.vance@callforce.ai",
      actor_role: "super_admin",
      action: "organization.soft_deleted",
      resource_type: "Organization",
      resource_id: "org_055",
      summary: "Soft-deleted inactive trial workspace 'Cobalt Advisory'",
      ip_address: "198.51.100.14",
      created_at: "2026-11-18T14:22:00Z",
    },
  ];

  // 8. Encrypted Stripe Test Keys (never stored/displayed in full)
  const gatewayConfig: GatewayConfig = {
    provider: "stripe",
    test_mode: true,
    publishable_key_masked: "pk_test_••••••••••••9xYz",
    secret_key_masked: "sk_test_••••••••••••8kLm",
    webhook_secret_masked: "whsec_••••••••••••3nQp",
    encryption_algorithm: "AES-256-GCM (Laravel Crypt)",
    updated_at: "2026-12-02T09:20:00Z",
    updated_by: "aria.vance@callforce.ai",
  };

  return {
    organizations,
    agents,
    packages,
    purchases,
    transactions,
    campaigns,
    auditLogs,
    gatewayConfig,
    processedWebhookEvents,
  };
}
