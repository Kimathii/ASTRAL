import type { FindingCategory, FindingSeverity } from "../types";

export const BASIC_REVIEW_ENGINE_VERSION = "basic-checks-v1";

export interface NewFinding {
  ruleCode: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  explanation: string;
  evidence: string | null;
  evidenceLocation: string | null;
  suggestion: string;
}

export interface BasicReviewResult {
  engineVersion: string;
  summary: string;
  findings: NewFinding[];
}

const MONTH_NAMES =
  "(?:January|February|March|April|May|June|July|August|September|October|November|December|Sept|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";

const DATE_SOURCE = [
  String.raw`\b(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2}\b`,
  String.raw`\b\d{1,2}[/-]\d{1,2}[/-](?:19|20)\d{2}\b`,
  String.raw`\b\d{1,2}(?:st|nd|rd|th)?\s+(?:day\s+of\s+)?${MONTH_NAMES}\b\.?,?\s+(?:19|20)\d{2}\b`,
  String.raw`\b${MONTH_NAMES}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+(?:19|20)\d{2}\b`,
].join("|");

const MONTH_BY_NAME: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

type ParsedDate =
  | { ok: true; value: number; unambiguous: boolean }
  | { ok: false };

interface FoundDate {
  raw: string;
  index: number;
  end: number;
  parsed: ParsedDate;
}

function makeUtcDate(year: number, month: number, day: number): number | null {
  if (year < 1900 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

function parseDateToken(raw: string): ParsedDate {
  const token = raw.replace(/\s+/g, " ").trim().replace(/(\d)(?:st|nd|rd|th)\b/gi, "$1");

  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(token);
  if (match) {
    const value = makeUtcDate(Number(match[1]), Number(match[2]), Number(match[3]));
    return value === null ? { ok: false } : { ok: true, value, unambiguous: true };
  }

  // Nigerian and most Commonwealth documents use day-first numeric dates. When
  // both day-first and month-first are possible, keep the date for invalid-day
  // detection but do not use it for a start/end comparison.
  match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(token);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = Number(match[3]);
    const dayFirst = makeUtcDate(year, second, first);
    const monthFirst = makeUtcDate(year, first, second);
    if (dayFirst === null && monthFirst === null) return { ok: false };
    if (dayFirst !== null && monthFirst !== null) {
      return { ok: true, value: dayFirst, unambiguous: false };
    }
    return dayFirst !== null
      ? { ok: true, value: dayFirst, unambiguous: true }
      : { ok: true, value: monthFirst as number, unambiguous: true };
  }

  match = /^(\d{1,2})\s+(?:day\s+of\s+)?([A-Za-z]+),?\s+(\d{4})$/.exec(token);
  if (match) {
    const month = MONTH_BY_NAME[match[2].toLowerCase()];
    const value = month ? makeUtcDate(Number(match[3]), month, Number(match[1])) : null;
    return value === null ? { ok: false } : { ok: true, value, unambiguous: true };
  }

  match = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(token);
  if (match) {
    const month = MONTH_BY_NAME[match[1].toLowerCase()];
    const value = month ? makeUtcDate(Number(match[3]), month, Number(match[2])) : null;
    return value === null ? { ok: false } : { ok: true, value, unambiguous: true };
  }

  return { ok: false };
}

function findDates(text: string): FoundDate[] {
  const pattern = new RegExp(DATE_SOURCE, "gi");
  const dates: FoundDate[] = [];
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    dates.push({
      raw: match[0],
      index: match.index,
      end: match.index + match[0].length,
      parsed: parseDateToken(match[0]),
    });
  }
  return dates;
}

function compactLength(text: string): number {
  return text.replace(/\s+/g, "").length;
}

function insufficientTextFinding(text: string, readableCharacters: number): NewFinding {
  const empty = readableCharacters === 0;
  return {
    ruleCode: "insufficient-readable-text",
    category: "completeness",
    severity: "high",
    title: empty ? "No readable text found" : "Very little readable text found",
    explanation: empty
      ? "The file may be a scanned or image-only document. Its contents could not be checked."
      : `Only ${readableCharacters} readable characters were extracted. The file may be image-based or incomplete.`,
    evidence: null,
    evidenceLocation: null,
    suggestion:
      "Upload a text-based PDF or DOCX, or review the original manually. Image-only scans need OCR, which is not available in this review yet.",
  };
}

function placeholderFindings(text: string): NewFinding[] {
  const patterns = [
    /\[\[[^\]\n]{1,100}\]\]/g,
    /\{\{[^{}\n]{1,100}\}\}/g,
    /\b(?:TBD|TBA)\b/gi,
    /\bto be (?:confirmed|determined|advised|provided)\b/gi,
    /\binsert (?:the )?(?:name|date|amount|address|details|clause|term)\b/gi,
    /\[(?:insert|add|specify|name|date|amount|address|tenant|landlord)[^\]\n]{0,70}\]/gi,
  ];

  const seen = new Set<string>();
  const values: string[] = [];
  let occurrences = 0;

  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      occurrences += 1;
      const key = match[0].trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        values.push(match[0].trim());
      }
    }
  }

  if (occurrences === 0) return [];
  return [
    {
      ruleCode: "unresolved-placeholder",
      category: "completeness",
      severity: "high",
      title: "Unresolved placeholder text found",
      explanation: `The document contains ${occurrences} possible placeholder${occurrences === 1 ? "" : "s"} that may not have been completed.`,
      evidence: values.slice(0, 5).join(", "),
      evidenceLocation: `${occurrences} text ${occurrences === 1 ? "occurrence" : "occurrences"}`,
      suggestion: "Replace each placeholder with the final agreed information before signing.",
    },
  ];
}

