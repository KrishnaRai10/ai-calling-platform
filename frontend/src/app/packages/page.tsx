"use client";

import React, { useEffect, useState } from "react";
import { Edit3, Package, Plus, Power, Search, Trash2 } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import { hasPermission } from "@/lib/rbac";
import { formatCurrency, formatNumber } from "@/lib/validators";
import { usePlatform } from "@/services/platformStore";
import type { CreditPackage, PackagePurchase, PaginatedResponse } from "@/types";

export default function PackagesPage() {
  const {
    currentUser,
    packages,
    createPackage,
    updatePackage,
    deletePackage,
    fetchPurchases,
  } = usePlatform();
  const { notify } = useToast();

  const canManage = hasPermission(currentUser?.role, "packages.manage");
  const canViewPayments = hasPermission(currentUser?.role, "payments.view");

  const [purchasePage, setPurchasePage] = useState(1);
  const [purchaseSearch, setPurchaseSearch] = useState("");
  const [purchases, setPurchases] = useState<PaginatedResponse<PackagePurchase> | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CreditPackage | null>(null);

  const [formName, setFormName] = useState("");
  const [formDesc, setFormDesc] = useState("");
  const [formPrice, setFormPrice] = useState(499);
  const [formCredits, setFormCredits] = useState(5000);
  const [formStatus, setFormStatus] = useState<"active" | "inactive">("active");

  useEffect(() => {
    if (!canViewPayments) return;
    let cancelled = false;
    void fetchPurchases({ page: purchasePage, perPage: 10, search: purchaseSearch })
      .then((res) => {
        if (!cancelled) setPurchases(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canViewPayments, fetchPurchases, purchasePage, purchaseSearch]);

  const openCreate = () => {
    setEditing(null);
    setFormName("");
    setFormDesc("");
    setFormPrice(499);
    setFormCredits(5000);
    setFormStatus("active");
    setModalOpen(true);
  };

  const openEdit = (pkg: CreditPackage) => {
    setEditing(pkg);
    setFormName(pkg.name);
    setFormDesc(pkg.description);
    setFormPrice(pkg.price_usd);
    setFormCredits(pkg.credits);
    setFormStatus(pkg.status);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await updatePackage(editing.id, {
          name: formName,
          description: formDesc,
          price_usd: Number(formPrice),
          credits: Number(formCredits),
          status: formStatus,
        });
        notify({
          title: "Package updated",
          description: `${formName} pricing and credits updated.`,
          variant: "success",
        });
      } else {
        await createPackage({
          name: formName,
          description: formDesc,
          price_usd: Number(formPrice),
          credits: Number(formCredits),
          status: formStatus,
        });
        notify({
          title: "Package created",
          description: `${formName} added to catalog.`,
          variant: "success",
        });
      }
      setModalOpen(false);
    } catch (err) {
      notify({
        title: "Error saving package",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Credit Packages &amp; Purchase History
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Configure prepaid voice credit bundles and inspect organization
            checkout completions.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            New Package
          </button>
        )}
      </div>

      {/* Packages Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {packages.map((pkg) => {
          const perCredit = (pkg.price_usd / Math.max(1, pkg.credits)).toFixed(4);
          return (
            <div
              key={pkg.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                      <Package className="h-4 w-4" />
                    </div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      {pkg.name}
                    </h2>
                  </div>
                  <StatusBadge status={pkg.status} />
                </div>
                <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {pkg.description}
                </p>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-baseline justify-between">
                  <span className="text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums">
                    {formatCurrency(pkg.price_usd)}
                  </span>
                  <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 font-mono">
                    {formatNumber(pkg.credits)} credits
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400 font-mono">
                  ${perCredit} / credit
                </p>

                {canManage && (
                  <div className="mt-3 flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEdit(pkg)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updatePackage(pkg.id, {
                          status: pkg.status === "active" ? "inactive" : "active",
                        })
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                    >
                      <Power className="h-3 w-3" />
                      {pkg.status === "active" ? "Disable" : "Enable"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deletePackage(pkg.id);
                        notify({
                          title: "Package removed",
                          description: pkg.name,
                          variant: "info",
                        });
                      }}
                      className="rounded-lg border border-rose-200 dark:border-rose-900/60 px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      title="Delete package"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Purchase History */}
      {purchases && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Package Purchase History
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Completed Stripe Checkout settlements and credited wallet
                amounts.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search org, package, event ID..."
                value={purchaseSearch}
                onChange={(e) => {
                  setPurchaseSearch(e.target.value);
                  setPurchasePage(1);
                }}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Purchase ID</th>
                  <th className="px-4 py-3 font-semibold">Organization</th>
                  <th className="px-4 py-3 font-semibold">Package</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold text-right">Credits</th>
                  <th className="px-4 py-3 font-semibold">Stripe Event ID</th>
                  <th className="px-4 py-3 font-semibold">Idempotency Hits</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {purchases.data.map((pur) => (
                  <tr key={pur.id}>
                    <td className="px-4 py-3 font-mono">{pur.id}</td>
                    <td className="px-4 py-3 font-semibold">
                      {pur.organization_name}
                    </td>
                    <td className="px-4 py-3">{pur.package_name}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {formatCurrency(pur.amount_usd)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-emerald-600 dark:text-emerald-400">
                      +{formatNumber(pur.credits_added)}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500">
                      {pur.stripe_event_id}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {pur.idempotency_hits > 0 ? (
                        <span className="rounded bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 text-amber-700 dark:text-amber-300">
                          {pur.idempotency_hits} blocked replay(s)
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-500 tabular-nums">
                      {pur.created_at.slice(0, 16).replace("T", " ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            currentPage={purchases.meta.current_page}
            lastPage={purchases.meta.last_page}
            total={purchases.meta.total}
            perPage={purchases.meta.per_page}
            onPageChange={setPurchasePage}
          />
        </div>
      )}

      {/* Create / Edit Package Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Create Credit Package"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">
              Package Name
            </label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="e.g. Growth Fleet 5K"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              Description
            </label>
            <textarea
              rows={2}
              required
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Price (USD)
              </label>
              <input
                type="number"
                min={1}
                step="0.01"
                required
                value={formPrice}
                onChange={(e) => setFormPrice(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Credits Given
              </label>
              <input
                type="number"
                min={100}
                step={100}
                required
                value={formCredits}
                onChange={(e) => setFormCredits(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Status</label>
              <select
                value={formStatus}
                onChange={(e) =>
                  setFormStatus(e.target.value as "active" | "inactive")
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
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
              {editing ? "Save Changes" : "Create Package"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
