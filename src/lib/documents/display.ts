import type { DocumentStatus } from "./types";

export const STATUS_LABELS: Record<DocumentStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  finalized: "Finalized",
};

/** "24 Nov 2026". Returns an empty string for a value that is not a date. */
export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}
