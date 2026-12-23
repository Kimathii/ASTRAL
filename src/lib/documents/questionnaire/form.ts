import type { Json, TemplateQuestion } from "../types";
import type { Answers } from "../engine/schema";
import { koboToMoneyInput, parseFieldValue } from "./input";
import { fieldName, inputName, type GroupItem, type QuestionStep } from "./model";

/** What the inputs of a step hold, as text, keyed by input name. */
export type FormValues = Record<string, string>;

export interface StepFormState {
  values: FormValues;
  /** Number of rows shown for each repeating group. */
  rowCounts: Record<string, number>;
}

/** A stored value as the text shown in its input. Money is stored as kobo and shown as naira. */
export function valueToInput(question: TemplateQuestion, value: Json | undefined): string {
  if (value === undefined || value === null || typeof value === "object") return "";
  switch (question.field_type) {
    case "money":
      return typeof value === "number" ? koboToMoneyInput(value) : String(value);
    case "yesno":
      return value === true ? "yes" : value === false ? "no" : "";
    default:
      return String(value);
  }
}

/** Fills a step's inputs from the stored answers. A required group always shows at least one row. */
export function answersToFormValues(step: QuestionStep, answers: Answers): StepFormState {
  const values: FormValues = {};
  const rowCounts: Record<string, number> = {};

  for (const item of step.items) {
    if (item.kind === "field") {
      values[item.question.field_key] = valueToInput(item.question, answers[item.question.field_key]);
      continue;
    }
    const stored = answers[item.groupKey];
    const rows: Json[] = Array.isArray(stored) ? stored : [];
    rowCounts[item.groupKey] = Math.min(Math.max(rows.length, item.minRows), item.maxRows);
    rows.slice(0, item.maxRows).forEach((row, index) => {
      const record = row !== null && typeof row === "object" && !Array.isArray(row) ? row : {};
      for (const field of item.fields) {
        values[inputName(field, index)] = valueToInput(field, record[fieldName(field)]);
      }
    });
  }
  return { values, rowCounts };
}

/** Removes one row of a group from the values and shifts the later rows up. */
export function removeGroupRow(
  values: FormValues,
  group: GroupItem,
  rowIndex: number,
  rowCount: number
): FormValues {
  const next: FormValues = { ...values };
  for (const field of group.fields) {
    for (let i = rowIndex; i < rowCount; i++) {
      const target = inputName(field, i);
      if (i + 1 < rowCount) next[target] = values[inputName(field, i + 1)] ?? "";
      else delete next[target];
    }
  }
  return next;
}

/** The current row of a group as an object, so a field's show_when can refer to item.field. */
export function rowObject(
  group: GroupItem,
  rowIndex: number,
  values: FormValues
): { [key: string]: Json } {
  const row: { [key: string]: Json } = {};
  for (const field of group.fields) {
    const raw = values[inputName(field, rowIndex)];
    if (raw === undefined) continue;
    const parsed = parseFieldValue(field, raw);
    if (parsed.ok && parsed.value !== undefined) row[fieldName(field)] = parsed.value;
  }
  return row;
}
