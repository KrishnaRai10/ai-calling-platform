"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Bot,
  Building2,
  DollarSign,
  Lock,
  PhoneCall,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { RevenueCostChart } from "@/components/RevenueCostChart";
import { StatusBadge } from "@/components/StatusBadge";
import { hasPermission } from "@/lib/rbac";
import { formatCurrency, formatNumber } from "@/lib/validators";
import { usePlatform } from "@/services/platformStore";
import type { Campaign, OrgFinanceSummary, PackagePurchase } from "@/types";

export default function DashboardPage() {
  const {
    currentUser,
    getDashboardMetrics,
    fetchDashboardMetrics,
    fetchCampaigns,
    fetchPurchases,
    fetchOrgFinanceSummaries,
  } = usePlatform();

  const [activeCampaigns, setActiveCampaigns] = useState<Campaign[]>([]);
  const [recentPurchases, setRecentPurchases] = useState<PackagePurchase[]>([]);
  const [topOrganizations, setTopOrganizations] = useState<OrgFinanceSummary[]>([]);

  const canViewFinancials = hasPermission(
    currentUser?.role,
    "dashboard.view_financials"
  );

  useEffect(() => {
    if (!currentUser) return;
    void fetchDashboardMetrics(12).catch(() => {});
    if (hasPermission(currentUser.role, "campaigns.view")) {
      void fetchCampaigns({ status: "running", perPage: 4 })
        .then((res) => setActiveCampaigns(res.data))
        .catch(() => {});
    }
    if (hasPermission(currentUser.role, "payments.view")) {
      void fetchPurchases({ page: 1, perPage: 5 })
        .then((res) => setRecentPurchases(res.data))
        .catch(() => {});
    }
    if (hasPermission(currentUser.role, "finance.view")) {
      void fetchOrgFinanceSummaries({ sortBy: "profit", sortDir: "desc", perPage: 5 })
        .then((res) => setTopOrganizations(res.data))
        .catch(() => {});
    }
  }, [currentUser, fetchDashboardMetrics, fetchCampaigns, fetchPurchases, fetchOrgFinanceSummaries]);

  const baseMetrics = getDashboardMetrics();
  const metrics = {
    ...baseMetrics,
    activeCampaignsCount: activeCampaigns.length || baseMetrics.activeCampaignsCount,
    recentPurchases: recentPurchases.length ? recentPurchases : baseMetrics.recentPurchases,
    topOrganizations: topOrganizations.length ? topOrganizations : baseMetrics.topOrganizations,
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Executive Operations Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real-time telemetry across organizations, AI voice agents, call
            economics, and outbound dialers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <Activity className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            Monitor Dialers
          </Link>
          <Link
            href="/organizations"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            Manage Organizations
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Organizations */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Organizations (Active / Inactive)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <Building2 className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2.5 tabular-nums">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {metrics.activeOrgs}
            </span>
            <span className="text-sm font-medium text-slate-400">/</span>
            <span className="text-lg font-semibold text-slate-500 dark:text-slate-400">
              {metrics.inactiveOrgs} inactive
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {metrics.trashedOrgs} soft-deleted in archive
          </p>
        </div>

        {/* Active Agents */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active AI Voice Agents
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400">
              <Bot className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {formatNumber(metrics.activeAgents)}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              of {formatNumber(metrics.totalAgents)} total agents
            </span>
          </div>
          <p className="mt-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
            {metrics.totalAgents > 0
              ? Math.round((metrics.activeAgents / metrics.totalAgents) * 100)
              : 0}
            % fleet availability
          </p>
        </div>

        {/* Calls This Month */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Calls This Month (Dec 2026 MTD)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 dark:bg-violet-500/15 text-violet-600 dark:text-violet-400">
              <PhoneCall className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2 tabular-nums">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">
              {formatNumber(metrics.callsThisMonth)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              ({formatNumber(metrics.callsPrevMonth)} in Nov)
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {metrics.liveCallsInFlight} live campaign lines dialing now
          </p>
        </div>

        {/* Revenue, Cost, Profit (RBAC-scoped) */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Platform Revenue (12M)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <DollarSign className="h-4 w-4" />
            </div>
          </div>
          {canViewFinancials ? (
            <>
              <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(metrics.totalRevenue)}
              </p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Aggregated across 20,500 call transactions
              </p>
            </>
          ) : (
            <RestrictedMetricNotice />
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total Carrier &amp; AI Cost (12M)
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          {canViewFinancials ? (
            <>
              <p className="mt-3 text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(metrics.totalCost)}
              </p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                SIP trunk + LLM inference + TTS synthesis
              </p>
            </>
          ) : (
            <RestrictedMetricNotice />
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Net Platform Profit &amp; Margin
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          {canViewFinancials ? (
            <>
              <div className="mt-3 flex items-baseline gap-2.5 tabular-nums">
                <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(metrics.totalProfit)}
                </span>
                <span className="rounded-full bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {metrics.marginPct}% margin
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Net gross profit after carrier &amp; AI costs
              </p>
            </>
          ) : (
            <RestrictedMetricNotice />
          )}
        </div>
      </div>

      {/* Chart + Operational Side Panels */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Monthly Revenue vs Cost
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                13-month trailing call billing vs infrastructure cost
              </p>
            </div>
            {canViewFinancials && (
              <Link
                href="/finance"
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Open Full Ledger →
              </Link>
            )}
          </div>
          {canViewFinancials ? (
           <Suspense
    fallback={
      <div className="h-64 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
    }
  >
    <RevenueCostChart data={metrics.monthlySeries} />
  </Suspense>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center p-6">
              <Lock className="h-6 w-6 text-slate-400 mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Financial Chart Restricted for Support Role
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                Switch to Super Admin or Finance role in the top header to
                inspect monthly revenue, cost, and gross margin breakdowns.
              </p>
            </div>
          )}
        </div>

        {/* Live Campaigns & Top Orgs */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Live Outbound Campaigns
              </h2>
              <Link
                href="/campaigns"
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                View all
              </Link>
            </div>
            {activeCampaigns.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                No campaigns currently dialing.
              </p>
            ) : (
              <div className="space-y-3">
                {activeCampaigns.map((camp) => {
                  const done = camp.contacts.filter((c) =>
                    ["ended", "declined", "unanswered", "failed", "cancelled"].includes(
                      c.status
                    )
                  ).length;
                  const pct = Math.round(
                    (done / Math.max(1, camp.contacts.length)) * 100
                  );
                  return (
                    <Link
                      key={camp.id}
                      href={`/campaigns/${camp.id}`}
                      className="block rounded-xl border border-slate-200/80 dark:border-slate-800 p-3 hover:border-indigo-300 dark:hover:border-indigo-700 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {camp.name}
                        </p>
                        <StatusBadge status={camp.status} pulse />
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {camp.organization_name} · {camp.agent_name}
                      </p>
                      <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-1.5 flex justify-between text-[11px] text-slate-500 tabular-nums">
                        <span>
                          {done} / {camp.contacts.length} processed
                        </span>
                        <span>{pct}%</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {canViewFinancials && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Top Organizations by Revenue
                </h2>
                <Link
                  href="/finance"
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Margins
                </Link>
              </div>
              <div className="space-y-2.5">
                {metrics.topOrganizations.map((org) => (
                  <Link
                    key={org.organization_id}
                    href={`/organizations/${org.organization_id}`}
                    className="flex items-center justify-between rounded-xl px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {org.organization_name}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {org.call_count.toLocaleString()} calls ·{" "}
                        {org.margin_pct}% margin
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(org.total_revenue_usd)}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RestrictedMetricNotice() {
  return (
    <div className="mt-3 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
      <Lock className="h-3.5 w-3.5 text-slate-400" />
      <span>Hidden for Support role (Finance/Super Admin only)</span>
    </div>
  );
}
