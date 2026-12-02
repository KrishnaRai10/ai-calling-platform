import type {
  AdminRole,
  AdminUser,
  Agent,
  AgentCallType,
  AgentDirection,
  AuditLogEntry,
  CallTransaction,
  Campaign,
  CampaignContact,
  CampaignStatus,
  ContactStatus,
  CreditPackage,
  GatewayConfig,
  OrgFinanceSummary,
  Organization,
  PackagePurchase,
  PaginatedResponse,
} from "@/types";

const TOKEN_STORAGE_KEY = "cf_auth_token";
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "/api/v1";

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly errors?: Record<string, string[]>;

  constructor(
    message: string,
    status: number,
    errors?: Record<string, string[]>
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const isFormData =
    typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  let payload: Record<string, unknown> | null = null;
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    payload = (await res.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
  }

  if (!res.ok) {
    const errors = payload?.errors as Record<string, string[]> | undefined;
    const firstFieldError = errors
      ? Object.values(errors).flat()[0]
      : undefined;
    const message =
      firstFieldError ||
      (typeof payload?.message === "string" ? payload.message : null) ||
      `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, errors);
  }

  return payload as T;
}

export async function apiDownload(
  path: string,
  filename: string
): Promise<void> {
  const token = getAuthToken();
  const headers = new Headers();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { headers });
  if (!res.ok) {
    throw new ApiError(`Export failed with status ${res.status}`, res.status);
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>
): string {
  const qs = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null || val === "") continue;
    qs.set(key, String(val));
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

export function toPaginatedResponse<Raw, Mapped>(
  raw: Record<string, unknown>,
  mapper: (item: Raw) => Mapped
): PaginatedResponse<Mapped> {
  const items = Array.isArray(raw.data) ? (raw.data as Raw[]) : [];
  const metaObj = (raw.meta as Record<string, unknown> | undefined) ?? raw;
  return {
    data: items.map(mapper),
    meta: {
      current_page: Number(metaObj.current_page ?? 1),
      per_page: Number(metaObj.per_page ?? 15),
      total: Number(metaObj.total ?? items.length),
      last_page: Number(metaObj.last_page ?? 1),
    },
  };
}

// ============================================================================
// Response Mappers (Laravel JSON -> Frontend Types)
// ============================================================================

function computeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AD";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function mapAdminUser(raw: Record<string, unknown>): AdminUser {
  const name = String(raw.name ?? "Admin");
  return {
    id: String(raw.id ?? ""),
    name,
    email: String(raw.email ?? ""),
    role: (raw.role as AdminRole) ?? "support",
    two_factor_enabled: Boolean(raw.two_factor_enabled),
    avatar_initials: computeInitials(name),
    last_login_at: String(raw.last_login_at ?? new Date().toISOString()),
  };
}

export function mapOrganization(
  raw: Record<string, unknown>
): Organization & { agents_count: number } {
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? ""),
    slug: String(raw.slug ?? ""),
    contact_email: String(raw.email ?? raw.contact_email ?? ""),
    industry: String(raw.industry ?? "AI Voice"),
    status: (raw.status as "active" | "inactive") ?? "active",
    deleted_at: raw.deleted_at ? String(raw.deleted_at) : null,
    wallet_balance_credits: Number(
      raw.wallet_balance ?? raw.wallet_balance_credits ?? 0
    ),
    concurrency_limit: Number(raw.concurrency_limit ?? 5),
    features: {
      sms: Boolean(raw.feature_sms),
      call_transfer: Boolean(raw.feature_call_transfer),
      caller_memory: Boolean(raw.feature_caller_memory),
    },
    created_at: String(raw.created_at ?? ""),
    updated_at: String(raw.updated_at ?? ""),
    agents_count: Number(raw.agents_count ?? 0),
  };
}

export function mapAgent(raw: Record<string, unknown>): Agent {
  const org = raw.organization as Record<string, unknown> | undefined;
  const conditions = raw.call_transfer_conditions as
    | Record<string, unknown>
    | undefined;
  const langs = Array.isArray(raw.languages)
    ? (raw.languages as string[])
    : ["en-US"];

  return {
    id: String(raw.id ?? ""),
    organization_id: String(raw.organization_id ?? org?.id ?? ""),
    organization_name: String(
      org?.name ?? raw.organization_name ?? `Org #${raw.organization_id ?? ""}`
    ),
    name: String(raw.name ?? ""),
    phone_number: String(raw.phone_number ?? ""),
    direction: (raw.direction as AgentDirection) ?? "inbound",
    call_type: (raw.call_type as AgentCallType) ?? "sip",
    status: (raw.status as "active" | "inactive") ?? "active",
    voice: String(raw.voice ?? ""),
    languages: langs,
    call_transfer: {
      enabled: Boolean(raw.call_transfer_enabled),
      target_number: String(raw.call_transfer_number ?? ""),
      mode: conditions?.mode === "cold" ? "cold" : "warm",
      trigger_condition: String(
        conditions?.trigger_condition ?? "Caller requests live specialist"
      ),
    },
    created_at: String(raw.created_at ?? ""),
  };
}

