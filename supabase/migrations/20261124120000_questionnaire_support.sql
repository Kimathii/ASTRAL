-- =============================================================================
-- Astral Documents module: questionnaire support (Stage 3, slice A)
--
-- Adds the columns the questionnaire needs. Run this once in the SQL editor
-- (or with the CLI). Adding columns does not fire the published-version
-- guards, so it is safe even if templates already exist.
--
-- Conventions
--  * A question in a repeating group has group_key = 'tenants' and
--    field_key = 'tenants.name'. Its answers are stored as ONE row in
--    document_answers, keyed by the group key, holding an array of rows.
--  * An ordinary question's field_key must not contain a dot.
--  * yesno answers are stored as true or false. Money is stored as whole kobo.
--  * Money limits in validation (min, max) are in kobo.
-- =============================================================================

alter table public.template_questions
  add column required boolean not null default true,
  add column step text not null default 'Details',
  add column group_key text,
  add column options jsonb,
  add column help_text text,
  add column show_when jsonb;

alter table public.template_questions
  add constraint template_questions_field_type_check
    check (field_type in (
      'text', 'textarea', 'number', 'money', 'date', 'select', 'yesno', 'email', 'phone'
    )),
  -- Group fields are "group.field". Ordinary fields have no dot, so they can
  -- never be mistaken for a group path by the engine.
  add constraint template_questions_group_key_check
    check (
      (group_key is not null
        and left(field_key, char_length(group_key) + 1) = group_key || '.')
      or (group_key is null and position('.' in field_key) = 0)
    ),
  -- A select question must list its options.
  add constraint template_questions_options_check
    check (
      field_type <> 'select'
      or coalesce(
           case when jsonb_typeof(options) = 'array'
                then jsonb_array_length(options) > 0
                else false end,
           false)
    );

-- A title to show in the documents list.
alter table public.documents
  add column title text not null default 'Untitled document'
    check (char_length(title) between 1 and 200);
