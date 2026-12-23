import { describe, expect, it } from "vitest";
import { resolveDocument } from "../engine";
import type { Answers, TemplateSchema } from "../engine";
import { buildReviewItems, canFinalize, labelForKey, splitMissing, stepForKey } from "./review";
import { buildSteps } from "./steps";
import { validateAnswers } from "./validate";
import { TEST_TEMPLATE_QUESTIONS, TEST_TEMPLATE_SCHEMA } from "./testTemplate.fixture";

const steps = buildSteps(TEST_TEMPLATE_QUESTIONS);

const complete: Answers = {
  landlord_name: "Ada Obi",
  tenants: [{ name: "Bola" }],
  premises_address: "12 Allen Avenue",
  furnished: false,
  start_date: "2026-11-01",
  annual_rent: 120000000,
  payment_plan: "annual",
};

function review(schema: TemplateSchema, answers: Answers) {
  const errors = validateAnswers(steps, answers);
  const resolved = resolveDocument(schema, answers, { reviewStatus: "draft" });
  return { errors, resolved, items: buildReviewItems(steps, errors, resolved.issues) };
}

describe("stepForKey", () => {
  it("finds the step that asks for a key, including group paths", () => {
    expect(stepForKey(steps, "landlord_name")).toBe(1);
    expect(stepForKey(steps, "tenants")).toBe(1);
    expect(stepForKey(steps, "tenants.name")).toBe(1);
    expect(stepForKey(steps, "tenants.1.name")).toBe(1);
    expect(stepForKey(steps, "start_date")).toBe(2);
    expect(stepForKey(steps, "annual_rent")).toBe(3);
    expect(stepForKey(steps, "total")).toBeNull();
    expect(stepForKey(steps, "item.phone")).toBeNull();
  });
});

describe("labelForKey", () => {
  it("uses the question text, and the row number inside a group", () => {
    expect(labelForKey(steps, "annual_rent")).toBe("Annual rent in naira");
    expect(labelForKey(steps, "tenants.name")).toBe("Full name of the tenant");
    expect(labelForKey(steps, "tenants.1.name")).toBe("Tenant 2: Full name of the tenant");
    expect(labelForKey(steps, "tenants")).toBe("Tenants");
    expect(labelForKey(steps, "mystery")).toBe("mystery");
  });
});

describe("buildReviewItems", () => {
  it("lists each required answer once, with its step, and does not repeat what the engine also found", () => {
    const { errors, items } = review(TEST_TEMPLATE_SCHEMA, {});
    expect(items.length).toBe(Object.keys(errors).length);
    expect(items.every((i) => i.kind === "fix" && i.step !== null)).toBe(true);
    const rent = items.find((i) => i.label === "Annual rent in naira");
    expect(rent?.step).toBe(3);
    expect(rent?.stepTitle).toBe("Rent");
    expect(rent?.message).toBe("This field is required.");
  });

  it("labels a problem inside one group row", () => {
    const { items } = review(TEST_TEMPLATE_SCHEMA, { ...complete, tenants: [{ name: "Bola" }, { phone: "12" }] });
    const labels = items.map((i) => i.label);
    expect(labels).toContain("Tenant 2: Full name of the tenant");
    expect(labels).toContain("Tenant 2: Tenant phone number");
  });

  it("reports an optional value the text needs but nobody gave", () => {
    const schema: TemplateSchema = {
      schemaVersion: 1,
      title: "T",
      sections: [{ id: "s", clauses: [{ id: "c", text: "Phone: {{tenants.phone}}" }] }],
    };
    const { errors, items } = review(schema, complete);
    expect(errors).toEqual({});
    expect(items.length).toBe(1);
    expect(items[0]).toEqual({
      kind: "missing",
      step: 1,
      stepTitle: "Parties",
      label: "Tenant phone number",
      message: "The document needs this, but it has not been answered.",
    });
  });

  it("separates problems the person cannot fix from their own answers", () => {
    const schema: TemplateSchema = {
      schemaVersion: 1,
      title: "T",
      sections: [{ id: "s", clauses: [{ id: "c", text: "{{unknown_field}} {{landlord_name|shout}}" }] }],
    };
    const { items } = review(schema, complete);
    expect(items.every((i) => i.kind === "template" && i.step === null)).toBe(true);
    expect(items.map((i) => i.label).sort()).toEqual(["landlord_name", "unknown_field"]);
  });

  it("has nothing to report for a complete document", () => {
    const { items, errors, resolved } = review(TEST_TEMPLATE_SCHEMA, complete);
    expect(items).toEqual([]);
    expect(canFinalize(errors, resolved.issues)).toBe(true);
  });
});

describe("canFinalize", () => {
  it("needs both valid answers and a document without gaps", () => {
    const empty = review(TEST_TEMPLATE_SCHEMA, {});
    expect(canFinalize(empty.errors, empty.resolved.issues)).toBe(false);
    expect(canFinalize({}, empty.resolved.issues)).toBe(false);
    expect(canFinalize({ landlord_name: "x" }, [])).toBe(false);
  });
});

describe("splitMissing", () => {
  it("separates gaps from text", () => {
    expect(splitMissing("Rent is [[annual_rent]] per year, paid by [[payer]].")).toEqual([
      { kind: "text", value: "Rent is " },
      { kind: "missing", value: "annual_rent" },
      { kind: "text", value: " per year, paid by " },
      { kind: "missing", value: "payer" },
      { kind: "text", value: "." },
    ]);
    expect(splitMissing("No gaps.")).toEqual([{ kind: "text", value: "No gaps." }]);
    expect(splitMissing("")).toEqual([]);
    expect(splitMissing("[[x]]")).toEqual([{ kind: "missing", value: "x" }]);
  });
});
