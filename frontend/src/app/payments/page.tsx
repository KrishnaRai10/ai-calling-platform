"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { Modal } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";
import { useToast } from "@/components/ToastProvider";
import { hasPermission } from "@/lib/rbac";
import { formatCurrency, formatNumber } from "@/lib/validators";
import { usePlatform } from "@/services/platformStore";
import type { PackagePurchase, PaginatedResponse } from "@/types";

interface WebhookTestLog {
  timestamp: string;
  eventId: string;
  sessionId: string;
  organizationId: string;
  packageId: string;
  credited: boolean;
  idempotentReplay: boolean;
  message: string;
}

function PaymentsContent() {
  const searchParams = useSearchParams();
  const initialOrg = searchParams.get("org") ?? "";

  const {
    currentUser,
    allOrganizations,
    packages,
    gatewayConfig,
    fetchPurchases,
    createStripeCheckout,
    replayStripeWebhook,
    updateGatewayKeys,
  } = usePlatform();
  const { notify } = useToast();

  const activeOrgs = allOrganizations.filter((o) => o.deleted_at === null);
  const activePackages = packages.filter((p) => p.status === "active");

  const [selectedOrgId, setSelectedOrgId] = useState(
    initialOrg && activeOrgs.some((o) => o.id === initialOrg)
      ? initialOrg
      : activeOrgs[0]?.id ?? ""
  );
  const [selectedPkgId, setSelectedPkgId] = useState(
    activePackages[1]?.id ?? activePackages[0]?.id ?? ""
  );
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [creatingCheckout, setCreatingCheckout] = useState(false);
  const [pendingSession, setPendingSession] = useState<{
    sessionId: string;
    checkoutUrl: string;
    purchaseId: string;
  } | null>(null);
  const [webhookLogs, setWebhookLogs] = useState<WebhookTestLog[]>([]);

  const [keysModalOpen, setKeysModalOpen] = useState(false);
  const [pubKeyInput, setPubKeyInput] = useState("");
  const [secKeyInput, setSecKeyInput] = useState("");
  const [whSecretInput, setWhSecretInput] = useState("");

  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);
  const [purchases, setPurchases] = useState<PaginatedResponse<PackagePurchase>>({
    data: [],
    meta: { current_page: 1, per_page: 8, total: 0, last_page: 1 },
  });

  const canCheckout = hasPermission(currentUser?.role, "payments.checkout");
  const canManageKeys = hasPermission(currentUser?.role, "payments.keys_manage");

  useEffect(() => {
    if (!selectedOrgId && activeOrgs[0]?.id) {
      setSelectedOrgId(
        initialOrg && activeOrgs.some((o) => o.id === initialOrg)
          ? initialOrg
          : activeOrgs[0].id
      );
    }
  }, [activeOrgs, initialOrg, selectedOrgId]);

  useEffect(() => {
    if (!selectedPkgId && activePackages[0]?.id) {
      setSelectedPkgId(activePackages[1]?.id ?? activePackages[0].id);
    }
  }, [activePackages, selectedPkgId]);

  useEffect(() => {
    let cancelled = false;
    void fetchPurchases({ page, perPage: 8 })
      .then((res) => {
        if (!cancelled) setPurchases(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fetchPurchases, page, reloadTick]);

  const selectedOrg = activeOrgs.find((o) => o.id === selectedOrgId);
  const selectedPkg = activePackages.find((p) => p.id === selectedPkgId);

  const openStripeCheckout = async () => {
    if (!selectedOrg || !selectedPkg) return;
    setCreatingCheckout(true);
    try {
      const res = await createStripeCheckout({
        organizationId: selectedOrg.id,
        packageId: selectedPkg.id,
      });
      setPendingSession({
        sessionId: res.checkout_session_id,
        checkoutUrl: res.checkout_url,
        purchaseId: res.purchase.id,
      });
      setReloadTick((t) => t + 1);
      setCheckoutOpen(true);
      notify({
        title: "Shareable Payment Link Created",
        description: "Share the checkout link with the organization to complete payment.",
        variant: "success",
      });
    } catch (err) {
      notify({
        title: "Failed to create checkout link",
        description: (err as Error).message,
        variant: "error",
      });
    } finally {
      setCreatingCheckout(false);
    }
  };

  const handleCopyCheckoutLink = async () => {
    if (!pendingSession?.checkoutUrl) return;
    try {
      await navigator.clipboard.writeText(pendingSession.checkoutUrl);
      notify({
        title: "Payment link copied",
        description: "Share this link with the organization to pay.",
        variant: "success",
      });
    } catch {
      notify({
        title: "Copy failed",
        description: "Please copy the URL manually from the input field.",
        variant: "error",
      });
    }
  };

  const handleReplayWebhook = async (log: WebhookTestLog) => {
    try {
      const outcome = await replayStripeWebhook({
        eventId: log.eventId,
        sessionId: log.sessionId,
        organizationId: log.organizationId,
        packageId: log.packageId,
      });
      setWebhookLogs((prev) => [
        {
          timestamp: new Date().toISOString(),
          eventId: log.eventId,
          sessionId: log.sessionId,
          organizationId: log.organizationId,
          packageId: log.packageId,
          credited: outcome.credited,
          idempotentReplay: outcome.idempotentReplay,
          message: outcome.message,
        },
        ...prev,
      ]);
      notify({
        title: outcome.idempotentReplay
          ? "Idempotency Guard Triggered"
          : "Webhook Credited",
        description: outcome.message,
        variant: outcome.idempotentReplay ? "info" : "success",
      });
    } catch (err) {
      notify({
        title: "Replay failed",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  const handleRotateKeys = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateGatewayKeys({
        publishableKey: pubKeyInput,
        secretKey: secKeyInput,
        webhookSecret: whSecretInput,
      });
      setPubKeyInput("");
      setSecKeyInput("");
      setWhSecretInput("");
      setKeysModalOpen(false);
      notify({
        title: "Encrypted gateway keys rotated",
        description: "New Stripe credentials encrypted and masked in UI.",
        variant: "success",
      });
    } catch (err) {
      notify({
        title: "Failed to rotate keys",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Payments, Webhook Idempotency &amp; Gateway Keys
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Simulate Stripe Test Mode package checkouts, verify duplicate-webhook
          protection, and manage encrypted gateway secrets.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left 2 cols: Stripe Checkout + Idempotency Lab */}
        <div className="xl:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <CreditCard className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Stripe Test Mode Checkout &amp; Webhook Replay Lab
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Completing a checkout fires{" "}
                  <code className="font-mono">checkout.session.completed</code>.
                  Replaying the same event proves single-credit idempotency.
                </p>
              </div>
            </div>
            <span className="rounded-full bg-amber-50 dark:bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              TEST MODE
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Target Organization
              </label>
              <select
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {activeOrgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({formatNumber(o.wallet_balance_credits)} credits)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5">
                Credit Package
              </label>
              <select
                value={selectedPkgId}
                onChange={(e) => setSelectedPkgId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {activePackages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatCurrency(p.price_usd)} (
                    {formatNumber(p.credits)} credits)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedOrg && selectedPkg && (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-xs">
              <div className="space-y-0.5">
                <p className="text-slate-500 dark:text-slate-400">
                  Selected Wallet:{" "}
                  <strong className="text-slate-900 dark:text-white font-mono">
                    {formatNumber(selectedOrg.wallet_balance_credits)} credits
                  </strong>{" "}
                  → After payment:{" "}
                  <strong className="text-emerald-600 dark:text-emerald-400 font-mono">
                    {formatNumber(
                      selectedOrg.wallet_balance_credits + selectedPkg.credits
                    )}{" "}
                    credits
                  </strong>
                </p>
              </div>
              {canCheckout && (
                <button
                  type="button"
                  disabled={creatingCheckout}
                  onClick={openStripeCheckout}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition"
                >
                  <Zap className="h-3.5 w-3.5" />
                  {creatingCheckout
                    ? "Creating Payment Link..."
                    : "Pay via Stripe (Create Link)"}
                </button>
              )}
            </div>
          )}

          {/* Webhook Delivery Log & Replay Tester */}
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Webhook Delivery Trace (Idempotency Verifier)
            </h3>
            {webhookLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center text-xs text-slate-500">
                Complete a test checkout above, then click{" "}
                <strong>Replay Same Webhook</strong> to verify duplicate
                deliveries do not double-credit the wallet.
              </div>
            ) : (
              <div className="space-y-2">
                {webhookLogs.map((log, i) => (
                  <div
                    key={`${log.eventId}_${i}`}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                      log.idempotentReplay
                        ? "border-amber-200 bg-amber-50/70 dark:border-amber-800/60 dark:bg-amber-500/10"
                        : "border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-500/10"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {log.message}
                      </p>
                      <p className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        event={log.eventId} · session={log.sessionId}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReplayWebhook(log)}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Replay Same Webhook
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Col: Encrypted Gateway Keys */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                  <KeyRound className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Gateway Credentials
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {gatewayConfig.encryption_algorithm}
                  </p>
                </div>
              </div>
              <ShieldCheck className="h-5 w-5 text-emerald-500" />
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 text-xs">
              <div>
                <p className="text-[11px] text-slate-500">Publishable Key</p>
                <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {gatewayConfig.publishable_key_masked}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">
                  Secret Key (Encrypted, Write-Only)
                </p>
                <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {gatewayConfig.secret_key_masked}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">
                  Webhook Signing Secret (Encrypted)
                </p>
                <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                  {gatewayConfig.webhook_secret_masked}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Full secret keys are encrypted at rest and never returned by API
              responses or displayed in the admin panel.
            </p>
          </div>

          {canManageKeys ? (
            <button
              type="button"
              onClick={() => setKeysModalOpen(true)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Rotate Encrypted Stripe Keys
            </button>
          ) : (
            <div className="flex items-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-[11px] text-slate-500">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              Key rotation restricted to Super Admin.
            </div>
          )}
        </div>
      </div>

      {/* Recent Payments Ledger */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-semibold">
            Recent Checkout &amp; Webhook Settlements
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Organization</th>
                <th className="px-4 py-3 font-semibold">Package</th>
                <th className="px-4 py-3 font-semibold text-right">Amount</th>
                <th className="px-4 py-3 font-semibold text-right">Credits</th>
                <th className="px-4 py-3 font-semibold">Stripe Event ID</th>
                <th className="px-4 py-3 font-semibold">Replay Test</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {purchases.data.map((pur) => (
                <tr key={pur.id}>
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
                  <td className="px-4 py-3">
                    {canCheckout && (
                      <button
                        type="button"
                        onClick={() =>
                          handleReplayWebhook({
                            timestamp: pur.created_at,
                            eventId: pur.stripe_event_id,
                            sessionId: pur.stripe_session_id,
                            organizationId: pur.organization_id,
                            packageId: pur.package_id,
                            credited: true,
                            idempotentReplay: false,
                            message: "",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Replay ({pur.idempotency_hits})
                      </button>
                    )}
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
          onPageChange={setPage}
        />
      </div>

      {/* Shareable Stripe Checkout Link Modal */}
      <Modal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Shareable Stripe Checkout Link"
        subtitle="Send this link to the organization to enter their billing & card details and complete payment."
      >
        {selectedOrg && selectedPkg && pendingSession && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Organization</span>
                <span className="font-semibold">{selectedOrg.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Package</span>
                <span className="font-semibold">{selectedPkg.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Credits to Credit</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  +{formatNumber(selectedPkg.credits)}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 dark:border-slate-800 pt-2">
                <span className="font-semibold">Total Due</span>
                <span className="text-sm font-bold font-mono">
                  {formatCurrency(selectedPkg.price_usd)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium">
                Shareable Payment Link (Status: Pending)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={pendingSession.checkoutUrl}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleCopyCheckoutLink}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
              </div>
            </div>

            <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10 p-3 font-mono text-[11px] text-indigo-800 dark:text-indigo-300 space-y-1">
              <p>purchase_id: #{pendingSession.purchaseId}</p>
              <p>session_id: {pendingSession.sessionId}</p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-semibold"
              >
                Close
              </button>
              <a
                href={pendingSession.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Checkout Page
              </a>
            </div>
          </div>
        )}
      </Modal>

      {/* Key Rotation Modal */}
      <Modal
        open={keysModalOpen}
        onClose={() => setKeysModalOpen(false)}
        title="Rotate Encrypted Stripe Credentials"
        subtitle="Leave any field blank to keep the existing encrypted secret."
      >
        <form onSubmit={handleRotateKeys} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">
              New Publishable Key
            </label>
            <input
              type="text"
              value={pubKeyInput}
              onChange={(e) => setPubKeyInput(e.target.value)}
              placeholder="pk_test_..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              New Secret Key
            </label>
            <input
              type="password"
              value={secKeyInput}
              onChange={(e) => setSecKeyInput(e.target.value)}
              placeholder="sk_test_..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">
              New Webhook Signing Secret
            </label>
            <input
              type="password"
              value={whSecretInput}
              onChange={(e) => setWhSecretInput(e.target.value)}
              placeholder="whsec_..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setKeysModalOpen(false)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Encrypt &amp; Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-500">
          Loading payment gateway console...
        </div>
      }
    >
      <PaymentsContent />
    </Suspense>
  );
}
