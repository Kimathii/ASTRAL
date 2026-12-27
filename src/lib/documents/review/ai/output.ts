import type { ExtractedPage } from "../extract";
import type { NewFinding } from "../rules";
import type { FindingCategory, FindingSeverity } from "../../types";
import { AI_REVIEW_MAX_FINDINGS } from "./profile";

export const AI_FINDING_CODES = [
  "missing_required_clause",
  "conflicting_terms",
  "ambiguous_obligation",
  "uneven_or_risky_term",
  "cross_reference_issue",
  "other_material_issue",
] as const;

export type AiFindingCode = (typeof AI_FINDING_CODES)[number];

export const AI_FINDING_CATEGORIES = [
  "completeness",
  "consistency",
  "formatting",
  "dates",
  "signatures",
  "risk",
  "clarity",
] as const satisfies readonly FindingCategory[];

export const AI_FINDING_SEVERITIES = [
  "high",
  "medium",
  "low",
  "info",
] as const satisfies readonly FindingSeverity[];

export const AI_REVIEW_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["findings"],
  properties: {
    findings: {
      type: "array",
      maxItems: AI_REVIEW_MAX_FINDINGS,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "code",
          "category",
          "severity",
          "title",
          "explanation",
          "evidence",
          "evidence_page",
          "clause_reference",
          "suggestion",
        ],
        properties: {
          code: { type: "string", enum: AI_FINDING_CODES },
          category: { type: "string", enum: AI_FINDING_CATEGORIES },
          severity: { type: "string", enum: AI_FINDING_SEVERITIES },
          title: { type: "string" },
          explanation: { type: "string" },
          evidence: { type: "string" },
          evidence_page: { type: "integer", minimum: 0, maximum: 50 },
          clause_reference: { type: "string" },
          suggestion: { type: "string" },
        },
      },
    },
  },
} as const;

export class AiReviewOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiReviewOutputError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function trimmedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "" || text.length > maxLength) return null;
  return text;
}

function normaliseForMatch(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/\u00ad/g, "")
    .replace(/(\w)-\s*\n\s*(\w)/g, "$1$2")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function resolveEvidencePage(
  pages: ExtractedPage[],
  evidence: string,
  requestedPage: number
): ExtractedPage | null {
  const quote = normaliseForMatch(evidence);
  if (quote.length < 8) return null;
  const matches = pages.filter((page) => normaliseForMatch(page.text).includes(quote));
  if (matches.length === 1) return matches[0];
  if (matches.length > 1 && requestedPage > 0) {
    const requested = matches.find((page) => page.pageNumber === requestedPage);
    if (requested) return requested;
  }
  return null;
}

function isAiCode(value: unknown): value is AiFindingCode {
  return typeof value === "string" && (AI_FINDING_CODES as readonly string[]).includes(value);
}

function isCategory(value: unknown): value is FindingCategory {
  return typeof value === "string" && (AI_FINDING_CATEGORIES as readonly string[]).includes(value);
}

function isSeverity(value: unknown): value is FindingSeverity {
  return typeof value === "string" && (AI_FINDING_SEVERITIES as readonly string[]).includes(value);
}

export interface AiOutputValidation {
  findings: NewFinding[];
  rejectedCount: number;
}

const PLACEHOLDER_MARKERS =
  /\[\[[^\]\n]{1,100}\]\]|\{\{[^{}\n]{1,100}\}\}|\b(?:TBD|TBA)\b|\bto be (?:confirmed|determined|advised|provided)\b|\[(?:insert|add|specify|name|date|amount|address|tenant|landlord)[^\]\n]{0,70}\]/i;

/**
 * Validates model output against the local schema and, more importantly, against
 * the actual document text. A finding is accepted only if its quoted evidence is
 * verifiably present in a supplied page.
 */
export function validateAndMapAiOutput(
  payload: unknown,
  pages: ExtractedPage[],
  existingFindings: NewFinding[] = []
): AiOutputValidation {
  if (!isRecord(payload) || !Array.isArray(payload.findings)) {
    throw new AiReviewOutputError("The AI review did not return a findings array.");
  }
  if (payload.findings.length > AI_REVIEW_MAX_FINDINGS) {
    throw new AiReviewOutputError("The AI review returned more findings than requested.");
  }

  const existingEvidence = existingFindings
    .map((finding) => finding.evidence)
    .filter((evidence): evidence is string => evidence !== null)
    .map(normaliseForMatch);
  const seenEvidence = new Set(existingEvidence);
  const hasPlaceholderBaseline = existingFindings.some(
    (finding) => finding.ruleCode === "unresolved-placeholder"
  );
  const findings: NewFinding[] = [];
  let rejectedCount = 0;

  for (const candidate of payload.findings) {
    if (!isRecord(candidate)) {
      rejectedCount += 1;
      continue;
    }

    const code = candidate.code;
    const category = candidate.category;
    const severity = candidate.severity;
    const title = trimmedText(candidate.title, 160);
    const explanation = trimmedText(candidate.explanation, 1500);
    const evidence = trimmedText(candidate.evidence, 1200);
    const suggestion = trimmedText(candidate.suggestion, 1000);
    const requestedPage = candidate.evidence_page;
    const rawClause = candidate.clause_reference;

    if (
      !isAiCode(code) ||
      !isCategory(category) ||
      !isSeverity(severity) ||
      title === null ||
      explanation === null ||
      evidence === null ||
      suggestion === null ||
      !Number.isInteger(requestedPage) ||
      (requestedPage as number) < 0 ||
      (requestedPage as number) > 50 ||
      typeof rawClause !== "string" ||
      rawClause.length > 120
    ) {
      rejectedCount += 1;
      continue;
    }

    const page = resolveEvidencePage(pages, evidence, requestedPage as number);
    if (!page) {
      rejectedCount += 1;
      continue;
    }

    const evidenceKey = normaliseForMatch(evidence);
    const overlapsExisting = existingEvidence.some(
      (existing) => evidenceKey.includes(existing) || existing.includes(evidenceKey)
    );
    const repeatsPlaceholder = hasPlaceholderBaseline && PLACEHOLDER_MARKERS.test(evidence);
    if (seenEvidence.has(evidenceKey) || overlapsExisting || repeatsPlaceholder) {
      rejectedCount += 1;
      continue;
    }
    seenEvidence.add(evidenceKey);

    const clause = rawClause.trim();
    const location = [page.pageNumber === null ? "Document text" : `Page ${page.pageNumber}`, clause]
      .filter((part) => part !== "")
      .join(" · ");

    findings.push({
      ruleCode: `ai.${code}`,
      category,
      severity,
      title,
      explanation,
      evidence,
      evidenceLocation: location,
      suggestion,
    });
  }

  return { findings, rejectedCount };
}
