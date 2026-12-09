import { describe, expect, it } from "vitest";
import { resolveDocument, nairaWords, formatNaira } from "./index";
import type { Answers, ResolvedClause, ResolvedDocument, TemplateSchema } from "./index";

// Helpers ---------------------------------------------------------------

function schemaOf(overrides: Partial<TemplateSchema>): TemplateSchema {
  return { schemaVersion: 1, title: "Test", sections: [], ...overrides };
}

function oneSection(clauses: TemplateSchema["sections"][number]["clauses"], extra: Partial<TemplateSchema> = {}) {
  return schemaOf({ sections: [{ id: "s", clauses }], ...extra });
}

function flatten(clauses: ResolvedClause[]): ResolvedClause[] {
  return clauses.flatMap((c) => [c, ...flatten(c.children)]);
}

function allClauses(doc: ResolvedDocument): ResolvedClause[] {
  return doc.sections.flatMap((s) => flatten(s.clauses));
}

function text(doc: ResolvedDocument): string {
  return allClauses(doc).flatMap((c) => c.paragraphs).join("\n");
}

function kinds(doc: ResolvedDocument): string[] {
  return doc.issues.map((i) => `${i.kind}:${i.key}`);
}

// Placeholders ----------------------------------------------------------

describe("placeholders", () => {
  it("fills every occurrence from one answer", () => {
    const doc = resolveDocument(
      oneSection([{ id: "a", text: "{{landlord}} agrees. Signed by {{landlord}}." }]),
      { landlord: "Ada Obi" }
    );
    expect(text(doc)).toBe("Ada Obi agrees. Signed by Ada Obi.");
    expect(doc.complete).toBe(true);
  });

  it("fills the title and section headings", () => {
    const doc = resolveDocument(
      schemaOf({ title: "Tenancy of {{address}}", sections: [{ id: "s", heading: "Premises: {{address}}", clauses: [{ id: "a", text: "x" }] }] }),
      { address: "12 Allen Avenue" }
    );
    expect(doc.title).toBe("Tenancy of 12 Allen Avenue");
    expect(doc.sections[0].heading).toBe("Premises: 12 Allen Avenue");
  });

  it("shows [[key]] and reports a missing answer", () => {
    const doc = resolveDocument(oneSection([{ id: "a", text: "Rent is {{rent|naira}}." }]), {});
    expect(text(doc)).toBe("Rent is [[rent]].");
    expect(kinds(doc)).toEqual(["missing_answer:rent"]);
    expect(doc.complete).toBe(false);
  });

  it("treats blank strings and empty lists as missing", () => {
    const doc = resolveDocument(oneSection([{ id: "a", text: "{{a}} {{b}}" }]), { a: "   ", b: [] });
    expect(kinds(doc)).toEqual(["missing_answer:a", "missing_answer:b"]);
  });

  it("does not treat zero as missing", () => {
    const doc = resolveDocument(oneSection([{ id: "a", text: "{{n}}" }]), { n: 0 });
    expect(text(doc)).toBe("0");
    expect(doc.complete).toBe(true);
  });

  it("uses a custom missing placeholder", () => {
    const doc = resolveDocument(oneSection([{ id: "a", text: "{{x}}" }]), {}, { missingPlaceholder: (k) => `<${k}>` });
    expect(text(doc)).toBe("<x>");
  });

  it("splits blank lines into paragraphs", () => {
    const doc = resolveDocument(oneSection([{ id: "a", text: "One.\n\nTwo." }]), {});
    expect(allClauses(doc)[0].paragraphs).toEqual(["One.", "Two."]);
  });
});

// Formats ---------------------------------------------------------------

