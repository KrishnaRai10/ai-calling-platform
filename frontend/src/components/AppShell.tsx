"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bot,
  Building2,
  CreditCard,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  PhoneOutgoing,
  ScrollText,
  Settings,
  ShieldAlert,
  Sun,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { RoleBadge } from "@/components/StatusBadge";
import { canAccessRoute, hasPermission, ROLE_LABELS } from "@/lib/rbac";
import { usePlatform } from "@/services/platformStore";
import type { AdminRole, Permission } from "@/types";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: Permission;
  group: "Overview" | "Operations" | "Monetization" | "Governance";
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
    permission: "dashboard.view",
    group: "Overview",
  },
  {
    label: "Organizations",
    href: "/organizations",
    icon: Building2,
    permission: "organizations.view",
    group: "Operations",
  },
  {
    label: "AI Voice Agents",
    href: "/agents",
    icon: Bot,
    permission: "agents.view",
    group: "Operations",
  },
  {
    label: "Campaigns",
    href: "/campaigns",
    icon: PhoneOutgoing,
    permission: "campaigns.view",
    group: "Operations",
  },
  {
    label: "Packages",
    href: "/packages",
    icon: Package,
    permission: "packages.view",
    group: "Monetization",
  },
  {
    label: "Payments & Keys",
    href: "/payments",
    icon: CreditCard,
    permission: "payments.view",
    group: "Monetization",
  },
  {
    label: "Finance Ledger",
    href: "/finance",
    icon: FileSpreadsheet,
    permission: "finance.view",
    group: "Monetization",
  },
  {
    label: "Audit Logs",
    href: "/audit-logs",
    icon: ScrollText,
    permission: "audit_logs.view",
    group: "Governance",
  },
  {
    label: "Settings & 2FA",
    href: "/settings",
    icon: Settings,
    group: "Governance",
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    currentUser,
    authLoading,
    darkMode,
    toggleDarkMode,
    logout,
    switchRoleQuick,
    getDashboardMetrics,
  } = usePlatform();

  const [mobileOpen, setMobileOpen] = useState(false);

  const isPublicRoute =
    pathname === "/login" || pathname.startsWith("/checkout");

  useEffect(() => {
    if (!authLoading && !currentUser && !isPublicRoute) {
      router.replace("/login");
    }
  }, [authLoading, currentUser, isPublicRoute, router]);

  // Public pages (login & shareable checkout) render standalone without sidebar chrome
  if (isPublicRoute) {
    return <>{children}</>;
  }

  if (authLoading || !currentUser) {
    return (
      <>
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 text-sm">
          {authLoading ? "Restoring admin session..." : "Redirecting to staff sign-in..."}
        </div>
        <div hidden aria-hidden="true">
          {children}
        </div>
      </>
    );
  }

  const metrics = getDashboardMetrics();
  const allowedOnRoute = canAccessRoute(currentUser.role, pathname);

  const groups: NavItem["group"][] = [
    "Overview",
    "Operations",
    "Monetization",
    "Governance",
  ];

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div className="flex items-center justify-between px-4 py-4 border-b border-slate-200 dark:border-slate-800">
          <Link href="/" onClick={() => setMobileOpen(false)}>
            <BrandLogo />
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="px-3 py-4 space-y-5">
          {groups.map((group) => {
            const visibleItems = NAV_ITEMS.filter(
              (item) =>
                item.group === group &&
                (!item.permission || hasPermission(currentUser.role, item.permission))
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={group}>
                <p className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {group}
                </p>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active =
                      item.href === "/"
                        ? pathname === "/"
                        : pathname.startsWith(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                          active
                            ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active
                              ? "text-indigo-600 dark:text-indigo-400"
                              : "text-slate-400 dark:text-slate-500"
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </div>

      {/* Staff Profile Footer */}
      <div className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 dark:bg-indigo-600 text-xs font-bold text-white">
            {currentUser.avatar_initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
              {currentUser.name}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {currentUser.email}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <RoleBadge role={currentUser.role} />
          <button
            type="button"
            onClick={() => {
              logout();
              router.push("/login");
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/10 dark:hover:text-rose-400 transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#090d16] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white dark:bg-slate-900 h-full border-r border-slate-200 dark:border-slate-800 shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-4 sm:px-6 py-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            <Link
              href="/campaigns"
              className="inline-flex items-center gap-2 rounded-full border border-indigo-200/80 dark:border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-500/20 transition"
            >
              <Activity className="h-3.5 w-3.5 animate-pulse" />
              <span className="tabular-nums">
                {metrics.activeCampaignsCount} Active Campaigns ·{" "}
                {metrics.liveCallsInFlight} Live Calls
              </span>
            </Link>

            <span className="hidden md:inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
              Seeded Engine · 20,500 Tx
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Quick RBAC Role Switcher for Testing */}
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1">
              <span className="hidden sm:inline text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Test Role:
              </span>
              <select
                value={currentUser.role}
                onChange={(e) => switchRoleQuick(e.target.value as AdminRole)}
                aria-label="Switch demo staff role"
                className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
              >
                {(Object.keys(ROLE_LABELS) as AdminRole[]).map((role) => (
                  <option
                    key={role}
                    value={role}
                    className="bg-white dark:bg-slate-900"
                  >
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={toggleDarkMode}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              aria-label="Toggle color theme"
            >
              {darkMode ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        {/* Page Content or 403 Route Guard */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {allowedOnRoute ? (
            children
          ) : (
            <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 p-8 text-center shadow-sm mt-10">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                403 · Insufficient Role Permissions
              </h1>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Your current staff role (
                <strong>{ROLE_LABELS[currentUser.role]}</strong>) does not have
                permission to access{" "}
                <code className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs">
                  {pathname}
                </code>
                . Both API policies and UI routes enforce this boundary.
              </p>
              <div className="mt-6 flex items-center justify-center gap-3">
                <Link
                  href="/"
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 transition"
                >
                  Return to Dashboard
                </Link>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
