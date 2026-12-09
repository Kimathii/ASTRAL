import type { Json, TemplateQuestion } from "../types";
import type { Expr } from "../engine/schema";
import { createEvaluator } from "../engine/expressions";
import {
  groupLabel,
  MAX_GROUP_ROWS,
  type GroupItem,
  type QuestionStep,
} from "./model";

export function sortQuestions(questions: TemplateQuestion[]): TemplateQuestion[] {
  return [...questions].sort(
    (a, b) => a.sort_order - b.sort_order || a.field_key.localeCompare(b.field_key)
  );
}

/**
 * Groups questions into steps, in the order the steps first appear. Fields of a
 * repeating group are gathered into one group item at the position of the
 * group's first field.
 */
export function buildSteps(questions: TemplateQuestion[]): QuestionStep[] {
  const steps: QuestionStep[] = [];
  const stepsByTitle = new Map<string, QuestionStep>();
  const groups = new Map<string, GroupItem>();

  for (const question of sortQuestions(questions)) {
    const title = question.step.trim() === "" ? "Details" : question.step.trim();
    let step = stepsByTitle.get(title);
    if (!step) {
      step = { title, items: [] };
      stepsByTitle.set(title, step);
      steps.push(step);
    }

    if (question.group_key === null) {
      step.items.push({ kind: "field", question });
      continue;
    }

    let group = groups.get(question.group_key);
    if (!group) {
      group = {
        kind: "group",
        groupKey: question.group_key,
        label: groupLabel(question.group_key),
        fields: [],
        minRows: 0,
        maxRows: MAX_GROUP_ROWS,
      };
      groups.set(question.group_key, group);
      step.items.push(group);
    }
    group.fields.push(question);
    if (question.required) group.minRows = 1;
  }
  return steps;
}

/** Reads a stored show_when. Expressions are written by admins, and unknown operators are reported by the evaluator. */
export function parseCondition(json: Json | null): Expr | null {
  if (json === null || typeof json !== "object" || Array.isArray(json)) return null;
  return "op" in json || "ref" in json || "value" in json ? (json as unknown as Expr) : null;
}

export interface RowContext {
  item: Json;
  /** 1-based, as in templates. */
  index: number;
  count: number;
}

/** Whether a question should be shown, given the answers so far. Inside a group, pass the row. */
export function isVisible(
  question: TemplateQuestion,
  answers: Record<string, Json>,
  row?: RowContext
): boolean {
  const condition = parseCondition(question.show_when);
  if (condition === null) return true;
  const evaluator = createEvaluator(answers, {});
  const scope = row ? { item: row.item, index: row.index, count: row.count } : null;
  return evaluator.condition(condition, scope, `question:${question.field_key}`);
}