describe("formats", () => {
  const run = (placeholder: string, answers: Answers) =>
    text(resolveDocument(oneSection([{ id: "a", text: placeholder }]), answers));

  it("formats money held as kobo", () => {
    expect(run("{{rent|naira}}", { rent: 150000000 })).toBe("₦1,500,000.00");
    expect(run("{{rent|naira}}", { rent: 12345 })).toBe("₦123.45");
    expect(run("{{rent|naira}}", { rent: "250000" })).toBe("₦2,500.00");
  });

  it("writes money in words", () => {
    expect(nairaWords(150000000)).toBe("One Million Five Hundred Thousand Naira");
    expect(nairaWords(123456700)).toBe("One Million Two Hundred and Thirty-Four Thousand Five Hundred and Sixty-Seven Naira");
    expect(nairaWords(100000500)).toBe("One Million and Five Naira");
    expect(nairaWords(101)).toBe("One Naira and One Kobo");
    expect(nairaWords(50)).toBe("Fifty Kobo");
    expect(nairaWords(0)).toBe("Zero Naira");
    expect(run("{{rent|naira_words}}", { rent: 150000000 })).toBe("One Million Five Hundred Thousand Naira");
  });

  it("rejects money that is not whole non-negative kobo", () => {
    expect(formatNaira(10.5)).toBeNull();
    expect(formatNaira(-1)).toBeNull();
    const doc = resolveDocument(oneSection([{ id: "a", text: "{{rent|naira}}" }]), { rent: 10.5 });
    expect(kinds(doc)).toEqual(["invalid_value:rent"]);
  });

  it("formats dates without timezone drift", () => {
    expect(run("{{d|date}}", { d: "2026-11-14" })).toBe("14 November 2026");
    expect(run("{{d|date_ordinal}}", { d: "2026-11-01" })).toBe("1st day of November, 2026");
    expect(run("{{d|date_ordinal}}", { d: "2026-11-02" })).toBe("2nd day of November, 2026");
    expect(run("{{d|date_ordinal}}", { d: "2026-11-03" })).toBe("3rd day of November, 2026");
    expect(run("{{d|date_ordinal}}", { d: "2026-11-11" })).toBe("11th day of November, 2026");
    expect(run("{{d|date_ordinal}}", { d: "2026-11-22" })).toBe("22nd day of November, 2026");
  });

  it("rejects impossible dates", () => {
    const doc = resolveDocument(oneSection([{ id: "a", text: "{{d|date}}" }]), { d: "2026-02-30" });
    expect(kinds(doc)).toEqual(["invalid_value:d"]);
    expect(run("{{d|date}}", { d: "2028-02-29" })).toBe("29 February 2028");
  });

  it("formats numbers and case", () => {
    expect(run("{{n|number}}", { n: 1234567.5 })).toBe("1,234,567.5");
    expect(run("{{s|upper}} {{s|lower}}", { s: "Ada" })).toBe("ADA ada");
  });

  it("reports an unknown format", () => {
    const doc = resolveDocument(oneSection([{ id: "a", text: "{{s|shout}}" }]), { s: "x" });
    expect(kinds(doc)).toEqual(["unknown_format:s"]);
    expect(text(doc)).toBe("[[s]]");
  });
});

// Conditional clauses ---------------------------------------------------