function invalidDateFindings(dates: FoundDate[]): NewFinding[] {
  const invalid = new Map<string, string>();
  for (const date of dates) {
    if (!date.parsed.ok) invalid.set(date.raw.toLowerCase(), date.raw);
  }
  if (invalid.size === 0) return [];
  const examples = [...invalid.values()];
  return [
    {
      ruleCode: "invalid-calendar-date",
      category: "dates",
      severity: "medium",
      title: "Invalid calendar date found",
      explanation: "One or more dates do not correspond to a real calendar day.",
      evidence: examples.slice(0, 5).join(", "),
      evidenceLocation: `${invalid.size} invalid date ${invalid.size === 1 ? "value" : "values"}`,
      suggestion: "Correct the date and check any related dates or cross-references.",
    },
  ];
}

const START_PHRASE =
  /(?:\bfrom|\bcommenc(?:e|es|ing|ement)(?:\s+date)?|\bstart(?:s|ing|\s+date)?|\beffective(?:\s+(?:date|from))?|\bbegin(?:s|ning|\s+date)?)\s*(?:on|:)?\s*$/i;
const END_PHRASE =
  /^\s*(?:to|until|through|ends?(?:\s+(?:on|date))?|ending(?:\s+on)?|and\s+(?:ending|expiring|ends?)(?:\s+on)?|expir(?:ing|es|y|ation)(?:\s+(?:on|date))?)\s*(?:on|:)?\s*$/i;

function dateRangeFindings(text: string, dates: FoundDate[]): NewFinding[] {
  const reversed: string[] = [];
  for (let index = 0; index < dates.length - 1; index++) {
    const start = dates[index];
    const end = dates[index + 1];
    if (!start.parsed.ok || !end.parsed.ok) continue;
    if (!start.parsed.unambiguous || !end.parsed.unambiguous) continue;
    if (end.index - start.end > 90) continue;

    const before = text.slice(Math.max(0, start.index - 80), start.index);
    const between = text.slice(start.end, end.index);
    if (!START_PHRASE.test(before) || !END_PHRASE.test(between)) continue;
    if (end.parsed.value <= start.parsed.value) {
      reversed.push(text.slice(start.index, end.end).replace(/\s+/g, " ").trim());
    }
  }

  if (reversed.length === 0) return [];
  return [
    {
      ruleCode: "date-range-order",
      category: "dates",
      severity: "high",
      title: "End date is not after the start date",
      explanation:
        "The document gives an end or expiry date that falls on or before its stated start date.",
      evidence: [...new Set(reversed)].slice(0, 3).join(" | "),
      evidenceLocation: "Dates joined by a start/end phrase",
      suggestion: "Check the term dates and correct any inconsistent date or cross-reference.",
    },
  ];
}

const SIGNABLE_DOCUMENT =
  /\b(?:agreement|contract|lease|tenancy|deed|memorandum|guarantee|undertaking|power\s+of\s+attorney)\b/i;
const SIGNATURE_WORDING =
  /\b(?:signature|signatories|signatory|signed\s+by|executed\s+by|execution\s+clause|in\s+witness\s+whereof|witnessed\s+by)\b/i;

function missingSignatureFindings(text: string): NewFinding[] {
  if (!SIGNABLE_DOCUMENT.test(text) || SIGNATURE_WORDING.test(text)) return [];
  return [
    {
      ruleCode: "missing-signature-wording",
      category: "signatures",
      severity: "medium",
      title: "No signature or execution wording detected",
      explanation:
        "This looks like a signable agreement, but no signature, signatory or execution wording was found in the extracted text. The check cannot detect a signature that exists only in an image.",
      evidence: null,
      evidenceLocation: null,
      suggestion: "Check the original for an execution block for every required party.",
    },
  ];
}

const SEVERITY_ORDER: Record<FindingSeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
  info: 3,
};

/**
 * The first, deliberately conservative review engine. It checks properties of
 * the extracted text only. It does not give legal advice or claim compliance.
 */
export function runBasicReview(text: string): BasicReviewResult {
  const readableCharacters = compactLength(text);
  let findings: NewFinding[];

  if (readableCharacters < 120) {
    findings = [insufficientTextFinding(text, readableCharacters)];
  } else {
    const dates = findDates(text);
    findings = [
      ...placeholderFindings(text),
      ...invalidDateFindings(dates),
      ...dateRangeFindings(text, dates),
      ...missingSignatureFindings(text),
    ].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
  }

  return {
    engineVersion: BASIC_REVIEW_ENGINE_VERSION,
    summary:
      findings.length === 0
        ? "Basic review completed. No issues were detected by the checks that ran."
        : `Basic review completed with ${findings.length} potential ${findings.length === 1 ? "issue" : "issues"} to check.`,
    findings,
  };
}
