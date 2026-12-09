import type { Json } from "../types";
import { applyFormat } from "./format";
import { createEvaluator, type Evaluator, type Scope } from "./expressions";
import type {
  Answers,
  ResolveOptions,
  ResolvedClause,
  ResolvedDocument,
  ResolvedSection,
  TemplateClause,
  TemplateSchema,
} from "./schema";
import { isAnswered } from "./values";

export const NOT_LEGAL_ADVICE_NOTICE =
  "This document was generated from a template. It is not legal advice and has not been certified as compliant with any law or regulation. Have it reviewed by a qualified lawyer before it is signed.";

// {{key}} or {{key|format}}. Keys may contain dots, for example item.name.
const PLACEHOLDER = /\{\{\s*([^{}|]+?)\s*(?:\|\s*([A-Za-z_]+)\s*)?\}\}/g;

interface State {
  ev: Evaluator;
  missing: (key: string) => string;
  topLevelCount: number;
}

function fill(text: string, scope: Scope, where: string, state: State): string {
  return text.replace(PLACEHOLDER, (_match: string, key: string, format: string | undefined) => {
    const value = state.ev.lookup(key, scope, where);
    if (value === undefined || !isAnswered(value)) return state.missing(key);
    const result = applyFormat(value, format ?? null);
    if (!result.ok) {
      state.ev.record(result.reason, key, where);
      return state.missing(key);
    }
    return result.text;
  });
}

function buildNotices(schema: TemplateSchema, options: ResolveOptions): string[] {
  const notices = [NOT_LEGAL_ADVICE_NOTICE];
  if ((options.reviewStatus ?? "draft") !== "approved") {
    const place = schema.jurisdiction ? ` in ${schema.jurisdiction}` : "";
    notices.push(`This template is a draft pending review by a qualified lawyer${place}.`);
  }
  return notices;
}

function buildClauses(
  list: TemplateClause[],
  scope: Scope,
  numbered: boolean,
  parentNumber: string | null,
  top: boolean,
  state: State
): ResolvedClause[] {
  const out: ResolvedClause[] = [];
  let childCounter = 0;

  function buildOne(clause: TemplateClause, itemScope: Scope, where: string): void {
    const isNumbered = numbered && clause.numbered !== false;
    let number: string | null = null;
    if (isNumbered) {
      number = top ? String(++state.topLevelCount) : `${parentNumber}.${++childCounter}`;
    }
    const title = clause.title ? fill(clause.title, itemScope, where, state) : null;
    const paragraphs = clause.text
      ? fill(clause.text, itemScope, where, state)
          .split(/\n{2,}/)
          .map((p) => p.trim())
          .filter((p) => p !== "")
      : [];
    const children = buildClauses(clause.children ?? [], itemScope, isNumbered, number, false, state);
    out.push({ id: clause.id, number, title, paragraphs, children });
  }

  for (const clause of list) {
    const where = `clause:${clause.id}`;
    if (clause.when && !state.ev.condition(clause.when, scope, where)) continue;

    if (clause.repeat) {
      const group = clause.repeat.group;
      const rows = state.ev.lookup(group, scope, where);
      if (rows === undefined || !isAnswered(rows)) continue; // lookup already reported it
      if (!Array.isArray(rows)) {
        state.ev.record("invalid_value", group, where);
        continue;
      }
      rows.forEach((row: Json, index: number) => {
        const rowScope: { [key: string]: Json } = {
          ...(scope ?? {}),
          item: row,
          index: index + 1,
          count: rows.length,
        };
        buildOne(clause, rowScope, `${where}[${index + 1}]`);
      });
    } else {
      buildOne(clause, scope, where);
    }
  }
  return out;
}

/**
 * Turns a template and a set of answers into a resolved document. It never
 * throws on bad data. Anything missing or invalid is listed in issues and
 * shown in the text as [[field_key]], so the questionnaire can point to it.
 * Sections left with no clauses are dropped.
 */
export function resolveDocument(
  schema: TemplateSchema,
  answers: Answers,
  options: ResolveOptions = {}
): ResolvedDocument {
  const state: State = {
    ev: createEvaluator(answers, schema.calculations ?? {}),
    missing: options.missingPlaceholder ?? ((key: string) => `[[${key}]]`),
    topLevelCount: 0,
  };

  const title = fill(schema.title, null, "title", state);
  const sections: ResolvedSection[] = [];

  for (const section of schema.sections) {
    const where = `section:${section.id}`;
    if (section.when && !state.ev.condition(section.when, null, where)) continue;
    const heading = section.heading ? fill(section.heading, null, where, state) : null;
    const clauses = buildClauses(section.clauses, null, section.numbered !== false, null, true, state);
    if (clauses.length === 0) continue;
    sections.push({ id: section.id, heading, clauses });
  }

  const issues = [...state.ev.issues];
  return {
    title,
    jurisdiction: schema.jurisdiction ?? null,
    sections,
    notices: buildNotices(schema, options),
    issues,
    complete: issues.length === 0,
  };
}