describe("conditions", () => {
  const furnishedSchema = oneSection([
    { id: "one", text: "First." },
    { id: "furnished", text: "Furnished.", when: { op: "eq", args: [{ ref: "furnished" }, { value: "yes" }] } },
    { id: "two", text: "Second." },
  ]);

  it("includes a clause when the condition holds", () => {
    const doc = resolveDocument(furnishedSchema, { furnished: "yes" });
    expect(allClauses(doc).map((c) => c.id)).toEqual(["one", "furnished", "two"]);
  });

  it("omits it otherwise and keeps numbering contiguous", () => {
    const doc = resolveDocument(furnishedSchema, { furnished: "no" });
    expect(allClauses(doc).map((c) => `${c.id}:${c.number}`)).toEqual(["one:1", "two:2"]);
    expect(doc.complete).toBe(true);
  });

  it("reports a missing answer used in a condition, and omits the clause", () => {
    const doc = resolveDocument(furnishedSchema, {});
    expect(allClauses(doc).map((c) => c.id)).toEqual(["one", "two"]);
    expect(kinds(doc)).toEqual(["missing_answer:furnished"]);
  });

  it("compares numbers and numeric strings", () => {
    const schema = oneSection([
      { id: "a", text: "x", when: { op: "gte", args: [{ ref: "months" }, { value: 12 }] } },
    ]);
    expect(allClauses(resolveDocument(schema, { months: "12" })).length).toBe(1);
    expect(allClauses(resolveDocument(schema, { months: 11 })).length).toBe(0);
  });

  it("compares ISO dates", () => {
    const schema = oneSection([
      { id: "a", text: "x", when: { op: "lt", args: [{ ref: "start" }, { value: "2027-01-01" }] } },
    ]);
    expect(allClauses(resolveDocument(schema, { start: "2026-12-31" })).length).toBe(1);
    expect(allClauses(resolveDocument(schema, { start: "2027-01-01" })).length).toBe(0);
  });

  it("supports and, or, not and in", () => {
    const schema = oneSection([
      {
        id: "a",
        text: "x",
        when: {
          op: "and",
          args: [
            { op: "in", args: [{ ref: "payer" }], values: ["landlord", "tenant"] },
            { op: "not", args: [{ op: "eq", args: [{ ref: "waived" }, { value: true }] }] },
          ],
        },
      },
    ]);
    expect(allClauses(resolveDocument(schema, { payer: "tenant", waived: false })).length).toBe(1);
    expect(allClauses(resolveDocument(schema, { payer: "agent", waived: false })).length).toBe(0);
    expect(allClauses(resolveDocument(schema, { payer: "tenant", waived: true })).length).toBe(0);
  });

  it("refuses to guess when a condition is not a boolean", () => {
    const schema = oneSection([{ id: "a", text: "x", when: { ref: "furnished" } }]);
    const doc = resolveDocument(schema, { furnished: "no" });
    expect(allClauses(doc).length).toBe(0);
    expect(kinds(doc)).toEqual(["non_boolean_condition:furnished"]);
  });

  it("uses a real boolean answer directly", () => {
    const schema = oneSection([{ id: "a", text: "x", when: { ref: "furnished" } }]);
    expect(allClauses(resolveDocument(schema, { furnished: true })).length).toBe(1);
    expect(allClauses(resolveDocument(schema, { furnished: false })).length).toBe(0);
  });

  it("answered guards an optional field without reporting it missing", () => {
    const schema = oneSection([
      { id: "w", text: "Witness: {{witness}}", when: { op: "answered", ref: "witness" } },
      { id: "b", text: "Always." },
    ]);
    const without = resolveDocument(schema, {});
    expect(allClauses(without).map((c) => c.id)).toEqual(["b"]);
    expect(without.complete).toBe(true);
    const withWitness = resolveDocument(schema, { witness: "Ngozi" });
    expect(text(withWitness)).toBe("Witness: Ngozi\nAlways.");
  });

  it("short-circuits and so an answered guard protects the next test", () => {
    const schema = oneSection([
      {
        id: "a",
        text: "x",
        when: {
          op: "and",
          args: [{ op: "answered", ref: "guarantor" }, { op: "eq", args: [{ ref: "guarantor" }, { value: "Ada" }] }],
        },
      },
    ]);
    const doc = resolveDocument(schema, {});
    expect(doc.complete).toBe(true);
    expect(allClauses(doc).length).toBe(0);
  });

  it("skips a whole section when its condition fails, and drops empty sections", () => {
    const schema = schemaOf({
      sections: [
        { id: "guarantor", heading: "Guarantor", when: { op: "answered", ref: "guarantors" }, clauses: [{ id: "g", text: "G" }] },
        { id: "empty", heading: "Empty", clauses: [{ id: "e", text: "E", when: { op: "eq", args: [{ value: 1 }, { value: 2 }] } }] },
        { id: "main", heading: "Main", clauses: [{ id: "m", text: "M" }] },
      ],
    });
    const doc = resolveDocument(schema, {});
    expect(doc.sections.map((s) => s.id)).toEqual(["main"]);
  });
});

