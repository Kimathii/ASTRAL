import mammoth from "mammoth";
import { describe, expect, it } from "vitest";
import { resolveDocument } from "./engine";
import { buildDocumentDocx } from "./export";
import {
  TEST_TEMPLATE_SCHEMA,
} from "./questionnaire/testTemplate.fixture";

describe("buildDocumentDocx", () => {
  it("creates an editable Word copy of the resolved document", async () => {
    const resolved = resolveDocument(
      TEST_TEMPLATE_SCHEMA,
      {
        landlord_name: "Ada Obi",
        tenants: [{ name: "Bola Ade", phone: "08012345678" }],
        premises_address: "12 Allen Avenue, Ikeja",
        furnished: true,
        start_date: "2026-01-01",
        annual_rent: 120000000,
        payment_plan: "annual",
      },
      { reviewStatus: "draft" }
    );
    const buffer = await buildDocumentDocx(resolved);
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
    const extracted = await mammoth.extractRawText({ buffer });
    expect(extracted.value).toContain("Tenancy Agreement for 12 Allen Avenue, Ikeja");
    expect(extracted.value).toContain("Signed by the Landlord: Ada Obi");
    expect(extracted.value).toContain("not legal advice");
    expect(extracted.value).toContain("draft pending review");
  });
});
