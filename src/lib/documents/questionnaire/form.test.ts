import { describe, expect, it } from "vitest";
import type { Answers } from "../engine/schema";
import { answersToFormValues, removeGroupRow, rowObject, valueToInput } from "./form";
import { parseStepInput } from "./input";
import { buildSteps } from "./steps";
import type { GroupItem } from "./model";
import { TEST_TEMPLATE_QUESTIONS } from "./testTemplate.fixture";

const steps = buildSteps(TEST_TEMPLATE_QUESTIONS);
const question = (key: string) => {
  const found = TEST_TEMPLATE_QUESTIONS.find((q) => q.field_key === key);
  if (!found) throw new Error(`no question ${key}`);
  return found;
};
const tenants = (): GroupItem => {
  const item = steps[0].items[1];
  if (item.kind !== "group") throw new Error("expected the tenants group");
  return item;
};

describe("valueToInput", () => {
  it("shows stored values the way a person types them", () => {
    expect(valueToInput(question("annual_rent"), 150000050)).toBe("1500000.50");
    expect(valueToInput(question("annual_rent"), 120000000)).toBe("1200000");
    expect(valueToInput(question("furnished"), true)).toBe("yes");
    expect(valueToInput(question("furnished"), false)).toBe("no");
    expect(valueToInput(question("instalment_count"), 4)).toBe("4");
    expect(valueToInput(question("start_date"), "2026-11-01")).toBe("2026-11-01");
    expect(valueToInput(question("landlord_name"), undefined)).toBe("");
    expect(valueToInput(question("landlord_name"), null)).toBe("");
  });
});

describe("answersToFormValues", () => {
  it("fills ordinary fields and one set of inputs per stored group row", () => {
    const state = answersToFormValues(steps[0], {
      landlord_name: "Ada Obi",
      tenants: [{ name: "Bola", phone: "08012345678" }, { name: "Chidi" }],
    });
    expect(state.values).toEqual({
      landlord_name: "Ada Obi",
      "tenants.0.name": "Bola",
      "tenants.0.phone": "08012345678",
      "tenants.1.name": "Chidi",
      "tenants.1.phone": "",
    });
    expect(state.rowCounts).toEqual({ tenants: 2 });
  });

  it("shows one empty row for a required group with no answers", () => {
    const state = answersToFormValues(steps[0], {});
    expect(state.values).toEqual({ landlord_name: "" });
    expect(state.rowCounts).toEqual({ tenants: 1 });
  });

  it("shows no rows for an optional group with no answers", () => {
    const optional = buildSteps(
      TEST_TEMPLATE_QUESTIONS.map((q) => (q.group_key === "tenants" ? { ...q, required: false } : q))
    );
    expect(answersToFormValues(optional[0], {}).rowCounts).toEqual({ tenants: 0 });
  });

  it("converts money, yes/no and choices for the rent step", () => {
    const state = answersToFormValues(steps[2], {
      annual_rent: 120000000,
      payment_plan: "instalments",
      instalment_count: 4,
    });
    expect(state.values).toEqual({ annual_rent: "1200000", payment_plan: "instalments", instalment_count: "4" });
  });

  it("round-trips through parseStepInput", () => {
    const premises: Answers = { premises_address: "12 Allen Avenue", furnished: true, start_date: "2026-11-01" };
    const first = answersToFormValues(steps[1], premises);
    expect(parseStepInput(steps[1], first.values)).toEqual({ answers: premises, errors: {} });

    const parties: Answers = { landlord_name: "Ada Obi", tenants: [{ name: "Bola", phone: "08012345678" }, { name: "Chidi" }] };
    const second = answersToFormValues(steps[0], parties);
    expect(parseStepInput(steps[0], second.values)).toEqual({ answers: parties, errors: {} });
  });
});

describe("removeGroupRow", () => {
  const values = {
    landlord_name: "Ada",
    "tenants.0.name": "A",
    "tenants.0.phone": "0801",
    "tenants.1.name": "B",
    "tenants.1.phone": "0802",
    "tenants.2.name": "C",
    "tenants.2.phone": "0803",
  };

  it("removes a middle row and shifts later rows up", () => {
    expect(removeGroupRow(values, tenants(), 1, 3)).toEqual({
      landlord_name: "Ada",
      "tenants.0.name": "A",
      "tenants.0.phone": "0801",
      "tenants.1.name": "C",
      "tenants.1.phone": "0803",
    });
  });

  it("removes the last row and the first row", () => {
    expect(Object.keys(removeGroupRow(values, tenants(), 2, 3)).sort()).toEqual(
      ["landlord_name", "tenants.0.name", "tenants.0.phone", "tenants.1.name", "tenants.1.phone"].sort()
    );
    expect(removeGroupRow(values, tenants(), 0, 3)["tenants.0.name"]).toBe("B");
  });

  it("does not change the values it was given", () => {
    const copy = { ...values };
    removeGroupRow(values, tenants(), 1, 3);
    expect(values).toEqual(copy);
  });
});

describe("rowObject", () => {
  it("builds the row from what is typed, skipping blanks and unreadable values", () => {
    const row = rowObject(tenants(), 1, {
      "tenants.1.name": " Bola ",
      "tenants.1.phone": "",
    });
    expect(row).toEqual({ name: "Bola" });
  });
});
