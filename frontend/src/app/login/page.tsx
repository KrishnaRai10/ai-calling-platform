"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { useToast } from "@/components/ToastProvider";
import {
  DEMO_ADMIN_ACCOUNTS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from "@/lib/rbac";
import { usePlatform } from "@/services/platformStore";
import type { AdminRole } from "@/types";

export default function LoginPage() {
  const router = useRouter();
  const { notify } = useToast();
  const { startLogin, pending2faUser, complete2fa, cancel2fa } = usePlatform();

  const [selectedRole, setSelectedRole] = useState<AdminRole>("super_admin");
  const [email, setEmail] = useState(DEMO_ADMIN_ACCOUNTS.super_admin.email);
  const [password, setPassword] = useState("Password123!");
  const [totpCode, setTotpCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSelectRole = (role: AdminRole) => {
    setSelectedRole(role);
    setEmail(DEMO_ADMIN_ACCOUNTS[role].email);
  };

  const handleSubmitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await startLogin(selectedRole, email, password);
      if (!res.requires2fa) {
        notify({
          title: `Signed in as ${ROLE_LABELS[selectedRole]}`,
          description: "Session authenticated. API permissions loaded.",
          variant: "success",
        });
        router.push("/");
      } else {
        notify({
          title: "2FA Verification Required",
          description: "Enter your 6-digit TOTP authenticator code to continue.",
          variant: "info",
        });
      }
    } catch (err) {
      notify({
        title: "Sign-in failed",
        description: err instanceof Error ? err.message : "Invalid credentials.",
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const ok = await complete2fa(totpCode);
      if (!ok) {
        notify({
          title: "Invalid 2FA code",
          description: "Please enter a valid 6-digit authenticator code.",
          variant: "error",
        });
        return;
      }
      notify({
        title: "2FA Verified — Welcome back",
        description: `Authenticated as ${ROLE_LABELS[selectedRole]}.`,
        variant: "success",
      });
      router.push("/");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-[#090d16]">
      {/* Left Brand & Architecture Summary */}
      <div className="lg:w-1/2 bg-slate-900 text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(99,102,241,0.28),transparent_55%)] pointer-events-none" />
        <div className="relative z-10">
          <div className="inline-flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-2.5 backdrop-blur-sm">
            <BrandLogo compact />
            <div>
              <span className="text-base font-bold tracking-tight">
                Call Force AI
              </span>
              <span className="block text-[11px] text-indigo-300">
                Super-Admin Operations Console
              </span>
            </div>
          </div>

          <h1 className="mt-10 text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
            Multi-tenant AI voice orchestration, billing &amp; dialer control.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-300 max-w-lg leading-relaxed">
            Built for staff operations across 56+ organizations, 220+ SIP/Web
            voice agents, 20,500+ call ledger transactions, Stripe webhook
            idempotency, and concurrent outbound campaigns.
          </p>
        </div>

        <div className="relative z-10 mt-10 grid sm:grid-cols-3 gap-3">
          {(["super_admin", "finance", "support"] as AdminRole[]).map(
            (role) => (
              <div
                key={role}
                className="rounded-xl border border-white/10 bg-white/5 p-3.5"
              >
                <p className="text-xs font-semibold text-indigo-300">
                  {ROLE_LABELS[role]}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                  {role === "super_admin"
                    ? "All modules + Stripe keys + soft deletes + audit"
                    : role === "finance"
                    ? "20k ledger, org margins, Stripe checkout, CSV"
                    : "Orgs, AI agents & live campaign dialer ops"}
                </p>
              </div>
            )
          )}
        </div>
      </div>

      {/* Right Sign-In Card */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-8 shadow-xl shadow-slate-200/50 dark:shadow-none">
          {!pending2faUser ? (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Staff Sign-In
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Choose a staff persona to test role-based permissions.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                  <Sparkles className="h-3 w-3" />
                  RBAC Demo
                </span>
              </div>

              {/* Persona Selector */}
              <div className="mt-5 grid grid-cols-3 gap-2">
                {(["super_admin", "finance", "support"] as AdminRole[]).map(
                  (role) => {
                    const active = selectedRole === role;
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => handleSelectRole(role)}
                        className={`rounded-xl border px-3 py-2.5 text-left transition ${
                          active
                            ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-600"
                            : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        <p className="text-xs font-semibold">
                          {ROLE_LABELS[role]}
                        </p>
                        <p className="mt-0.5 text-[10px] opacity-75">
                          {DEMO_ADMIN_ACCOUNTS[role].two_factor_enabled
                            ? "2FA Enabled"
                            : "Direct Sign-in"}
                        </p>
                      </button>
                    );
                  }
                )}
              </div>

              <p className="mt-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {ROLE_DESCRIPTIONS[selectedRole]}
              </p>

              <form onSubmit={handleSubmitLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Staff Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 shadow-sm shadow-indigo-500/20 transition"
                >
                  Continue to Console
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <form onSubmit={handleVerify2fa} className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Two-Factor Authentication
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Verifying {pending2faUser.email}
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200/70 dark:border-indigo-500/30 p-3 text-xs text-indigo-800 dark:text-indigo-300">
                Demo TOTP: enter any 6-digit code (pre-filled{" "}
                <code className="font-mono font-semibold">424242</code>).
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  6-Digit Authenticator Code
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    maxLength={6}
                    pattern="\d{6}"
                    required
                    value={totpCode}
                    onChange={(e) =>
                      setTotpCode(e.target.value.replace(/\D/g, ""))
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 pl-10 pr-3.5 py-2.5 text-sm font-mono tracking-[0.25em] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={cancel2fa}
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition"
                >
                  Verify &amp; Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
