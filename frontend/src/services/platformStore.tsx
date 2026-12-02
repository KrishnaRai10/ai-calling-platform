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
  computeMonthlyRevenueCost,
  computeOrgFinanceSummaries,
  getActiveCampaignForAgent,
  preflightCampaignContacts,
  processStripeWebhookIdempotent,
  tickCampaignDialer,
  transitionCampaignStatus,
  type WebhookProcessOutcome,
} from "@/lib/domainEngine";
import {
  assertPermission,
  DEMO_ADMIN_ACCOUNTS,
  hasPermission,
} from "@/lib/rbac";
import { generateSeededDatabase, type SeededDatabase } from "@/lib/seeder";
import {
  calculateMarginPct,
  maskGatewayKey,
  type ContactListValidationResult,
  type RawContactRow,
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

interface PlatformContextValue {
  // Auth & Theme
  currentUser: AdminUser | null;
  pending2faUser: AdminUser | null;
  darkMode: boolean;
  toggleDarkMode: () => void;
  startLogin: (role: AdminRole, email?: string) => { requires2fa: boolean };
  complete2fa: (code: string) => boolean;
  cancel2fa: () => void;
  logout: () => void;
  switchRoleQuick: (role: AdminRole) => void;
  toggleOwn2fa: (enabled: boolean) => void;

  // Raw Counts / Lookups
  allOrganizations: Organization[];
  allAgents: Agent[];
  packages: CreditPackage[];
  gatewayConfig: GatewayConfig;

  // Dashboard
  getDashboardMetrics: () => {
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
  };

  // Organizations
  queryOrganizations: (
    params: OrganizationQueryParams
  ) => PaginatedResponse<Organization & { agents_count: number }>;
  getFilteredOrganizationsForExport: (
    params: OrganizationQueryParams
  ) => (Organization & { agents_count: number })[];
  getOrganizationById: (id: string) => Organization | undefined;
  createOrganization: (input: {
    name: string;
    contact_email: string;
    industry: string;
    concurrency_limit: number;
    wallet_balance_credits: number;
    features: Organization["features"];
  }) => Organization;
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
  ) => Organization;
  toggleOrganizationStatus: (id: string) => Organization;
  softDeleteOrganization: (id: string) => void;
  restoreOrganization: (id: string) => void;
  bulkOrganizationAction: (
    ids: string[],
    action: "activate" | "deactivate" | "soft_delete"
  ) => number;

  // Agents
  queryAgents: (params: AgentQueryParams) => PaginatedResponse<Agent>;
  createAgent: (input: Omit<Agent, "id" | "organization_name" | "created_at">) => Agent;
  updateAgent: (
    id: string,
    patch: Partial<Omit<Agent, "id" | "organization_name" | "created_at">>
  ) => Agent;

  // Packages & Payments
  createPackage: (
    input: Omit<CreditPackage, "id" | "created_at">
  ) => CreditPackage;
  updatePackage: (
    id: string,
    patch: Partial<Omit<CreditPackage, "id" | "created_at">>
  ) => CreditPackage;
  deletePackage: (id: string) => void;
  queryPurchases: (params: {
    page?: number;
    perPage?: number;
    organizationId?: string;
    search?: string;
  }) => PaginatedResponse<PackagePurchase>;
  simulateStripeCheckout: (input: {
    organizationId: string;
    packageId: string;
    eventId?: string;
    sessionId?: string;
  }) => WebhookProcessOutcome;
  replayStripeWebhook: (input: {
    eventId: string;
    sessionId: string;
    organizationId: string;
    packageId: string;
  }) => WebhookProcessOutcome;
  updateGatewayKeys: (input: {
    publishableKey?: string;
    secretKey?: string;
    webhookSecret?: string;
  }) => GatewayConfig;

  // Finance
  queryTransactions: (
    params: TransactionQueryParams
  ) => PaginatedResponse<CallTransaction>;
  getFilteredTransactionsForExport: (
    params: TransactionQueryParams
  ) => CallTransaction[];
  queryOrgFinanceSummaries: (params: {
    profitFilter?: "all" | "profit" | "loss";
    search?: string;
    sortBy?: "revenue" | "cost" | "profit" | "margin" | "calls";
    sortDir?: "asc" | "desc";
  }) => OrgFinanceSummary[];
  dispatchMonthlyFinanceEmail: (input: {
    month: string;
    recipientEmail: string;
  }) => { jobId: string; queuedAt: string };

  // Campaigns
  queryCampaigns: (params: CampaignQueryParams) => PaginatedResponse<Campaign>;
  getCampaignById: (id: string) => Campaign | undefined;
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
  }) => Campaign;
  controlCampaign: (id: string, action: "pause" | "resume" | "stop") => Campaign;

  // Audit Logs
  queryAuditLogs: (params: {
    page?: number;
    perPage?: number;
    role?: "all" | AdminRole;
    search?: string;
  }) => PaginatedResponse<AuditLogEntry>;
}

