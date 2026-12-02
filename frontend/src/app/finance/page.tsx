"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Download,
  FileSpreadsheet,
  Mail,
  Search,
  Send,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import { hasPermission } from "@/lib/rbac";
import {
  exportToCsv,
  formatCurrency,
  formatDuration,
  formatNumber,
} from "@/lib/validators";
import { usePlatform } from "@/services/platformStore";
import type { CallTransaction, OrgFinanceSummary, PaginatedResponse } from "@/types";

export default function FinancePage() {
  const {
    currentUser,
    allOrganizations,
    allAgents,
    fetchTransactions,
    exportTransactionsCsv,
    fetchOrgFinanceSummaries,
    dispatchMonthlyFinanceEmail,
  } = usePlatform();
  const { notify } = useToast();

  const [tab, setTab] = useState<"ledger" | "org_totals">("ledger");

  // Ledger state
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [search, setSearch] = useState("");
  const [organizationId, setOrganizationId] = useState("all");
  const [agentId, setAgentId] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [profitFilter, setProfitFilter] = useState<"all" | "profit" | "loss">(
    "all"
  );
  const [ledger, setLedger] = useState<PaginatedResponse<CallTransaction>>({
    data: [],
    meta: { current_page: 1, per_page: 20, total: 0, last_page: 1 },
  });

  // Org totals state
  const [orgProfitFilter, setOrgProfitFilter] = useState<
    "all" | "profit" | "loss"
  >("all");
  const [orgSearch, setOrgSearch] = useState("");
  const [orgSortBy, setOrgSortBy] = useState<
    "profit" | "margin" | "revenue" | "cost" | "calls"
  >("profit");
  const [orgSortDir, setOrgSortDir] = useState<"asc" | "desc">("desc");
  const [orgSummaries, setOrgSummaries] = useState<OrgFinanceSummary[]>([]);

  // Queued Monthly Email modal (Bonus)
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [emailMonth, setEmailMonth] = useState("2026-11");
  const [recipientEmail, setRecipientEmail] = useState(
    currentUser?.email ?? "finance@callforce.test"
  );

  const canExport = hasPermission(currentUser?.role, "finance.export");
  const canEmail = hasPermission(currentUser?.role, "finance.email_report");

  const activeOrgs = allOrganizations.filter((o) => o.deleted_at === null);
  const filteredAgentsForDropdown =
    organizationId === "all"
      ? allAgents.slice(0, 60)
      : allAgents.filter((a) => a.organization_id === organizationId);

  useEffect(() => {
    let cancelled = false;
    void fetchTransactions({
      page,
      perPage,
      search,
      organizationId,
      agentId,
      dateFrom,
      dateTo,
      profitFilter,
    })
      .then((res) => {
        if (!cancelled) setLedger(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    fetchTransactions,
    page,
    perPage,
    search,
    organizationId,
    agentId,
    dateFrom,
    dateTo,
    profitFilter,
  ]);

  useEffect(() => {
    let cancelled = false;
    void fetchOrgFinanceSummaries({
      profitFilter: orgProfitFilter,
      search: orgSearch,
      sortBy: orgSortBy,
      sortDir: orgSortDir,
      perPage: 100,
    })
      .then((res) => {
        if (!cancelled) setOrgSummaries(res.data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fetchOrgFinanceSummaries, orgProfitFilter, orgSearch, orgSortBy, orgSortDir]);

  const handleExportLedgerCsv = async () => {
    try {
      await exportTransactionsCsv({
        search,
        organizationId,
        agentId,
        dateFrom,
        dateTo,
        profitFilter,
      });
      notify({
        title: "Ledger CSV Exported",
        description: "Call ledger CSV downloaded from backend.",
        variant: "success",
      });
    } catch (err) {
      notify({
        title: "Export failed",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  const handleExportOrgTotalsCsv = () => {
    exportToCsv(
      `callforce-org-margins-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Organization ID",
        "Organization",
        "Status",
        "Total Calls",
        "Cost (USD)",
        "Revenue (USD)",
        "Net Profit (USD)",
        "Margin %",
      ],
      orgSummaries.map((s) => [
        s.organization_id,
        s.organization_name,
        s.status,
        s.call_count,
        s.total_cost_usd,
        s.total_revenue_usd,
        s.net_profit_usd,
        s.margin_pct,
      ])
    );
    notify({
      title: "Organization Totals CSV Exported",
      description: `Exported ${orgSummaries.length} organization margin summaries.`,
      variant: "success",
    });
  };

  const handleDispatchMonthlyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const receipt = await dispatchMonthlyFinanceEmail({
        month: emailMonth,
        recipientEmail,
      });
      setEmailModalOpen(false);
      notify({
        title: "Monthly Finance Report Queued",
        description: `${receipt.message} (${recipientEmail}, ${emailMonth})`,
        variant: "success",
      });
    } catch (err) {
      notify({
        title: "Failed to queue email",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Finance Ledger &amp; Margin Analytics
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Auditable per-call unit economics across 20,500+ transactions and
            organization margin health.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEmail && (
            <button
              type="button"
              onClick={() => setEmailModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <Mail className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Queue Monthly Email
            </button>
          )}
          {canExport && (
            <button
              type="button"
              onClick={
                tab === "ledger"
                  ? handleExportLedgerCsv
                  : handleExportOrgTotalsCsv
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
            >
              <Download className="h-3.5 w-3.5" />
              Export {tab === "ledger" ? "Ledger" : "Org Totals"} CSV
            </button>
          )}
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setTab("ledger")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === "ledger"
              ? "bg-indigo-600 text-white"
              : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Per-Call Ledger ({formatNumber(ledger.meta.total)})
        </button>
        <button
          type="button"
          onClick={() => setTab("org_totals")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === "org_totals"
              ? "bg-indigo-600 text-white"
              : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          Organization Totals &amp; Margin % ({orgSummaries.length})
        </button>
      </div>

      {tab === "ledger" ? (
        <>
          {/* Per-Call Filters */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Call ID, org, agent..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs"
              />
            </div>

            <select
              value={organizationId}
              onChange={(e) => {
                setOrganizationId(e.target.value);
                setAgentId("all");
                setPage(1);
              }}
              aria-label="Filter by organization"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="all">All Organizations</option>
              {activeOrgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>

            <select
              value={agentId}
              onChange={(e) => {
                setAgentId(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by agent"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="all">All Agents</option>
              {filteredAgentsForDropdown.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>

            <select
              value={profitFilter}
              onChange={(e) => {
                setProfitFilter(e.target.value as typeof profitFilter);
                setPage(1);
              }}
              aria-label="Filter by profit or loss"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="all">Profit &amp; Loss: All</option>
              <option value="profit">Profitable Calls Only</option>
              <option value="loss">Loss-Making Calls Only</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              aria-label="Date from"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />

            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              aria-label="Date to"
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Call ID</th>
                    <th className="px-4 py-3 font-semibold">Organization</th>
                    <th className="px-4 py-3 font-semibold">Agent</th>
                    <th className="px-4 py-3 font-semibold">Duration</th>
                    <th className="px-4 py-3 font-semibold text-right">Cost</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Revenue
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Profit / Loss
                    </th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ledger.data.map((tx) => (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                        {tx.id}
                      </td>
                      <td className="px-4 py-2.5 font-semibold">
                        <Link
                          href={`/organizations/${tx.organization_id}`}
                          className="hover:text-indigo-600 dark:hover:text-indigo-400"
                        >
                          {tx.organization_name}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {tx.agent_name}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums">
                        {formatDuration(tx.duration_sec)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatCurrency(tx.cost_usd)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {formatCurrency(tx.revenue_usd)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          tx.profit_usd >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {formatCurrency(tx.profit_usd)}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 tabular-nums">
                        {tx.created_at.slice(0, 16).replace("T", " ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={ledger.meta.current_page}
              lastPage={ledger.meta.last_page}
              total={ledger.meta.total}
              perPage={ledger.meta.per_page}
              onPageChange={setPage}
              onPerPageChange={(n) => {
                setPerPage(n);
                setPage(1);
              }}
            />
          </div>
        </>
      ) : (
        <>
          {/* Org Totals Filters */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-64">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search organization..."
                  value={orgSearch}
                  onChange={(e) => setOrgSearch(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs"
                />
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950">
                {(
                  [
                    { key: "all", label: "All Orgs" },
                    { key: "profit", label: "Profit-Only" },
                    { key: "loss", label: "Loss-Only" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setOrgProfitFilter(item.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      orgProfitFilter === item.key
                        ? "bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs"
                        : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">Sort by:</span>
              <select
                value={`${orgSortBy}:${orgSortDir}`}
                onChange={(e) => {
                  const [b, d] = e.target.value.split(":") as [
                    typeof orgSortBy,
                    typeof orgSortDir
                  ];
                  setOrgSortBy(b);
                  setOrgSortDir(d);
                }}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="profit:desc">Highest Profit</option>
                <option value="profit:asc">Lowest Profit (Losses First)</option>
                <option value="margin:desc">Highest Margin %</option>
                <option value="margin:asc">Lowest Margin %</option>
                <option value="revenue:desc">Highest Revenue</option>
                <option value="calls:desc">Highest Call Volume</option>
              </select>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Organization</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Total Calls
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Total Cost
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Total Revenue
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Net Profit / Loss
                    </th>
                    <th className="px-4 py-3 font-semibold text-right">
                      Margin %
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {orgSummaries.map((row) => (
                    <tr
                      key={row.organization_id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3 font-semibold">
                        <Link
                          href={`/organizations/${row.organization_id}`}
                          className="hover:text-indigo-600 dark:hover:text-indigo-400"
                        >
                          {row.organization_name}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(row.call_count)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatCurrency(row.total_cost_usd)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatCurrency(row.total_revenue_usd)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          row.net_profit_usd >= 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {formatCurrency(row.net_profit_usd)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            row.margin_pct >= 0
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
                              : "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400"
                          }`}
                        >
                          {row.margin_pct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Bonus: Queued Monthly Finance Email Modal */}
      <Modal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        title="Dispatch Queued Monthly Finance Email"
        subtitle="Generates an executive P&L digest + CSV attachment via queued Laravel Mailable."
      >
        <form onSubmit={handleDispatchMonthlyEmail} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Billing Month</label>
              <input
                type="month"
                value={emailMonth}
                onChange={(e) => setEmailMonth(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Recipient Email</label>
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-1.5">
            <p className="font-semibold text-slate-800 dark:text-slate-200">
              Email Preview · Call Force AI Monthly Finance Digest ({emailMonth})
            </p>
            <p className="text-slate-500">
              Includes: Platform Revenue vs Carrier/AI Cost summary, Loss-Making
              Organization alerts ({orgSummaries.filter((o) => o.net_profit_usd < 0).length}{" "}
              orgs flagged), and attached CSV ledger snapshot.
            </p>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEmailModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
            >
              <Send className="h-3.5 w-3.5" />
              Queue Email Job
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
