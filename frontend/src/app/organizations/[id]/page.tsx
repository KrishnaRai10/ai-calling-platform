"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  CreditCard,
  FileSpreadsheet,
  PhoneOutgoing,
  Wallet,
} from "lucide-react";
import { Pagination } from "@/components/Pagination";
import { CampaignStatusBadge, StatusBadge } from "@/components/StatusBadge";
import { hasPermission } from "@/lib/rbac";
import {
  formatCurrency,
  formatDuration,
  formatNumber,
} from "@/lib/validators";
import { usePlatform, type OrganizationDetailData } from "@/services/platformStore";

function OrganizationDetailContent() {
  const params = useParams<{ id: string }>();
  const orgId = params?.id ?? "";
  const { currentUser, fetchOrganizationDetail } = usePlatform();

  const [tab, setTab] = useState<"agents" | "wallet" | "transactions" | "campaigns">("agents");
  const [txPage, setTxPage] = useState(1);
  const [detail, setDetail] = useState<OrganizationDetailData | null>(null);
  const [loading, setLoading] = useState(true);

  const canFinance = hasPermission(currentUser?.role, "finance.view");
  const canPayments = hasPermission(currentUser?.role, "payments.view");

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    setLoading(true);
    void fetchOrganizationDetail(orgId, txPage)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchOrganizationDetail, orgId, txPage]);

  if (loading && !detail) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
        Loading organization details...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <p className="text-sm font-semibold">Organization not found</p>
        <Link
          href="/organizations"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Organizations
        </Link>
      </div>
    );
  }

  const org = detail.organization;
  const agents = detail.agents;
  const purchases = canPayments ? detail.packagePurchases : [];
  const transactions = canFinance ? detail.callTransactions : null;
  const campaigns = detail.campaigns;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/organizations"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {org.name}
              </h1>
              <StatusBadge
                status={org.deleted_at ? "trashed" : org.status}
                label={org.deleted_at ? "Soft Deleted" : undefined}
              />
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {org.contact_email} · {org.industry} · Max Concurrency:{" "}
              <strong className="text-slate-700 dark:text-slate-200">
                {org.concurrency_limit} lines
              </strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Wallet className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Wallet Balance
              </p>
              <p className="text-base font-bold font-mono tabular-nums">
                {formatNumber(org.wallet_balance_credits)} credits
              </p>
            </div>
          </div>

          {hasPermission(currentUser?.role, "payments.checkout") && (
            <Link
              href={`/payments?org=${org.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 transition"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Buy Credit Package
            </Link>
          )}
        </div>
      </div>

      {/* Feature Flags Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { key: "SMS Messaging", enabled: org.features.sms },
          { key: "Live Call Transfer", enabled: org.features.call_transfer },
          { key: "Caller Memory", enabled: org.features.caller_memory },
        ].map((f) => (
          <div
            key={f.key}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center justify-between"
          >
            <span className="text-xs font-semibold">{f.key}</span>
            <StatusBadge
              status={f.enabled ? "active" : "inactive"}
              label={f.enabled ? "Enabled" : "Disabled"}
            />
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <TabButton
          active={tab === "agents"}
          onClick={() => setTab("agents")}
          icon={Bot}
          label={`Agents (${agents.length})`}
        />
        {canPayments && (
          <TabButton
            active={tab === "wallet"}
            onClick={() => setTab("wallet")}
            icon={CreditCard}
            label={`Wallet Purchases (${purchases.length})`}
          />
        )}
        {canFinance && (
          <TabButton
            active={tab === "transactions"}
            onClick={() => setTab("transactions")}
            icon={FileSpreadsheet}
            label={`Call Transactions (${transactions?.meta.total ?? 0})`}
          />
        )}
        <TabButton
          active={tab === "campaigns"}
          onClick={() => setTab("campaigns")}
          icon={PhoneOutgoing}
          label={`Campaigns (${campaigns.length})`}
        />
      </div>

      {/* Tab Content */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {tab === "agents" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Agent</th>
                  <th className="px-4 py-3 font-semibold">Phone (E.164)</th>
                  <th className="px-4 py-3 font-semibold">Direction</th>
                  <th className="px-4 py-3 font-semibold">Call Type</th>
                  <th className="px-4 py-3 font-semibold">Voice &amp; Languages</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {agents.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-semibold">{a.name}</td>
                    <td className="px-4 py-3 font-mono">{a.phone_number}</td>
                    <td className="px-4 py-3 capitalize">{a.direction}</td>
                    <td className="px-4 py-3 uppercase font-mono">
                      {a.call_type}
                    </td>
                    <td className="px-4 py-3">
                      {a.voice} · {a.languages.join(", ")}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={a.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "wallet" && canPayments && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Purchase ID</th>
                  <th className="px-4 py-3 font-semibold">Package</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    Credits Added
                  </th>
                  <th className="px-4 py-3 font-semibold">Stripe Event ID</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {purchases.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No package purchases recorded yet.
                    </td>
                  </tr>
                ) : (
                  purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-mono">{p.id}</td>
                      <td className="px-4 py-3 font-semibold">{p.package_name}</td>
                      <td className="px-4 py-3 text-right font-mono">
                        {formatCurrency(p.amount_usd)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                        +{formatNumber(p.credits_added)}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500">
                        {p.stripe_event_id}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {p.created_at.slice(0, 16).replace("T", " ")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "transactions" && transactions && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Call ID</th>
                    <th className="px-4 py-3 font-semibold">Agent</th>
                    <th className="px-4 py-3 font-semibold">Duration</th>
                    <th className="px-4 py-3 font-semibold text-right">Cost</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Revenue
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Profit / Loss
                    </th>
                    <th className="px-4 py-3 font-semibold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {transactions.data.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 font-mono">{tx.id}</td>
                      <td className="px-4 py-3">{tx.agent_name}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {formatDuration(tx.duration_sec)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {formatCurrency(tx.cost_usd)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {formatCurrency(tx.revenue_usd)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold ${
                          tx.profit_usd >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {formatCurrency(tx.profit_usd)}
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {tx.created_at.slice(0, 16).replace("T", " ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={transactions.meta.current_page}
              lastPage={transactions.meta.last_page}
              total={transactions.meta.total}
              perPage={transactions.meta.per_page}
              onPageChange={setTxPage}
            />
          </>
        )}

        {tab === "campaigns" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Campaign</th>
                  <th className="px-4 py-3 font-semibold">Agent</th>
                  <th className="px-4 py-3 font-semibold">Outbound Number</th>
                  <th className="px-4 py-3 font-semibold">Contacts</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {campaigns.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      No campaigns for this organization.
                    </td>
                  </tr>
                ) : (
                  campaigns.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-3 font-semibold">
                        <Link
                          href={`/campaigns/${c.id}`}
                          className="text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          {c.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">{c.agent_name}</td>
                      <td className="px-4 py-3 font-mono">{c.outbound_number}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {c.contacts.length}
                      </td>
                      <td className="px-4 py-3">
                        <CampaignStatusBadge status={c.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
        active
          ? "bg-indigo-600 text-white"
          : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

export default function OrganizationDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-500">
          Loading organization workspace...
        </div>
      }
    >
      <OrganizationDetailContent />
    </Suspense>
  );
}
