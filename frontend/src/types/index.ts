export type AdminRole = "super_admin" | "finance" | "support";

export type Permission =
  | "dashboard.view"
  | "dashboard.view_financials"
  | "organizations.view"
  | "organizations.create"
  | "organizations.edit"
  | "organizations.delete"
  | "organizations.bulk"
  | "organizations.export"
  | "agents.view"
  | "agents.create"
  | "agents.edit"
  | "packages.view"
  | "packages.manage"
  | "payments.view"
  | "payments.checkout"
  | "payments.keys_manage"
  | "finance.view"
  | "finance.export"
  | "finance.email_report"
  | "campaigns.view"
  | "campaigns.create"
  | "campaigns.control"
  | "campaigns.export"
  | "audit_logs.view"
  | "settings.manage";

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  two_factor_enabled: boolean;
  avatar_initials: string;
  last_login_at: string;
}

export interface OrganizationFeatures {
  sms: boolean;
  call_transfer: boolean;
  caller_memory: boolean;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  contact_email: string;
  industry: string;
  status: "active" | "inactive";
  deleted_at: string | null;
  wallet_balance_credits: number;
  concurrency_limit: number;
  features: OrganizationFeatures;
  created_at: string;
  updated_at: string;
}

export type AgentDirection = "inbound" | "outbound" | "both";
export type AgentCallType = "sip" | "web";

export interface AgentCallTransfer {
  enabled: boolean;
  target_number: string;
  mode: "warm" | "cold";
  trigger_condition: string;
}

export interface Agent {
  id: string;
  organization_id: string;
  organization_name: string;
  name: string;
  phone_number: string;
  direction: AgentDirection;
  call_type: AgentCallType;
  status: "active" | "inactive";
  voice: string;
  languages: string[];
  call_transfer: AgentCallTransfer;
  created_at: string;
}

export interface CreditPackage {
  id: string;
  name: string;
  description: string;
  price_usd: number;
  credits: number;
  status: "active" | "inactive";
  created_at: string;
}

export interface PackagePurchase {
  id: string;
  organization_id: string;
  organization_name: string;
  package_id: string;
  package_name: string;
  amount_usd: number;
  credits_added: number;
  stripe_session_id: string;
  stripe_event_id: string;
  status: "completed" | "pending" | "failed";
  idempotency_hits: number;
  created_at: string;
}

export interface GatewayConfig {
  provider: "stripe";
  test_mode: boolean;
  publishable_key_masked: string;
  secret_key_masked: string;
  webhook_secret_masked: string;
  encryption_algorithm: string;
  updated_at: string;
  updated_by: string;
}

export interface CallTransaction {
  id: string;
  organization_id: string;
  organization_name: string;
  agent_id: string;
  agent_name: string;
  direction: "inbound" | "outbound";
  call_type: AgentCallType;
  duration_sec: number;
  cost_usd: number;
  revenue_usd: number;
  profit_usd: number;
  created_at: string;
}

export interface OrgFinanceSummary {
  organization_id: string;
  organization_name: string;
  status: "active" | "inactive";
  call_count: number;
  total_cost_usd: number;
  total_revenue_usd: number;
  net_profit_usd: number;
  margin_pct: number;
}

export interface MonthlyRevenueCostPoint {
  month: string; // YYYY-MM
  label: string; // e.g. Jan 26
  revenue_usd: number;
  cost_usd: number;
  profit_usd: number;
  calls_count: number;
}

export type CampaignStatus =
  | "draft"
  | "running"
  | "paused"
  | "completed"
  | "stopped";

export type ContactStatus =
  | "pending"
  | "dialing"
  | "in_progress"
  | "ended"
  | "declined"
  | "unanswered"
  | "failed"
  | "cancelled";

export interface CampaignContact {
  id: string;
  campaign_id: string;
  phone: string;
  name: string;
  context: string;
  custom_fields: Record<string, string>;
  status: ContactStatus;
  attempts: number;
  duration_sec: number;
  outcome_note?: string;
  updated_at: string;
}

export interface Campaign {
  id: string;
  name: string;
  organization_id: string;
  organization_name: string;
  agent_id: string;
  agent_name: string;
  outbound_number: string;
  status: CampaignStatus;
  concurrency_limit: number;
  custom_columns: string[];
  contacts: CampaignContact[];
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

export interface AuditLogEntry {
  id: string;
  actor_name: string;
  actor_email: string;
  actor_role: AdminRole;
  action: string;
  resource_type: string;
  resource_id: string;
  summary: string;
  ip_address: string;
  created_at: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
  };
}