// Numbering -------------------------------------------------------------

describe("numbering", () => {
  it("numbers clauses and sub-clauses across sections", () => {
    const schema = schemaOf({
      sections: [
        { id: "parties", numbered: false, clauses: [{ id: "p", text: "Parties" }] },
        {
          id: "terms",
          clauses: [
            { id: "rent", children: [{ id: "r1", text: "a" }, { id: "r2", text: "b" }] },
            { id: "term", text: "c" },
          ],
        },
        { id: "more", clauses: [{ id: "last", text: "d" }] },
      ],
    });
    const doc = resolveDocument(schema, {});
    expect(allClauses(doc).map((c) => `${c.id}:${c.number}`)).toEqual([
      "p:null",
      "rent:1",
      "r1:1.1",
      "r2:1.2",
      "term:2",
      "last:3",
    ]);
  });

  it("leaves children unnumbered under an unnumbered clause", () => {
    const schema = oneSection([{ id: "p", numbered: false, children: [{ id: "c", text: "x" }] }]);
    expect(allClauses(resolveDocument(schema, {})).map((c) => c.number)).toEqual([null, null]);
  });
});

// Repeating groups ------------------------------------------------------

describe("repeating groups", () => {
  const tenants = [
    { name: "Ada", share: 50 },
    { name: "Bola", share: 30 },
    { name: "Chidi", share: 20 },
  ];

  it("repeats a clause once per row with item, index and count", () => {
    const schema = oneSection([
      { id: "sig", numbered: false, repeat: { group: "tenants" }, text: "{{index}} of {{count}}: {{item.name}}" },
    ]);
    const doc = resolveDocument(schema, { tenants });
    expect(text(doc)).toBe("1 of 3: Ada\n2 of 3: Bola\n3 of 3: Chidi");
  });

  it("numbers each repeated clause separately", () => {
    const schema = oneSection([{ id: "t", repeat: { group: "tenants" }, text: "{{item.name}}" }]);
    const doc = resolveDocument(schema, { tenants });
    expect(allClauses(doc).map((c) => c.number)).toEqual(["1", "2", "3"]);
  });

  it("lists a field across all rows", () => {
    const doc = resolveDocument(oneSection([{ id: "a", text: "{{tenants.name|list}}" }]), { tenants });
    expect(text(doc)).toBe("Ada, Bola and Chidi");
    const single = resolveDocument(oneSection([{ id: "a", text: "{{tenants.name}}" }]), { tenants: [tenants[0]] });
    expect(text(single)).toBe("Ada");
    const pair = resolveDocument(oneSection([{ id: "a", text: "{{tenants.name|upper}}" }]), { tenants: tenants.slice(0, 2) });
    expect(text(pair)).toBe("ADA and BOLA");
  });

  it("repeats nested children with the same item", () => {
    const schema = oneSection([
      { id: "t", repeat: { group: "tenants" }, children: [{ id: "tc", text: "Share of {{item.name}}: {{item.share}}%" }] },
    ]);
    const doc = resolveDocument(schema, { tenants: tenants.slice(0, 2) });
    expect(text(doc)).toBe("Share of Ada: 50%\nShare of Bola: 30%");
  });

  it("reports a missing group and omits the clause", () => {
    const schema = oneSection([{ id: "t", repeat: { group: "tenants" }, text: "{{item.name}}" }]);
    const doc = resolveDocument(schema, {});
    expect(allClauses(doc).length).toBe(0);
    expect(kinds(doc)).toEqual(["missing_answer:tenants"]);
  });

  it("reports a group that is not a list", () => {
    const schema = oneSection([{ id: "t", repeat: { group: "tenants" }, text: "x" }]);
    const doc = resolveDocument(schema, { tenants: "Ada" });
    expect(kinds(doc)).toEqual(["invalid_value:tenants"]);
  });

  it("reports a missing field inside one row", () => {
    const schema = oneSection([{ id: "t", repeat: { group: "tenants" }, text: "{{item.phone}}" }]);
    const doc = resolveDocument(schema, { tenants: [{ name: "Ada" }, { name: "Bola", phone: "0801" }] });
    expect(text(doc)).toBe("[[item.phone]]\n0801");
    expect(doc.issues.map((i) => i.where)).toEqual(["clause:t[1]"]);
  });

  it("counts and sums across rows", () => {
    const schema = oneSection(
      [
        { id: "many", text: "x", when: { op: "gt", args: [{ op: "count", ref: "tenants" }, { value: 1 }] } },
        { id: "total", text: "{{total_share}}" },
      ],
      { calculations: { total_share: { op: "sum", ref: "tenants.share" } } }
    );
    const doc = resolveDocument(schema, { tenants });
    expect(allClauses(doc).map((c) => c.id)).toEqual(["many", "total"]);
    expect(text(doc)).toBe("x\n100");
  });
});

