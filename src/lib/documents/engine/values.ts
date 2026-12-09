import type { Json } from "../types";

export function isRecord(value: Json | undefined): value is { [key: string]: Json } {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** True when an answer exists and is not blank. Zero and false count as answered. */
export function isAnswered(value: Json | undefined): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (Array.isArray(value)) return value.length > 0;
  return true;
}

/** Accepts finite numbers and plain numeric strings, which is what forms produce. */
export function toNumber(value: Json | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) {
    return Number(value.trim());
  }
  return null;
}

/**
 * Follows a dotted path. When it meets an array of rows it maps the rest of the
 * path across them, so "tenants.name" returns every tenant's name.
 */
export function walkPath(root: Json | undefined, segments: string[]): Json | undefined {
  let current = root;
  for (let i = 0; i < segments.length; i++) {
    if (Array.isArray(current)) {
      const rest = segments.slice(i);
      const mapped: Json[] = [];
      for (const row of current) {
        const found = walkPath(row, rest);
        if (found === undefined || found === null) continue;
        if (Array.isArray(found)) mapped.push(...found);
        else mapped.push(found);
      }
      return mapped;
    }
    const segment = segments[i];
    if (isRecord(current) && Object.prototype.hasOwnProperty.call(current, segment)) {
      current = current[segment];
    } else {
      return undefined;
    }
  }
  return current;
}
