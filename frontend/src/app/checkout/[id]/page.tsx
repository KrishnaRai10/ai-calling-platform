"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { formatCurrency, formatNumber } from "@/lib/validators";

interface PublicCheckoutData {
  id: number;
  status: "pending" | "completed" | "failed";
  amount_cents: number;
  currency: string;
  credits_awarded: number;
  checkout_session_id: string;
  paid_at: string | null;
  organization: {
    id: number;
    name: string;
    email: string;
  };
  package: {
    id: number;
    name: string;
    description: string | null;
  };
}

function PublicCheckoutContent() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const purchaseId = params?.id ?? "";
  const sessionId = searchParams.get("session_id") ?? "";

  const [checkout, setCheckout] = useState<PublicCheckoutData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [customerEmail, setCustomerEmail] = useState("");
  const [cardholderName, setCardholderName] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [paidSuccess, setPaidSuccess] = useState(false);

  useEffect(() => {
    if (!purchaseId || !sessionId) {
      setError("Invalid or incomplete payment link.");
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetch(
      `/api/v1/checkout/${encodeURIComponent(purchaseId)}?session_id=${encodeURIComponent(sessionId)}`,
      { headers: { Accept: "application/json" } }
    )
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.message || "Invalid or expired checkout link.");
        }
        if (!cancelled) {
          const data = body.data as PublicCheckoutData;
          setCheckout(data);
          setCustomerEmail(data.organization?.email ?? "");
          if (data.status === "completed") {
            setPaidSuccess(true);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Checkout not found.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [purchaseId, sessionId]);

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkout) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/v1/checkout/${encodeURIComponent(purchaseId)}/pay`,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            session_id: sessionId,
            customer_email: customerEmail.trim(),
            cardholder_name: cardholderName.trim(),
            card_number: cardNumber.trim(),
            card_expiry: cardExpiry.trim(),
            card_cvc: cardCvc.trim(),
          }),
        }
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        const firstErr = body?.errors
          ? (Object.values(body.errors).flat()[0] as string)
          : undefined;
        throw new Error(firstErr || body?.message || "Payment failed.");
      }
      setPaidSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090d16] text-sm text-slate-500">
        Loading secure checkout...
      </div>
    );
  }

  if (!checkout && error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090d16] p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Checkout Link Unavailable
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">{error}</p>
        </div>
      </div>
    );
  }

  if (!checkout) return null;

  const amountUsd = checkout.amount_cents / 100;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d16] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        {/* Left Order Summary */}
        <div className="lg:col-span-2 bg-slate-900 text-white p-6 sm:p-8 flex flex-col justify-between">
          <div className="space-y-6">
            <div className="flex items-center gap-2.5">
              <BrandLogo compact />
              <div>
                <span className="text-sm font-bold tracking-tight">
                  Call Force AI
                </span>
                <span className="block text-[10px] text-indigo-300">
                  Organization Billing Checkout
                </span>
              </div>
            </div>

            <div>
              <p className="text-xs text-slate-400">Pay to Call Force AI</p>
              <p className="mt-1 text-3xl font-bold font-mono tabular-nums">
                {formatCurrency(amountUsd)}
              </p>
              <p className="mt-1 text-xs text-emerald-400 font-medium">
                +{formatNumber(checkout.credits_awarded)} AI Calling Credits
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/5 p-4 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Organization</span>
                <span className="font-semibold text-right">
                  {checkout.organization.name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-400">Package</span>
                <span className="font-semibold text-right">
                  {checkout.package.name}
                </span>
              </div>
              {checkout.package.description && (
                <p className="pt-2 border-t border-white/10 text-[11px] text-slate-300 leading-relaxed">
                  {checkout.package.description}
                </p>
              )}
            </div>
          </div>

          <div className="mt-8 flex items-center gap-2 text-[11px] text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>
              Secured checkout session{" "}
              <code className="font-mono text-slate-300">
                {checkout.checkout_session_id.slice(0, 18)}...
              </code>
            </span>
          </div>
        </div>

        {/* Right Payment Form or Success Receipt */}
        <div className="lg:col-span-3 p-6 sm:p-8 flex flex-col justify-center">
          {paidSuccess ? (
            <div className="text-center space-y-4 py-6">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  Payment Successful
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {formatNumber(checkout.credits_awarded)} credits have been
                  added to <strong>{checkout.organization.name}</strong>&apos;s
                  wallet.
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 text-xs space-y-1.5 text-left">
                <div className="flex justify-between">
                  <span className="text-slate-500">Purchase ID</span>
                  <span className="font-mono">#{checkout.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount Paid</span>
                  <span className="font-mono font-semibold">
                    {formatCurrency(amountUsd)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Status</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Completed
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handlePay} className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  Pay with Card
                </h1>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 dark:bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  <Sparkles className="h-3 w-3" />
                  Test Mode
                </span>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1">
                  Billing Email
                </label>
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="billing@organization.com"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Cardholder Name
                </label>
                <input
                  type="text"
                  required
                  value={cardholderName}
                  onChange={(e) => setCardholderName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">
                  Card Number
                </label>
                <div className="relative">
                  <CreditCard className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    required
                    minLength={12}
                    maxLength={24}
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    placeholder="4242 4242 4242 4242"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Expiry (MM/YY)
                  </label>
                  <input
                    type="text"
                    required
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    placeholder="12/28"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">CVC</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={4}
                    value={cardCvc}
                    onChange={(e) => setCardCvc(e.target.value)}
                    placeholder="424"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition"
              >
                <Lock className="h-3.5 w-3.5" />
                {submitting
                  ? "Processing Payment..."
                  : `Pay ${formatCurrency(amountUsd)}`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PublicCheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-xs text-slate-500">
          Loading checkout...
        </div>
      }
    >
      <PublicCheckoutContent />
    </Suspense>
  );
}