// Calculations ----------------------------------------------------------

describe("calculations", () => {
  const calc: Partial<TemplateSchema> = {
    calculations: {
      total: { op: "mul", args: [{ ref: "monthly_rent" }, { ref: "months" }] },
      // Percentages can produce fractions of a kobo, so round explicitly.
      deposit: { op: "round", args: [{ op: "div", args: [{ op: "mul", args: [{ ref: "total" }, { ref: "deposit_percent" }] }, { value: 100 }] }] },
      instalment: { op: "floor", args: [{ op: "div", args: [{ ref: "total" }, { ref: "instalments" }] }] },
      last_instalment: {
        op: "sub",
        args: [{ ref: "total" }, { op: "mul", args: [{ ref: "instalment" }, { op: "sub", args: [{ ref: "instalments" }, { value: 1 }] }] }],
      },
    },
  };
  const body = [
    { id: "t", text: "{{total|naira}} | {{deposit|naira}} | {{instalment|naira}} | {{last_instalment|naira}}" },
  ];

  it("computes totals, deposits and instalments in whole kobo", () => {
    const doc = resolveDocument(oneSection(body, calc), {
      monthly_rent: 10000000, // ₦100,000.00
      months: 12,
      deposit_percent: 10,
      instalments: 4,
    });
    expect(text(doc)).toBe("₦1,200,000.00 | ₦120,000.00 | ₦300,000.00 | ₦300,000.00");
    expect(doc.complete).toBe(true);
  });

  it("puts the rounding remainder in the last instalment so the parts add up", () => {
    const doc = resolveDocument(oneSection(body, calc), {
      monthly_rent: 100000001,
      months: 1,
      deposit_percent: 10,
      instalments: 3,
    });
    // 100000001 = 33333333 + 33333333 + 33333335
    expect(text(doc)).toBe("₦1,000,000.01 | ₦100,000.00 | ₦333,333.33 | ₦333,333.35");
  });

  it("refuses to print a fractional kobo, so templates must round money", () => {
    const schema = oneSection([{ id: "a", text: "{{half|naira}}" }], {
      calculations: { half: { op: "div", args: [{ ref: "n" }, { value: 2 }] } },
    });
    const doc = resolveDocument(schema, { n: 101 });
    expect(text(doc)).toBe("[[half]]");
    expect(kinds(doc)).toEqual(["invalid_value:half"]);
  });

  it("adds and rounds", () => {
    const schema = oneSection([{ id: "a", text: "{{x}} {{y}} {{z}}" }], {
      calculations: {
        x: { op: "add", args: [{ value: 1 }, { value: 2 }, { value: 3 }] },
        y: { op: "ceil", args: [{ value: 2.1 }] },
        z: { op: "round", args: [{ value: 2.5 }] },
      },
    });
    expect(text(resolveDocument(schema, {}))).toBe("6 3 3");
  });

  it("reports the missing inputs once and leaves the result blank", () => {
    const doc = resolveDocument(oneSection(body, calc), { months: 12, deposit_percent: 10, instalments: 4 });
    expect(doc.issues.filter((i) => i.kind === "missing_answer").map((i) => i.key)).toEqual(["monthly_rent"]);
    expect(text(doc)).toBe("[[total]] | [[deposit]] | [[instalment]] | [[last_instalment]]");
  });

  it("does not hang on a calculation cycle", () => {
    const schema = oneSection([{ id: "a", text: "{{a}}" }], {
      calculations: {
        a: { op: "add", args: [{ ref: "b" }, { value: 1 }] },
        b: { op: "add", args: [{ ref: "a" }, { value: 1 }] },
      },
    });
    const doc = resolveDocument(schema, {});
    expect(doc.issues.some((i) => i.kind === "calculation_cycle")).toBe(true);
    expect(doc.complete).toBe(false);
  });

  it("reports division by zero", () => {
    const schema = oneSection([{ id: "a", text: "{{r}}" }], {
      calculations: { r: { op: "div", args: [{ value: 10 }, { ref: "n" }] } },
    });
    const doc = resolveDocument(schema, { n: 0 });
    expect(doc.issues.map((i) => i.kind)).toContain("division_by_zero");
  });

  it("reports an unknown operator in data", () => {
    const schema = oneSection([{ id: "a", text: "{{r}}" }], {
      calculations: { r: { op: "power", args: [] } as unknown as never },
    });
    const doc = resolveDocument(schema, {});
    expect(doc.issues.map((i) => i.kind)).toContain("unknown_operator");
  });

  it("lets a condition test a calculation", () => {
    const schema = oneSection(
      [{ id: "big", text: "x", when: { op: "gt", args: [{ ref: "total" }, { value: 100 }] } }],
      { calculations: { total: { op: "mul", args: [{ ref: "a" }, { ref: "b" }] } } }
    );
    expect(allClauses(resolveDocument(schema, { a: 10, b: 11 })).length).toBe(1);
    expect(allClauses(resolveDocument(schema, { a: 10, b: 10 })).length).toBe(0);
  });
});