const PlatformContext = createContext<PlatformContextValue | null>(null);

function paginate<T>(items: T[], page = 1, perPage = 15): PaginatedResponse<T> {
  const total = items.length;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(Math.max(1, page), lastPage);
  const start = (safePage - 1) * perPage;
  return {
    data: items.slice(start, start + perPage),
    meta: {
      current_page: safePage,
      per_page: perPage,
      total,
      last_page: lastPage,
    },
  };
}

export function PlatformProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<SeededDatabase>(() => generateSeededDatabase());
  const [currentUser, setCurrentUser] = useState<AdminUser | null>(() => {
    if (typeof window !== "undefined") {
      const savedRole = window.localStorage.getItem("cf_admin_role") as AdminRole | null;
      if (savedRole && DEMO_ADMIN_ACCOUNTS[savedRole]) {
        return DEMO_ADMIN_ACCOUNTS[savedRole];
      }
    }
    return DEMO_ADMIN_ACCOUNTS.super_admin;
  });
  const [pending2faUser, setPending2faUser] = useState<AdminUser | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.localStorage.getItem("cf_theme") === "dark";
    }
    return false;
  });

  // Sync dark mode class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      window.localStorage.setItem("cf_theme", next ? "dark" : "light");
      return next;
    });
  }, []);

  // Live background dialer simulation for running campaigns
  useEffect(() => {
    const interval = setInterval(() => {
      setDb((prev) => {
        const hasRunning = prev.campaigns.some((c) => c.status === "running");
        if (!hasRunning) return prev;
        let anyUpdated = false;
        const nextCampaigns = prev.campaigns.map((camp) => {
          if (camp.status !== "running") return camp;
          const updated = tickCampaignDialer(camp);
          if (updated !== camp) anyUpdated = true;
          return updated;
        });
        return anyUpdated ? { ...prev, campaigns: nextCampaigns } : prev;
      });
    }, 1400);
    return () => clearInterval(interval);
  }, []);

  const appendAudit = useCallback(
    (
      actor: AdminUser,
      action: string,
      resource_type: string,
      resource_id: string,
      summary: string
    ) => {
      const entry: AuditLogEntry = {
        id: `aud_${Date.now().toString(36)}_${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        actor_name: actor.name,
        actor_email: actor.email,
        actor_role: actor.role,
        action,
        resource_type,
        resource_id,
        summary,
        ip_address: "198.51.100.24",
        created_at: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        auditLogs: [entry, ...prev.auditLogs],
      }));
    },
    []
  );

  // Auth methods
  const startLogin = useCallback(
    (role: AdminRole, email?: string) => {
      const base = DEMO_ADMIN_ACCOUNTS[role];
      const candidate: AdminUser = {
        ...base,
        email: email?.trim() || base.email,
        last_login_at: new Date().toISOString(),
      };
      if (candidate.two_factor_enabled) {
        setPending2faUser(candidate);
        return { requires2fa: true };
      }
      setCurrentUser(candidate);
      window.localStorage.setItem("cf_admin_role", role);
      appendAudit(
        candidate,
        "auth.login",
        "AdminUser",
        candidate.id,
        `Signed in as ${candidate.role}`
      );
      return { requires2fa: false };
    },
    [appendAudit]
  );

  const complete2fa = useCallback(
    (code: string) => {
      if (!pending2faUser) return false;
      if (!/^\d{6}$/.test(code.trim())) return false;
      setCurrentUser(pending2faUser);
      window.localStorage.setItem("cf_admin_role", pending2faUser.role);
      appendAudit(
        pending2faUser,
        "auth.login_2fa_verified",
        "AdminUser",
        pending2faUser.id,
        `Completed 2FA TOTP verification and signed in as ${pending2faUser.role}`
      );
      setPending2faUser(null);
      return true;
    },
    [pending2faUser, appendAudit]
  );

  const cancel2fa = useCallback(() => setPending2faUser(null), []);

  const logout = useCallback(() => {
    setCurrentUser(null);
    setPending2faUser(null);
    window.localStorage.removeItem("cf_admin_role");
  }, []);

  const switchRoleQuick = useCallback(
    (role: AdminRole) => {
      const next = {
        ...DEMO_ADMIN_ACCOUNTS[role],
        last_login_at: new Date().toISOString(),
      };
      setCurrentUser(next);
      window.localStorage.setItem("cf_admin_role", role);
      appendAudit(
        next,
        "auth.role_switched",
        "AdminUser",
        next.id,
        `Switched active console role to ${role}`
      );
    },
    [appendAudit]
  );

  const toggleOwn2fa = useCallback(
    (enabled: boolean) => {
      if (!currentUser) return;
      const updated = { ...currentUser, two_factor_enabled: enabled };
      setCurrentUser(updated);
      appendAudit(
        updated,
        enabled ? "auth.2fa_enabled" : "auth.2fa_disabled",
        "AdminUser",
        updated.id,
        `${enabled ? "Enabled" : "Disabled"} TOTP 2FA on admin account`
      );
    },
    [currentUser, appendAudit]
  );

  // Memoized agent counts per org & monthly chart series
  const agentCountsByOrg = useMemo(() => {
    const map = new Map<string, number>();
    for (const a of db.agents) {
      map.set(a.organization_id, (map.get(a.organization_id) ?? 0) + 1);
    }
    return map;
  }, [db.agents]);

  const monthlySeries = useMemo(
    () => computeMonthlyRevenueCost(db.transactions),
    [db.transactions]
  );

  const getDashboardMetrics = useCallback(() => {
    assertPermission(currentUser?.role, "dashboard.view");

    let activeOrgs = 0;
    let inactiveOrgs = 0;
    let trashedOrgs = 0;
    for (const o of db.organizations) {
      if (o.deleted_at !== null) trashedOrgs++;
      else if (o.status === "active") activeOrgs++;
      else inactiveOrgs++;
    }

    const activeAgents = db.agents.filter((a) => a.status === "active").length;
    const totalAgents = db.agents.length;

    // Current month (2026-12) & previous full month (2026-11)
    const currentMonthPoint = monthlySeries[monthlySeries.length - 1];
    const prevMonthPoint = monthlySeries[monthlySeries.length - 2];

    let totalRevenue = 0;
    let totalCost = 0;
    for (const pt of monthlySeries) {
      totalRevenue += pt.revenue_usd;
      totalCost += pt.cost_usd;
    }
    totalRevenue = Number(totalRevenue.toFixed(2));
    totalCost = Number(totalCost.toFixed(2));
    const totalProfit = Number((totalRevenue - totalCost).toFixed(2));
    const marginPct = calculateMarginPct(totalRevenue, totalProfit);

    const activeCampaignsCount = db.campaigns.filter(
      (c) => c.status === "running" || c.status === "paused"
    ).length;

    const liveCallsInFlight = db.campaigns.reduce(
      (sum, camp) =>
        sum +
        camp.contacts.filter(
          (cnt) => cnt.status === "dialing" || cnt.status === "in_progress"
        ).length,
      0
    );

    const canFinancials = hasPermission(
      currentUser?.role,
      "dashboard.view_financials"
    );

    const topOrganizations = canFinancials
      ? computeOrgFinanceSummaries(db.organizations, db.transactions, {
          sortBy: "revenue",
          sortDir: "desc",
        }).slice(0, 5)
      : [];

    return {
      activeOrgs,
      inactiveOrgs,
      trashedOrgs,
      activeAgents,
      totalAgents,
      callsThisMonth: currentMonthPoint?.calls_count ?? 0,
      callsPrevMonth: prevMonthPoint?.calls_count ?? 0,
      totalRevenue: canFinancials ? totalRevenue : 0,
      totalCost: canFinancials ? totalCost : 0,
      totalProfit: canFinancials ? totalProfit : 0,
      marginPct: canFinancials ? marginPct : 0,
      monthlySeries: canFinancials ? monthlySeries : [],
      activeCampaignsCount,
      liveCallsInFlight,
      recentPurchases: db.purchases.slice(0, 5),
      topOrganizations,
    };
  }, [currentUser?.role, db.organizations, db.agents, db.campaigns, db.purchases, db.transactions, monthlySeries]);

  // Organizations filter & query
  const filterOrganizations = useCallback(
    (params: OrganizationQueryParams) => {
      assertPermission(currentUser?.role, "organizations.view");
      const {
        search = "",
        status = "all",
        dateFrom = "",
        dateTo = "",
        featureSms = false,
        featureTransfer = false,
        featureMemory = false,
        sortBy = "created_at",
        sortDir = "desc",
      } = params;

      const q = search.trim().toLowerCase();
      const filtered = db.organizations
        .filter((org) => {
          if (status === "trashed") {
            if (org.deleted_at === null) return false;
          } else {
            if (org.deleted_at !== null) return false;
            if (status !== "all" && org.status !== status) return false;
          }
          if (q) {
            const hay = `${org.name} ${org.slug} ${org.contact_email} ${org.industry}`.toLowerCase();
            if (!hay.includes(q)) return false;
          }
          if (dateFrom && org.created_at.slice(0, 10) < dateFrom) return false;
          if (dateTo && org.created_at.slice(0, 10) > dateTo) return false;
          if (featureSms && !org.features.sms) return false;
          if (featureTransfer && !org.features.call_transfer) return false;
          if (featureMemory && !org.features.caller_memory) return false;
          return true;
        })
        .map((org) => ({
          ...org,
          agents_count: agentCountsByOrg.get(org.id) ?? 0,
        }));

      const mult = sortDir === "asc" ? 1 : -1;
      filtered.sort((a, b) => {
        if (sortBy === "name") return a.name.localeCompare(b.name) * mult;
        if (sortBy === "wallet_balance_credits")
          return (a.wallet_balance_credits - b.wallet_balance_credits) * mult;
        return a.created_at.localeCompare(b.created_at) * mult;
      });

      return filtered;
    },
    [currentUser?.role, db.organizations, agentCountsByOrg]
  );

  const queryOrganizations = useCallback(
    (params: OrganizationQueryParams) => {
      const list = filterOrganizations(params);
      return paginate(list, params.page ?? 1, params.perPage ?? 12);
    },
    [filterOrganizations]
  );

  const getFilteredOrganizationsForExport = useCallback(
    (params: OrganizationQueryParams) => {
      assertPermission(currentUser?.role, "organizations.export");
      return filterOrganizations(params);
    },
    [currentUser?.role, filterOrganizations]
  );

  const getOrganizationById = useCallback(
    (id: string) => {
      assertPermission(currentUser?.role, "organizations.view");
      return db.organizations.find((o) => o.id === id);
    },
    [currentUser?.role, db.organizations]
  );

  const createOrganization = useCallback(
    (input: {
      name: string;
      contact_email: string;
      industry: string;
      concurrency_limit: number;
      wallet_balance_credits: number;
      features: Organization["features"];
    }) => {
      assertPermission(currentUser?.role, "organizations.create");
      const now = new Date().toISOString();
      const slug = input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const created: Organization = {
        id: `org_${String(db.organizations.length + 1).padStart(3, "0")}`,
        name: input.name.trim(),
        slug,
        contact_email: input.contact_email.trim(),
        industry: input.industry,
        status: "active",
        deleted_at: null,
        wallet_balance_credits: input.wallet_balance_credits,
        concurrency_limit: input.concurrency_limit,
        features: input.features,
        created_at: now,
        updated_at: now,
      };
      setDb((prev) => ({
        ...prev,
        organizations: [created, ...prev.organizations],
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          "organization.created",
          "Organization",
          created.id,
          `Created organization '${created.name}'`
        );
      }
      return created;
    },
    [currentUser, db.organizations.length, appendAudit]
  );

  const updateOrganization = useCallback(
    (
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
      assertPermission(currentUser?.role, "organizations.edit");
      const target = db.organizations.find((o) => o.id === id);
      if (!target) throw new Error("Organization not found");
      const updated: Organization = {
        ...target,
        ...patch,
        slug: patch.name
          ? patch.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
          : target.slug,
        updated_at: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        organizations: prev.organizations.map((o) =>
          o.id === id ? updated : o
        ),
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          "organization.updated",
          "Organization",
          id,
          `Updated settings for '${updated.name}'`
        );
      }
      return updated;
    },
    [currentUser, db.organizations, appendAudit]
  );

  const toggleOrganizationStatus = useCallback(
    (id: string) => {
      assertPermission(currentUser?.role, "organizations.edit");
      const target = db.organizations.find((o) => o.id === id);
      if (!target) throw new Error("Organization not found");
      const nextStatus: "active" | "inactive" =
        target.status === "active" ? "inactive" : "active";
      return updateOrganization(id, { status: nextStatus });
    },
    [currentUser?.role, db.organizations, updateOrganization]
  );

  const softDeleteOrganization = useCallback(
    (id: string) => {
      assertPermission(currentUser?.role, "organizations.delete");
      const now = new Date().toISOString();
      const target = db.organizations.find((o) => o.id === id);
      setDb((prev) => ({
        ...prev,
        organizations: prev.organizations.map((o) =>
          o.id === id ? { ...o, deleted_at: now, status: "inactive" } : o
        ),
      }));
      if (currentUser && target) {
        appendAudit(
          currentUser,
          "organization.soft_deleted",
          "Organization",
          id,
          `Soft-deleted organization '${target.name}'`
        );
      }
    },
    [currentUser, db.organizations, appendAudit]
  );

  const restoreOrganization = useCallback(
    (id: string) => {
      assertPermission(currentUser?.role, "organizations.delete");
      const target = db.organizations.find((o) => o.id === id);
      setDb((prev) => ({
        ...prev,
        organizations: prev.organizations.map((o) =>
          o.id === id ? { ...o, deleted_at: null, status: "active" } : o
        ),
      }));
      if (currentUser && target) {
        appendAudit(
          currentUser,
          "organization.restored",
          "Organization",
          id,
          `Restored soft-deleted organization '${target.name}'`
        );
      }
    },
    [currentUser, db.organizations, appendAudit]
  );

  const bulkOrganizationAction = useCallback(
    (ids: string[], action: "activate" | "deactivate" | "soft_delete") => {
      assertPermission(currentUser?.role, "organizations.bulk");
      const idSet = new Set(ids);
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        organizations: prev.organizations.map((o) => {
          if (!idSet.has(o.id)) return o;
          if (action === "activate")
            return { ...o, status: "active", updated_at: now };
          if (action === "deactivate")
            return { ...o, status: "inactive", updated_at: now };
          return { ...o, deleted_at: now, status: "inactive", updated_at: now };
        }),
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          `organization.bulk_${action}`,
          "Organization",
          `${ids.length}_records`,
          `Bulk ${action} executed on ${ids.length} organizations`
        );
      }
      return ids.length;
    },
    [currentUser, appendAudit]
  );

  // Agents
  const queryAgents = useCallback(
    (params: AgentQueryParams) => {
      assertPermission(currentUser?.role, "agents.view");
      const {
        page = 1,
        perPage = 15,
        search = "",
        organizationId = "all",
        status = "all",
        direction = "all",
        callType = "all",
      } = params;
      const q = search.trim().toLowerCase();
      const filtered = db.agents.filter((a) => {
        if (organizationId !== "all" && a.organization_id !== organizationId)
          return false;
        if (status !== "all" && a.status !== status) return false;
        if (direction !== "all" && a.direction !== direction) return false;
        if (callType !== "all" && a.call_type !== callType) return false;
        if (q) {
          const hay = `${a.name} ${a.organization_name} ${a.phone_number} ${a.voice}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return paginate(filtered, page, perPage);
    },
    [currentUser?.role, db.agents]
  );

  const createAgent = useCallback(
    (input: Omit<Agent, "id" | "organization_name" | "created_at">) => {
      assertPermission(currentUser?.role, "agents.create");
      const org = db.organizations.find((o) => o.id === input.organization_id);
      if (!org) throw new Error("Selected organization does not exist");
      const created: Agent = {
        ...input,
        id: `agt_${String(db.agents.length + 1).padStart(3, "0")}`,
        organization_name: org.name,
        created_at: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        agents: [created, ...prev.agents],
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          "agent.created",
          "Agent",
          created.id,
          `Created ${created.call_type.toUpperCase()} agent '${created.name}' for ${org.name}`
        );
      }
      return created;
    },
    [currentUser, db.organizations, db.agents.length, appendAudit]
  );

  const updateAgent = useCallback(
    (
      id: string,
      patch: Partial<Omit<Agent, "id" | "organization_name" | "created_at">>
    ) => {
      assertPermission(currentUser?.role, "agents.edit");
      const existing = db.agents.find((a) => a.id === id);
      if (!existing) throw new Error("Agent not found");
      const nextOrg = patch.organization_id
        ? db.organizations.find((o) => o.id === patch.organization_id)
        : undefined;
      const updated: Agent = {
        ...existing,
        ...patch,
        organization_name: nextOrg ? nextOrg.name : existing.organization_name,
      };
      setDb((prev) => ({
        ...prev,
        agents: prev.agents.map((a) => (a.id === id ? updated : a)),
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          "agent.updated",
          "Agent",
          id,
          `Updated agent '${updated.name}'`
        );
      }
      return updated;
    },
    [currentUser, db.agents, db.organizations, appendAudit]
  );

  // Packages & Payments
  const createPackage = useCallback(
    (input: Omit<CreditPackage, "id" | "created_at">) => {
      assertPermission(currentUser?.role, "packages.manage");
      const created: CreditPackage = {
        ...input,
        id: `pkg_${String(db.packages.length + 1).padStart(3, "0")}`,
        created_at: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        packages: [created, ...prev.packages],
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          "package.created",
          "CreditPackage",
          created.id,
          `Created package '${created.name}' ($${created.price_usd} / ${created.credits} credits)`
        );
      }
      return created;
    },
    [currentUser, db.packages.length, appendAudit]
  );

  const updatePackage = useCallback(
    (
      id: string,
      patch: Partial<Omit<CreditPackage, "id" | "created_at">>
    ) => {
      assertPermission(currentUser?.role, "packages.manage");
      const existing = db.packages.find((p) => p.id === id);
      if (!existing) throw new Error("Package not found");
      const updated: CreditPackage = { ...existing, ...patch };
      setDb((prev) => ({
        ...prev,
        packages: prev.packages.map((p) => (p.id === id ? updated : p)),
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          "package.updated",
          "CreditPackage",
          id,
          `Updated package '${updated.name}'`
        );
      }
      return updated;
    },
    [currentUser, db.packages, appendAudit]
  );

  const deletePackage = useCallback(
    (id: string) => {
      assertPermission(currentUser?.role, "packages.manage");
      const existing = db.packages.find((p) => p.id === id);
      setDb((prev) => ({
        ...prev,
        packages: prev.packages.filter((p) => p.id !== id),
      }));
      if (currentUser && existing) {
        appendAudit(
          currentUser,
          "package.deleted",
          "CreditPackage",
          id,
          `Deleted package '${existing.name}'`
        );
      }
    },
    [currentUser, db.packages, appendAudit]
  );

  const queryPurchases = useCallback(
    (params: {
      page?: number;
      perPage?: number;
      organizationId?: string;
      search?: string;
    }) => {
      assertPermission(currentUser?.role, "payments.view");
      const { page = 1, perPage = 12, organizationId = "all", search = "" } =
        params;
      const q = search.trim().toLowerCase();
      const filtered = db.purchases.filter((pur) => {
        if (organizationId !== "all" && pur.organization_id !== organizationId)
          return false;
        if (q) {
          const hay = `${pur.organization_name} ${pur.package_name} ${pur.stripe_event_id} ${pur.stripe_session_id}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return paginate(filtered, page, perPage);
    },
    [currentUser?.role, db.purchases]
  );

  const executeWebhook = useCallback(
    (input: {
      eventId: string;
      sessionId: string;
      organizationId: string;
      packageId: string;
    }): WebhookProcessOutcome => {
      assertPermission(currentUser?.role, "payments.checkout");
      let outcomeRef: WebhookProcessOutcome | null = null;
      setDb((prev) => {
        const res = processStripeWebhookIdempotent(prev, input);
        outcomeRef = res.outcome;
        return {
          ...prev,
          organizations: res.organizations,
          purchases: res.purchases,
          processedWebhookEvents: res.processedWebhookEvents,
        };
      });
      if (!outcomeRef) {
        // Compute synchronously against current snapshot if needed
        const res = processStripeWebhookIdempotent(db, input);
        outcomeRef = res.outcome;
      }
      if (currentUser) {
        appendAudit(
          currentUser,
          outcomeRef.idempotentReplay
            ? "payment.webhook_duplicate_ignored"
            : "payment.webhook_credited",
          "PackagePurchase",
          input.eventId,
          outcomeRef.message
        );
      }
      return outcomeRef;
    },
    [currentUser, db, appendAudit]
  );

  const simulateStripeCheckout = useCallback(
    (input: {
      organizationId: string;
      packageId: string;
      eventId?: string;
      sessionId?: string;
    }) => {
      const randSuffix = Math.random().toString(36).slice(2, 8);
      return executeWebhook({
        organizationId: input.organizationId,
        packageId: input.packageId,
        eventId: input.eventId || `evt_test_${Date.now().toString(36)}_${randSuffix}`,
        sessionId: input.sessionId || `cs_test_${Date.now().toString(36)}_${randSuffix}`,
      });
    },
    [executeWebhook]
  );

  const replayStripeWebhook = useCallback(
    (input: {
      eventId: string;
      sessionId: string;
      organizationId: string;
      packageId: string;
    }) => executeWebhook(input),
    [executeWebhook]
  );

  const updateGatewayKeys = useCallback(
    (input: {
      publishableKey?: string;
      secretKey?: string;
      webhookSecret?: string;
    }) => {
      assertPermission(currentUser?.role, "payments.keys_manage");
      const nextConfig: GatewayConfig = {
        ...db.gatewayConfig,
        publishable_key_masked: input.publishableKey?.trim()
          ? maskGatewayKey(input.publishableKey)
          : db.gatewayConfig.publishable_key_masked,
        secret_key_masked: input.secretKey?.trim()
          ? maskGatewayKey(input.secretKey)
          : db.gatewayConfig.secret_key_masked,
        webhook_secret_masked: input.webhookSecret?.trim()
          ? maskGatewayKey(input.webhookSecret)
          : db.gatewayConfig.webhook_secret_masked,
        updated_at: new Date().toISOString(),
        updated_by: currentUser?.email ?? "super_admin",
      };
      setDb((prev) => ({
        ...prev,
        gatewayConfig: nextConfig,
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          "gateway.keys_rotated",
          "GatewayConfig",
          "stripe_test",
          "Updated encrypted Stripe test gateway credentials (stored encrypted, masked in UI)"
        );
      }
      return nextConfig;
    },
    [currentUser, db.gatewayConfig, appendAudit]
  );

  // Finance
  const filterTransactions = useCallback(
    (params: TransactionQueryParams) => {
      assertPermission(currentUser?.role, "finance.view");
      const {
        search = "",
        organizationId = "all",
        agentId = "all",
        dateFrom = "",
        dateTo = "",
        profitFilter = "all",
      } = params;
      const q = search.trim().toLowerCase();

      return db.transactions.filter((tx) => {
        if (organizationId !== "all" && tx.organization_id !== organizationId)
          return false;
        if (agentId !== "all" && tx.agent_id !== agentId) return false;
        if (dateFrom && tx.created_at.slice(0, 10) < dateFrom) return false;
        if (dateTo && tx.created_at.slice(0, 10) > dateTo) return false;
        if (profitFilter === "profit" && tx.profit_usd <= 0) return false;
        if (profitFilter === "loss" && tx.profit_usd >= 0) return false;
        if (q) {
          const hay = `${tx.id} ${tx.organization_name} ${tx.agent_name}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    },
    [currentUser?.role, db.transactions]
  );

  const queryTransactions = useCallback(
    (params: TransactionQueryParams) => {
      const list = filterTransactions(params);
      return paginate(list, params.page ?? 1, params.perPage ?? 20);
    },
    [filterTransactions]
  );

  const getFilteredTransactionsForExport = useCallback(
    (params: TransactionQueryParams) => {
      assertPermission(currentUser?.role, "finance.export");
      return filterTransactions(params);
    },
    [currentUser?.role, filterTransactions]
  );

  const queryOrgFinanceSummaries = useCallback(
    (params: {
      profitFilter?: "all" | "profit" | "loss";
      search?: string;
      sortBy?: "revenue" | "cost" | "profit" | "margin" | "calls";
      sortDir?: "asc" | "desc";
    }) => {
      assertPermission(currentUser?.role, "finance.view");
      return computeOrgFinanceSummaries(
        db.organizations,
        db.transactions,
        params
      );
    },
    [currentUser?.role, db.organizations, db.transactions]
  );

  const dispatchMonthlyFinanceEmail = useCallback(
    (input: { month: string; recipientEmail: string }) => {
      assertPermission(currentUser?.role, "finance.email_report");
      const jobId = `job_fin_${Date.now().toString(36)}`;
      const queuedAt = new Date().toISOString();
      if (currentUser) {
        appendAudit(
          currentUser,
          "finance.monthly_email_queued",
          "QueuedJob",
          jobId,
          `Queued monthly finance report (${input.month}) to ${input.recipientEmail}`
        );
      }
      return { jobId, queuedAt };
    },
    [currentUser, appendAudit]
  );

  // Campaigns
  const queryCampaigns = useCallback(
    (params: CampaignQueryParams) => {
      assertPermission(currentUser?.role, "campaigns.view");
      const {
        page = 1,
        perPage = 10,
        search = "",
        organizationId = "all",
        status = "all",
      } = params;
      const q = search.trim().toLowerCase();
      const filtered = db.campaigns.filter((c) => {
        if (organizationId !== "all" && c.organization_id !== organizationId)
          return false;
        if (status !== "all" && c.status !== status) return false;
        if (q) {
          const hay = `${c.name} ${c.organization_name} ${c.agent_name} ${c.outbound_number}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return paginate(filtered, page, perPage);
    },
    [currentUser?.role, db.campaigns]
  );

  const getCampaignById = useCallback(
    (id: string) => {
      assertPermission(currentUser?.role, "campaigns.view");
      return db.campaigns.find((c) => c.id === id);
    },
    [currentUser?.role, db.campaigns]
  );

  const getBusyAgentCampaign = useCallback(
    (agentId: string) => getActiveCampaignForAgent(db.campaigns, agentId),
    [db.campaigns]
  );

  const preflightContacts = useCallback(
    (organizationId: string, rows: RawContactRow[]) =>
      preflightCampaignContacts(db.campaigns, organizationId, rows),
    [db.campaigns]
  );

  const createCampaign = useCallback(
    (input: {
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
      assertPermission(currentUser?.role, "campaigns.create");
      const org = db.organizations.find((o) => o.id === input.organizationId);
      if (!org) throw new Error("Organization not found");
      const agent = db.agents.find((a) => a.id === input.agentId);
      if (!agent) throw new Error("Agent not found");

      const busyCampaign = getActiveCampaignForAgent(db.campaigns, agent.id);
      if (busyCampaign) {
        throw new Error(
          `Agent '${agent.name}' already has an active campaign ('${busyCampaign.name}'). Only one active campaign per agent is allowed.`
        );
      }

      const campId = `cmp_${String(db.campaigns.length + 1).padStart(3, "0")}`;
      const now = new Date().toISOString();

      const contacts: CampaignContact[] = input.contacts.map((c, idx) => ({
        id: `${campId}_cnt_${String(idx + 1).padStart(3, "0")}`,
        campaign_id: campId,
        phone: c.phone,
        name: c.name,
        context: c.context,
        custom_fields: c.custom_fields,
        status: "pending",
        attempts: 0,
        duration_sec: 0,
        outcome_note: "Queued for dialer",
        updated_at: now,
      }));

      const created: Campaign = {
        id: campId,
        name: input.name.trim(),
        organization_id: org.id,
        organization_name: org.name,
        agent_id: agent.id,
        agent_name: agent.name,
        outbound_number: input.outboundNumber,
        status: "running",
        concurrency_limit: org.concurrency_limit,
        custom_columns: input.customColumns,
        contacts,
        created_at: now,
        started_at: now,
        completed_at: null,
      };

      setDb((prev) => ({
        ...prev,
        campaigns: [created, ...prev.campaigns],
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          "campaign.launched",
          "Campaign",
          created.id,
          `Launched outbound campaign '${created.name}' (${contacts.length} contacts, concurrency ${org.concurrency_limit})`
        );
      }
      return created;
    },
    [currentUser, db.organizations, db.agents, db.campaigns, appendAudit]
  );

  const controlCampaign = useCallback(
    (id: string, action: "pause" | "resume" | "stop") => {
      assertPermission(currentUser?.role, "campaigns.control");
      const target = db.campaigns.find((c) => c.id === id);
      if (!target) throw new Error("Campaign not found");
      const updated = transitionCampaignStatus(target, action);
      setDb((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) => (c.id === id ? updated : c)),
      }));
      if (currentUser) {
        appendAudit(
          currentUser,
          `campaign.${action}`,
          "Campaign",
          id,
          `${action.toUpperCase()} executed on campaign '${updated.name}'`
        );
      }
      return updated;
    },
    [currentUser, db.campaigns, appendAudit]
  );

  // Audit Logs
  const queryAuditLogs = useCallback(
    (params: {
      page?: number;
      perPage?: number;
      role?: "all" | AdminRole;
      search?: string;
    }) => {
      assertPermission(currentUser?.role, "audit_logs.view");
      const { page = 1, perPage = 15, role = "all", search = "" } = params;
      const q = search.trim().toLowerCase();
      const filtered = db.auditLogs.filter((log) => {
        if (role !== "all" && log.actor_role !== role) return false;
        if (q) {
          const hay = `${log.actor_name} ${log.actor_email} ${log.action} ${log.resource_type} ${log.summary}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      return paginate(filtered, page, perPage);
    },
    [currentUser?.role, db.auditLogs]
  );

  return (
    <PlatformContext.Provider
      value={{
        currentUser,
        pending2faUser,
        darkMode,
        toggleDarkMode,
        startLogin,
        complete2fa,
        cancel2fa,
        logout,
        switchRoleQuick,
        toggleOwn2fa,
        allOrganizations: db.organizations,
        allAgents: db.agents,
        packages: db.packages,
        gatewayConfig: db.gatewayConfig,
        getDashboardMetrics,
        queryOrganizations,
        getFilteredOrganizationsForExport,
        getOrganizationById,
        createOrganization,
        updateOrganization,
        toggleOrganizationStatus,
        softDeleteOrganization,
        restoreOrganization,
        bulkOrganizationAction,
        queryAgents,
        createAgent,
        updateAgent,
        createPackage,
        updatePackage,
        deletePackage,
        queryPurchases,
        simulateStripeCheckout,
        replayStripeWebhook,
        updateGatewayKeys,
        queryTransactions,
        getFilteredTransactionsForExport,
        queryOrgFinanceSummaries,
        dispatchMonthlyFinanceEmail,
        queryCampaigns,
        getCampaignById,
        getBusyAgentCampaign,
        preflightContacts,
        createCampaign,
        controlCampaign,
        queryAuditLogs,
      }}
    >
      {children}
    </PlatformContext.Provider>
  );
}

export function usePlatform() {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error("usePlatform must be used within PlatformProvider");
  }
  return ctx;
}
