import { describe, expect, it } from "vitest";
import type { Json } from "../types";
import { parseTemplateSchema } from "./parse";
import { TEST_TEMPLATE_SCHEMA } from "../questionnaire/testTemplate.fixture";

const clone = (): { [key: string]: Json } => JSON.parse(JSON.stringify(TEST_TEMPLATE_SCHEMA));

describe("parseTemplateSchema", () => {
  it("accepts a well-formed template, including one that came through JSON", () => {
    expect(parseTemplateSchema(clone())?.title).toBe("Tenancy Agreement for {{premises_address}}");
  });

  it("rejects things that are not templates", () => {
    expect(parseTemplateSchema(null)).toBeNull();
    expect(parseTemplateSchema(undefined)).toBeNull();
    expect(parseTemplateSchema("template")).toBeNull();
    expect(parseTemplateSchema([])).toBeNull();
    expect(parseTemplateSchema({})).toBeNull();
  });

  it("rejects the wrong version, a missing title and missing sections", () => {
    expect(parseTemplateSchema({ ...clone(), schemaVersion: 2 })).toBeNull();
    expect(parseTemplateSchema({ ...clone(), title: 5 })).toBeNull();
    expect(parseTemplateSchema({ ...clone(), sections: "nope" })).toBeNull();
  });

  it("rejects a section or clause with the wrong shape", () => {
    expect(parseTemplateSchema({ ...clone(), sections: [{ id: "s" }] })).toBeNull();
    expect(parseTemplateSchema({ ...clone(), sections: [{ id: "s", clauses: [{ text: "no id" }] }] })).toBeNull();
    expect(parseTemplateSchema({ ...clone(), sections: [{ id: "s", clauses: [{ id: "c", text: 5 }] }] })).toBeNull();
    expect(
      parseTemplateSchema({ ...clone(), sections: [{ id: "s", clauses: [{ id: "c", repeat: { group: 1 } }] }] })
    ).toBeNull();
    expect(
      parseTemplateSchema({ ...clone(), sections: [{ id: "s", clauses: [{ id: "c", children: [{ id: "" }] }] }] })
    ).toBeNull();
  });

  it("rejects calculations that are not an object", () => {
    expect(parseTemplateSchema({ ...clone(), calculations: [] })).toBeNull();
  });
});
