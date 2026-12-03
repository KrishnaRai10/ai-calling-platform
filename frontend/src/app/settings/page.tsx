"use client";

import React, { useState } from "react";
import { Check, KeyRound, Server, ShieldCheck, X } from "lucide-react";
import { Modal } from "@/components/Modal";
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
  const { currentUser, setup2fa, confirm2fa, disable2fa } = usePlatform();
  const { notify } = useToast();

  const [setupData, setSetupData] = useState<{
    secret: string;
    provisioning_uri: string;
    recovery_codes: string[];
  } | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [disableModalOpen, setDisableModalOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState("Password123!");
  const [busy, setBusy] = useState(false);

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
              disabled={busy}
              onClick={async () => {
                if (currentUser.two_factor_enabled) {
                  setDisableModalOpen(true);
                  return;
                }
                setBusy(true);
                try {
                  const data = await setup2fa();
                  setSetupData(data);
                  setConfirmCode("");
                } catch (err) {
                  notify({
                    title: "2FA setup failed",
                    description:
                      err instanceof Error ? err.message : "Could not initiate 2FA setup.",
                    variant: "error",
                  });
                } finally {
                  setBusy(false);
                }
              }}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition disabled:opacity-60 ${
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

      {/* Confirm 2FA Setup Modal */}
      <Modal
        open={Boolean(setupData)}
        onClose={() => setSetupData(null)}
        title="Confirm Two-Factor Authentication"
        subtitle="Add this TOTP secret to your authenticator app, then enter the 6-digit code to enable 2FA."
      >
        {setupData && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await confirm2fa(confirmCode.trim());
                setSetupData(null);
                setConfirmCode("");
                notify({
                  title: "2FA Enabled",
                  description:
                    "Two-factor authentication is now active for your account.",
                  variant: "success",
                });
              } catch (err) {
                notify({
                  title: "Invalid verification code",
                  description:
                    err instanceof Error
                      ? err.message
                      : "Please check your authenticator app and try again.",
                  variant: "error",
                });
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-4 text-xs"
          >
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2">
              <p className="font-semibold text-slate-700 dark:text-slate-200">
                Authenticator Secret Key
              </p>
              <code className="block rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3 py-2 font-mono text-xs select-all">
                {setupData.secret}
              </code>
              <p className="text-[11px] text-slate-500 break-all">
                URI: <span className="font-mono">{setupData.provisioning_uri}</span>
              </p>
            </div>

            {setupData.recovery_codes.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-1.5">
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  Recovery Codes (save these securely)
                </p>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                  {setupData.recovery_codes.map((code) => (
                    <span
                      key={code}
                      className="rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2 py-1"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">
                6-Digit Authenticator Code
              </label>
              <input
                type="text"
                required
                value={confirmCode}
                onChange={(e) => setConfirmCode(e.target.value)}
                placeholder="123456"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSetupData(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {busy ? "Verifying..." : "Confirm & Enable 2FA"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Disable 2FA Modal */}
      <Modal
        open={disableModalOpen}
        onClose={() => setDisableModalOpen(false)}
        title="Disable Two-Factor Authentication"
        subtitle="Enter your account password to confirm disabling 2FA."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await disable2fa(disablePassword);
              setDisableModalOpen(false);
              notify({
                title: "2FA Disabled",
                description:
                  "Your account no longer requires a TOTP code at sign-in.",
                variant: "info",
              });
            } catch (err) {
              notify({
                title: "Failed to disable 2FA",
                description:
                  err instanceof Error ? err.message : "Incorrect password.",
                variant: "error",
              });
            } finally {
              setBusy(false);
            }
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block text-xs font-medium mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={disablePassword}
              onChange={(e) => setDisablePassword(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDisableModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-rose-600 px-4 py-2 font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {busy ? "Disabling..." : "Disable 2FA"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
