import { describe, expect, it } from "vitest";
import { resolveDocument } from "../engine";
import type { Answers } from "../engine";
import type { Json, TemplateQuestion } from "../types";
import { answersFromRows, splitForSave } from "./answers";
import { koboToMoneyInput, moneyToKobo, parseFieldValue, parseStepInput } from "./input";
import { buildSteps, isVisible } from "./steps";
import { validateAnswers } from "./validate";
import { TEST_TEMPLATE_QUESTIONS, TEST_TEMPLATE_SCHEMA } from "./testTemplate.fixture";

const questions = TEST_TEMPLATE_QUESTIONS;
const steps = buildSteps(questions);
const byKey = (key: string): TemplateQuestion => {
  const found = questions.find((q) => q.field_key === key);
  if (!found) throw new Error(`no question ${key}`);
  return found;
};

describe("buildSteps", () => {
  it("groups questions into steps in order, with the group at its first field", () => {
    expect(steps.map((s) => s.title)).toEqual(["Parties", "Premises", "Rent"]);
    expect(steps[0].items.map((i) => (i.kind === "field" ? i.question.field_key : `group:${i.groupKey}`))).toEqual([
      "landlord_name",
      "group:tenants",
    ]);
    const group = steps[0].items[1];
    expect(group.kind).toBe("group");
    if (group.kind === "group") {
      expect(group.label).toBe("Tenant");
      expect(group.fields.map((f) => f.field_key)).toEqual(["tenants.name", "tenants.phone"]);
      expect(group.minRows).toBe(1);
    }
  });

  it("does not depend on the order questions arrive in", () => {
    const shuffled = [...questions].reverse();
    expect(buildSteps(shuffled).map((s) => s.title)).toEqual(["Parties", "Premises", "Rent"]);
  });

  it("makes a group optional when none of its fields is required", () => {
    const optional = questions.map((q) => (q.group_key === "tenants" ? { ...q, required: false } : q));
    const group = buildSteps(optional)[0].items[1];
    expect(group.kind === "group" && group.minRows).toBe(0);
  });
});

describe("isVisible", () => {
  it("shows a conditional question only when its condition holds", () => {
    const count = byKey("instalment_count");
    expect(isVisible(count, { payment_plan: "instalments" })).toBe(true);
    expect(isVisible(count, { payment_plan: "annual" })).toBe(false);
    expect(isVisible(count, {})).toBe(false);
    expect(isVisible(byKey("annual_rent"), {})).toBe(true);
  });
});

describe("money input", () => {
  it("converts naira text to kobo", () => {
    expect(moneyToKobo("1500000")).toBe(150000000);
    expect(moneyToKobo("1,500,000.50")).toBe(150000050);
    expect(moneyToKobo("₦2,000.5")).toBe(200050);
    expect(moneyToKobo("0.05")).toBe(5);
    expect(moneyToKobo(" 100 ")).toBe(10000);
  });

  it("rejects anything else", () => {
    for (const bad of ["", "abc", "-5", "12.345", "1.500.000", "1e6", "12,3,4x"]) {
      expect(moneyToKobo(bad)).toBeNull();
    }
  });

  it("converts back for editing", () => {
    expect(koboToMoneyInput(150000000)).toBe("1500000");
    expect(koboToMoneyInput(150000050)).toBe("1500000.50");
    expect(koboToMoneyInput(5)).toBe("0.05");
    expect(moneyToKobo(koboToMoneyInput(123456789))).toBe(123456789);
  });
});

describe("parseFieldValue", () => {
  const parse = (key: string, raw: string) => parseFieldValue(byKey(key), raw);

  it("treats blank as no answer", () => {
    expect(parse("landlord_name", "   ")).toEqual({ ok: true, value: undefined });
  });

  it("trims text and converts money, numbers, dates and yes/no", () => {
    expect(parse("landlord_name", "  Ada Obi ")).toEqual({ ok: true, value: "Ada Obi" });
    expect(parse("annual_rent", "1,200,000")).toEqual({ ok: true, value: 120000000 });
    expect(parse("instalment_count", "4")).toEqual({ ok: true, value: 4 });
    expect(parse("start_date", "2026-11-01")).toEqual({ ok: true, value: "2026-11-01" });
    expect(parse("furnished", "yes")).toEqual({ ok: true, value: true });
    expect(parse("furnished", "No")).toEqual({ ok: true, value: false });
  });

  it("reports what it cannot read", () => {
    expect(parse("annual_rent", "lots").ok).toBe(false);
    expect(parse("instalment_count", "four").ok).toBe(false);
    expect(parse("start_date", "2026-02-30").ok).toBe(false);
    expect(parse("furnished", "maybe").ok).toBe(false);
  });
});

