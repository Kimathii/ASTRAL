import type { Json, TemplateQuestion } from "../types";
import type { Answers } from "../engine/schema";
import { fieldName, inputName, type FieldErrors, type QuestionStep } from "./model";

/** "1,500,000.50" becomes 150000050 kobo. Returns null for anything that is not a valid amount. */
export function moneyToKobo(input: string): number | null {
  const cleaned = input.trim().replace(/[₦,\s]/g, "");
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  const naira = Number(match[1]);
  const kobo = match[2] ? Number(match[2].padEnd(2, "0")) : 0;
  const total = naira * 100 + kobo;
  return Number.isSafeInteger(total) ? total : null;
}

/** For filling an input when editing: 150000000 becomes "1500000" and 150000050 becomes "1500000.50". */
export function koboToMoneyInput(kobo: number): string {
  const naira = Math.floor(kobo / 100);
  const remainder = kobo % 100;
  return remainder === 0 ? String(naira) : `${naira}.${String(remainder).padStart(2, "0")}`;
}

export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export type ParsedValue =
  | { ok: true; value: Json | undefined }
  | { ok: false; error: string };

const ok = (value: Json | undefined): ParsedValue => ({ ok: true, value });
const bad = (error: string): ParsedValue => ({ ok: false, error });

/** Converts what a person typed into the value stored in document_answers. Blank gives undefined. */
export function parseFieldValue(question: TemplateQuestion, raw: string): ParsedValue {
  const text = raw.trim();
  if (text === "") return ok(undefined);

  switch (question.field_type) {
    case "text":
    case "textarea":
    case "phone":
    case "select":
      return ok(text);
    case "email":
      return ok(text.toLowerCase());
    case "number": {
      const cleaned = text.replace(/,/g, "");
      return /^-?\d+(\.\d+)?$/.test(cleaned) ? ok(Number(cleaned)) : bad("Enter a number.");
    }
    case "money": {
      const kobo = moneyToKobo(text);
      return kobo === null
        ? bad("Enter an amount in naira, for example 1,500,000 or 1,500,000.50.")
        : ok(kobo);
    }
    case "date":
      return isValidIsoDate(text) ? ok(text) : bad("Enter a valid date.");
    case "yesno": {
      const lowered = text.toLowerCase();
      if (lowered === "yes" || lowered === "true") return ok(true);
      if (lowered === "no" || lowered === "false") return ok(false);
      return bad("Choose yes or no.");
    }
    default:
      return bad("This question has an unsupported type.");
  }
}

export interface StepParseResult {
  /** Cleared fields are null. A group is an array of rows. Do not save when errors is not empty. */
  answers: Answers;
  errors: FieldErrors;
}

/**
 * Turns the submitted values of one step into answers. Input names are the
 * field_key, or "group.rowIndex.field" for group fields. Fields that were not
 * submitted are left out, so their stored answers are kept. Blank group rows
 * are dropped.
 */
export function parseStepInput(step: QuestionStep, input: Record<string, string>): StepParseResult {
  const answers: Answers = {};
  const errors: FieldErrors = {};

  for (const item of step.items) {
    if (item.kind === "field") {
      const key = item.question.field_key;
      const raw = input[key];
      if (raw === undefined) continue;
      const parsed = parseFieldValue(item.question, raw);
      if (!parsed.ok) {
        errors[key] = parsed.error;
        continue;
      }
      answers[key] = parsed.value === undefined ? null : parsed.value;
      continue;
    }

    const prefix = `${item.groupKey}.`;
    const indices = new Set<number>();
    for (const key of Object.keys(input)) {
      if (!key.startsWith(prefix)) continue;
      const match = /^(\d+)\./.exec(key.slice(prefix.length));
      if (match) indices.add(Number(match[1]));
    }
    if (indices.size === 0) continue;

    const rows: Json[] = [];
    for (const index of [...indices].sort((a, b) => a - b)) {
      const row: { [key: string]: Json } = {};
      for (const field of item.fields) {
        const name = inputName(field, index);
        const raw = input[name];
        if (raw === undefined) continue;
        const parsed = parseFieldValue(field, raw);
        if (!parsed.ok) {
          errors[name] = parsed.error;
          continue;
        }
        if (parsed.value !== undefined) row[fieldName(field)] = parsed.value;
      }
      if (Object.keys(row).length > 0) rows.push(row);
    }
    answers[item.groupKey] = rows.length > 0 ? rows : null;
  }
  return { answers, errors };
}
