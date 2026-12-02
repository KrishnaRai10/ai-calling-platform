"use client";

import React, { useEffect, useState } from "react";
import { Bot, Edit3, PhoneForwarded, Plus, Search } from "lucide-react";
import { Modal } from "@/components/Modal";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/ToastProvider";
import { hasPermission } from "@/lib/rbac";
import { isValidE164, normalizePhone } from "@/lib/validators";
import { usePlatform } from "@/services/platformStore";
import type { Agent, AgentCallType, AgentDirection, PaginatedResponse } from "@/types";

const VOICE_OPTIONS = [
  "Aria (Warm Neural)",
  "Marcus (Executive Deep)",
  "Elena (Multilingual Crisp)",
  "Liam (Conversational)",
  "Nadia (Calm Concierge)",
  "Soren (Direct Pro)",
];

const LANGUAGE_OPTIONS = [
  "en-US",
  "en-GB",
  "es-ES",
  "fr-FR",
  "de-DE",
  "pt-BR",
  "en-IN",
  "hi-IN",
];

export default function AgentsPage() {
  const {
    currentUser,
    allOrganizations,
    fetchAgents,
    createAgent,
    updateAgent,
  } = usePlatform();
  const { notify } = useToast();

  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(15);
  const [search, setSearch] = useState("");
  const [organizationId, setOrganizationId] = useState("all");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [direction, setDirection] = useState<"all" | AgentDirection>("all");
  const [callType, setCallType] = useState<"all" | AgentCallType>("all");
  const [reloadTick, setReloadTick] = useState(0);
  const [result, setResult] = useState<PaginatedResponse<Agent>>({
    data: [],
    meta: { current_page: 1, per_page: 15, total: 0, last_page: 1 },
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Agent | null>(null);

  const [formName, setFormName] = useState("");
  const [formOrgId, setFormOrgId] = useState(allOrganizations[0]?.id ?? "");
  const [formPhone, setFormPhone] = useState("+14155550190");
  const [formDirection, setFormDirection] = useState<AgentDirection>("both");
  const [formCallType, setFormCallType] = useState<AgentCallType>("sip");
  const [formStatus, setFormStatus] = useState<"active" | "inactive">("active");
  const [formVoice, setFormVoice] = useState(VOICE_OPTIONS[0]);
  const [formLanguages, setFormLanguages] = useState<string[]>(["en-US"]);
  const [formTransferEnabled, setFormTransferEnabled] = useState(false);
  const [formTransferTarget, setFormTransferTarget] = useState("+14155550199");
  const [formTransferMode, setFormTransferMode] = useState<"warm" | "cold">("warm");
  const [formTransferCondition, setFormTransferCondition] = useState(
    "Caller requests live specialist"
  );

  const canCreate = hasPermission(currentUser?.role, "agents.create");
  const canEdit = hasPermission(currentUser?.role, "agents.edit");

  const activeOrgs = allOrganizations.filter((o) => o.deleted_at === null);

  useEffect(() => {
    let cancelled = false;
    void fetchAgents({
      page,
      perPage,
      search,
      organizationId,
      status,
      direction,
      callType,
    })
      .then((res) => {
        if (!cancelled) setResult(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fetchAgents, page, perPage, search, organizationId, status, direction, callType, reloadTick]);

  const openCreate = () => {
    setEditing(null);
    setFormName("");
    setFormOrgId(activeOrgs[0]?.id ?? "");
    setFormPhone("+14155550190");
    setFormDirection("both");
    setFormCallType("sip");
    setFormStatus("active");
    setFormVoice(VOICE_OPTIONS[0]);
    setFormLanguages(["en-US"]);
    setFormTransferEnabled(false);
    setFormTransferTarget("+14155550199");
    setFormTransferMode("warm");
    setFormTransferCondition("Caller requests live specialist");
    setModalOpen(true);
  };

  const openEdit = (agent: Agent) => {
    setEditing(agent);
    setFormName(agent.name);
    setFormOrgId(agent.organization_id);
    setFormPhone(agent.phone_number);
    setFormDirection(agent.direction);
    setFormCallType(agent.call_type);
    setFormStatus(agent.status);
    setFormVoice(agent.voice);
    setFormLanguages(agent.languages);
    setFormTransferEnabled(agent.call_transfer.enabled);
    setFormTransferTarget(agent.call_transfer.target_number || "+14155550199");
    setFormTransferMode(agent.call_transfer.mode);
    setFormTransferCondition(
      agent.call_transfer.trigger_condition || "Caller requests live specialist"
    );
    setModalOpen(true);
  };

  const toggleLanguage = (lang: string) => {
    setFormLanguages((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((l) => l !== lang)
          : prev
        : [...prev, lang]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedPhone = normalizePhone(formPhone);
    if (!isValidE164(cleanedPhone)) {
      notify({
        title: "Invalid Agent Phone Number",
        description: "Phone number must follow E.164 format (e.g. +14155550190).",
        variant: "error",
      });
      return;
    }
    if (formTransferEnabled && !isValidE164(normalizePhone(formTransferTarget))) {
      notify({
        title: "Invalid Transfer Target",
        description: "Transfer target must follow E.164 format.",
        variant: "error",
      });
      return;
    }

    const payload = {
      name: formName.trim(),
      organization_id: formOrgId,
      phone_number: cleanedPhone,
      direction: formDirection,
      call_type: formCallType,
      status: formStatus,
      voice: formVoice,
      languages: formLanguages,
      call_transfer: {
        enabled: formTransferEnabled,
        target_number: formTransferEnabled
          ? normalizePhone(formTransferTarget)
          : "",
        mode: formTransferMode,
        trigger_condition: formTransferEnabled ? formTransferCondition.trim() : "",
      },
    };

    try {
      if (editing) {
        await updateAgent(editing.id, payload);
        notify({
          title: "Agent updated",
          description: `${payload.name} configuration saved.`,
          variant: "success",
        });
      } else {
        await createAgent(payload);
        notify({
          title: "Agent created",
          description: `${payload.name} provisioned (${payload.call_type.toUpperCase()}).`,
          variant: "success",
        });
      }
      setModalOpen(false);
      setReloadTick((t) => t + 1);
    } catch (err) {
      notify({
        title: "Failed to save agent",
        description: (err as Error).message,
        variant: "error",
      });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            AI Voice Agents
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Configure SIP &amp; WebRTC voice agents, multilingual profiles, and
            live call-transfer rules.
          </p>
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            New Voice Agent
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search agent, phone, voice..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
          {activeOrgs.map((o) => (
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
          aria-label="Filter by agent status"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="all">Status: All</option>
          <option value="active">Status: Active</option>
          <option value="inactive">Status: Inactive</option>
        </select>

        <select
          value={direction}
          onChange={(e) => {
            setDirection(e.target.value as typeof direction);
            setPage(1);
          }}
          aria-label="Filter by direction"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="all">Direction: All</option>
          <option value="inbound">Inbound</option>
          <option value="outbound">Outbound</option>
          <option value="both">Both (Bidirectional)</option>
        </select>

        <select
          value={callType}
          onChange={(e) => {
            setCallType(e.target.value as typeof callType);
            setPage(1);
          }}
          aria-label="Filter by call type"
          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="all">Call Type: SIP &amp; Web</option>
          <option value="sip">SIP Trunk</option>
          <option value="web">WebRTC</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Agent &amp; Organization</th>
                <th className="px-4 py-3 font-semibold">Phone (E.164)</th>
                <th className="px-4 py-3 font-semibold">Direction / Type</th>
                <th className="px-4 py-3 font-semibold">Voice &amp; Languages</th>
                <th className="px-4 py-3 font-semibold">Call Transfer</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                {canEdit && (
                  <th className="px-4 py-3 font-semibold text-right">Edit</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {result.data.map((agent) => (
                <tr
                  key={agent.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                        <Bot className="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {agent.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {agent.organization_name}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-200">
                    {agent.phone_number}
                  </td>
                  <td className="px-4 py-3">
                    <span className="capitalize font-medium">
                      {agent.direction}
                    </span>{" "}
                    ·{" "}
                    <span className="uppercase font-mono rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px]">
                      {agent.call_type}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{agent.voice}</p>
                    <p className="text-[11px] text-slate-500 font-mono">
                      {agent.languages.join(", ")}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    {agent.call_transfer.enabled ? (
                      <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                        <PhoneForwarded className="h-3.5 w-3.5 shrink-0" />
                        <span className="font-mono text-[11px]">
                          {agent.call_transfer.mode.toUpperCase()} →{" "}
                          {agent.call_transfer.target_number}
                        </span>
                      </div>
                    ) : (
                      <span className="text-slate-400">Disabled</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={agent.status} />
                  </td>
                  {canEdit && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(agent)}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-indigo-600"
                        title="Edit agent"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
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
          onPerPageChange={(n) => {
            setPerPage(n);
            setPage(1);
          }}
        />
      </div>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Agent · ${editing.name}` : "Create AI Voice Agent"}
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Agent Name
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Atlas · Intake Concierge"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Organization
              </label>
              <select
                value={formOrgId}
                onChange={(e) => setFormOrgId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {activeOrgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">
                Phone Number (E.164)
              </label>
              <input
                type="text"
                required
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Direction
              </label>
              <select
                value={formDirection}
                onChange={(e) =>
                  setFormDirection(e.target.value as AgentDirection)
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="inbound">Inbound</option>
                <option value="outbound">Outbound</option>
                <option value="both">Both</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Call Type
              </label>
              <select
                value={formCallType}
                onChange={(e) =>
                  setFormCallType(e.target.value as AgentCallType)
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                <option value="sip">SIP</option>
                <option value="web">Web (WebRTC)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Voice</label>
              <select
                value={formVoice}
                onChange={(e) => setFormVoice(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              >
                {VOICE_OPTIONS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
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

          <div>
            <label className="block text-xs font-medium mb-1.5">
              Supported Languages
            </label>
            <div className="flex flex-wrap gap-1.5">
              {LANGUAGE_OPTIONS.map((lang) => {
                const selected = formLanguages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleLanguage(lang)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-mono border transition ${
                      selected
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300"
                        : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
            <label className="flex items-center justify-between text-xs font-semibold cursor-pointer">
              <span>Enable Live Call Transfer</span>
              <input
                type="checkbox"
                checked={formTransferEnabled}
                onChange={(e) => setFormTransferEnabled(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
            </label>

            {formTransferEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    Transfer Target (E.164)
                  </label>
                  <input
                    type="text"
                    value={formTransferTarget}
                    onChange={(e) => setFormTransferTarget(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1">
                    Transfer Mode
                  </label>
                  <select
                    value={formTransferMode}
                    onChange={(e) =>
                      setFormTransferMode(e.target.value as "warm" | "cold")
                    }
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    <option value="warm">Warm Handoff (With Context)</option>
                    <option value="cold">Cold Blind Transfer</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium mb-1">
                    Trigger Condition
                  </label>
                  <input
                    type="text"
                    value={formTransferCondition}
                    onChange={(e) => setFormTransferCondition(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
            )}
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
              {editing ? "Save Agent" : "Create Agent"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
