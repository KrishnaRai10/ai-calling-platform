"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Download,
  FileSpreadsheet,
  Pause,
  Play,
  Search,
  Square,
} from "lucide-react";
import {
  CampaignStatusBadge,
  ContactStatusBadge,
} from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import type { CampaignProgressCounts } from "@/lib/apiClient";
import { getCampaignStatusCounts } from "@/lib/domainEngine";
import { hasPermission } from "@/lib/rbac";
import { formatDuration } from "@/lib/validators";
import { usePlatform } from "@/services/platformStore";
import type { Campaign, ContactStatus } from "@/types";

const CONTACT_STATUS_ORDER: ContactStatus[] = [
  "pending",
  "dialing",
  "in_progress",
  "ended",
  "declined",
  "unanswered",
  "failed",
  "cancelled",
];

function CampaignDetailContent() {
  const params = useParams<{ id: string }>();
  const campaignId = params?.id ?? "";
  const {
    currentUser,
    fetchCampaignDetail,
    controlCampaign,
    exportCampaignReport,
  } = usePlatform();
  const { notify } = useToast();

  const [statusFilter, setStatusFilter] = useState<"all" | ContactStatus>("all");
  const [search, setSearch] = useState("");
  const [reloadTick, setReloadTick] = useState(0);
  const [campaign, setCampaign] = useState<
    (Campaign & { progress?: CampaignProgressCounts }) | null
  >(null);
  const [loading, setLoading] = useState(true);

  const canControl = hasPermission(currentUser?.role, "campaigns.control");
  const canExport = hasPermission(currentUser?.role, "campaigns.export");

  useEffect(() => {
    if (!campaignId) return;
    let cancelled = false;
    setLoading(true);
    void fetchCampaignDetail(campaignId, { perPage: 100 })
      .then((res) => {
        if (!cancelled) setCampaign(res.campaign);
      })
      .catch(() => {
        if (!cancelled) setCampaign(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchCampaignDetail, campaignId, reloadTick]);

  if (loading && !campaign) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
        Loading campaign telemetry...
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
        <p className="text-sm font-semibold">Campaign not found</p>
        <Link
          href="/campaigns"
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Campaigns
        </Link>
      </div>
    );
  }

  const counts = campaign.progress ?? getCampaignStatusCounts(campaign.contacts);
  const total = campaign.progress?.total ?? campaign.contacts.length;
  const activeLines = counts.dialing + counts.in_progress;
  const finished =
    counts.ended +
    counts.declined +
    counts.unanswered +
    counts.failed +
    counts.cancelled;
  const pct = Math.round((finished / Math.max(1, total)) * 100);

  const q = search.trim().toLowerCase();
  const filteredContacts = campaign.contacts.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (q) {
      const hay = `${c.name} ${c.phone} ${c.context}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleExport = async (format: "csv" | "xlsx") => {
    try {
      await exportCampaignReport(campaign.id, format);
      notify({
        title: `Downloaded ${format.toUpperCase()} report`,
        description: `${campaign.name} (${total} rows)`,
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            href="/campaigns"
            className="mt-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                {campaign.name}
              </h1>
              <CampaignStatusBadge status={campaign.status} />
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {campaign.organization_name} · Agent:{" "}
              <strong className="text-slate-700 dark:text-slate-200">
                {campaign.agent_name}
              </strong>{" "}
              · Outbound:{" "}
              <code className="font-mono">{campaign.outbound_number}</code> ·
              Concurrency:{" "}
              <strong className="font-mono">
                {activeLines}/{campaign.concurrency_limit}
              </strong>{" "}
              lines
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canControl && campaign.status === "running" && (
            <button
              type="button"
              onClick={async () => {
                await controlCampaign(campaign.id, "pause");
                setReloadTick((t) => t + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-600 transition"
            >
              <Pause className="h-3.5 w-3.5" />
              Pause
            </button>
          )}
          {canControl && campaign.status === "paused" && (
            <button
              type="button"
              onClick={async () => {
                await controlCampaign(campaign.id, "resume");
                setReloadTick((t) => t + 1);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition"
            >
              <Play className="h-3.5 w-3.5" />
              Resume
            </button>
          )}
          {canControl &&
            (campaign.status === "running" || campaign.status === "paused") && (
              <button
                type="button"
                onClick={async () => {
                  await controlCampaign(campaign.id, "stop");
                  setReloadTick((t) => t + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition"
              >
                <Square className="h-3.5 w-3.5" />
                Stop Campaign
              </button>
            )}
          {canExport && (
            <>
              <button
                type="button"
                onClick={() => handleExport("csv")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => handleExport("xlsx")}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Excel (.xlsx)
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Progress & 8 Contact Status Counters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Campaign Completion Progress ({finished} of {total} contacts
            terminal)
          </span>
          <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
            {pct}%
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 pt-1">
          {CONTACT_STATUS_ORDER.map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(active ? "all" : st)}
                className={`rounded-xl border p-2.5 text-left transition ${
                  active
                    ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15"
                    : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                }`}
              >
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {counts[st]}
                </p>
                <p className="text-[11px] capitalize text-slate-500 dark:text-slate-400">
                  {st.replace("_", " ")}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contact Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search contact name, phone, context..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          {statusFilter !== "all" && (
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className="text-xs font-semibold text-indigo-600 hover:underline"
            >
              Clear status filter ({statusFilter.replace("_", " ")})
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Contact</th>
                <th className="px-4 py-3 font-semibold">Phone (E.164)</th>
                <th className="px-4 py-3 font-semibold">Context</th>
                {campaign.custom_columns.map((col) => (
                  <th key={col} className="px-4 py-3 font-semibold capitalize">
                    {col.replace(/_/g, " ")}
                  </th>
                ))}
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-center">
                  Attempts
                </th>
                <th className="px-4 py-3 font-semibold text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredContacts.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 font-semibold">{c.name}</td>
                  <td className="px-4 py-2.5 font-mono">{c.phone}</td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                    {c.context}
                  </td>
                  {campaign.custom_columns.map((col) => (
                    <td key={col} className="px-4 py-2.5 text-slate-500">
                      {c.custom_fields[col] ?? "—"}
                    </td>
                  ))}
                  <td className="px-4 py-2.5">
                    <ContactStatusBadge status={c.status} />
                  </td>
                  <td className="px-4 py-2.5 text-center font-mono tabular-nums">
                    {c.attempts}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                    {c.duration_sec > 0 ? formatDuration(c.duration_sec) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function CampaignDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-500">
          Loading campaign dialer telemetry...
        </div>
      }
    >
      <CampaignDetailContent />
    </Suspense>
  );
}