// Notices ---------------------------------------------------------------

describe("notices", () => {
  it("always carries the not-legal-advice notice", () => {
    const doc = resolveDocument(schemaOf({}), {}, { reviewStatus: "approved" });
    expect(doc.notices.length).toBe(1);
    expect(doc.notices[0]).toContain("not legal advice");
    expect(doc.notices[0]).toContain("not been certified as compliant");
  });

  it("adds the draft notice, with the jurisdiction, until the template is approved", () => {
    const schema = schemaOf({ jurisdiction: "Nigeria" });
    for (const status of ["draft", "pending_lawyer_review"] as const) {
      const doc = resolveDocument(schema, {}, { reviewStatus: status });
      expect(doc.notices.length).toBe(2);
      expect(doc.notices[1]).toBe("This template is a draft pending review by a qualified lawyer in Nigeria.");
    }
  });

  it("treats an unknown review status as draft", () => {
    expect(resolveDocument(schemaOf({}), {}).notices.length).toBe(2);
  });
});

// Safety ----------------------------------------------------------------

describe("safety", () => {
  it("never executes anything from a template or an answer", () => {
    const doc = resolveDocument(
      oneSection([{ id: "a", text: "{{x}} {{constructor}} {{__proto__}}" }]),
      { x: "${process.exit(1)} {{y}}" }
    );
    expect(text(doc)).toBe("${process.exit(1)} {{y}} [[constructor]] [[__proto__]]");
  });

  it("does not mutate the answers", () => {
    const answers: Answers = { tenants: [{ name: "Ada" }], rent: 100 };
    const copy = JSON.stringify(answers);
    resolveDocument(oneSection([{ id: "a", repeat: { group: "tenants" }, text: "{{item.name}} {{rent}}" }]), answers);
    expect(JSON.stringify(answers)).toBe(copy);
  });
});
