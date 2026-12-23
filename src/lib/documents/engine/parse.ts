import type { Json } from "../types";
import type { TemplateSchema } from "./schema";

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidClause(value: unknown, depth: number): boolean {
  if (!isObject(value)) return false;
  if (typeof value.id !== "string" || value.id === "") return false;
  if (value.title !== undefined && typeof value.title !== "string") return false;
  if (value.text !== undefined && typeof value.text !== "string") return false;
  if (value.repeat !== undefined) {
    if (!isObject(value.repeat) || typeof value.repeat.group !== "string") return false;
  }
  if (value.children !== undefined) {
    if (!Array.isArray(value.children) || depth >= 4) return false;
    return value.children.every((child) => isValidClause(child, depth + 1));
  }
  return true;
}

/**
 * Checks that stored JSON has the shape of a template before it is trusted. It
 * checks structure only. Conditions and calculations are interpreted safely by
 * the engine, which reports anything it cannot understand as an issue.
 */
export function parseTemplateSchema(value: Json | null | undefined): TemplateSchema | null {
  if (!isObject(value)) return null;
  if (value.schemaVersion !== 1 || typeof value.title !== "string") return null;
  if (!Array.isArray(value.sections)) return null;
  if (value.calculations !== undefined && !isObject(value.calculations)) return null;

  for (const section of value.sections) {
    if (!isObject(section) || typeof section.id !== "string" || !Array.isArray(section.clauses)) {
      return null;
    }
    if (section.heading !== undefined && typeof section.heading !== "string") return null;
    if (!section.clauses.every((clause) => isValidClause(clause, 0))) return null;
  }
  return value as unknown as TemplateSchema;
}
