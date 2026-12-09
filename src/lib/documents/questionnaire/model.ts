import type { Json, TemplateQuestion } from "../types";

export interface QuestionOption {
  value: string;
  label: string;
}

export interface FieldItem {
  kind: "field";
  question: TemplateQuestion;
}

export interface GroupItem {
  kind: "group";
  groupKey: string;
  /** Singular label for the UI, for example "Tenant". */
  label: string;
  fields: TemplateQuestion[];
  /** 1 when any field in the group is required, otherwise 0. */
  minRows: number;
  maxRows: number;
}

export type StepItem = FieldItem | GroupItem;

export interface QuestionStep {
  title: string;
  items: StepItem[];
}

/**
 * Error messages keyed by field_key for ordinary fields, by
 * "group.rowIndex.field" for fields inside a group (rowIndex starts at 0), and
 * by the group key itself for row-count errors.
 */
export type FieldErrors = Record<string, string>;

export const MAX_GROUP_ROWS = 10;

export function getOptions(question: TemplateQuestion): QuestionOption[] {
  const raw: Json | null = question.options;
  if (!Array.isArray(raw)) return [];
  const options: QuestionOption[] = [];
  for (const item of raw) {
    if (item !== null && typeof item === "object" && !Array.isArray(item)) {
      const { value, label } = item;
      if (typeof value === "string" && typeof label === "string") {
        options.push({ value, label });
      }
    }
  }
  return options;
}

/** The field's own name: "name" for "tenants.name", or the whole key for an ordinary field. */
export function fieldName(question: TemplateQuestion): string {
  return question.group_key === null
    ? question.field_key
    : question.field_key.slice(question.group_key.length + 1);
}

/** The name of the form input: the field_key, or "group.rowIndex.field" inside a group. */
export function inputName(question: TemplateQuestion, rowIndex = 0): string {
  return question.group_key === null
    ? question.field_key
    : `${question.group_key}.${rowIndex}.${fieldName(question)}`;
}

export function groupLabel(groupKey: string): string {
  const spaced = groupKey.replace(/_/g, " ");
  const singular = spaced.endsWith("s") ? spaced.slice(0, -1) : spaced;
  return singular.charAt(0).toUpperCase() + singular.slice(1);
}