export function mapPackage(raw: Record<string, unknown>): CreditPackage {
  const priceCents = Number(raw.price_cents ?? 0);
  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? ""),
    description: String(raw.description ?? ""),
    price_usd:
      raw.price_usd !== undefined ? Number(raw.price_usd) : priceCents / 100,
    credits: Number(raw.credits ?? 0),
    status: (raw.status as "active" | "inactive") ?? "active",
    created_at: String(raw.created_at ?? ""),
  };
}

export function mapPurchase(raw: Record<string, unknown>): PackagePurchase {
  const org = raw.organization as Record<string, unknown> | undefined;
  const pkg = raw.package as Record<string, unknown> | undefined;
  const amountCents = Number(raw.amount_cents ?? 0);
  return {
    id: String(raw.id ?? ""),
    organization_id: String(raw.organization_id ?? org?.id ?? ""),
    organization_name: String(
      org?.name ?? raw.organization_name ?? `Org #${raw.organization_id ?? ""}`
    ),
    package_id: String(raw.package_id ?? pkg?.id ?? ""),
    package_name: String(
      pkg?.name ?? raw.package_name ?? `Package #${raw.package_id ?? ""}`
    ),
    amount_usd: amountCents / 100,
    credits_added: Number(raw.credits_awarded ?? raw.credits_added ?? 0),
    stripe_session_id: String(
      raw.stripe_checkout_session_id ?? raw.stripe_session_id ?? ""
    ),
    stripe_event_id: String(
      raw.stripe_payment_intent_id ?? raw.stripe_event_id ?? ""
    ),
    status: (raw.status as PackagePurchase["status"]) ?? "pending",
    idempotency_hits: Number(raw.idempotency_hits ?? 1),
    created_at: String(raw.created_at ?? ""),
  };
}

export function mapGatewayConfig(raw: Record<string, unknown>): GatewayConfig {
  return {
    provider: "stripe",
    test_mode: Boolean(raw.is_test_mode ?? true),
    publishable_key_masked: String(
      raw.publishable_key_masked ?? "Not configured"
    ),
    secret_key_masked: String(raw.secret_key_masked ?? "Not configured"),
    webhook_secret_masked: String(
      raw.webhook_secret_masked ?? "Not configured"
    ),
    encryption_algorithm: "AES-256-CBC (Laravel Crypt)",
    updated_at: String(raw.updated_at ?? new Date().toISOString()),
    updated_by: "Super Admin",
  };
}

export function mapCallTransaction(
  raw: Record<string, unknown>
): CallTransaction {
  const org = raw.organization as Record<string, unknown> | undefined;
  const agent = raw.agent as Record<string, unknown> | undefined;
  return {
    id: String(raw.id ?? ""),
    organization_id: String(raw.organization_id ?? org?.id ?? ""),
    organization_name: String(
      org?.name ?? raw.organization_name ?? `Org #${raw.organization_id ?? ""}`
    ),
    agent_id: String(raw.agent_id ?? agent?.id ?? ""),
    agent_name: String(
      agent?.name ?? raw.agent_name ?? `Agent #${raw.agent_id ?? ""}`
    ),
    direction: (raw.direction as "inbound" | "outbound") ?? "inbound",
    call_type: (raw.call_type as AgentCallType) ?? "sip",
    duration_sec: Number(raw.duration_seconds ?? raw.duration_sec ?? 0),
    cost_usd: Number(raw.cost_amount ?? raw.cost_usd ?? 0),
    revenue_usd: Number(raw.revenue_amount ?? raw.revenue_usd ?? 0),
    profit_usd: Number(raw.profit_amount ?? raw.profit_usd ?? 0),
    created_at: String(raw.started_at ?? raw.created_at ?? ""),
  };
}

