"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  apiDownload,
  apiFetch,
  buildQueryString,
  getAuthToken,
  mapAdminUser,
  mapAgent,
  mapAuditLog,
  mapCallTransaction,
  mapCampaign,
  mapCampaignContact,
  mapGatewayConfig,
  mapOrgFinanceSummary,
  mapOrganization,
  mapPackage,
  mapPurchase,
  setAuthToken,
  toPaginatedResponse,
  type CampaignProgressCounts,
} from "@/lib/apiClient";
import {
  preflightCampaignContacts,
  type WebhookProcessOutcome,
} from "@/lib/domainEngine";
import { DEMO_ADMIN_ACCOUNTS, hasPermission } from "@/lib/rbac";
import type {
  ContactListValidationResult,
  RawContactRow,
} from "@/lib/validators";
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
  CreditPackage,
  GatewayConfig,
  MonthlyRevenueCostPoint,
  OrgFinanceSummary,
  Organization,
  PackagePurchase,
  PaginatedResponse,
} from "@/types";

export interface OrganizationQueryParams {
  page?: number;
  perPage?: number;
  search?: string;
  status?: "all" | "active" | "inactive" | "trashed";
  dateFrom?: string;
  dateTo?: string;
  featureSms?: boolean;
  featureTransfer?: boolean;
  featureMemory?: boolean;
  sortBy?: "name" | "created_at" | "wallet_balance_credits";
  sortDir?: "asc" | "desc";
}

export interface AgentQueryParams {
  page?: number;
  perPage?: number;
  search?: string;
  organizationId?: string;
  status?: "all" | "active" | "inactive";
  direction?: "all" | AgentDirection;
  callType?: "all" | AgentCallType;
}

export interface TransactionQueryParams {
  page?: number;
  perPage?: number;
  search?: string;
  organizationId?: string;
  agentId?: string;
  dateFrom?: string;
  dateTo?: string;
  profitFilter?: "all" | "profit" | "loss";
}

export interface CampaignQueryParams {
  page?: number;
  perPage?: number;
  search?: string;
  organizationId?: string;
  status?: "all" | CampaignStatus;
}

export interface DashboardMetrics {
  activeOrgs: number;
  inactiveOrgs: number;
  trashedOrgs: number;
  activeAgents: number;
  totalAgents: number;
  callsThisMonth: number;
  callsPrevMonth: number;
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  marginPct: number;
  monthlySeries: MonthlyRevenueCostPoint[];
  activeCampaignsCount: number;
  liveCallsInFlight: number;
  recentPurchases: PackagePurchase[];
  topOrganizations: OrgFinanceSummary[];
}

export interface OrganizationDetailData {
  organization: Organization & { agents_count: number };
  agents: Agent[];
  walletTransactions: Record<string, unknown>[];
  packagePurchases: PackagePurchase[];
  callTransactions: PaginatedResponse<CallTransaction>;
  campaigns: Campaign[];
}

export interface LedgerSummary {
  total_calls: number;
  total_duration_seconds: number;
  total_cost: number;
  total_revenue: number;
  total_profit: number;
  margin_percent: number;
}

const EMPTY_DASHBOARD: DashboardMetrics = {
  activeOrgs: 0,
  inactiveOrgs: 0,
  trashedOrgs: 0,
  activeAgents: 0,
  totalAgents: 0,
  callsThisMonth: 0,
  callsPrevMonth: 0,
  totalRevenue: 0,
  totalCost: 0,
  totalProfit: 0,
  marginPct: 0,
  monthlySeries: [],
  activeCampaignsCount: 0,
  liveCallsInFlight: 0,
  recentPurchases: [],
  topOrganizations: [],
};

const DEFAULT_GATEWAY_CONFIG: GatewayConfig = {
  provider: "stripe",
  test_mode: true,
  publishable_key_masked: "pk_test_••••••••",
  secret_key_masked: "sk_test_••••••••",
  webhook_secret_masked: "whsec_••••••••",
  encryption_algorithm: "AES-256-CBC (Laravel Crypt)",
  updated_at: new Date().toISOString(),
  updated_by: "Super Admin",
};

interface PlatformContextValue {
  // Auth & Theme
  currentUser: AdminUser | null;
  authLoading: boolean;
  pending2faUser: AdminUser | null;
  darkMode: boolean;
  toggleDarkMode: () => void;
  startLogin: (
    role: AdminRole,
    email?: string,
    password?: string
  ) => Promise<{ requires2fa: boolean }>;
  complete2fa: (code: string) => Promise<boolean>;
  cancel2fa: () => void;
  logout: () => Promise<void>;
  switchRoleQuick: (role: AdminRole) => Promise<void>;
  setup2fa: () => Promise<{
    secret: string;
    provisioning_uri: string;
    recovery_codes: string[];
  }>;
  confirm2fa: (code: string) => Promise<void>;
  disable2fa: (password: string) => Promise<void>;
  toggleOwn2fa: (enabled: boolean) => Promise<void>;

  // Raw Counts / Lookups
  allOrganizations: (Organization & { agents_count?: number })[];
  allAgents: Agent[];
  packages: CreditPackage[];
  gatewayConfig: GatewayConfig;
  refreshLookups: () => Promise<void>;

  // Dashboard
  getDashboardMetrics: () => DashboardMetrics;
  fetchDashboardMetrics: (months?: number) => Promise<DashboardMetrics>;

  // Organizations
  fetchOrganizations: (
    params: OrganizationQueryParams
  ) => Promise<PaginatedResponse<Organization & { agents_count: number }>>;
  exportOrganizationsCsv: (params: OrganizationQueryParams) => Promise<void>;
  fetchOrganizationDetail: (
    id: string,
    txPage?: number
  ) => Promise<OrganizationDetailData>;
  createOrganization: (input: {
    name: string;
    contact_email: string;
    industry: string;
    concurrency_limit: number;
    wallet_balance_credits: number;
    features: Organization["features"];
  }) => Promise<Organization>;
  updateOrganization: (
    id: string,
    patch: Partial<
      Pick<
        Organization,
        | "name"
        | "contact_email"
        | "industry"
        | "status"
        | "concurrency_limit"
        | "features"
      >
    >
  ) => Promise<Organization>;
  toggleOrganizationStatus: (
    id: string,
    currentStatus?: "active" | "inactive"
  ) => Promise<Organization>;
  softDeleteOrganization: (id: string) => Promise<void>;
  restoreOrganization: (id: string) => Promise<void>;
  bulkOrganizationAction: (
    ids: string[],
    action: "activate" | "deactivate" | "soft_delete" | "restore"
  ) => Promise<number>;

