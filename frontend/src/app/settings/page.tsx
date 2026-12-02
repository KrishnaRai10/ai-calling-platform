"use client";

import React from "react";
import { Check, KeyRound, Server, ShieldCheck, X } from "lucide-react";
import { RoleBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import { hasPermission, ROLE_LABELS } from "@/lib/rbac";
import { usePlatform } from "@/services/platformStore";
import type { AdminRole, Permission } from "@/types";

const PERMISSION_ROWS: { label: string; permission: Permission }[] = [
  { label: "Dashboard KPIs & Ops", permission: "dashboard.view" },
  { label: "Dashboard Financials & Chart", permission: "dashboard.view_financials" },
  { label: "Organizations View & CSV Export", permission: "organizations.view" },
  { label: "Organizations Create / Edit / Status", permission: "organizations.edit" },
  { label: "Organizations Soft Delete & Bulk", permission: "organizations.delete" },
  { label: "AI Voice Agents Create / Edit", permission: "agents.create" },
  { label: "Packages CRUD", permission: "packages.manage" },
  { label: "Stripe Checkout & Webhook Simulation", permission: "payments.checkout" },
  { label: "Rotate Encrypted Gateway Keys", permission: "payments.keys_manage" },
  { label: "Finance 20k Ledger & Org Margins", permission: "finance.view" },
  { label: "Queue Monthly Finance Email", permission: "finance.email_report" },
  { label: "Campaign Launch / Pause / Stop", permission: "campaigns.control" },
  { label: "Audit Logs", permission: "audit_logs.view" },
];

export default function SettingsPage() {
  const { currentUser, toggleOwn2fa } = usePlatform();
  const { notify } = useToast();

  if (!currentUser) return null;

  const roles: AdminRole[] = ["super_admin", "finance", "support"];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Security, Admin 2FA &amp; RBAC Matrix
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage your two-factor authenticator status and inspect backend
          Laravel API integration boundaries.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Admin 2FA Enrollment */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Two-Factor Authentication (TOTP)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Account: {currentUser.email}
                </p>
              </div>
            </div>
            <RoleBadge role={currentUser.role} />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold">
                Status:{" "}
                <span
                  className={
                    currentUser.two_factor_enabled
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }
                >
                  {currentUser.two_factor_enabled ? "Enabled" : "Disabled"}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                When enabled, staff sign-in requires a 6-digit TOTP verification
                step.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const next = !currentUser.two_factor_enabled;
                try {
                  await toggleOwn2fa(next);
                  notify({
                    title: next ? "2FA setup initiated" : "2FA disabled",
                    description: next
                      ? "TOTP secret generated on backend. Complete confirmation to enforce at login."
                      : "Your account no longer requires a TOTP code at sign-in.",
                    variant: next ? "success" : "info",
                  });
                } catch (err) {
                  notify({
                    title: "2FA update failed",
                    description: err instanceof Error ? err.message : "Could not update 2FA.",
                    variant: "error",
                  });
                }
              }}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                currentUser.two_factor_enabled
                  ? "border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  : "bg-indigo-600 text-white hover:bg-indigo-700"
              }`}
            >
              {currentUser.two_factor_enabled ? "Disable 2FA" : "Enable 2FA"}
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <KeyRound className="h-4 w-4 shrink-0" />
            <span>
              Demo TOTP Secret:{" "}
              <code className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                JBSW Y3DP EHPK 3PXP
              </code>{" "}
              (any 6-digit code accepted on `/login`)
            </span>
          </div>
        </div>

        {/* Laravel 11 API Contract Summary */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Laravel 11+ REST Integration Contract
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Frontend query shapes mirror server-side Laravel pagination &amp;
                policy guards.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-slate-950 text-slate-200 p-3.5 font-mono text-[11px] space-y-1 overflow-x-auto">
            <p className="text-slate-400"># Expected Backend Endpoints</p>
            <p>POST   /api/v1/admin/login · /verify-2fa</p>
            <p>GET    /api/v1/admin/dashboard/metrics</p>
            <p>CRUD   /api/v1/admin/organizations (bulk, csv, soft-delete)</p>
            <p>CRUD   /api/v1/admin/agents · /packages</p>
            <p>POST   /api/v1/webhooks/stripe (idempotent by event.id)</p>
            <p>GET    /api/v1/admin/finance/transactions · /org-totals</p>
            <p>CRUD   /api/v1/admin/campaigns (pause, resume, stop, report)</p>
          </div>
        </div>
      </div>

      {/* RBAC Matrix */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">
            Role-Based Access Control (RBAC) Permission Matrix
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Capability</th>
                {roles.map((r) => (
                  <th key={r} className="px-4 py-3 font-semibold text-center">
                    {ROLE_LABELS[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {PERMISSION_ROWS.map((row) => (
                <tr key={row.permission}>
                  <td className="px-4 py-2.5 font-medium">{row.label}</td>
                  {roles.map((r) => {
                    const allowed = hasPermission(r, row.permission);
                    return (
                      <td key={r} className="px-4 py-2.5 text-center">
                        {allowed ? (
                          <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                        ) : (
                          <X className="h-4 w-4 text-slate-300 dark:text-slate-700 mx-auto" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
