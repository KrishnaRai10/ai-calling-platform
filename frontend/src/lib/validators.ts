import * as XLSX from "xlsx";

export const CAMPAIGN_MAX_CONTACTS = 500;

const E164_REGEX = /^\+[1-9]\d{6,14}$/;

export function normalizePhone(raw: string): string {
  return raw.trim().replace(/[\s\-().]/g, "");
}

export function isValidE164(phone: string): boolean {
  return E164_REGEX.test(phone.trim());
}

export interface RawContactRow {
  rowNumber: number;
  phone: string;
  name: string;
  context: string;
  custom_fields: Record<string, string>;
}

export interface ValidatedContactCandidate {
  phone: string;
  name: string;
  context: string;
  custom_fields: Record<string, string>;
}

export interface RejectedContactRow {
  rowNumber: number;
  phone: string;
  name: string;
  reason: "invalid_e164" | "duplicate_in_file" | "active_in_other_campaign" | "over_cap";
  detail: string;
}

export interface ContactListValidationResult {
  validContacts: ValidatedContactCandidate[];
  invalidRows: RejectedContactRow[];
  duplicateRows: RejectedContactRow[];
  blockedActiveRows: RejectedContactRow[];
  cappedRows: RejectedContactRow[];
  customColumns: string[];
  totalUploaded: number;
}

/**
 * Validates E.164 phone format, deduplicates numbers within the upload,
 * blocks numbers already participating in another active (running/paused) campaign
 * of the same organization, and enforces the maximum list cap.
 */
export function validateAndDeduplicateContacts(
  rows: RawContactRow[],
  activeNumbersInSameOrg: ReadonlySet<string>,
  maxCap: number = CAMPAIGN_MAX_CONTACTS
): ContactListValidationResult {
  const validContacts: ValidatedContactCandidate[] = [];
  const invalidRows: RejectedContactRow[] = [];
  const duplicateRows: RejectedContactRow[] = [];
  const blockedActiveRows: RejectedContactRow[] = [];
  const cappedRows: RejectedContactRow[] = [];
  const seenPhones = new Set<string>();
  const customColumnsSet = new Set<string>();

  for (const row of rows) {
    const normalized = normalizePhone(row.phone || "");
    if (!isValidE164(normalized)) {
      invalidRows.push({
        rowNumber: row.rowNumber,
        phone: row.phone || "(empty)",
        name: row.name || "Unknown",
        reason: "invalid_e164",
        detail: "Must match E.164 format (e.g. +14155550199)",
      });
      continue;
    }

    if (seenPhones.has(normalized)) {
      duplicateRows.push({
        rowNumber: row.rowNumber,
        phone: normalized,
        name: row.name || "Unknown",
        reason: "duplicate_in_file",
        detail: "Duplicate phone number removed",
      });
      continue;
    }
    seenPhones.add(normalized);

    if (activeNumbersInSameOrg.has(normalized)) {
      blockedActiveRows.push({
        rowNumber: row.rowNumber,
        phone: normalized,
        name: row.name || "Unknown",
        reason: "active_in_other_campaign",
        detail: "Already queued/dialing in another active campaign of this organization",
      });
      continue;
    }

    if (validContacts.length >= maxCap) {
      cappedRows.push({
        rowNumber: row.rowNumber,
        phone: normalized,
        name: row.name || "Unknown",
        reason: "over_cap",
        detail: `Exceeds campaign contact limit (${maxCap})`,
      });
      continue;
    }

    Object.keys(row.custom_fields).forEach((k) => customColumnsSet.add(k));

    validContacts.push({
      phone: normalized,
      name: (row.name || "Prospect").trim(),
      context: (row.context || "").trim(),
      custom_fields: row.custom_fields,
    });
  }

  return {
    validContacts,
    invalidRows,
    duplicateRows,
    blockedActiveRows,
    cappedRows,
    customColumns: Array.from(customColumnsSet),
    totalUploaded: rows.length,
  };
}

/**
 * Parses CSV or Excel (.xlsx / .xls) file bytes into structured RawContactRow[].
 * Recognizes case-insensitive `phone`, `name`, `context` headers and treats all
 * remaining columns as custom columns.
 */
export async function parseContactSpreadsheet(
  file: File
): Promise<RawContactRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
    raw: false,
  });

  return jsonRows.map((record, idx) => {
    let phone = "";
    let name = "";
    let context = "";
    const custom_fields: Record<string, string> = {};

    for (const [rawKey, rawVal] of Object.entries(record)) {
      const key = rawKey.trim();
      const lower = key.toLowerCase();
      const val = String(rawVal ?? "").trim();

      if (lower === "phone" || lower === "phone_number" || lower === "mobile") {
        phone = val;
      } else if (lower === "name" || lower === "full_name" || lower === "contact_name") {
        name = val;
      } else if (lower === "context" || lower === "notes" || lower === "prompt_context") {
        context = val;
      } else if (key) {
        custom_fields[key] = val;
      }
    }

    return {
      rowNumber: idx + 2, // 1-based header + 1
      phone,
      name,
      context,
      custom_fields,
    };
  });
}

/**
 * Masks sensitive gateway API / webhook secrets so full keys are never rendered in UI.
 */
export function maskGatewayKey(rawKey: string): string {
  const trimmed = rawKey.trim();
  if (!trimmed) return "••••••••";
  const prefixMatch = trimmed.match(/^(pk_test_|pk_live_|sk_test_|sk_live_|whsec_)/);
  const prefix = prefixMatch ? prefixMatch[1] : trimmed.slice(0, 4);
  const tail = trimmed.slice(-4);
  return `${prefix}••••••••••••${tail}`;
}

export function calculateMarginPct(revenue: number, profit: number): number {
  if (revenue <= 0) return profit < 0 ? -100 : 0;
  return Number(((profit / revenue) * 100).toFixed(2));
}

export function formatCurrency(amount: number): string {
  const sign = amount < 0 ? "-" : "";
  return `${sign}$${Math.abs(amount).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

export function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const escapeCell = (cell: string | number | boolean | null | undefined) => {
    const str = String(cell ?? "");
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ];
  const blob = new Blob([csvLines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportToXlsx(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  XLSX.writeFile(
    workbook,
    filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`
  );
}
