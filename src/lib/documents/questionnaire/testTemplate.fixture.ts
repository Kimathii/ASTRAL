import type { TemplateQuestion } from "../types";
import type { TemplateSchema } from "../engine/schema";

// A small tenancy template used to exercise the whole flow. The tests use it,
// and supabase/seed/test_template.sql is generated from it, so what the tests
// prove is what the database holds.

export const TEST_TEMPLATE_NAME = "TEST ONLY: Residential Tenancy (draft)";

export const TEST_TEMPLATE_SCHEMA: TemplateSchema = {
  schemaVersion: 1,
  title: "Tenancy Agreement for {{premises_address}}",
  jurisdiction: "Nigeria",
  calculations: {
    instalment: {
      op: "floor",
      args: [{ op: "div", args: [{ ref: "annual_rent" }, { ref: "instalment_count" }] }],
    },
    last_instalment: {
      op: "sub",
      args: [
        { ref: "annual_rent" },
        {
          op: "mul",
          args: [{ ref: "instalment" }, { op: "sub", args: [{ ref: "instalment_count" }, { value: 1 }] }],
        },
      ],
    },
  },
  sections: [
    {
      id: "parties",
      heading: "Parties",
      numbered: false,
      clauses: [
        {
          id: "parties_intro",
          text: "This agreement is made on the {{start_date|date_ordinal}} between {{landlord_name}} (the Landlord) and {{tenants.name|list}} (the Tenant).",
        },
      ],
    },
    {
      id: "terms",
      heading: "Terms",
      clauses: [
        {
          id: "premises",
          title: "Premises",
          text: "The Landlord lets the premises at {{premises_address}} to the Tenant.",
        },
        {
          id: "furnished",
          title: "Furnishings",
          text: "The premises are let furnished.",
          when: { ref: "furnished" },
        },
        {
          id: "unfurnished",
          title: "Furnishings",
          text: "The premises are let unfurnished.",
          when: { op: "not", args: [{ ref: "furnished" }] },
        },
        {
          id: "rent",
          title: "Rent",
          text: "The annual rent is {{annual_rent|naira}} ({{annual_rent|naira_words}}).",
          children: [
            {
              id: "rent_annual",
              text: "The rent is payable in one payment on the start date.",
              when: { op: "eq", args: [{ ref: "payment_plan" }, { value: "annual" }] },
            },
            {
              id: "rent_instalments",
              text: "The rent is payable in {{instalment_count}} instalments of {{instalment|naira}}, with a final instalment of {{last_instalment|naira}}.",
              when: { op: "eq", args: [{ ref: "payment_plan" }, { value: "instalments" }] },
            },
          ],
        },
      ],
    },
    {
      id: "signatures",
      heading: "Signatures",
      numbered: false,
      clauses: [
        { id: "landlord_signature", text: "Signed by the Landlord: {{landlord_name}}" },
        {
          id: "tenant_signature",
          repeat: { group: "tenants" },
          text: "Signed by Tenant {{index}} of {{count}}: {{item.name}}",
        },
      ],
    },
  ],
};

type SeedQuestion = Omit<TemplateQuestion, "id" | "version_id" | "created_at">;

function question(
  sort_order: number,
  step: string,
  field_key: string,
  field_type: TemplateQuestion["field_type"],
  question_text: string,
  extra: Partial<SeedQuestion> = {}
): SeedQuestion {
  return {
    sort_order,
    step,
    field_key,
    field_type,
    question_text,
    required: true,
    group_key: null,
    options: null,
    help_text: null,
    show_when: null,
    validation: null,
    ...extra,
  };
}

export const TEST_TEMPLATE_QUESTION_SEEDS: SeedQuestion[] = [
  question(10, "Parties", "landlord_name", "text", "Full name of the landlord"),
  question(20, "Parties", "tenants.name", "text", "Full name of the tenant", { group_key: "tenants" }),
  question(30, "Parties", "tenants.phone", "phone", "Tenant phone number", {
    group_key: "tenants",
    required: false,
  }),
  question(40, "Premises", "premises_address", "textarea", "Address of the premises"),
  question(50, "Premises", "furnished", "yesno", "Is the property let furnished?"),
  question(60, "Premises", "start_date", "date", "Tenancy start date"),
  question(70, "Rent", "annual_rent", "money", "Annual rent in naira", {
    help_text: "Enter the amount in naira, for example 1,200,000.",
  }),
  question(80, "Rent", "payment_plan", "select", "How will the rent be paid?", {
    options: [
      { value: "annual", label: "In one payment" },
      { value: "instalments", label: "In instalments" },
    ],
  }),
  question(90, "Rent", "instalment_count", "number", "Number of instalments", {
    help_text: "Between 2 and 12.",
    validation: { min: 2, max: 12 },
    show_when: { op: "eq", args: [{ ref: "payment_plan" }, { value: "instalments" }] },
  }),
];

export const TEST_TEMPLATE_QUESTIONS: TemplateQuestion[] = TEST_TEMPLATE_QUESTION_SEEDS.map(
  (seed, index) => ({
    ...seed,
    id: `question-${index + 1}`,
    version_id: "version-1",
    created_at: "2026-11-24T00:00:00Z",
  })
);
