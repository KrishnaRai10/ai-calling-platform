"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Download,
  Edit3,
  Eye,
  Plus,
  Power,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import { hasPermission } from "@/lib/rbac";
import { formatNumber } from "@/lib/validators";
import { usePlatform } from "@/services/platformStore";
import type { Organization, PaginatedResponse } from "@/types";

export default function OrganizationsPage() {
  const {
    currentUser,
    fetchOrganizations,
    exportOrganizationsCsv,
    createOrganization,
    updateOrganization,
    toggleOrganizationStatus,
    softDeleteOrganization,
    restoreOrganization,
    bulkOrganizationAction,
  } = usePlatform();
  const { notify } = useToast();

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(12);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive" | "trashed">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [featureSms, setFeatureSms] = useState(false);
  const [featureTransfer, setFeatureTransfer] = useState(false);
  const [featureMemory, setFeatureMemory] = useState(false);
  const [sortBy, setSortBy] = useState<"created_at" | "name" | "wallet_balance_credits">("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [reloadTick, setReloadTick] = useState(0);
  const [result, setResult] = useState<
    PaginatedResponse<Organization & { agents_count: number }>
  >({
    data: [],
    meta: { current_page: 1, per_page: 12, total: 0, last_page: 1 },
  });

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);

  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formIndustry, setFormIndustry] = useState("Healthcare");
  const [formConcurrency, setFormConcurrency] = useState(3);
  const [formCredits, setFormCredits] = useState(5000);
  const [formSms, setFormSms] = useState(true);
  const [formTransfer, setFormTransfer] = useState(true);
  const [formMemory, setFormMemory] = useState(false);

  const canCreate = hasPermission(currentUser?.role, "organizations.create");
  const canEdit = hasPermission(currentUser?.role, "organizations.edit");
  const canDelete = hasPermission(currentUser?.role, "organizations.delete");
  const canBulk = hasPermission(currentUser?.role, "organizations.bulk");
  const canExport = hasPermission(currentUser?.role, "organizations.export");

  useEffect(() => {
    let cancelled = false;
    void fetchOrganizations({
      page,
      perPage,
      search,
      status,
      dateFrom,
      dateTo,
      featureSms,
      featureTransfer,
      featureMemory,
      sortBy,
      sortDir,
    })
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    fetchOrganizations,
    page,
    perPage,
    search,
    status,
    dateFrom,
    dateTo,
    featureSms,
    featureTransfer,
    featureMemory,
    sortBy,
    sortDir,
    reloadTick,
  ]);

  const openCreateModal = () => {
    setEditingOrg(null);
    setFormName("");
    setFormEmail("");
    setFormIndustry("Healthcare");
    setFormConcurrency(3);
    setFormCredits(5000);
    setFormSms(true);
    setFormTransfer(true);
    setFormMemory(false);
    setModalOpen(true);
  };

  const openEditModal = (org: Organization) => {
    setEditingOrg(org);
    setFormName(org.name);
    setFormEmail(org.contact_email);
    setFormIndustry(org.industry);
    setFormConcurrency(org.concurrency_limit);
    setFormCredits(org.wallet_balance_credits);
    setFormSms(org.features.sms);
    setFormTransfer(org.features.call_transfer);
    setFormMemory(org.features.caller_memory);
    setModalOpen(true);
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingOrg) {
        await updateOrganization(editingOrg.id, {
          name: formName,
          contact_email: formEmail,
          industry: formIndustry,
          concurrency_limit: Number(formConcurrency),
          features: {
            sms: formSms,
            call_transfer: formTransfer,
            caller_memory: formMemory,
          },
        });
        notify({
          title: "Organization updated",
          description: `${formName} configuration saved.`,
          variant: "success",
        });
      } else {
        await createOrganization({
          name: formName,
          contact_email: formEmail,
          industry: formIndustry,
          concurrency_limit: Number(formConcurrency),
          wallet_balance_credits: Number(formCredits),
          features: {
            sms: formSms,
            call_transfer: formTransfer,
            caller_memory: formMemory,
          },
        });
        notify({
          title: "Organization created",
          description: `${formName} provisioned with ${formatNumber(
            formCredits
          )} credits.`,
          variant: "success",
        });
      }
      setModalOpen(false);
      setReloadTick((t) => t + 1);
    } catch (err) {
      notify({
        title: "Action failed",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  const toggleSelectAll = () => {
    const pageIds = result.data.map((o) => o.id);
    const allSelected = pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulk = async (action: "activate" | "deactivate" | "soft_delete") => {
    if (selectedIds.length === 0) return;
    try {
      const count = await bulkOrganizationAction(selectedIds, action);
      setSelectedIds([]);
      setReloadTick((t) => t + 1);
      notify({
        title: `Bulk ${action.replace("_", " ")} complete`,
        description: `Applied to ${count} selected organization(s).`,
        variant: "success",
      });
    } catch (err) {
      notify({
        title: "Action failed",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  const handleExportCsv = async () => {
    try {
      await exportOrganizationsCsv({
        search,
        status,
        dateFrom,
        dateTo,
        featureSms,
        featureTransfer,
        featureMemory,
        sortBy,
        sortDir,
      });
      notify({
        title: "CSV Exported",
        description: "Organizations export downloaded from backend.",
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
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Organizations
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage tenant workspaces, feature entitlements, concurrency caps,
            and credit wallets.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {canExport && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
            >
              <Plus className="h-3.5 w-3.5" />
              New Organization
            </button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
          <div className="relative xl:col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search org name, email, or industry..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as typeof status);
              setPage(1);
              setSelectedIds([]);
            }}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="all">Status: All Active &amp; Inactive</option>
            <option value="active">Status: Active Only</option>
            <option value="inactive">Status: Inactive Only</option>
            <option value="trashed">Status: Soft Deleted</option>
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Created from date"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Created to date"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Features:
            </span>
            <FeatureToggleChip
              label="SMS"
              active={featureSms}
              onClick={() => {
                setFeatureSms((v) => !v);
                setPage(1);
              }}
            />
            <FeatureToggleChip
              label="Call Transfer"
              active={featureTransfer}
              onClick={() => {
                setFeatureTransfer((v) => !v);
                setPage(1);
              }}
            />
            <FeatureToggleChip
              label="Caller Memory"
              active={featureMemory}
              onClick={() => {
                setFeatureMemory((v) => !v);
                setPage(1);
              }}
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Sort:</span>
            <select
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [b, d] = e.target.value.split(":") as [
                  typeof sortBy,
                  typeof sortDir
                ];
                setSortBy(b);
                setSortDir(d);
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs"
            >
              <option value="created_at:desc">Newest First</option>
              <option value="created_at:asc">Oldest First</option>
              <option value="name:asc">Name (A–Z)</option>
              <option value="wallet_balance_credits:desc">
                Highest Wallet Balance
              </option>
            </select>
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {canBulk && selectedIds.length > 0 && status !== "trashed" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-500/10 px-4 py-2.5 text-xs">
          <span className="font-semibold text-indigo-800 dark:text-indigo-200">
            {selectedIds.length} organization(s) selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleBulk("activate")}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700 transition"
            >
              Bulk Activate
            </button>
            <button
              type="button"
              onClick={() => handleBulk("deactivate")}
              className="rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 transition"
            >
              Bulk Deactivate
            </button>
            <button
              type="button"
              onClick={() => handleBulk("soft_delete")}
              className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 transition"
            >
              Bulk Soft Delete
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                {canBulk && (
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={
                        result.data.length > 0 &&
                        result.data.every((o) => selectedIds.includes(o.id))
                      }
                      onChange={toggleSelectAll}
                      aria-label="Select all organizations on page"
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-semibold">Organization</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Features</th>
                <th className="px-4 py-3 font-semibold text-right">
                  Wallet Credits
                </th>
                <th className="px-4 py-3 font-semibold text-center">Agents</th>
                <th className="px-4 py-3 font-semibold text-center">
                  Concurrency
                </th>
                <th className="px-4 py-3 font-semibold">Created</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.data.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-12 text-center text-slate-500 dark:text-slate-400"
                  >
                    No organizations match your current filters.
                  </td>
                </tr>
              ) : (
                result.data.map((org) => (
                  <tr
                    key={org.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                  >
                    {canBulk && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(org.id)}
                          onChange={() => toggleSelectRow(org.id)}
                          aria-label={`Select ${org.name}`}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <Link
                        href={`/organizations/${org.id}`}
                        className="font-semibold text-slate-900 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400"
                      >
                        {org.name}
                      </Link>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {org.contact_email} · {org.industry}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={org.deleted_at ? "trashed" : org.status}
                        label={org.deleted_at ? "Soft Deleted" : undefined}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {org.features.sms && <MiniPill label="SMS" />}
                        {org.features.call_transfer && (
                          <MiniPill label="Transfer" />
                        )}
                        {org.features.caller_memory && (
                          <MiniPill label="Memory" />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatNumber(org.wallet_balance_credits)}
                    </td>
                    <td className="px-4 py-3 text-center tabular-nums">
                      {org.agents_count}
                    </td>
                    <td className="px-4 py-3 text-center font-mono tabular-nums">
                      {org.concurrency_limit} lines
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 tabular-nums">
                      {org.created_at.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={`/organizations/${org.id}`}
                          title="View Details"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Link>
                        {canEdit && !org.deleted_at && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(org)}
                              title="Edit"
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await toggleOrganizationStatus(org.id, org.status);
                                setReloadTick((t) => t + 1);
                                notify({
                                  title: `Organization ${
                                    org.status === "active"
                                      ? "deactivated"
                                      : "activated"
                                  }`,
                                  description: org.name,
                                  variant: "info",
                                });
                              }}
                              title={
                                org.status === "active"
                                  ? "Deactivate"
                                  : "Activate"
                              }
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-amber-600"
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {canDelete && !org.deleted_at && (
                          <button
                            type="button"
                            onClick={async () => {
                              await softDeleteOrganization(org.id);
                              setReloadTick((t) => t + 1);
                              notify({
                                title: "Soft deleted organization",
                                description: `${org.name} moved to Soft Deleted archive.`,
                                variant: "info",
                              });
                            }}
                            title="Soft Delete"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && org.deleted_at && (
                          <button
                            type="button"
                            onClick={async () => {
                              await restoreOrganization(org.id);
                              setReloadTick((t) => t + 1);
                              notify({
                                title: "Organization restored",
                                description: `${org.name} restored to Active.`,
                                variant: "success",
                              });
                            }}
                            title="Restore"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restore
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          currentPage={result.meta.current_page}
          lastPage={result.meta.last_page}
          total={result.meta.total}
          perPage={result.meta.per_page}
          onPageChange={setPage}
          onPerPageChange={(next) => {
            setPerPage(next);
            setPage(1);
          }}
        />
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingOrg ? `Edit ${editingOrg.name}` : "Create Organization"}
        subtitle="Configure workspace identity, dialer concurrency cap, and enabled AI capabilities."
      >
        <form onSubmit={handleSaveOrg} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">
              Organization Name
            </label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Apex Medical Care"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Ops Contact Email
              </label>
              <input
                type="email"
                required
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="ops@company.example.com"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Industry</label>
              <select
                value={formIndustry}
                onChange={(e) => setFormIndustry(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {[
                  "Healthcare",
                  "Logistics",
                  "Fintech",
                  "Real Estate",
                  "Insurance",
                  "E-Commerce",
                  "Home Services",
                  "B2B SaaS",
                ].map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Outbound Concurrency Limit
              </label>
              <input
                type="number"
                min={1}
                max={50}
                required
                value={formConcurrency}
                onChange={(e) => setFormConcurrency(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            {!editingOrg && (
              <div>
                <label className="block text-xs font-medium mb-1">
                  Initial Wallet Credits
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  required
                  value={formCredits}
                  onChange={(e) => setFormCredits(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Platform Feature Flags
            </p>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={formSms}
                onChange={(e) => setFormSms(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              SMS Follow-up Messaging
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={formTransfer}
                onChange={(e) => setFormTransfer(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Live Call Transfer (Warm / Cold SIP Handoff)
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={formMemory}
                onChange={(e) => setFormMemory(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Persistent Caller Memory
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {editingOrg ? "Save Changes" : "Create Organization"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function FeatureToggleChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
        active
          ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
          : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
      }`}
    >
      {label}
    </button>
  );
}

function MiniPill({ label }: { label: string }) {
  return (
    <span className="inline-flex rounded-md bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
      {label}
    </span>
  );
}
