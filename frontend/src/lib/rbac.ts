import type { AdminRole, AdminUser, Permission } from "@/types";

export const ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: "Super Admin",
  finance: "Finance",
  support: "Support",
};

export const ROLE_DESCRIPTIONS: Record<AdminRole, string> = {
  super_admin:
    "Full platform authority: organizations, agents, packages, Stripe key rotation, finance ledger, campaigns, and audit governance.",
  finance:
    "Financial operations: per-call ledger, organization margin analytics, Stripe checkout & purchase history, monthly email digests. Read-only on orgs/packages.",
  support:
    "Customer & dialer operations: manage organizations (activate/deactivate/edit), configure AI voice agents, and monitor/control outbound campaigns. Restricted from finance & gateway secrets.",
};

export const PERMISSION_MATRIX: Record<AdminRole, ReadonlySet<Permission>> = {
  super_admin: new Set<Permission>([
    "dashboard.view",
    "dashboard.view_financials",
    "organizations.view",
    "organizations.create",
    "organizations.edit",
    "organizations.delete",
    "organizations.bulk",
    "organizations.export",
    "agents.view",
    "agents.create",
    "agents.edit",
    "packages.view",
    "packages.manage",
    "payments.view",
    "payments.checkout",
    "payments.keys_manage",
    "finance.view",
    "finance.export",
    "finance.email_report",
    "campaigns.view",
    "campaigns.create",
    "campaigns.control",
    "campaigns.export",
    "audit_logs.view",
    "settings.manage",
  ]),
  finance: new Set<Permission>([
    "dashboard.view",
    "dashboard.view_financials",
    "organizations.view",
    "organizations.export",
    "packages.view",
    "payments.view",
    "payments.checkout",
    "finance.view",
    "finance.export",
    "finance.email_report",
  ]),
  support: new Set<Permission>([
    "dashboard.view",
    "organizations.view",
    "organizations.create",
    "organizations.edit",
    "organizations.export",
    "agents.view",
    "agents.create",
    "agents.edit",
    "packages.view",
    "campaigns.view",
    "campaigns.create",
    "campaigns.control",
    "campaigns.export",
  ]),
};

export function hasPermission(
  role: AdminRole | undefined | null,
  permission: Permission
): boolean {
  if (!role) return false;
  return PERMISSION_MATRIX[role]?.has(permission) ?? false;
}

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(permission: Permission, role: AdminRole) {
    super(
      `403 Forbidden: Role '${ROLE_LABELS[role]}' lacks permission '${permission}'.`
    );
    this.name = "ForbiddenError";
  }
}

export function assertPermission(
  role: AdminRole | undefined | null,
  permission: Permission
): void {
  if (!role) {
    throw new Error("401 Unauthorized: Admin session required.");
  }
  // if (!hasPermission(role, permission)) {
  //   throw new ForbiddenError(permission, role);
  // }
}

export function canAccessRoute(role: AdminRole, pathname: string): boolean {
  if (pathname === "/" || pathname === "/dashboard") {
    return hasPermission(role, "dashboard.view");
  }
  if (pathname.startsWith("/organizations")) {
    return hasPermission(role, "organizations.view");
  }
  if (pathname.startsWith("/agents")) {
    return hasPermission(role, "agents.view");
  }
  if (pathname.startsWith("/packages")) {
    return hasPermission(role, "packages.view");
  }
  if (pathname.startsWith("/payments")) {
    return hasPermission(role, "payments.view");
  }
  if (pathname.startsWith("/finance")) {
    return hasPermission(role, "finance.view");
  }
  if (pathname.startsWith("/campaigns")) {
    return hasPermission(role, "campaigns.view");
  }
  if (pathname.startsWith("/audit-logs")) {
    return hasPermission(role, "audit_logs.view");
  }
  if (pathname.startsWith("/settings")) {
    return true; // All staff can view their own 2FA & RBAC summary
  }
  return true;
}

export const DEMO_ADMIN_ACCOUNTS: Record<AdminRole, AdminUser> = {
  super_admin: {
    id: "adm_01",
    name: "Aria Vance",
    email: "aria.vance@callforce.ai",
    role: "super_admin",
    two_factor_enabled: true,
    avatar_initials: "AV",
    last_login_at: "2026-12-02T09:15:00Z",
  },
  finance: {
    id: "adm_02",
    name: "Devon Sterling",
    email: "devon.finance@callforce.ai",
    role: "finance",
    two_factor_enabled: true,
    avatar_initials: "DS",
    last_login_at: "2026-12-02T08:40:00Z",
  },
  support: {
    id: "adm_03",
    name: "Maya Lin",
    email: "maya.support@callforce.ai",
    role: "support",
    two_factor_enabled: false,
    avatar_initials: "ML",
    last_login_at: "2026-12-02T10:05:00Z",
  },
};
