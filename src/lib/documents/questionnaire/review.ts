import type { IssueKind, ResolveIssue } from "../engine/schema";
import type { FieldErrors, QuestionStep } from "./model";

// Helpers for the review page: turn validation errors and engine issues into
// one list a person can act on, each pointing at the step that fixes it.

export interface ReviewItem {
  /** fix: an answer to correct. missing: a value the text needs. template: a problem the person cannot fix. */
  kind: "fix" | "missing" | "template";
  /** 1-based step that can fix it, or null. */
  step: number | null;
  stepTitle: string | null;
  label: string;
  message: string;
}

/** The step that asks for a key. "tenants.1.name", "tenants.name" and "tenants" all belong to the tenants group. */
export function stepForKey(steps: QuestionStep[], key: string): number | null {
  const head = key.split(".")[0];
  for (let index = 0; index < steps.length; index++) {
    for (const item of steps[index].items) {
      if (item.kind === "field" ? item.question.field_key === key : item.groupKey === head) {
        return index + 1;
      }
    }
  }
  return null;
}

/** "tenants.1.name" becomes "tenants.name", so a row error matches an issue about the group's field. */
function normalizeKey(key: string): string {
  return key.replace(/\.\d+\./, ".");
}

/** Something a person can recognise: the question text, with the row number for group fields. */
export function labelForKey(steps: QuestionStep[], key: string): string {
  const texts = new Map<string, string>();
  const groups = new Map<string, string>();
  for (const step of steps) {
    for (const item of step.items) {
      if (item.kind === "field") texts.set(item.question.field_key, item.question.question_text);
      else {
        groups.set(item.groupKey, item.label);
        for (const field of item.fields) texts.set(field.field_key, field.question_text);
      }
    }
  }

  const exact = texts.get(key);
  if (exact !== undefined) return exact;

  const row = /^(.+)\.(\d+)\.(.+)$/.exec(key);
  if (row) {
    const text = texts.get(`${row[1]}.${row[3]}`);
    const groupLabel = groups.get(row[1]);
    if (text !== undefined && groupLabel !== undefined) {
      return `${groupLabel} ${Number(row[2]) + 1}: ${text}`;
    }
  }

  const groupOnly = groups.get(key);
  if (groupOnly !== undefined) return `${groupOnly}s`;
  return key;
}

const TEMPLATE_MESSAGES: Partial<Record<IssueKind, string>> = {
  unknown_format: "The template uses a format the system does not know.",
  unknown_operator: "The template contains a rule the system does not understand.",
  calculation_cycle: "The template has a calculation that depends on itself.",
  non_boolean_condition: "The template has a condition that is not a yes or no test.",
  division_by_zero: "A calculation in the template divides by zero.",
};

/**
 * Combines the validation errors (answers to fix) with the engine's issues
 * (values the document text could not find). An engine issue that a validation
 * error already explains is not repeated.
 */
export function buildReviewItems(
  steps: QuestionStep[],
  errors: FieldErrors,
  issues: ResolveIssue[]
): ReviewItem[] {
  const items: ReviewItem[] = [];
  const seen = new Set<string>();
  const coveredKeys = new Set<string>();
  const coveredGroups = new Set<string>();

  function add(item: ReviewItem) {
    const id = `${item.kind}|${item.label}|${item.message}`;
    if (seen.has(id)) return;
    seen.add(id);
    items.push(item);
  }

  function stepTitle(step: number | null): string | null {
    return step === null ? null : steps[step - 1].title;
  }

  for (const [key, message] of Object.entries(errors)) {
    const step = stepForKey(steps, key);
    coveredKeys.add(normalizeKey(key));
    if (!key.includes(".")) coveredGroups.add(key);
    add({ kind: "fix", step, stepTitle: stepTitle(step), label: labelForKey(steps, key), message });
  }

  for (const issue of issues) {
    const key = issue.key;
    const step = stepForKey(steps, key);

    if (issue.kind === "missing_answer") {
      if (coveredKeys.has(normalizeKey(key)) || coveredGroups.has(key.split(".")[0])) continue;
      if (step === null) {
        add({
          kind: "template",
          step: null,
          stepTitle: null,
          label: key,
          message: "The template refers to this value, but no question collects it.",
        });
      } else {
        add({
          kind: "missing",
          step,
          stepTitle: stepTitle(step),
          label: labelForKey(steps, key),
          message: "The document needs this, but it has not been answered.",
        });
      }
      continue;
    }

    if (issue.kind === "invalid_value" && step !== null) {
      add({
        kind: "fix",
        step,
        stepTitle: stepTitle(step),
        label: labelForKey(steps, key),
        message: "This answer cannot be used in the document. Check it.",
      });
      continue;
    }

    add({
      kind: "template",
      step: null,
      stepTitle: null,
      label: key,
      message: TEMPLATE_MESSAGES[issue.kind] ?? "The template has a problem with this value.",
    });
  }

  return items;
}

/** A document can be finalized only when every answer is valid and the text has no gaps. */
export function canFinalize(errors: FieldErrors, issues: ResolveIssue[]): boolean {
  return Object.keys(errors).length === 0 && issues.length === 0;
}

export interface TextPart {
  kind: "text" | "missing";
  value: string;
}

/** Splits resolved text so [[field_key]] gaps can be highlighted. */
export function splitMissing(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const pattern = /\[\[([^\]]+)\]\]/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) parts.push({ kind: "text", value: text.slice(last, match.index) });
    parts.push({ kind: "missing", value: match[1] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ kind: "text", value: text.slice(last) });
  return parts;
}