  // Agents
  fetchAgents: (params: AgentQueryParams) => Promise<PaginatedResponse<Agent>>;
  createAgent: (
    input: Omit<Agent, "id" | "organization_name" | "created_at">
  ) => Promise<Agent>;
  updateAgent: (
    id: string,
    patch: Partial<Omit<Agent, "id" | "organization_name" | "created_at">>
  ) => Promise<Agent>;

  // Packages & Payments
  fetchPackages: () => Promise<CreditPackage[]>;
  createPackage: (
    input: Omit<CreditPackage, "id" | "created_at">
  ) => Promise<CreditPackage>;
  updatePackage: (
    id: string,
    patch: Partial<Omit<CreditPackage, "id" | "created_at">>
  ) => Promise<CreditPackage>;
  deletePackage: (id: string) => Promise<void>;
  fetchPurchases: (params: {
    page?: number;
    perPage?: number;
    organizationId?: string;
    search?: string;
  }) => Promise<PaginatedResponse<PackagePurchase>>;
  createStripeCheckout: (input: {
    organizationId: string;
    packageId: string;
  }) => Promise<{
    purchase: PackagePurchase;
    checkout_session_id: string;
    checkout_url: string;
  }>;
  simulateStripeWebhook: (input: {
    organizationId: string;
    packageId: string;
    eventId?: string;
    sessionId?: string;
  }) => Promise<WebhookProcessOutcome>;
  replayStripeWebhook: (input: {
    eventId: string;
    sessionId: string;
    organizationId: string;
    packageId: string;
  }) => Promise<WebhookProcessOutcome>;
  updateGatewayKeys: (input: {
    publishableKey?: string;
    secretKey?: string;
    webhookSecret?: string;
  }) => Promise<GatewayConfig>;

  // Finance
  fetchTransactions: (params: TransactionQueryParams) => Promise<{
    data: CallTransaction[];
    meta: PaginatedResponse<CallTransaction>["meta"];
    summary: LedgerSummary;
  }>;
  exportTransactionsCsv: (params: TransactionQueryParams) => Promise<void>;
  fetchOrgFinanceSummaries: (params: {
    profitFilter?: "all" | "profit" | "loss";
    search?: string;
    sortBy?: "revenue" | "cost" | "profit" | "margin" | "calls";
    sortDir?: "asc" | "desc";
    page?: number;
    perPage?: number;
  }) => Promise<PaginatedResponse<OrgFinanceSummary>>;
  dispatchMonthlyFinanceEmail: (input: {
    month: string;
    recipientEmail: string;
  }) => Promise<{ message: string }>;

  // Campaigns
  fetchCampaigns: (
    params: CampaignQueryParams
  ) => Promise<
    PaginatedResponse<Campaign & { progress?: CampaignProgressCounts }>
  >;
  fetchCampaignDetail: (
    id: string,
    params?: { page?: number; perPage?: number; status?: string; search?: string }
  ) => Promise<{
    campaign: Campaign & { progress?: CampaignProgressCounts };
    progress: CampaignProgressCounts;
    contacts: PaginatedResponse<CampaignContact>;
  }>;
  getBusyAgentCampaign: (agentId: string) => Campaign | undefined;
  preflightContacts: (
    organizationId: string,
    rows: RawContactRow[]
  ) => ContactListValidationResult;
  createCampaign: (input: {
    name: string;
    organizationId: string;
    agentId: string;
    outboundNumber: string;
    contacts: {
      phone: string;
      name: string;
      context: string;
      custom_fields: Record<string, string>;
    }[];
    customColumns: string[];
  }) => Promise<Campaign>;
  controlCampaign: (
    id: string,
    action: "pause" | "resume" | "stop"
  ) => Promise<Campaign>;
  exportCampaignReport: (id: string, format: "csv" | "xlsx") => Promise<void>;

