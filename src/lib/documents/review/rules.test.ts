import { describe, expect, it } from "vitest";
import { BASIC_REVIEW_ENGINE_VERSION, runBasicReview } from "./rules";

const cleanAgreement = [
  "TENANCY AGREEMENT",
  "",
  "This agreement is made on 1 January 2026 between Ada Obi (Landlord) and Bola Ade (Tenant).",
  "The tenancy starts on 1 January 2026 and ends on 31 December 2026.",
  "The annual rent is NGN 1,200,000, payable as agreed by the parties.",
  "The premises are at 12 Allen Avenue, Ikeja, Lagos.",
  "",
  "Signed by the Landlord: Ada Obi",
  "Signed by the Tenant: Bola Ade",
].join("\n");

describe("runBasicReview", () => {
  it("returns no findings for a complete text-level agreement sample", () => {
    const result = runBasicReview(cleanAgreement);
    expect(result.engineVersion).toBe(BASIC_REVIEW_ENGINE_VERSION);
    expect(result.findings).toEqual([]);
    expect(result.summary).toContain("No issues were detected");
  });

  it("stops after reporting that there is not enough text to review", () => {
    const result = runBasicReview("Lease {{tenant_name}} signed");
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      ruleCode: "insufficient-readable-text",
      severity: "high",
      category: "completeness",
    });
  });

  it("counts unresolved placeholders and lists unique examples as evidence", () => {
    const result = runBasicReview(
      `${cleanAgreement}\nRent: {{rent_amount}}. Start date: [insert date]. Payment: TBD. {{rent_amount}}.`
    );
    const finding = result.findings.find((item) => item.ruleCode === "unresolved-placeholder");
    expect(finding?.severity).toBe("high");
    expect(finding?.evidence).toContain("{{rent_amount}}");
    expect(finding?.evidence).toContain("[insert date]");
    expect(finding?.evidence).toContain("TBD");
    expect(finding?.explanation).toContain("5 possible placeholders");
  });

  it("flags an impossible date", () => {
    const result = runBasicReview(`${cleanAgreement}\nPossession date: 31/02/2026.`);
    const finding = result.findings.find((item) => item.ruleCode === "invalid-calendar-date");
    expect(finding?.evidence).toBe("31/02/2026");
    expect(finding?.category).toBe("dates");
  });

  it("flags an end date that is before the stated start date", () => {
    const result = runBasicReview(
      cleanAgreement.replace(
        "starts on 1 January 2026 and ends on 31 December 2026",
        "starts on 31 December 2026 and ends on 1 January 2026"
      )
    );
    const finding = result.findings.find((item) => item.ruleCode === "date-range-order");
    expect(finding?.severity).toBe("high");
    expect(finding?.evidence).toContain("31 December 2026 and ends on 1 January 2026");
  });

  it("does not compare ambiguous day/month dates", () => {
    const result = runBasicReview(
      cleanAgreement.replace(
        "starts on 1 January 2026 and ends on 31 December 2026",
        "starts on 05/06/2026 and ends on 04/06/2026"
      )
    );
    expect(result.findings.some((item) => item.ruleCode === "date-range-order")).toBe(false);
  });

  it("flags a signable document with no signature or execution wording", () => {
    const withoutSignatures = cleanAgreement
      .replace("Signed by the Landlord: Ada Obi", "Landlord: Ada Obi")
      .replace("Signed by the Tenant: Bola Ade", "Tenant: Bola Ade");
    const result = runBasicReview(withoutSignatures);
    const finding = result.findings.find((item) => item.ruleCode === "missing-signature-wording");
    expect(finding?.category).toBe("signatures");
    expect(finding?.severity).toBe("medium");
  });

  it("does not require signature wording in a non-signable note", () => {
    const result = runBasicReview(
      "PROJECT NOTE\nA meeting was held on 1 January 2026 to discuss the new office. The team agreed to publish a summary before the end of the month and to share it with everyone who attended."
    );
    expect(result.findings).toEqual([]);
  });
});