describe("parseStepInput", () => {
  it("builds answers, with a group as rows, and drops blank rows", () => {
    const result = parseStepInput(steps[0], {
      landlord_name: " Ada Obi ",
      "tenants.0.name": "Bola",
      "tenants.0.phone": "",
      "tenants.1.name": "",
      "tenants.1.phone": "",
      "tenants.2.name": "Chidi",
      "tenants.2.phone": "08012345678",
    });
    expect(result.errors).toEqual({});
    expect(result.answers).toEqual({
      landlord_name: "Ada Obi",
      tenants: [{ name: "Bola" }, { name: "Chidi", phone: "08012345678" }],
    });
  });

  it("marks cleared fields as null and leaves unsubmitted fields out", () => {
    const result = parseStepInput(steps[1], { premises_address: "" });
    expect(result.answers).toEqual({ premises_address: null });
  });

  it("clears a group when every row is blank", () => {
    const result = parseStepInput(steps[0], { "tenants.0.name": "", "tenants.0.phone": "" });
    expect(result.answers).toEqual({ tenants: null });
  });

  it("reports parse errors against the input name", () => {
    const result = parseStepInput(steps[2], { annual_rent: "lots", payment_plan: "annual" });
    expect(result.errors).toEqual({ annual_rent: "Enter an amount in naira, for example 1,500,000 or 1,500,000.50." });
    expect(result.answers).toEqual({ payment_plan: "annual" });
  });
});

describe("validateAnswers", () => {
  const complete: Answers = {
    landlord_name: "Ada Obi",
    tenants: [{ name: "Bola" }],
    premises_address: "12 Allen Avenue, Ikeja",
    furnished: false,
    start_date: "2026-11-01",
    annual_rent: 120000000,
    payment_plan: "annual",
  };

  it("passes complete answers, and does not ask for a hidden question", () => {
    expect(validateAnswers(steps, complete)).toEqual({});
  });

  it("requires every visible required question and the group", () => {
    const errors = validateAnswers(steps, {});
    expect(Object.keys(errors).sort()).toEqual(
      ["annual_rent", "furnished", "landlord_name", "payment_plan", "premises_address", "start_date", "tenants"].sort()
    );
  });

  it("does not treat false as missing", () => {
    expect(validateAnswers(steps, complete).furnished).toBeUndefined();
  });

  it("asks for the instalment count only when paying in instalments, and checks its range", () => {
    const instalments: Answers = { ...complete, payment_plan: "instalments" };
    expect(validateAnswers(steps, instalments).instalment_count).toBe("This field is required.");
    expect(validateAnswers(steps, { ...instalments, instalment_count: 1 }).instalment_count).toBe("Enter 2 or more.");
    expect(validateAnswers(steps, { ...instalments, instalment_count: 13 }).instalment_count).toBe("Enter 12 or less.");
    expect(validateAnswers(steps, { ...instalments, instalment_count: 4 })).toEqual({});
  });

  it("reports problems inside group rows by row index", () => {
    const errors = validateAnswers(steps, {
      ...complete,
      tenants: [{ name: "Bola" }, { phone: "12" }, { name: "Chidi", phone: "08012345678" }],
    });
    expect(errors).toEqual({
      "tenants.1.name": "This field is required.",
      "tenants.1.phone": "Enter a valid phone number.",
    });
  });

  it("rejects an option that is not on the list and a bad amount", () => {
    const errors = validateAnswers(steps, { ...complete, payment_plan: "monthly", annual_rent: 10.5 });
    expect(errors.payment_plan).toBe("Choose one of the options.");
    expect(errors.annual_rent).toBe("Enter a valid amount.");
  });
});

