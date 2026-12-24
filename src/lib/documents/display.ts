import type {
  DocumentSource,
  DocumentStatus,
  FindingCategory,
  FindingDisposition,
  FindingSeverity,
} from "./types";

export const STATUS_LABELS: Record<DocumentStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  finalized: "Finalized",
};

export const SOURCE_LABELS: Record<DocumentSource, string> = {
  generated: "Generated",
  uploaded: "Uploaded",
};

export const SEVERITY_LABELS: Record<FindingSeverity, string> = {
  high: "High priority",
  medium: "Medium priority",
  low: "Low priority",
  info: "Information",
};

export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  completeness: "Completeness",
  consistency: "Consistency",
  formatting: "Formatting",
  dates: "Dates",
  signatures: "Signatures",
  risk: "Potential risk",
  clarity: "Clarity",
};

export const DISPOSITION_LABELS: Record<FindingDisposition, string> = {
  open: "Open",
  confirmed: "Confirmed",
  dismissed: "Dismissed",
};

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = value >= 10 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, "");
  return `${rounded} ${units[unit]}`;
}

export function reviewEngineLabel(engineVersion: string): string {
  if (engineVersion.includes("ai-tenancy-")) return "Basic checks + AI-assisted review";
  if (engineVersion === "basic-checks-v1") return "Basic checks";
  return engineVersion;
}

/** "24 Nov 2026". Returns an empty string for a value that is not a date. */
export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
