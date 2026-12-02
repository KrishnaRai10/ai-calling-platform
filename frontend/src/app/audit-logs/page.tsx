"use client";

import React, { useEffect, useState } from "react";
import { ScrollText, Search } from "lucide-react";
import { Pagination } from "@/components/Pagination";
import { RoleBadge } from "@/components/StatusBadge";
import { usePlatform } from "@/services/platformStore";
import type { AdminRole, AuditLogEntry, PaginatedResponse } from "@/types";

export default function AuditLogsPage() {
  const { fetchAuditLogs } = usePlatform();
  const [page, setPage] = useState(1);
  const [role, setRole] = useState<"all" | AdminRole>("all");
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<PaginatedResponse<AuditLogEntry>>({
    data: [],
    meta: { current_page: 1, per_page: 15, total: 0, last_page: 1 },
  });

  useEffect(() => {
    let cancelled = false;
    void fetchAuditLogs({ page, perPage: 15, role, search })
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fetchAuditLogs, page, role, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Security &amp; Operations Audit Log
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Immutable trail of administrative mutations, Stripe key rotations,
          webhook replays, and campaign state changes.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search actor, action, resource, or summary..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={role}
          onChange={(e) => {
            setRole(e.target.value as typeof role);
            setPage(1);
          }}
          aria-label="Filter by actor role"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="all">All Roles</option>
          <option value="super_admin">Super Admin</option>
          <option value="finance">Finance</option>
          <option value="support">Support</option>
        </select>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Actor</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Action</th>
                <th className="px-4 py-3 font-semibold">Resource</th>
                <th className="px-4 py-3 font-semibold">Summary</th>
                <th className="px-4 py-3 font-semibold">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.data.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">
                    {log.created_at.slice(0, 19).replace("T", " ")}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{log.actor_name}</p>
                    <p className="text-[11px] text-slate-500">
                      {log.actor_email}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <RoleBadge role={log.actor_role} />
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-mono text-[11px]">
                      <ScrollText className="h-3 w-3 text-slate-400" />
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                    {log.resource_type}#{log.resource_id}
                  </td>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                    {log.summary}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-400">
                    {log.ip_address}
                  </td>
                </tr>
              ))}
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
    </div>
  );
}
