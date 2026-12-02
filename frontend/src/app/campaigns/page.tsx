"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Pause,
  Play,
  Plus,
  Search,
  Square,
  Upload,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";
import { CampaignStatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import type { CampaignProgressCounts } from "@/lib/apiClient";
import { getCampaignStatusCounts } from "@/lib/domainEngine";
import { hasPermission } from "@/lib/rbac";
import {
  CAMPAIGN_MAX_CONTACTS,
  exportToCsv,
  isValidE164,
  normalizePhone,
  parseContactSpreadsheet,
  type ContactListValidationResult,
  type RawContactRow,
} from "@/lib/validators";
import { usePlatform } from "@/services/platformStore";
import type { Campaign, CampaignStatus, PaginatedResponse } from "@/types";

type CampaignRow = Campaign & { progress?: CampaignProgressCounts };

export default function CampaignsPage() {
  const {
    currentUser,
    allOrganizations,
    allAgents,
    fetchCampaigns,
    getBusyAgentCampaign,
    preflightContacts,
    createCampaign,
    controlCampaign,
    exportCampaignReport,
  } = usePlatform();
  const { notify } = useToast();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [organizationId, setOrganizationId] = useState("all");
  const [status, setStatus] = useState<"all" | CampaignStatus>("all");
  const [reloadTick, setReloadTick] = useState(0);
  const [result, setResult] = useState<PaginatedResponse<CampaignRow>>({
    data: [],
    meta: { current_page: 1, per_page: 10, total: 0, last_page: 1 },
  });

  // Create Campaign Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [campName, setCampName] = useState("");
  const [campOrgId, setCampOrgId] = useState("");
  const [campAgentId, setCampAgentId] = useState("");
  const [outboundNumber, setOutboundNumber] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [rawRows, setRawRows] = useState<RawContactRow[]>([]);

  const canCreate = hasPermission(currentUser?.role, "campaigns.create");
  const canControl = hasPermission(currentUser?.role, "campaigns.control");
  const canExport = hasPermission(currentUser?.role, "campaigns.export");

  const activeOrgs = useMemo(
    () =>
      allOrganizations.filter(
        (o) => o.deleted_at === null && o.status === "active"
      ),
    [allOrganizations]
  );

  useEffect(() => {
    let cancelled = false;
    void fetchCampaigns({
      page,
      perPage: 10,
      search,
      organizationId,
      status,
    })
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fetchCampaigns, page, search, organizationId, status, reloadTick]);

  const orgAgents = useMemo(
    () =>
      allAgents.filter(
        (a) =>
          a.organization_id === campOrgId &&
          a.status === "active" &&
          (a.direction === "outbound" || a.direction === "both")
      ),
    [allAgents, campOrgId]
  );

  const validation: ContactListValidationResult | null = useMemo(() => {
    if (!campOrgId || rawRows.length === 0) return null;
    return preflightContacts(campOrgId, rawRows);
  }, [campOrgId, rawRows, preflightContacts]);

  const openCreateModal = () => {
    const defaultOrg = activeOrgs[0];
    setCampName("");
    setCampOrgId(defaultOrg?.id ?? "");
    const candidates = allAgents.filter(
      (a) =>
        a.organization_id === defaultOrg?.id &&
        a.status === "active" &&
        (a.direction === "outbound" || a.direction === "both")
    );
    const freeAgent = candidates.find((a) => !getBusyAgentCampaign(a.id));
    setCampAgentId(freeAgent?.id ?? candidates[0]?.id ?? "");
    setOutboundNumber(
      freeAgent?.phone_number ?? candidates[0]?.phone_number ?? "+14155550199"
    );
    setUploadedFileName("");
    setRawRows([]);
    setCreateOpen(true);
  };

  const handleOrgChange = (nextOrgId: string) => {
    setCampOrgId(nextOrgId);
    const candidates = allAgents.filter(
      (a) =>
        a.organization_id === nextOrgId &&
        a.status === "active" &&
        (a.direction === "outbound" || a.direction === "both")
    );
    const freeAgent = candidates.find((a) => !getBusyAgentCampaign(a.id));
    const chosen = freeAgent ?? candidates[0];
    setCampAgentId(chosen?.id ?? "");
    setOutboundNumber(chosen?.phone_number ?? "+14155550199");
  };

  const handleAgentChange = (nextAgentId: string) => {
    setCampAgentId(nextAgentId);
    const agt = allAgents.find((a) => a.id === nextAgentId);
    if (agt) setOutboundNumber(agt.phone_number);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseContactSpreadsheet(file);
      setUploadedFileName(file.name);
      setRawRows(parsed);
      notify({
        title: "Contact spreadsheet parsed",
        description: `Loaded ${parsed.length} rows from ${file.name}.`,
        variant: "info",
      });
    } catch (err) {
      notify({
        title: "Failed to parse file",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  const handleLoadDemoRows = () => {
    // Includes valid E.164, duplicate, invalid format, and optionally an active-campaign conflict if org 0
    const activeConflictPhone =
      result.data.find((c) => c.organization_id === campOrgId && (c.status === "running" || c.status === "paused"))
        ?.contacts[0]?.phone ?? "+14155550999";

    const demo: RawContactRow[] = [
      {
        rowNumber: 2,
        phone: "+14155550211",
        name: "Elena Rostova",
        context: "Q4 enterprise contract renewal",
        custom_fields: { tier: "Enterprise", region: "US-West" },
      },
      {
        rowNumber: 3,
        phone: "+14155550212",
        name: "Marcus Vance",
        context: "Annual support check-in",
        custom_fields: { tier: "Growth", region: "US-East" },
      },
      {
        rowNumber: 4,
        phone: "+1 415 555 0211",
        name: "Elena Duplicate",
        context: "Duplicate number test",
        custom_fields: { tier: "Enterprise", region: "US-West" },
      },
      {
        rowNumber: 5,
        phone: "415-555-0299",
        name: "Missing Country Plus",
        context: "Invalid E.164 test",
        custom_fields: { tier: "Starter", region: "US-Central" },
      },
      {
        rowNumber: 6,
        phone: activeConflictPhone,
        name: "Active Campaign Conflict",
        context: "Should block if active in same org",
        custom_fields: { tier: "Enterprise", region: "US-East" },
      },
      {
        rowNumber: 7,
        phone: "+16465550344",
        name: "Priya Nair",
        context: "Demo scheduling confirmation",
        custom_fields: { tier: "Enterprise", region: "US-East" },
      },
      {
        rowNumber: 8,
        phone: "+13125550455",
        name: "Liam O'Connor",
        context: "Billing card expiration reminder",
        custom_fields: { tier: "Growth", region: "US-Central" },
      },
      {
        rowNumber: 9,
        phone: "+442079460192",
        name: "Sophie Laurent",
        context: "UK onboarding follow-up",
        custom_fields: { tier: "Enterprise", region: "EU-West" },
      },
    ];
    setUploadedFileName("demo-outbound-contacts.csv");
    setRawRows(demo);
  };

  const handleDownloadSampleCsv = () => {
    exportToCsv(
      "callforce-sample-contacts.csv",
      ["phone", "name", "context", "account_tier", "region"],
      [
        ["+14155550111", "Jordan Patel", "Renewal quote follow-up", "Enterprise", "US-West"],
        ["+16465550122", "Taylor Chen", "Appointment reminder", "Growth", "US-East"],
        ["+442079460991", "Morgan Brooks", "UK onboarding call", "Enterprise", "EU-West"],
      ]
    );
  };

  const handleLaunchCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedOutbound = normalizePhone(outboundNumber);
    if (!isValidE164(cleanedOutbound)) {
      notify({
        title: "Invalid Outbound Number",
        description: "Outbound caller ID must be E.164 format (e.g. +14155550199).",
        variant: "error",
      });
      return;
    }
    if (!validation || validation.validContacts.length === 0) {
      notify({
        title: "No Valid Contacts",
        description: "Upload a CSV/Excel file with at least one valid E.164 contact.",
        variant: "error",
      });
      return;
    }
    try {
      const created = await createCampaign({
        name: campName,
        organizationId: campOrgId,
        agentId: campAgentId,
        outboundNumber: cleanedOutbound,
        contacts: validation.validContacts,
        customColumns: validation.customColumns,
      });
      setCreateOpen(false);
      setReloadTick((t) => t + 1);
      notify({
        title: "Outbound Campaign Launched",
        description: `${created.name} dialing ${validation.validContacts.length} contacts (concurrency ${created.concurrency_limit}).`,
        variant: "success",
      });
    } catch (err) {
      notify({
        title: "Launch blocked",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  const handleExportCampaign = async (camp: CampaignRow, format: "csv" | "xlsx") => {
    try {
      await exportCampaignReport(camp.id, format);
      notify({
        title: `Exported ${format.toUpperCase()} Report`,
        description: `${camp.name} report downloaded from backend.`,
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

  const selectedAgentBusy = campAgentId
    ? getBusyAgentCampaign(campAgentId)
    : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Outbound Calling Campaigns
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Queued dialer orchestration with per-org concurrency limits, agent
            exclusivity locks, and live contact telemetry.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Launch Campaign
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search campaign, org, agent, number..."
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
            setPage(1);
          }}
          aria-label="Filter by organization"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="all">All Organizations</option>
          {allOrganizations
            .filter((o) => o.deleted_at === null)
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
        </select>

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as typeof status);
            setPage(1);
          }}
          aria-label="Filter by campaign status"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="all">Status: All</option>
          <option value="running">Running</option>
          <option value="paused">Paused</option>
          <option value="completed">Completed</option>
          <option value="stopped">Stopped</option>
        </select>
      </div>

      {/* Campaigns Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Campaign</th>
                <th className="px-4 py-3 font-semibold">Agent &amp; Caller ID</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Live Progress</th>
                <th className="px-4 py-3 font-semibold text-center">
                  Concurrency
                </th>
                <th className="px-4 py-3 font-semibold text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.data.map((camp) => {
                const counts = camp.progress ?? getCampaignStatusCounts(camp.contacts);
                const total = camp.progress?.total ?? camp.contacts.length;
                const finished =
                  counts.ended +
                  counts.declined +
                  counts.unanswered +
                  counts.failed +
                  counts.cancelled;
                const pct = Math.round((finished / Math.max(1, total)) * 100);
                const inFlight = counts.dialing + counts.in_progress;

                return (
                  <tr
                    key={camp.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <Link
                        href={`/campaigns/${camp.id}`}
                        className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        {camp.name}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        {camp.organization_name}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{camp.agent_name}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {camp.outbound_number}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <CampaignStatusBadge status={camp.status} />
                    </td>
                    <td className="px-4 py-3 min-w-[200px]">
                      <div className="flex justify-between text-[11px] mb-1 tabular-nums">
                        <span>
                          {finished}/{total} done
                          {inFlight > 0 && (
                            <span className="ml-1.5 text-indigo-600 dark:text-indigo-400 font-semibold">
                              ({inFlight} active)
                            </span>
                          )}
                        </span>
                        <span className="font-semibold">{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            camp.status === "stopped"
                              ? "bg-rose-500"
                              : camp.status === "paused"
                              ? "bg-amber-500"
                              : "bg-indigo-600"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center font-mono tabular-nums">
                      {inFlight}/{camp.concurrency_limit}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        {canControl && camp.status === "running" && (
                          <button
                            type="button"
                            onClick={async () => {
                              await controlCampaign(camp.id, "pause");
                              setReloadTick((t) => t + 1);
                              notify({
                                title: "Campaign Paused",
                                description: camp.name,
                                variant: "info",
                              });
                            }}
                            title="Pause"
                            className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-500/10 px-2 py-1 text-amber-700 dark:text-amber-300 hover:bg-amber-100"
                          >
                            <Pause className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canControl && camp.status === "paused" && (
                          <button
                            type="button"
                            onClick={async () => {
                              await controlCampaign(camp.id, "resume");
                              setReloadTick((t) => t + 1);
                              notify({
                                title: "Campaign Resumed",
                                description: camp.name,
                                variant: "success",
                              });
                            }}
                            title="Resume"
                            className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-1 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100"
                          >
                            <Play className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canControl &&
                          (camp.status === "running" ||
                            camp.status === "paused") && (
                            <button
                              type="button"
                              onClick={async () => {
                                await controlCampaign(camp.id, "stop");
                                setReloadTick((t) => t + 1);
                                notify({
                                  title: "Campaign Stopped",
                                  description:
                                    "Remaining queued contacts marked as cancelled.",
                                  variant: "info",
                                });
                              }}
                              title="Stop Campaign"
                              className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-500/10 px-2 py-1 text-rose-700 dark:text-rose-300 hover:bg-rose-100"
                            >
                              <Square className="h-3.5 w-3.5" />
                            </button>
                          )}
                        {canExport && (
                          <button
                            type="button"
                            onClick={() => handleExportCampaign(camp, "csv")}
                            title="Download CSV Report"
                            className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          currentPage={result.meta.current_page}
          lastPage={result.meta.last_page}
          total={result.meta.total}
          perPage={result.meta.per_page}
          onPageChange={setPage}
        />
      </div>

      {/* Create Campaign Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Launch Outbound Calling Campaign"
        subtitle={`Upload CSV/Excel contacts (E.164 validated, de-duplicated, max ${CAMPAIGN_MAX_CONTACTS} contacts).`}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleLaunchCampaign} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Campaign Name</label>
              <input
                type="text"
                required
                value={campName}
                onChange={(e) => setCampName(e.target.value)}
                placeholder="e.g. December VIP Renewal Wave"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Organization</label>
              <select
                value={campOrgId}
                onChange={(e) => handleOrgChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {activeOrgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} (max {o.concurrency_limit} concurrent)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">
                Outbound Voice Agent
              </label>
              <select
                value={campAgentId}
                onChange={(e) => handleAgentChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {orgAgents.map((a) => {
                  const busy = getBusyAgentCampaign(a.id);
                  return (
                    <option key={a.id} value={a.id} disabled={Boolean(busy)}>
                      {a.name} {busy ? `(BUSY: ${busy.name})` : "(Available)"}
                    </option>
                  );
                })}
              </select>
              {selectedAgentBusy && (
                <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                  Locked: already running &ldquo;{selectedAgentBusy.name}&rdquo;
                  (1 active campaign per agent rule).
                </p>
              )}
            </div>

            <div>
              <label className="block font-medium mb-1">
                Outbound Caller Number (E.164)
              </label>
              <input
                type="text"
                required
                value={outboundNumber}
                onChange={(e) => setOutboundNumber(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          {/* CSV / Excel Upload Box */}
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Contact List (.csv, .xlsx, .xls)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadSampleCsv}
                  className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Sample CSV
                </button>
                <button
                  type="button"
                  onClick={handleLoadDemoRows}
                  className="rounded-lg bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                >
                  Load Demo Batch (with Validation Tests)
                </button>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 transition">
              <Upload className="h-4 w-4 text-slate-500" />
              <span>
                {uploadedFileName
                  ? `Loaded: ${uploadedFileName} (${rawRows.length} rows)`
                  : "Click to upload CSV or Excel spreadsheet (phone, name, context + custom columns)"}
              </span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>

            {validation && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  <StatBox
                    label="Valid Ready"
                    value={validation.validContacts.length}
                    tone="emerald"
                  />
                  <StatBox
                    label="Invalid E.164"
                    value={validation.invalidRows.length}
                    tone="rose"
                  />
                  <StatBox
                    label="Duplicates"
                    value={validation.duplicateRows.length}
                    tone="amber"
                  />
                  <StatBox
                    label="Blocked Active"
                    value={validation.blockedActiveRows.length}
                    tone="rose"
                  />
                </div>

                {validation.customColumns.length > 0 && (
                  <p className="text-[11px] text-slate-500">
                    Custom columns detected:{" "}
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {validation.customColumns.join(", ")}
                    </span>
                  </p>
                )}

                {(validation.invalidRows.length > 0 ||
                  validation.duplicateRows.length > 0 ||
                  validation.blockedActiveRows.length > 0) && (
                  <div className="max-h-28 overflow-y-auto rounded-lg bg-slate-50 dark:bg-slate-950 p-2 space-y-1 text-[11px]">
                    {[
                      ...validation.invalidRows,
                      ...validation.duplicateRows,
                      ...validation.blockedActiveRows,
                    ].map((rej, idx) => (
                      <div
                        key={idx}
                        className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400"
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        <span>
                          Row {rej.rowNumber} ({rej.phone}): {rej.detail}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                Boolean(selectedAgentBusy) ||
                !validation ||
                validation.validContacts.length === 0
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-40 disabled:pointer-events-none"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Start Queued Dialer ({validation?.validContacts.length ?? 0})
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function StatBox({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "emerald" | "rose" | "amber";
}) {
  const cls =
    tone === "emerald"
      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
      : tone === "rose"
      ? "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400"
      : "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300";

  return (
    <div className={`rounded-lg px-2 py-1.5 ${cls}`}>
      <p className="text-sm font-bold font-mono">{value}</p>
      <p className="text-[10px] font-medium">{label}</p>
    </div>
  );
}
