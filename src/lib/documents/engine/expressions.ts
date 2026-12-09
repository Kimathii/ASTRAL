import type { Json } from "../types";
import type { Answers, Expr, IssueKind, ResolveIssue } from "./schema";
import { isAnswered, toNumber, walkPath } from "./values";

/** Extra names visible inside a repeat: item, index and count. */
export type Scope = { [key: string]: Json } | null;

export interface Evaluator {
  issues: ResolveIssue[];
  record(kind: IssueKind, key: string, where: string): void;
  /** Reads an answer or calculation. Records a missing_answer issue unless quiet. */
  lookup(path: string, scope: Scope, where: string, quiet?: boolean): Json | undefined;
  evaluate(expr: Expr, scope: Scope, where: string): Json;
  /** Evaluates an expression that must be a boolean. Anything else is treated as false and reported. */
  condition(expr: Expr, scope: Scope, where: string): boolean;
}

function has(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function equals(a: Json, b: Json): boolean {
  if (typeof a === "number" || typeof b === "number") {
    const na = toNumber(a);
    const nb = toNumber(b);
    return na !== null && nb !== null && na === nb;
  }
  return a === b;
}

/** Numbers compare numerically. Strings, including ISO dates, compare as text. */
function order(a: Json, b: Json): number | null {
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) return na - nb;
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  return null;
}

function labelOf(expr: Expr): string {
  return "ref" in expr ? expr.ref : "expression";
}

export function createEvaluator(
  answers: Answers,
  calculations: Record<string, Expr>
): Evaluator {
  const issues: ResolveIssue[] = [];
  const seen = new Set<string>();
  const cache = new Map<string, Json>();
  const visiting = new Set<string>();

  function record(kind: IssueKind, key: string, where: string): void {
    const id = `${kind}|${key}|${where}`;
    if (seen.has(id)) return;
    seen.add(id);
    issues.push({ kind, key, where });
  }

  function calculate(name: string, where: string): Json {
    const cached = cache.get(name);
    if (cached !== undefined) return cached;
    if (visiting.has(name)) {
      record("calculation_cycle", name, where);
      return null;
    }
    visiting.add(name);
    const result = evaluate(calculations[name], null, `calculation:${name}`);
    visiting.delete(name);
    cache.set(name, result);
    return result;
  }

  function lookup(path: string, scope: Scope, where: string, quiet = false): Json | undefined {
    const segments = path.split(".");
    const head = segments[0];
    const rest = segments.slice(1);
    let value: Json | undefined;
    let isCalculation = false;

    if (scope !== null && has(scope, head)) {
      value = walkPath(scope[head], rest);
    } else if (has(answers, head)) {
      value = walkPath(answers[head], rest);
    } else if (segments.length === 1 && has(calculations, head)) {
      isCalculation = true;
      value = calculate(head, where);
    }

    // A calculation that is null is already explained by the missing input behind it.
    if (!quiet && !isCalculation && !isAnswered(value)) {
      record("missing_answer", path, where);
    }
    return value;
  }

  function asBoolean(value: Json, label: string, where: string): boolean {
    if (typeof value === "boolean") return value;
    if (value === null) return false; // a missing answer is already recorded by lookup
    record("non_boolean_condition", label, where);
    return false;
  }

  function condition(expr: Expr, scope: Scope, where: string): boolean {
    return asBoolean(evaluate(expr, scope, where), labelOf(expr), where);
  }

  function arithmetic(
    op: "add" | "sub" | "mul" | "div",
    args: Expr[],
    scope: Scope,
    where: string
  ): Json {
    const numbers: number[] = [];
    let incomplete = false;
    // Evaluate every operand so that every missing answer gets reported.
    for (const arg of args) {
      const n = toNumber(evaluate(arg, scope, where));
      if (n === null) incomplete = true;
      else numbers.push(n);
    }
    if (incomplete || numbers.length === 0) return null;

    let result = numbers[0];
    for (const n of numbers.slice(1)) {
      if (op === "add") result += n;
      else if (op === "sub") result -= n;
      else if (op === "mul") result *= n;
      else {
        if (n === 0) {
          record("division_by_zero", "division", where);
          return null;
        }
        result /= n;
      }
    }
    return Number.isFinite(result) ? result : null;
  }

  function evaluate(expr: Expr, scope: Scope, where: string): Json {
    if ("op" in expr) {
      switch (expr.op) {
        case "eq":
        case "neq": {
          const left = evaluate(expr.args[0], scope, where);
          const right = evaluate(expr.args[1], scope, where);
          const same = equals(left, right);
          return expr.op === "eq" ? same : !same;
        }
        case "gt":
        case "gte":
        case "lt":
        case "lte": {
          const left = evaluate(expr.args[0], scope, where);
          const right = evaluate(expr.args[1], scope, where);
          const cmp = order(left, right);
          if (cmp === null) return false;
          if (expr.op === "gt") return cmp > 0;
          if (expr.op === "gte") return cmp >= 0;
          if (expr.op === "lt") return cmp < 0;
          return cmp <= 0;
        }
        case "and": {
          for (const arg of expr.args) {
            if (!condition(arg, scope, where)) return false;
          }
          return true;
        }
        case "or": {
          for (const arg of expr.args) {
            if (condition(arg, scope, where)) return true;
          }
          return false;
        }
        case "not":
          return !condition(expr.args[0], scope, where);
        case "in": {
          const value = evaluate(expr.args[0], scope, where);
          return expr.values.some((candidate) => equals(value, candidate));
        }
        case "answered":
          return isAnswered(lookup(expr.ref, scope, where, true));
        case "add":
        case "sub":
        case "mul":
        case "div":
          return arithmetic(expr.op, expr.args, scope, where);
        case "floor":
        case "ceil":
        case "round": {
          const n = toNumber(evaluate(expr.args[0], scope, where));
          if (n === null) return null;
          if (expr.op === "floor") return Math.floor(n);
          if (expr.op === "ceil") return Math.ceil(n);
          return Math.round(n);
        }
        case "count": {
          const rows = lookup(expr.ref, scope, where, true);
          return Array.isArray(rows) ? rows.length : 0;
        }
        case "sum": {
          const rows = lookup(expr.ref, scope, where);
          if (!Array.isArray(rows)) return null;
          let total = 0;
          for (const row of rows) {
            const n = toNumber(row);
            if (n === null) {
              record("invalid_value", expr.ref, where);
              return null;
            }
            total += n;
          }
          return total;
        }
        default:
          record("unknown_operator", String((expr as { op: string }).op), where);
          return null;
      }
    }
    if ("ref" in expr) {
      const value = lookup(expr.ref, scope, where);
      return value === undefined ? null : value;
    }
    return expr.value ?? null;
  }

  return { issues, record, lookup, evaluate, condition };
}
