-- =============================================================================
-- Seeds ONE published TEST template so the questionnaire can be exercised.
-- Generated from src/lib/documents/questionnaire/testTemplate.fixture.ts, which
-- the unit tests also use. Run it after the questionnaire_support migration, and
-- after at least one account has been promoted to admin.
--
-- This is test data, not a real contract. It is a draft pending lawyer review.
-- Published versions are frozen, so to remove it later retire it instead:
--   update public.template_versions set retired_at = now()
--   where template_id in (select id from public.document_templates
--                         where name = 'TEST ONLY: Residential Tenancy (draft)');
-- =============================================================================
do $seed$
declare
  admin_id uuid;
  tpl_id uuid;
  ver_id uuid;
begin
  select id into admin_id from public.profiles where role = 'admin' order by created_at limit 1;
  if admin_id is null then
    raise exception 'No admin account found. Promote one account to admin first.';
  end if;

  if exists (select 1 from public.document_templates where name = 'TEST ONLY: Residential Tenancy (draft)') then
    raise exception 'The test template already exists. Retire it instead of seeding it twice.';
  end if;

  insert into public.document_templates (name, description, created_by)
  values ('TEST ONLY: Residential Tenancy (draft)', 'Test data for the questionnaire. Not a real contract.', admin_id)
  returning id into tpl_id;

  -- Insert unpublished, add the questions, then publish. Questions cannot be
  -- added to a version that is already published.
  insert into public.template_versions (template_id, version, schema, published, review_status)
  values (tpl_id, 1, $schema${
  "schemaVersion": 1,
  "title": "Tenancy Agreement for {{premises_address}}",
  "jurisdiction": "Nigeria",
  "calculations": {
    "instalment": {
      "op": "floor",
      "args": [
        {
          "op": "div",
          "args": [
            {
              "ref": "annual_rent"
            },
            {
              "ref": "instalment_count"
            }
          ]
        }
      ]
    },
    "last_instalment": {
      "op": "sub",
      "args": [
        {
          "ref": "annual_rent"
        },
        {
          "op": "mul",
          "args": [
            {
              "ref": "instalment"
            },
            {
              "op": "sub",
              "args": [
                {
                  "ref": "instalment_count"
                },
                {
                  "value": 1
                }
              ]
            }
          ]
        }
      ]
    }
  },
  "sections": [
    {
      "id": "parties",
      "heading": "Parties",
      "numbered": false,
      "clauses": [
        {
          "id": "parties_intro",
          "text": "This agreement is made on the {{start_date|date_ordinal}} between {{landlord_name}} (the Landlord) and {{tenants.name|list}} (the Tenant)."
        }
      ]
    },
    {
      "id": "terms",
      "heading": "Terms",
      "clauses": [
        {
          "id": "premises",
          "title": "Premises",
          "text": "The Landlord lets the premises at {{premises_address}} to the Tenant."
        },
        {
          "id": "furnished",
          "title": "Furnishings",
          "text": "The premises are let furnished.",
          "when": {
            "ref": "furnished"
          }
        },
        {
          "id": "unfurnished",
          "title": "Furnishings",
          "text": "The premises are let unfurnished.",
          "when": {
            "op": "not",
            "args": [
              {
                "ref": "furnished"
              }
            ]
          }
        },
        {
          "id": "rent",
          "title": "Rent",
          "text": "The annual rent is {{annual_rent|naira}} ({{annual_rent|naira_words}}).",
          "children": [
            {
              "id": "rent_annual",
              "text": "The rent is payable in one payment on the start date.",
              "when": {
                "op": "eq",
                "args": [
                  {
                    "ref": "payment_plan"
                  },
                  {
                    "value": "annual"
                  }
                ]
              }
            },
            {
              "id": "rent_instalments",
              "text": "The rent is payable in {{instalment_count}} instalments of {{instalment|naira}}, with a final instalment of {{last_instalment|naira}}.",
              "when": {
                "op": "eq",
                "args": [
                  {
                    "ref": "payment_plan"
                  },
                  {
                    "value": "instalments"
                  }
                ]
              }
            }
          ]
        }
      ]
    },
    {
      "id": "signatures",
      "heading": "Signatures",
      "numbered": false,
      "clauses": [
        {
          "id": "landlord_signature",
          "text": "Signed by the Landlord: {{landlord_name}}"
        },
        {
          "id": "tenant_signature",
          "repeat": {
            "group": "tenants"
          },
          "text": "Signed by Tenant {{index}} of {{count}}: {{item.name}}"
        }
      ]
    }
  ]
}$schema$::jsonb, false, 'draft')
  returning id into ver_id;

  insert into public.template_questions
    (version_id, field_key, question_text, field_type, required, step, group_key,
     options, help_text, show_when, validation, sort_order)
  values
    (ver_id, 'landlord_name', 'Full name of the landlord', 'text', true, 'Parties', null, null, null, null, null, 10),
    (ver_id, 'tenants.name', 'Full name of the tenant', 'text', true, 'Parties', 'tenants', null, null, null, null, 20),
    (ver_id, 'tenants.phone', 'Tenant phone number', 'phone', false, 'Parties', 'tenants', null, null, null, null, 30),
    (ver_id, 'premises_address', 'Address of the premises', 'textarea', true, 'Premises', null, null, null, null, null, 40),
    (ver_id, 'furnished', 'Is the property let furnished?', 'yesno', true, 'Premises', null, null, null, null, null, 50),
    (ver_id, 'start_date', 'Tenancy start date', 'date', true, 'Premises', null, null, null, null, null, 60),
    (ver_id, 'annual_rent', 'Annual rent in naira', 'money', true, 'Rent', null, null, 'Enter the amount in naira, for example 1,200,000.', null, null, 70),
    (ver_id, 'payment_plan', 'How will the rent be paid?', 'select', true, 'Rent', null, '[{"value": "annual", "label": "In one payment"}, {"value": "instalments", "label": "In instalments"}]'::jsonb, null, null, null, 80),
    (ver_id, 'instalment_count', 'Number of instalments', 'number', true, 'Rent', null, null, 'Between 2 and 12.', '{"op": "eq", "args": [{"ref": "payment_plan"}, {"value": "instalments"}]}'::jsonb, '{"min": 2, "max": 12}'::jsonb, 90);

  update public.template_versions set published = true where id = ver_id;
end
$seed$;
