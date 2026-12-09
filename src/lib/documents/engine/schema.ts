import type { Json, TemplateReviewStatus } from "../types";

// Everything in a template is plain JSON. Conditions and calculations are small
// expression trees that the engine interprets itself. No code is ever stored in
// a template or evaluated, so a template can never run anything.

export type Scalar = string | number | boolean | null;

/** Answers keyed by the stable field_key. A repeating group is an array of rows. */
export type Answers = Record<string, Json>;

export type CompareOp = "eq" | "neq" | "gt" | "gte" | "lt" | "lte";
export type ArithOp = "add" | "sub" | "mul" | "div";
export type RoundOp = "floor" | "ceil" | "round";

export type Expr =
  /** An answer, a calculation, or (inside a repeat) item.field, index, count. */
  | { ref: string }
  | { value: Scalar }
  | { op: CompareOp; args: [Expr, Expr] }
  /** and / or short-circuit, so an answered guard can protect a later test. */
  | { op: "and" | "or"; args: Expr[] }
  | { op: "not"; args: [Expr] }
  | { op: "in"; args: [Expr]; values: Scalar[] }
  /** True when the answer exists and is not empty. Never reports a missing answer. */
  | { op: "answered"; ref: string }
  | { op: ArithOp; args: Expr[] }
  | { op: RoundOp; args: [Expr] }
  /** Number of rows in a repeating group. */
  | { op: "count"; ref: string }
  /** Sum of a field across a repeating group, for example "tenants.share". */
  | { op: "sum"; ref: string };

export interface TemplateClause {
  id: string;
  title?: string;
  /** May contain {{field_key}} and {{field_key|format}} placeholders. Blank lines split paragraphs. */
  text?: string;
  /** Set to false for parties blocks, recitals and signature blocks. Children inherit it. */
  numbered?: boolean;
  /** Clause is included only when this is true. */
  when?: Expr;
  /** Repeat this clause once per row of a repeating group. */
  repeat?: { group: string };
  children?: TemplateClause[];
}

export interface TemplateSection {
  id: string;
  heading?: string;
  numbered?: boolean;
  when?: Expr;
  clauses: TemplateClause[];
}

export interface TemplateSchema {
  schemaVersion: 1;
  title: string;
  jurisdiction?: string;
  /** Named calculations. Money is always whole kobo. */
  calculations?: Record<string, Expr>;
  sections: TemplateSection[];
}

export type IssueKind =
  | "missing_answer"
  | "invalid_value"
  | "unknown_format"
  | "unknown_operator"
  | "calculation_cycle"
  | "non_boolean_condition"
  | "division_by_zero";

export interface ResolveIssue {
  kind: IssueKind;
  /** The field key, calculation name or expression that caused it. */
  key: string;
  /** Where in the template it happened, for example clause:rent[2]. */
  where: string;
}

export interface ResolvedClause {
  id: string;
  number: string | null;
  title: string | null;
  paragraphs: string[];
  children: ResolvedClause[];
}

export interface ResolvedSection {
  id: string;
  heading: string | null;
  clauses: ResolvedClause[];
}

export interface ResolvedDocument {
  title: string;
  jurisdiction: string | null;
  sections: ResolvedSection[];
  /** Notices that must appear on every generated document. */
  notices: string[];
  issues: ResolveIssue[];
  /** True when nothing was missing or invalid. */
  complete: boolean;
}

export interface ResolveOptions {
  /** Review status of the template version. Anything but "approved" adds the draft notice. */
  reviewStatus?: TemplateReviewStatus;
  /** Text to show where a value is missing. Defaults to [[field_key]]. */
  missingPlaceholder?: (key: string) => string;
}