  // Audit Logs
  fetchAuditLogs: (params: {
    page?: number;
    perPage?: number;
    role?: "all" | AdminRole;
    search?: string;
  }) => Promise<PaginatedResponse<AuditLogEntry>>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [pending2faUser, setPending2faUser] = useState<AdminUser | null>(null);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);

  const [allOrganizations, setAllOrganizations] = useState<
    (Organization & { agents_count?: number })[]
  >([]);
  const [allAgents, setAllAgents] = useState<Agent[]>([]);
  const [packages, setPackages] = useState<CreditPackage[]>([]);
  const [gatewayConfig, setGatewayConfig] = useState<GatewayConfig>(
    DEFAULT_GATEWAY_CONFIG
  );
  const [dashboardMetrics, setDashboardMetrics] =
    useState<DashboardMetrics>(EMPTY_DASHBOARD);
  const [activeCampaignsList, setActiveCampaignsList] = useState<Campaign[]>(
    []
  );

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem("cf_theme") === "dark";
    }
    return false;
  });

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", darkMode);
      window.localStorage.setItem("cf_theme", darkMode ? "dark" : "light");
    }
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const fetchDashboardMetrics = useCallback(
    async (months = 12): Promise<DashboardMetrics> => {
      const res = await apiFetch<{ data: Record<string, unknown> }>(
        `/dashboard?months=${months}`
      );
      const d = res.data ?? {};
      const orgs = (d.organizations as Record<string, unknown>) ?? {};
      const agents = (d.agents as Record<string, unknown>) ?? {};
      const cm = (d.current_month as Record<string, unknown>) ?? {};
      const chart = Array.isArray(d.monthly_chart)
        ? (d.monthly_chart as Record<string, unknown>[])
        : [];

      const monthlySeries: MonthlyRevenueCostPoint[] = chart.map((pt) => ({
        month: String(pt.month ?? ""),
        label: String(pt.label ?? ""),
        revenue_usd: Number(pt.revenue ?? 0),
        cost_usd: Number(pt.cost ?? 0),
        profit_usd: Number(pt.profit ?? 0),
        calls_count: Number(pt.calls_count ?? 0),
      }));

      const prevMonthCalls =
        monthlySeries.length >= 2
          ? monthlySeries[monthlySeries.length - 2].calls_count
          : 0;

      const metrics: DashboardMetrics = {
        activeOrgs: Number(orgs.active ?? 0),
        inactiveOrgs: Number(orgs.inactive ?? 0),
        trashedOrgs: 0,
        activeAgents: Number(agents.active ?? 0),
        totalAgents: Number(agents.total ?? 0),
        callsThisMonth: Number(cm.calls_count ?? 0),
        callsPrevMonth: prevMonthCalls,
        totalRevenue: Number(cm.revenue ?? 0),
        totalCost: Number(cm.cost ?? 0),
        totalProfit: Number(cm.profit ?? 0),
        marginPct: Number(cm.margin_percent ?? 0),
        monthlySeries,
        activeCampaignsCount: activeCampaignsList.length,
        liveCallsInFlight: 0,
        recentPurchases: [],
        topOrganizations: [],
      };
      setDashboardMetrics(metrics);
      return metrics;
    },
    [activeCampaignsList.length]
  );

  const loadLookupsForUser = useCallback(async (user: AdminUser) => {
    const tasks: Promise<void>[] = [];

    if (hasPermission(user.role, "organizations.view")) {
      tasks.push(
        apiFetch<Record<string, unknown>>("/organizations?per_page=100")
          .then((res) => {
            setAllOrganizations(
              toPaginatedResponse<
                Record<string, unknown>,
                Organization & { agents_count: number }
              >(res, mapOrganization).data
            );
          })
          .catch(() => {})
      );
    }

    if (hasPermission(user.role, "agents.view")) {
      tasks.push(
        apiFetch<Record<string, unknown>>("/agents?per_page=100")
          .then((res) => {
            setAllAgents(
              toPaginatedResponse<Record<string, unknown>, Agent>(res, mapAgent)
                .data
            );
          })
          .catch(() => {})
      );
    }

    if (hasPermission(user.role, "packages.view")) {
      tasks.push(
        apiFetch<Record<string, unknown>>("/packages?per_page=100")
          .then((res) => {
            setPackages(
              toPaginatedResponse<Record<string, unknown>, CreditPackage>(
                res,
                mapPackage
              ).data
            );
          })
          .catch(() => {})
      );
    }

    if (hasPermission(user.role, "payments.keys_manage")) {
      tasks.push(
        apiFetch<{ data: Record<string, unknown>[] }>("/payment-gateways")
          .then((res) => {
            const stripe = res.data?.find((g) => g.provider === "stripe");
            if (stripe) {
              setGatewayConfig(mapGatewayConfig(stripe));
            }
          })
          .catch(() => {})
      );
    }

    if (hasPermission(user.role, "campaigns.view")) {
      tasks.push(
        apiFetch<Record<string, unknown>>("/campaigns?status=running&per_page=50")
          .then((res) => {
            setActiveCampaignsList(
              toPaginatedResponse<Record<string, unknown>, Campaign>(
                res,
                (r) => mapCampaign(r)
              ).data
            );
          })
          .catch(() => {})
      );
    }

    if (hasPermission(user.role, "dashboard.view")) {
      tasks.push(
        apiFetch<{ data: Record<string, unknown> }>("/dashboard?months=12")
          .then((res) => {
            const d = res.data ?? {};
            const orgs = (d.organizations as Record<string, unknown>) ?? {};
            const agents = (d.agents as Record<string, unknown>) ?? {};
            const cm = (d.current_month as Record<string, unknown>) ?? {};
            const chart = Array.isArray(d.monthly_chart)
              ? (d.monthly_chart as Record<string, unknown>[])
              : [];
            const monthlySeries: MonthlyRevenueCostPoint[] = chart.map(
              (pt) => ({
                month: String(pt.month ?? ""),
                label: String(pt.label ?? ""),
                revenue_usd: Number(pt.revenue ?? 0),
                cost_usd: Number(pt.cost ?? 0),
                profit_usd: Number(pt.profit ?? 0),
                calls_count: Number(pt.calls_count ?? 0),
              })
            );
            setDashboardMetrics((prev) => ({
              ...prev,
              activeOrgs: Number(orgs.active ?? 0),
              inactiveOrgs: Number(orgs.inactive ?? 0),
              activeAgents: Number(agents.active ?? 0),
              totalAgents: Number(agents.total ?? 0),
              callsThisMonth: Number(cm.calls_count ?? 0),
              callsPrevMonth:
                monthlySeries.length >= 2
                  ? monthlySeries[monthlySeries.length - 2].calls_count
                  : 0,
              totalRevenue: Number(cm.revenue ?? 0),
              totalCost: Number(cm.cost ?? 0),
              totalProfit: Number(cm.profit ?? 0),
              marginPct: Number(cm.margin_percent ?? 0),
              monthlySeries,
            }));
          })
          .catch(() => {})
      );
    }

    await Promise.all(tasks);
  }, []);

  const refreshLookups = useCallback(async () => {
    if (currentUser) {
      await loadLookupsForUser(currentUser);
    }
  }, [currentUser, loadLookupsForUser]);

  // Restore session on mount
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const token = getAuthToken();
      if (!token) {
        if (!cancelled) setAuthLoading(false);
        return;
      }
      try {
        const res = await apiFetch<{ user: Record<string, unknown> }>("/auth/me");
        const user = mapAdminUser(res.user);
        if (!cancelled) {
          setCurrentUser(user);
          await loadLookupsForUser(user);
        }
      } catch {
        setAuthToken(null);
        if (!cancelled) {
          setCurrentUser(null);
        }
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, [loadLookupsForUser]);

  const startLogin = useCallback(
    async (
      role: AdminRole,
      email?: string,
      password = "Password123!"
    ): Promise<{ requires2fa: boolean }> => {
      const targetEmail = email || DEMO_ADMIN_ACCOUNTS[role].email;
      const res = await apiFetch<{
        requires_2fa?: boolean;
        challenge_token?: string;
        token?: string;
        user?: Record<string, unknown>;
      }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: targetEmail,
          password,
          device_name: "callforce-web-admin",
        }),
      });

      if (res.requires_2fa && res.challenge_token) {
        setChallengeToken(res.challenge_token);
        setPending2faUser({
          ...DEMO_ADMIN_ACCOUNTS[role],
          email: targetEmail,
          two_factor_enabled: true,
        });
        return { requires2fa: true };
      }

      if (res.token && res.user) {
        setAuthToken(res.token);
        const mapped = mapAdminUser(res.user);
        setCurrentUser(mapped);
        setPending2faUser(null);
        setChallengeToken(null);
        await loadLookupsForUser(mapped);
      }
      return { requires2fa: false };
    },
    [loadLookupsForUser]
  );

  const complete2fa = useCallback(
    async (code: string): Promise<boolean> => {
      if (!challengeToken) return false;
      try {
        const res = await apiFetch<{
          token: string;
          user: Record<string, unknown>;
        }>("/auth/2fa/verify", {
          method: "POST",
          body: JSON.stringify({
            challenge_token: challengeToken,
            code: code.trim(),
          }),
        });
        setAuthToken(res.token);
        const mapped = mapAdminUser(res.user);
        setCurrentUser(mapped);
        setPending2faUser(null);
        setChallengeToken(null);
        await loadLookupsForUser(mapped);
        return true;
      } catch {
        return false;
      }
    },
    [challengeToken, loadLookupsForUser]
  );

  const cancel2fa = useCallback(() => {
    setPending2faUser(null);
    setChallengeToken(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // Ignore if token already invalid
    }
    setAuthToken(null);
    setCurrentUser(null);
    setPending2faUser(null);
    setChallengeToken(null);
  }, []);

  const switchRoleQuick = useCallback(
    async (role: AdminRole) => {
      await startLogin(role, DEMO_ADMIN_ACCOUNTS[role].email, "Password123!");
    },
    [startLogin]
  );

  const setup2fa = useCallback(async () => {
    return apiFetch<{
      secret: string;
      provisioning_uri: string;
      recovery_codes: string[];
    }>("/auth/2fa/setup", { method: "POST" });
  }, []);

  const confirm2fa = useCallback(async (code: string) => {
    await apiFetch("/auth/2fa/confirm", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
    setCurrentUser((prev) =>
      prev ? { ...prev, two_factor_enabled: true } : prev
    );
  }, []);

  const disable2fa = useCallback(async (password: string) => {
    await apiFetch("/auth/2fa/disable", {
      method: "POST",
      body: JSON.stringify({ password }),
    });
    setCurrentUser((prev) =>
      prev ? { ...prev, two_factor_enabled: false } : prev
    );
  }, []);

  const toggleOwn2fa = useCallback(async (enabled: boolean) => {
    if (!enabled) {
      await disable2fa("Password123!");
    } else {
      await setup2fa();
    }
  }, [disable2fa, setup2fa]);

  const getDashboardMetrics = useCallback(() => dashboardMetrics, [dashboardMetrics]);

  // Organizations
  const fetchOrganizations = useCallback(
    async (params: OrganizationQueryParams) => {
      const sortMap: Record<string, string> = {
        wallet_balance_credits: "wallet_balance",
        name: "name",
        created_at: "created_at",
      };
      const qs = buildQueryString({
        page: params.page ?? 1,
        per_page: params.perPage ?? 12,
        search: params.search,
        status:
          params.status === "active" || params.status === "inactive"
            ? params.status
            : undefined,
        trashed: params.status === "trashed" ? "only" : undefined,
        date_from: params.dateFrom,
        date_to: params.dateTo,
        feature_sms: params.featureSms ? 1 : undefined,
        feature_call_transfer: params.featureTransfer ? 1 : undefined,
        feature_caller_memory: params.featureMemory ? 1 : undefined,
        sort_by: params.sortBy ? sortMap[params.sortBy] : "created_at",
        sort_dir: params.sortDir ?? "desc",
      });
      const res = await apiFetch<Record<string, unknown>>(`/organizations${qs}`);
      return toPaginatedResponse<
        Record<string, unknown>,
        Organization & { agents_count: number }
      >(res, mapOrganization);
    },
    []
  );

  const exportOrganizationsCsv = useCallback(
    async (params: OrganizationQueryParams) => {
      const qs = buildQueryString({
        search: params.search,
        status:
          params.status === "active" || params.status === "inactive"
            ? params.status
            : undefined,
        trashed: params.status === "trashed" ? "only" : undefined,
        date_from: params.dateFrom,
        date_to: params.dateTo,
        feature_sms: params.featureSms ? 1 : undefined,
        feature_call_transfer: params.featureTransfer ? 1 : undefined,
        feature_caller_memory: params.featureMemory ? 1 : undefined,
      });
      await apiDownload(`/organizations/export${qs}`, "organizations-export.csv");
    },
    []
  );

  const fetchOrganizationDetail = useCallback(
    async (id: string, txPage = 1): Promise<OrganizationDetailData> => {
      const [detailRes, campaignsRes] = await Promise.all([
        apiFetch<{ data: Record<string, unknown> }>(
          `/organizations/${id}?page=${txPage}&transactions_per_page=15`
        ),
        apiFetch<Record<string, unknown>>(
          `/campaigns?organization_id=${id}&per_page=25`
        ).catch(() => ({ data: [] })),
      ]);

      const d = detailRes.data;
      const org = mapOrganization(d.organization as Record<string, unknown>);
      const agents = Array.isArray(d.agents)
        ? (d.agents as Record<string, unknown>[]).map((a) =>
            mapAgent({ ...a, organization: { id: org.id, name: org.name } })
          )
        : [];
      const packagePurchases = Array.isArray(d.package_purchases)
        ? (d.package_purchases as Record<string, unknown>[]).map((p) =>
            mapPurchase({ ...p, organization: { id: org.id, name: org.name } })
          )
        : [];
      const walletTransactions = Array.isArray(d.wallet_transactions)
        ? (d.wallet_transactions as Record<string, unknown>[])
        : [];
      const callTransactions = toPaginatedResponse<
        Record<string, unknown>,
        CallTransaction
      >((d.call_transactions as Record<string, unknown>) ?? {}, (tx) =>
        mapCallTransaction({
          ...tx,
          organization: { id: org.id, name: org.name },
        })
      );
      const campaigns = toPaginatedResponse<Record<string, unknown>, Campaign>(
        campaignsRes,
        (c) => mapCampaign(c)
      ).data;

      return {
        organization: org,
        agents,
        walletTransactions,
        packagePurchases,
        callTransactions,
        campaigns,
      };
    },
    []
  );

  const createOrganization = useCallback(
    async (input: {
      name: string;
      contact_email: string;
      industry: string;
      concurrency_limit: number;
      wallet_balance_credits: number;
      features: Organization["features"];
    }) => {
      const res = await apiFetch<{ data: Record<string, unknown> }>(
        "/organizations",
        {
          method: "POST",
          body: JSON.stringify({
            name: input.name,
            email: input.contact_email,
            concurrency_limit: input.concurrency_limit,
            wallet_balance: input.wallet_balance_credits,
            feature_sms: input.features.sms,
            feature_call_transfer: input.features.call_transfer,
            feature_caller_memory: input.features.caller_memory,
          }),
        }
      );
      const mapped = mapOrganization(res.data);
      setAllOrganizations((prev) => [mapped, ...prev]);
      return mapped;
    },
    []
  );

  const updateOrganization = useCallback(
    async (
      id: string,
      patch: Partial<
        Pick<
          Organization,
          | "name"
          | "contact_email"
          | "industry"
          | "status"
          | "concurrency_limit"
          | "features"
        >
      >
    ) => {
      const body: Record<string, unknown> = {};
      if (patch.name !== undefined) body.name = patch.name;
      if (patch.contact_email !== undefined) body.email = patch.contact_email;
      if (patch.status !== undefined) body.status = patch.status;
      if (patch.concurrency_limit !== undefined)
        body.concurrency_limit = patch.concurrency_limit;
      if (patch.features !== undefined) {
        body.feature_sms = patch.features.sms;
        body.feature_call_transfer = patch.features.call_transfer;
        body.feature_caller_memory = patch.features.caller_memory;
      }

      const res = await apiFetch<{ data: Record<string, unknown> }>(
        `/organizations/${id}`,
        {
          method: "PUT",
          body: JSON.stringify(body),
        }
      );
      const mapped = mapOrganization(res.data);
      setAllOrganizations((prev) =>
        prev.map((o) => (o.id === id ? mapped : o))
      );
      return mapped;
    },
    []
  );

  const toggleOrganizationStatus = useCallback(
    async (id: string, currentStatus?: "active" | "inactive") => {
      const existing = allOrganizations.find((o) => o.id === id);
      const statusToToggle = currentStatus ?? existing?.status ?? "active";
      const action = statusToToggle === "active" ? "deactivate" : "activate";
      const res = await apiFetch<{ data: Record<string, unknown> }>(
        `/organizations/${id}/${action}`,
        { method: "POST" }
      );
      const mapped = mapOrganization(res.data);
      setAllOrganizations((prev) =>
        prev.map((o) => (o.id === id ? mapped : o))
      );
      return mapped;
    },
    [allOrganizations]
  );

  const softDeleteOrganization = useCallback(async (id: string) => {
    await apiFetch(`/organizations/${id}`, { method: "DELETE" });
    setAllOrganizations((prev) => prev.filter((o) => o.id !== id));
  }, []);

  const restoreOrganization = useCallback(async (id: string) => {
    const res = await apiFetch<{ data: Record<string, unknown> }>(
      `/organizations/${id}/restore`,
      { method: "POST" }
    );
    const mapped = mapOrganization(res.data);
    setAllOrganizations((prev) => [mapped, ...prev.filter((o) => o.id !== id)]);
  }, []);

  const bulkOrganizationAction = useCallback(
    async (
      ids: string[],
      action: "activate" | "deactivate" | "soft_delete" | "restore"
    ) => {
      const backendAction = action === "soft_delete" ? "delete" : action;
      const res = await apiFetch<{ affected_count: number }>(
        "/organizations/bulk-action",
        {
          method: "POST",
          body: JSON.stringify({
            ids: ids.map((id) => Number(id)),
            action: backendAction,
          }),
        }
      );
      await refreshLookups();
      return res.affected_count ?? ids.length;
    },
    [refreshLookups]
  );

  // Agents
  const fetchAgents = useCallback(async (params: AgentQueryParams) => {
    const qs = buildQueryString({
      page: params.page ?? 1,
      per_page: params.perPage ?? 15,
      search: params.search,
      organization_id:
        params.organizationId && params.organizationId !== "all"
          ? params.organizationId
          : undefined,
      status:
        params.status && params.status !== "all" ? params.status : undefined,
      direction:
        params.direction && params.direction !== "all"
          ? params.direction
          : undefined,
      call_type:
        params.callType && params.callType !== "all"
          ? params.callType
          : undefined,
    });
    const res = await apiFetch<Record<string, unknown>>(`/agents${qs}`);
    return toPaginatedResponse<Record<string, unknown>, Agent>(res, mapAgent);
  }, []);

  const createAgent = useCallback(
    async (input: Omit<Agent, "id" | "organization_name" | "created_at">) => {
      const res = await apiFetch<{ data: Record<string, unknown> }>("/agents", {
        method: "POST",
        body: JSON.stringify({
          organization_id: Number(input.organization_id),
          name: input.name,
          phone_number: input.phone_number || null,
          direction: input.direction,
          call_type: input.call_type,
          status: input.status,
          voice: input.voice,
          languages: input.languages,
          call_transfer_enabled: input.call_transfer.enabled,
          call_transfer_number: input.call_transfer.enabled
            ? input.call_transfer.target_number
            : null,
          call_transfer_conditions: input.call_transfer.enabled
            ? {
                mode: input.call_transfer.mode,
                trigger_condition: input.call_transfer.trigger_condition,
              }
            : null,
        }),
      });
      const mapped = mapAgent(res.data);
      setAllAgents((prev) => [mapped, ...prev]);
      return mapped;
    },
    []
  );

  const updateAgent = useCallback(
    async (
      id: string,
      patch: Partial<Omit<Agent, "id" | "organization_name" | "created_at">>
    ) => {
      const body: Record<string, unknown> = {};
      if (patch.organization_id !== undefined)
        body.organization_id = Number(patch.organization_id);
      if (patch.name !== undefined) body.name = patch.name;
      if (patch.phone_number !== undefined)
        body.phone_number = patch.phone_number || null;
      if (patch.direction !== undefined) body.direction = patch.direction;
      if (patch.call_type !== undefined) body.call_type = patch.call_type;
      if (patch.status !== undefined) body.status = patch.status;
      if (patch.voice !== undefined) body.voice = patch.voice;
      if (patch.languages !== undefined) body.languages = patch.languages;
      if (patch.call_transfer !== undefined) {
        body.call_transfer_enabled = patch.call_transfer.enabled;
        body.call_transfer_number = patch.call_transfer.enabled
          ? patch.call_transfer.target_number
          : null;
        body.call_transfer_conditions = patch.call_transfer.enabled
          ? {
              mode: patch.call_transfer.mode,
              trigger_condition: patch.call_transfer.trigger_condition,
            }
          : null;
      }

      const res = await apiFetch<{ data: Record<string, unknown> }>(
        `/agents/${id}`,
        {
          method: "PUT",
          body: JSON.stringify(body),
        }
      );
      const mapped = mapAgent(res.data);
      setAllAgents((prev) => prev.map((a) => (a.id === id ? mapped : a)));
      return mapped;
    },
    []
  );

  // Packages & Payments
  const fetchPackages = useCallback(async () => {
    const res = await apiFetch<Record<string, unknown>>(
      "/packages?per_page=100"
    );
    const list = toPaginatedResponse<Record<string, unknown>, CreditPackage>(
      res,
      mapPackage
    ).data;
    setPackages(list);
    return list;
  }, []);

  const createPackage = useCallback(
    async (input: Omit<CreditPackage, "id" | "created_at">) => {
      const res = await apiFetch<{ data: Record<string, unknown> }>(
        "/packages",
        {
          method: "POST",
          body: JSON.stringify({
            name: input.name,
            description: input.description,
            price_cents: Math.round(input.price_usd * 100),
            currency: "usd",
            credits: input.credits,
            status: input.status,
          }),
        }
      );
      const mapped = mapPackage(res.data);
      setPackages((prev) => [...prev, mapped]);
      return mapped;
    },
    []
  );

  const updatePackage = useCallback(
    async (
      id: string,
      patch: Partial<Omit<CreditPackage, "id" | "created_at">>
    ) => {
      const body: Record<string, unknown> = {};
      if (patch.name !== undefined) body.name = patch.name;
      if (patch.description !== undefined) body.description = patch.description;
      if (patch.price_usd !== undefined)
        body.price_cents = Math.round(patch.price_usd * 100);
      if (patch.credits !== undefined) body.credits = patch.credits;
      if (patch.status !== undefined) body.status = patch.status;

      const res = await apiFetch<{ data: Record<string, unknown> }>(
        `/packages/${id}`,
        {
          method: "PUT",
          body: JSON.stringify(body),
        }
      );
      const mapped = mapPackage(res.data);
      setPackages((prev) => prev.map((p) => (p.id === id ? mapped : p)));
      return mapped;
    },
    []
  );

  const deletePackage = useCallback(async (id: string) => {
    await apiFetch(`/packages/${id}`, { method: "DELETE" });
    await fetchPackages();
  }, [fetchPackages]);

  const fetchPurchases = useCallback(
    async (params: {
      page?: number;
      perPage?: number;
      organizationId?: string;
      search?: string;
    }) => {
      const qs = buildQueryString({
        page: params.page ?? 1,
        per_page: params.perPage ?? 10,
        organization_id:
          params.organizationId && params.organizationId !== "all"
            ? params.organizationId
            : undefined,
      });
      const res = await apiFetch<Record<string, unknown>>(
        `/packages/purchases${qs}`
      );
      return toPaginatedResponse<Record<string, unknown>, PackagePurchase>(
        res,
        mapPurchase
      );
    },
    []
  );

  const createStripeCheckout = useCallback(
    async (input: { organizationId: string; packageId: string }) => {
      const res = await apiFetch<{
        data: {
          purchase: Record<string, unknown>;
          checkout_session_id: string;
          checkout_url: string;
        };
      }>("/payments/checkout", {
        method: "POST",
        body: JSON.stringify({
          organization_id: Number(input.organizationId),
          package_id: Number(input.packageId),
        }),
      });
      return {
        purchase: mapPurchase(res.data.purchase),
        checkout_session_id: res.data.checkout_session_id,
        checkout_url: res.data.checkout_url,
      };
    },
    []
  );

  const simulateStripeWebhook = useCallback(
    async (input: {
      organizationId: string;
      packageId: string;
      eventId?: string;
      sessionId?: string;
    }): Promise<WebhookProcessOutcome> => {
      const checkout = await createStripeCheckout({
        organizationId: input.organizationId,
        packageId: input.packageId,
      });
      const eventId =
        input.eventId ||
        `evt_sim_${Date.now().toString(36)}_${Math.random()
          .toString(36)
          .slice(2, 6)}`;
      const sessionId = input.sessionId || checkout.checkout_session_id;

      const webhookRes = await apiFetch<{
        received?: boolean;
        result?: { status?: string; message?: string };
      }>("/webhooks/stripe", {
        method: "POST",
        headers: {
          "Stripe-Signature": "sim_local_test",
        },
        body: JSON.stringify({
          id: eventId,
          type: "checkout.session.completed",
          data: {
            object: {
              id: sessionId,
              payment_intent: `pi_${Date.now().toString(36)}`,
              metadata: {
                purchase_id: checkout.purchase.id,
                organization_id: input.organizationId,
                package_id: input.packageId,
              },
            },
          },
        }),
      });

      await refreshLookups();
      const org = allOrganizations.find((o) => o.id === input.organizationId);
      const resultStatus = webhookRes.result?.status;
      const credited = resultStatus !== "duplicate";
      return {
        credited,
        idempotentReplay: resultStatus === "duplicate",
        creditsAdded: credited ? checkout.purchase.credits_added : 0,
        newWalletBalance: org?.wallet_balance_credits ?? 0,
        message:
          webhookRes.result?.message ||
          "Stripe webhook processed and organization wallet credited.",
      };
    },
    [allOrganizations, createStripeCheckout, refreshLookups]
  );

  const replayStripeWebhook = useCallback(
    async (input: {
      eventId: string;
      sessionId: string;
      organizationId: string;
      packageId: string;
    }): Promise<WebhookProcessOutcome> => {
      const webhookRes = await apiFetch<{
        received?: boolean;
        result?: { status?: string; message?: string };
      }>("/webhooks/stripe", {
        method: "POST",
        headers: {
          "Stripe-Signature": "sim_local_test",
        },
        body: JSON.stringify({
          id: input.eventId,
          type: "checkout.session.completed",
          data: {
            object: {
              id: input.sessionId,
              metadata: {
                organization_id: input.organizationId,
                package_id: input.packageId,
              },
            },
          },
        }),
      });

      const org = allOrganizations.find((o) => o.id === input.organizationId);
      const resultStatus = webhookRes.result?.status;
      const credited = resultStatus === "processed";
      return {
        credited,
        idempotentReplay: resultStatus === "duplicate",
        creditsAdded: 0,
        newWalletBalance: org?.wallet_balance_credits ?? 0,
        message:
          webhookRes.result?.message ||
          "Duplicate Stripe event ignored safely (idempotent).",
      };
    },
    [allOrganizations]
  );

  const updateGatewayKeys = useCallback(
    async (input: {
      publishableKey?: string;
      secretKey?: string;
      webhookSecret?: string;
    }) => {
      const body: Record<string, string> = {};
      if (input.publishableKey?.trim())
        body.publishable_key = input.publishableKey.trim();
      if (input.secretKey?.trim()) body.secret_key = input.secretKey.trim();
      if (input.webhookSecret?.trim())
        body.webhook_secret = input.webhookSecret.trim();

      const res = await apiFetch<{ data: Record<string, unknown> }>(
        "/payment-gateways/stripe",
        {
          method: "PUT",
          body: JSON.stringify(body),
        }
      );
      const mapped = mapGatewayConfig(res.data);
      setGatewayConfig(mapped);
      return mapped;
    },
    []
  );

  // Finance
  const fetchTransactions = useCallback(
    async (params: TransactionQueryParams) => {
      const qs = buildQueryString({
        page: params.page ?? 1,
        per_page: params.perPage ?? 20,
        search: params.search,
        organization_id:
          params.organizationId && params.organizationId !== "all"
            ? params.organizationId
            : undefined,
        agent_id:
          params.agentId && params.agentId !== "all"
            ? params.agentId
            : undefined,
        date_from: params.dateFrom,
        date_to: params.dateTo,
        outcome:
          params.profitFilter && params.profitFilter !== "all"
            ? params.profitFilter
            : undefined,
      });
      const res = await apiFetch<Record<string, unknown>>(
        `/finance/ledger${qs}`
      );
      const paginated = toPaginatedResponse<
        Record<string, unknown>,
        CallTransaction
      >(res, mapCallTransaction);
      return {
        ...paginated,
        summary: (res.summary as LedgerSummary) ?? {
          total_calls: 0,
          total_duration_seconds: 0,
          total_cost: 0,
          total_revenue: 0,
          total_profit: 0,
          margin_percent: 0,
        },
      };
    },
    []
  );

  const exportTransactionsCsv = useCallback(
    async (params: TransactionQueryParams) => {
      const qs = buildQueryString({
        search: params.search,
        organization_id:
          params.organizationId && params.organizationId !== "all"
            ? params.organizationId
            : undefined,
        agent_id:
          params.agentId && params.agentId !== "all"
            ? params.agentId
            : undefined,
        date_from: params.dateFrom,
        date_to: params.dateTo,
        outcome:
          params.profitFilter && params.profitFilter !== "all"
            ? params.profitFilter
            : undefined,
      });
      await apiDownload(`/finance/ledger/export${qs}`, "finance-call-ledger.csv");
    },
    []
  );

  const fetchOrgFinanceSummaries = useCallback(
    async (params: {
      profitFilter?: "all" | "profit" | "loss";
      search?: string;
      sortBy?: "revenue" | "cost" | "profit" | "margin" | "calls";
      sortDir?: "asc" | "desc";
      page?: number;
      perPage?: number;
    }) => {
      const sortMap: Record<string, string> = {
        revenue: "total_revenue",
        cost: "total_cost",
        profit: "total_profit",
        margin: "margin_percent",
        calls: "total_calls",
      };
      const qs = buildQueryString({
        page: params.page ?? 1,
        per_page: params.perPage ?? 50,
        search: params.search,
        profit_filter:
          params.profitFilter === "profit"
            ? "profit_only"
            : params.profitFilter === "loss"
            ? "loss_only"
            : undefined,
        sort_by: params.sortBy ? sortMap[params.sortBy] : "total_profit",
        sort_dir: params.sortDir ?? "desc",
      });
      const res = await apiFetch<Record<string, unknown>>(
        `/finance/organizations${qs}`
      );
      return toPaginatedResponse<Record<string, unknown>, OrgFinanceSummary>(
        res,
        mapOrgFinanceSummary
      );
    },
    []
  );

  const dispatchMonthlyFinanceEmail = useCallback(
    async (input: { month: string; recipientEmail: string }) => {
      return apiFetch<{ message: string }>("/finance/monthly-report/dispatch", {
        method: "POST",
        body: JSON.stringify({
          month: input.month,
          recipients: input.recipientEmail ? [input.recipientEmail] : undefined,
        }),
      });
    },
    []
  );

  // Campaigns
  const fetchCampaigns = useCallback(async (params: CampaignQueryParams) => {
    const qs = buildQueryString({
      page: params.page ?? 1,
      per_page: params.perPage ?? 10,
      search: params.search,
      organization_id:
        params.organizationId && params.organizationId !== "all"
          ? params.organizationId
          : undefined,
      status:
        params.status && params.status !== "all" ? params.status : undefined,
    });
    const res = await apiFetch<Record<string, unknown>>(`/campaigns${qs}`);
    return toPaginatedResponse<
      Record<string, unknown>,
      Campaign & { progress?: CampaignProgressCounts }
    >(res, (r) => mapCampaign(r));
  }, []);

  const fetchCampaignDetail = useCallback(
    async (
      id: string,
      params?: { page?: number; perPage?: number; status?: string; search?: string }
    ) => {
      const qs = buildQueryString({
        page: params?.page ?? 1,
        per_page: params?.perPage ?? 50,
        contact_status:
          params?.status && params.status !== "all" ? params.status : undefined,
        search: params?.search,
      });
      const res = await apiFetch<{
        data: Record<string, unknown>;
        progress: CampaignProgressCounts;
        contacts: Record<string, unknown>;
      }>(`/campaigns/${id}${qs}`);

      const contactsPage = toPaginatedResponse<
        Record<string, unknown>,
        CampaignContact
      >(res.contacts, mapCampaignContact);
      const campaign = mapCampaign(res.data, contactsPage.data);
      campaign.progress = res.progress;

      return {
        campaign,
        progress: res.progress,
        contacts: contactsPage,
      };
    },
    []
  );

  const getBusyAgentCampaign = useCallback(
    (agentId: string) =>
      activeCampaignsList.find(
        (c) =>
          c.agent_id === agentId &&
          (c.status === "running" || c.status === "paused")
      ),
    [activeCampaignsList]
  );

  const preflightContacts = useCallback(
    (organizationId: string, rows: RawContactRow[]) =>
      preflightCampaignContacts(activeCampaignsList, organizationId, rows),
    [activeCampaignsList]
  );

  const createCampaign = useCallback(
    async (input: {
      name: string;
      organizationId: string;
      agentId: string;
      outboundNumber: string;
      contacts: {
        phone: string;
        name: string;
        context: string;
        custom_fields: Record<string, string>;
      }[];
      customColumns: string[];
    }) => {
      const res = await apiFetch<{
        data: Record<string, unknown>;
        progress?: CampaignProgressCounts;
      }>("/campaigns", {
        method: "POST",
        body: JSON.stringify({
          organization_id: Number(input.organizationId),
          agent_id: Number(input.agentId),
          name: input.name,
          outbound_number: input.outboundNumber,
          start_immediately: true,
          contacts: input.contacts.map((c) => ({
            phone_number: c.phone,
            name: c.name,
            context: c.context,
            custom_fields: c.custom_fields,
          })),
        }),
      });
      const mapped = mapCampaign({ ...res.data, progress: res.progress });
      setActiveCampaignsList((prev) => [mapped, ...prev]);
      return mapped;
    },
    []
  );

  const controlCampaign = useCallback(
    async (id: string, action: "pause" | "resume" | "stop") => {
      const res = await apiFetch<{
        data: Record<string, unknown>;
        progress?: CampaignProgressCounts;
      }>(`/campaigns/${id}/${action}`, {
        method: "POST",
      });
      const mapped = mapCampaign({ ...res.data, progress: res.progress });
      setActiveCampaignsList((prev) =>
        prev
          .map((c) => (c.id === id ? mapped : c))
          .filter((c) => c.status === "running" || c.status === "paused")
      );
      return mapped;
    },
    []
  );

  const exportCampaignReport = useCallback(
    async (id: string, format: "csv" | "xlsx") => {
      await apiDownload(
        `/campaigns/${id}/report?format=${format}`,
        `campaign-${id}-report.${format}`
      );
    },
    []
  );

  // Audit Logs
  const fetchAuditLogs = useCallback(
    async (params: {
      page?: number;
      perPage?: number;
      role?: "all" | AdminRole;
      search?: string;
    }) => {
      const qs = buildQueryString({
        page: params.page ?? 1,
        per_page: params.perPage ?? 25,
        action: params.search || undefined,
      });
      const res = await apiFetch<Record<string, unknown>>(`/audit-logs${qs}`);
      const mapped = toPaginatedResponse<
        Record<string, unknown>,
        AuditLogEntry
      >(res, mapAuditLog);
      if (params.role && params.role !== "all") {
        mapped.data = mapped.data.filter((l) => l.actor_role === params.role);
      }
      return mapped;
    },
    []
  );

  const value = useMemo<PlatformContextValue>(
    () => ({
      currentUser,
      authLoading,
      pending2faUser,
      darkMode,
      toggleDarkMode,
      startLogin,
      complete2fa,
      cancel2fa,
      logout,
      switchRoleQuick,
      setup2fa,
      confirm2fa,
      disable2fa,
      toggleOwn2fa,
      allOrganizations,
      allAgents,
      packages,
      gatewayConfig,
      refreshLookups,
      getDashboardMetrics,
      fetchDashboardMetrics,
      fetchOrganizations,
      exportOrganizationsCsv,
      fetchOrganizationDetail,
      createOrganization,
      updateOrganization,
      toggleOrganizationStatus,
      softDeleteOrganization,
      restoreOrganization,
      bulkOrganizationAction,
      fetchAgents,
      createAgent,
      updateAgent,
      fetchPackages,
      createPackage,
      updatePackage,
      deletePackage,
      fetchPurchases,
      createStripeCheckout,
      simulateStripeWebhook,
      replayStripeWebhook,
      updateGatewayKeys,
      fetchTransactions,
      exportTransactionsCsv,
      fetchOrgFinanceSummaries,
      dispatchMonthlyFinanceEmail,
      fetchCampaigns,
      fetchCampaignDetail,
      getBusyAgentCampaign,
      preflightContacts,
      createCampaign,
      controlCampaign,
      exportCampaignReport,
      fetchAuditLogs,
    }),
    [
      currentUser,
      authLoading,
      pending2faUser,
      darkMode,
      toggleDarkMode,
      startLogin,
      complete2fa,
      cancel2fa,
      logout,
      switchRoleQuick,
      setup2fa,
      confirm2fa,
      disable2fa,
      toggleOwn2fa,
      allOrganizations,
      allAgents,
      packages,
      gatewayConfig,
      refreshLookups,
      getDashboardMetrics,
      fetchDashboardMetrics,
      fetchOrganizations,
      exportOrganizationsCsv,
      fetchOrganizationDetail,
      createOrganization,
      updateOrganization,
      toggleOrganizationStatus,
      softDeleteOrganization,
      restoreOrganization,
      bulkOrganizationAction,
      fetchAgents,
      createAgent,
      updateAgent,
      fetchPackages,
      createPackage,
      updatePackage,
      deletePackage,
      fetchPurchases,
      createStripeCheckout,
      simulateStripeWebhook,
      replayStripeWebhook,
      updateGatewayKeys,
      fetchTransactions,
      exportTransactionsCsv,
      fetchOrgFinanceSummaries,
      dispatchMonthlyFinanceEmail,
      fetchCampaigns,
      fetchCampaignDetail,
      getBusyAgentCampaign,
      preflightContacts,
      createCampaign,
      controlCampaign,
      exportCampaignReport,
      fetchAuditLogs,
    ]
  );

  return (
    <PlatformContext.Provider value={value}>
      {children}
    </PlatformContext.Provider>
  );
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error("usePlatform must be used within a PlatformProvider");
  }
  return ctx;
}
