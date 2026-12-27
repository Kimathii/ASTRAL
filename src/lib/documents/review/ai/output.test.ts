import { describe, expect, it } from "vitest";
import type { ExtractedPage } from "../extract";
import type { NewFinding } from "../rules";
import {
  AiReviewOutputError,
  AI_REVIEW_JSON_SCHEMA,
  validateAndMapAiOutput,
} from "./output";

const pages: ExtractedPage[] = [
  {
    pageNumber: 1,
    text: "TENANCY AGREEMENT\n7. Entry. The Landlord may enter the premises at any time without notice.\nTenant placeholder {{tenant_name}}.\nSigned by the parties.",
  },
  {
    pageNumber: 2,
    text: "Rent. The Tenant shall pay NGN 1,200,000 each year on or before 1 January.",
  },
];

function aiFinding(overrides: Record<string, unknown> = {}) {
  return {
    code: "uneven_or_risky_term",
    category: "risk",
    severity: "medium",
    title: "Landlord entry without notice",
    explanation:
      "The clause allows entry at any time without notice, which may interfere with the tenant's quiet enjoyment.",
    evidence: "The Landlord may enter the premises at any time without notice.",
    evidence_page: 1,
    clause_reference: "Clause 7",
    suggestion: "Agree reasonable notice periods and permitted reasons for entry.",
    ...overrides,
  };
}

const existing: NewFinding[] = [
  {
    ruleCode: "unresolved-placeholder",
    category: "completeness",
    severity: "high",
    title: "Unresolved placeholder text found",
    explanation: "Placeholder remains.",
    evidence: "{{tenant_name}}",
    evidenceLocation: "1 text occurrence",
    suggestion: "Complete the placeholder.",
  },
];

describe("AI output schema", () => {
  it("is strict and permits an empty findings list", () => {
    expect(AI_REVIEW_JSON_SCHEMA.properties.findings.type).toBe("array");
    expect(AI_REVIEW_JSON_SCHEMA.additionalProperties).toBe(false);
    expect(AI_REVIEW_JSON_SCHEMA.required).toEqual(["findings"]);
  });
});

describe("validateAndMapAiOutput", () => {
  it("maps a verified finding to the shared finding shape with evidence location", () => {
    const result = validateAndMapAiOutput({ findings: [aiFinding()] }, pages);
    expect(result.rejectedCount).toBe(0);
    expect(result.findings).toEqual([
      {
        ruleCode: "ai.uneven_or_risky_term",
        category: "risk",
        severity: "medium",
        title: "Landlord entry without notice",
        explanation:
          "The clause allows entry at any time without notice, which may interfere with the tenant's quiet enjoyment.",
        evidence: "The Landlord may enter the premises at any time without notice.",
        evidenceLocation: "Page 1 · Clause 7",
        suggestion: "Agree reasonable notice periods and permitted reasons for entry.",
      },
    ]);
  });

  it("uses our own page lookup so a wrong model-supplied page is corrected", () => {
    const result = validateAndMapAiOutput(
      {
        findings: [
          aiFinding({
            evidence: "The Tenant shall pay NGN 1,200,000 each year on or before 1 January.",
            evidence_page: 1,
            clause_reference: "",
          }),
        ],
      },
      pages
    );
    expect(result.findings[0].evidenceLocation).toBe("Page 2");
  });

  it("accepts whitespace and quote-style differences only when the quote is present", () => {
    const result = validateAndMapAiOutput(
      {
        findings: [
          aiFinding({
            evidence: "The Landlord may enter the premises at any time\nwithout notice.",
          }),
        ],
      },
      pages
    );
    expect(result.findings).toHaveLength(1);
  });

  it("drops a finding whose quote is not verifiably present in the document", () => {
    const result = validateAndMapAiOutput(
      {
        findings: [
          aiFinding({
            evidence: "The Landlord may enter whenever they want without any warning.",
          }),
        ],
      },
      pages
    );
    expect(result.findings).toEqual([]);
    expect(result.rejectedCount).toBe(1);
  });

  it("drops invalid codes, severities and empty text", () => {
    const result = validateAndMapAiOutput(
      {
        findings: [
          aiFinding({ code: "not_a_real_code" }),
          aiFinding({ severity: "critical" }),
          aiFinding({ title: "   " }),
          aiFinding({ suggestion: "" }),
        ],
      },
      pages
    );
    expect(result.findings).toEqual([]);
    expect(result.rejectedCount).toBe(4);
  });

  it("does not duplicate evidence already reported by deterministic checks", () => {
    const result = validateAndMapAiOutput(
      {
        findings: [
          aiFinding({
            code: "other_material_issue",
            category: "completeness",
            evidence: "{{tenant_name}}",
            evidence_page: 1,
          }),
        ],
      },
      pages,
      existing
    );
    expect(result.findings).toEqual([]);
    expect(result.rejectedCount).toBe(1);
  });

  it("rejects an AI finding that repeats a deterministic placeholder issue", () => {
    const result = validateAndMapAiOutput(
      {
        findings: [
          aiFinding({
            code: "conflicting_terms",
            category: "dates",
            evidence: "Tenant placeholder {{tenant_name}} is still present.",
            evidence_page: 1,
          }),
        ],
      },
      pages,
      existing
    );
    expect(result.findings).toEqual([]);
    expect(result.rejectedCount).toBe(1);
  });

  it("rejects an AI finding whose quote is already covered by a deterministic quote", () => {
    const dateBaseline: NewFinding[] = [
      {
        ruleCode: "date-range-order",
        category: "dates",
        severity: "high",
        title: "End date is not after the start date",
        explanation: "The dates conflict.",
        evidence: "The Landlord may enter the premises",
        evidenceLocation: "Dates joined by a start/end phrase",
        suggestion: "Check the dates.",
      },
    ];
    const result = validateAndMapAiOutput(
      { findings: [aiFinding()] },
      pages,
      dateBaseline
    );
    expect(result.findings).toEqual([]);
    expect(result.rejectedCount).toBe(1);
  });

  it("accepts an unpaginated DOCX quote with evidence_page 0", () => {
    const docxPages: ExtractedPage[] = [
      { pageNumber: null, text: "Clause 3: The Tenant shall not sublet the premises." },
    ];
    const result = validateAndMapAiOutput(
      {
        findings: [
          aiFinding({
            code: "ambiguous_obligation",
            category: "clarity",
            evidence: "The Tenant shall not sublet the premises.",
            evidence_page: 0,
            clause_reference: "Clause 3",
          }),
        ],
      },
      docxPages
    );
    expect(result.findings[0].evidenceLocation).toBe("Document text · Clause 3");
  });

  it("rejects a malformed top-level payload and more than the maximum number of findings", () => {
    expect(() => validateAndMapAiOutput({}, pages)).toThrow(AiReviewOutputError);
    expect(() =>
      validateAndMapAiOutput({ findings: Array.from({ length: 13 }, () => aiFinding()) }, pages)
    ).toThrow(AiReviewOutputError);
  });
});