describe("saving answers", () => {
  it("splits answers into upserts and deletes", () => {
    const split = splitForSave({ a: "x", b: null, c: [], d: "  ", e: 0, f: false, g: [{ name: "Ada" }] });
    expect(split.deletes).toEqual(["b", "c", "d"]);
    expect(split.upserts.map((r) => r.field_key)).toEqual(["a", "e", "f", "g"]);
  });

  it("rebuilds answers from stored rows", () => {
    const rows: Array<{ field_key: string; answer: Json }> = [
      { field_key: "landlord_name", answer: "Ada Obi" },
      { field_key: "tenants", answer: [{ name: "Bola" }] },
    ];
    expect(answersFromRows(rows)).toEqual({ landlord_name: "Ada Obi", tenants: [{ name: "Bola" }] });
  });
});

describe("questionnaire to document, end to end", () => {
  function fillIn(inputs: Array<Record<string, string>>): Answers {
    let answers: Answers = {};
    inputs.forEach((input, index) => {
      const result = parseStepInput(steps[index], input);
      expect(result.errors).toEqual({});
      const split = splitForSave(result.answers);
      answers = { ...answers, ...Object.fromEntries(split.upserts.map((r) => [r.field_key, r.answer])) };
    });
    return answers;
  }

  const parties = {
    landlord_name: "Ada Obi",
    "tenants.0.name": "Bola Ade",
    "tenants.1.name": "Chidi Eze",
  };

  it("produces a complete tenancy agreement paid annually", () => {
    const answers = fillIn([
      parties,
      { premises_address: "12 Allen Avenue, Ikeja", furnished: "no", start_date: "2026-11-01" },
      { annual_rent: "1,200,000", payment_plan: "annual" },
    ]);
    expect(validateAnswers(steps, answers)).toEqual({});
    const doc = resolveDocument(TEST_TEMPLATE_SCHEMA, answers, { reviewStatus: "draft" });
    expect(doc.complete).toBe(true);
    expect(doc.title).toBe("Tenancy Agreement for 12 Allen Avenue, Ikeja");
    const flat = doc.sections.flatMap((s) => s.clauses.flatMap((c) => [c, ...c.children]));
    expect(flat.map((c) => `${c.id}:${c.number}`)).toEqual([
      "parties_intro:null",
      "premises:1",
      "unfurnished:2",
      "rent:3",
      "rent_annual:3.1",
      "landlord_signature:null",
      "tenant_signature:null",
      "tenant_signature:null",
    ]);
    const text = flat.flatMap((c) => c.paragraphs).join("\n");
    expect(text).toContain("made on the 1st day of November, 2026 between Ada Obi (the Landlord) and Bola Ade and Chidi Eze (the Tenant)");
    expect(text).toContain("₦1,200,000.00 (One Million Two Hundred Thousand Naira)");
    expect(text).toContain("Signed by Tenant 2 of 2: Chidi Eze");
    expect(doc.notices.length).toBe(2);
  });

  it("produces instalments whose parts add up to the rent", () => {
    const answers = fillIn([
      parties,
      { premises_address: "12 Allen Avenue, Ikeja", furnished: "yes", start_date: "2026-11-01" },
      { annual_rent: "1,000,000.01", payment_plan: "instalments", instalment_count: "3" },
    ]);
    expect(validateAnswers(steps, answers)).toEqual({});
    const doc = resolveDocument(TEST_TEMPLATE_SCHEMA, answers, { reviewStatus: "draft" });
    expect(doc.complete).toBe(true);
    const text = doc.sections.flatMap((s) => s.clauses.flatMap((c) => [c, ...c.children])).flatMap((c) => c.paragraphs).join("\n");
    expect(text).toContain("The premises are let furnished.");
    expect(text).toContain("3 instalments of ₦333,333.33, with a final instalment of ₦333,333.35");
  });

  it("reports what is still missing when the questionnaire is incomplete", () => {
    const answers = fillIn([parties]);
    const doc = resolveDocument(TEST_TEMPLATE_SCHEMA, answers, { reviewStatus: "draft" });
    expect(doc.complete).toBe(false);
    expect(doc.issues.some((i) => i.key === "premises_address")).toBe(true);
  });
});