export function mapOrgFinanceSummary(
  raw: Record<string, unknown>
): OrgFinanceSummary {
  return {
    organization_id: String(raw.organization_id ?? ""),
    organization_name: String(raw.organization_name ?? ""),
    status: (raw.organization_status as "active" | "inactive") ?? "active",
    call_count: Number(raw.total_calls ?? raw.call_count ?? 0),
    total_cost_usd: Number(raw.total_cost ?? raw.total_cost_usd ?? 0),
    total_revenue_usd: Number(raw.total_revenue ?? raw.total_revenue_usd ?? 0),
    net_profit_usd: Number(raw.total_profit ?? raw.net_profit_usd ?? 0),
    margin_pct: Number(raw.margin_percent ?? raw.margin_pct ?? 0),
  };
}

export function mapCampaignContact(
  raw: Record<string, unknown>
): CampaignContact {
  return {
    id: String(raw.id ?? ""),
    campaign_id: String(raw.campaign_id ?? ""),
    phone: String(raw.phone_number ?? raw.phone ?? ""),
    name: String(raw.name ?? ""),
    context: String(raw.context ?? ""),
    custom_fields:
      (raw.custom_fields as Record<string, string> | undefined) ?? {},
    status: (raw.status as ContactStatus) ?? "pending",
    attempts: Number(raw.attempts ?? 0),
    duration_sec: Number(raw.duration_seconds ?? raw.duration_sec ?? 0),
    outcome_note: raw.notes ? String(raw.notes) : undefined,
    updated_at: String(raw.updated_at ?? raw.created_at ?? ""),
  };
}

export interface CampaignProgressCounts {
  total: number;
  pending: number;
  dialing: number;
  in_progress: number;
  ended: number;
  declined: number;
  unanswered: number;
  failed: number;
  cancelled: number;
  total_duration_seconds: number;
  completion_percent: number;
}

export function mapCampaign(
  raw: Record<string, unknown>,
  contactsOverride?: CampaignContact[]
): Campaign & { progress?: CampaignProgressCounts } {
  const org = raw.organization as Record<string, unknown> | undefined;
  const agent = raw.agent as Record<string, unknown> | undefined;
  const rawContacts = Array.isArray(raw.contacts)
    ? (raw.contacts as Record<string, unknown>[]).map(mapCampaignContact)
    : [];

  return {
    id: String(raw.id ?? ""),
    name: String(raw.name ?? ""),
    organization_id: String(raw.organization_id ?? org?.id ?? ""),
    organization_name: String(
      org?.name ?? raw.organization_name ?? `Org #${raw.organization_id ?? ""}`
    ),
    agent_id: String(raw.agent_id ?? agent?.id ?? ""),
    agent_name: String(
      agent?.name ?? raw.agent_name ?? `Agent #${raw.agent_id ?? ""}`
    ),
    outbound_number: String(raw.outbound_number ?? ""),
    status: (raw.status as CampaignStatus) ?? "draft",
    concurrency_limit: Number(raw.concurrency_limit ?? 3),
    custom_columns: Array.isArray(raw.custom_columns)
      ? (raw.custom_columns as string[])
      : [],
    contacts: contactsOverride ?? rawContacts,
    created_at: String(raw.created_at ?? ""),
    started_at: raw.started_at ? String(raw.started_at) : null,
    completed_at: raw.completed_at ? String(raw.completed_at) : null,
    progress: raw.progress as CampaignProgressCounts | undefined,
  };
}

export function mapAuditLog(raw: Record<string, unknown>): AuditLogEntry {
  const user = raw.user as Record<string, unknown> | undefined;
  const auditableType = String(raw.auditable_type ?? "")
    .split("\\")
    .pop() || "System";
  const newValues = raw.new_values
    ? JSON.stringify(raw.new_values).slice(0, 120)
    : "";

  return {
    id: String(raw.id ?? ""),
    actor_name: String(user?.name ?? "System"),
    actor_email: String(user?.email ?? "system@callforce.test"),
    actor_role: (user?.role as AdminRole) ?? "super_admin",
    action: String(raw.action ?? ""),
    resource_type: auditableType,
    resource_id: String(raw.auditable_id ?? "—"),
    summary: newValues || String(raw.action ?? ""),
    ip_address: String(raw.ip_address ?? "127.0.0.1"),
    created_at: String(raw.created_at ?? ""),
  };
}
