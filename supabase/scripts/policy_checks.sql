-- =============================================================================
-- Policy checks for the Documents module.
--
-- Run this in the SQL editor after the migrations and the test template seed.
-- It needs one admin account, one client account, and the seeded test template.
--
-- It acts as each user in turn (by setting the JWT claims and the database
-- role), tries things that should and should not work, and records PASS or FAIL
-- for each. It ends with an error ON PURPOSE: raising it rolls back every row it
-- created, and the error text is the report. Nothing is left behind.
-- =============================================================================
do $checks$
declare
  admin_id uuid;
  client_id uuid;
  tpl_id uuid;
  ver_id uuid;
  draft_ver_id uuid;
  admin_doc uuid;
  client_doc uuid;
  n integer;
  fails integer;
  results text[] := array[]::text[];
begin
  select id into admin_id from public.profiles where role = 'admin' order by created_at limit 1;
  select id into client_id from public.profiles where role = 'client' order by created_at limit 1;
  select tv.id, tv.template_id into ver_id, tpl_id
    from public.template_versions tv
    join public.document_templates dt on dt.id = tv.template_id
   where dt.name = 'TEST ONLY: Residential Tenancy (draft)' and tv.version = 1;

  if admin_id is null or client_id is null or ver_id is null then
    raise exception 'Setup missing: need one admin, one client and the seeded test template.';
  end if;

  -- Setup as the postgres role, which bypasses row level security.
  insert into public.template_versions (template_id, version, schema, published)
  values (tpl_id, 99, '{"schemaVersion":1,"title":"x","sections":[]}'::jsonb, false)
  returning id into draft_ver_id;

  insert into public.documents (template_version_id, owner_id)
  values (ver_id, admin_id)
  returning id into admin_doc;

  -- ===========================================================================
  -- Acting as the CLIENT
  -- ===========================================================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', client_id, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.template_versions where id = ver_id;
  results := array_append(results, ((case when n = 1 then 'PASS ' else 'FAIL ' end
    || 'client can read the published template version'))::text);

  select count(*) into n from public.template_questions where version_id = ver_id;
  results := array_append(results, ((case when n = 9 then 'PASS ' else 'FAIL ' end
    || 'client can read its questions (saw ' || n || ')'))::text);

  select count(*) into n from public.template_versions where id = draft_ver_id;
  results := array_append(results, ((case when n = 0 then 'PASS ' else 'FAIL ' end
    || 'client cannot see an unpublished version'))::text);

  begin
    insert into public.document_templates (name, created_by) values ('should not exist', client_id);
    results := array_append(results, ('FAIL client must not create templates (it succeeded)')::text);
  exception when others then
    results := array_append(results, ('PASS client cannot create templates')::text);
  end;

  begin
    insert into public.documents (template_version_id, owner_id)
    values (ver_id, client_id) returning id into client_doc;
    results := array_append(results, ('PASS client can create a document on a published version')::text);
  exception when others then
    results := array_append(results, (('FAIL client could not create a document: ' || sqlerrm))::text);
  end;

  begin
    insert into public.documents (template_version_id, owner_id) values (ver_id, admin_id);
    results := array_append(results, ('FAIL client must not create a document owned by someone else (it succeeded)')::text);
  exception when others then
    results := array_append(results, ('PASS client cannot create a document for another owner')::text);
  end;

  begin
    insert into public.documents (template_version_id, owner_id) values (draft_ver_id, client_id);
    results := array_append(results, ('FAIL client must not create a document on an unpublished version (it succeeded)')::text);
  exception when others then
    results := array_append(results, ('PASS client cannot create a document on an unpublished version')::text);
  end;

  select count(*) into n from public.documents where id = admin_doc;
  results := array_append(results, ((case when n = 0 then 'PASS ' else 'FAIL ' end
    || 'client cannot read another user''s document'))::text);

  begin
    insert into public.document_answers (document_id, field_key, answer)
    values (client_doc, 'landlord_name', '"Ada Obi"'::jsonb);
    results := array_append(results, ('PASS client can add an answer to its own draft')::text);
  exception when others then
    results := array_append(results, (('FAIL client could not add an answer: ' || sqlerrm))::text);
  end;

  update public.document_answers set answer = '"Ada Okoye"'::jsonb
   where document_id = client_doc and field_key = 'landlord_name';
  get diagnostics n = row_count;
  results := array_append(results, ((case when n = 1 then 'PASS ' else 'FAIL ' end
    || 'client can change an answer on its own draft'))::text);

  begin
    update public.documents set owner_id = admin_id where id = client_doc;
    results := array_append(results, ('FAIL client must not hand its document to someone else (it succeeded)')::text);
  exception when others then
    results := array_append(results, ('PASS client cannot change the owner of a document')::text);
  end;

  update public.documents set status = 'finalized' where id = client_doc;
  get diagnostics n = row_count;
  results := array_append(results, ((case when n = 1 then 'PASS ' else 'FAIL ' end
    || 'client can finalize its own document'))::text);

  begin
    insert into public.document_answers (document_id, field_key, answer)
    values (client_doc, 'premises_address', '"12 Allen Avenue"'::jsonb);
    results := array_append(results, ('FAIL client must not add answers after finalizing (it succeeded)')::text);
  exception when others then
    results := array_append(results, ('PASS client cannot add answers to a finalized document')::text);
  end;

  select count(*) into n from public.document_answers where document_id = client_doc;
  results := array_append(results, ((case when n = 1 then 'PASS ' else 'FAIL ' end
    || 'client can still read answers after finalizing (saw ' || n || ')'))::text);

  begin
    update public.documents set status = 'draft' where id = client_doc;
    results := array_append(results, ('FAIL a finalized document must not reopen (it did)')::text);
  exception when others then
    results := array_append(results, ('PASS a finalized document cannot be reopened')::text);
  end;

  update public.profiles set role = 'admin' where id = client_id;
  get diagnostics n = row_count;
  results := array_append(results, ((case when n = 0 then 'PASS ' else 'FAIL ' end
    || 'client cannot change its own role'))::text);

  select count(*) into n from public.profiles where id = admin_id;
  results := array_append(results, ((case when n = 0 then 'PASS ' else 'FAIL ' end
    || 'client cannot read another user''s profile'))::text);

  begin
    insert into public.party_details (owner_id, type, data) values (client_id, 'landlord', '{}'::jsonb);
    results := array_append(results, ('PASS client can save its own party details')::text);
  exception when others then
    results := array_append(results, (('FAIL client could not save party details: ' || sqlerrm))::text);
  end;

  begin
    insert into public.party_details (owner_id, type, data) values (admin_id, 'landlord', '{}'::jsonb);
    results := array_append(results, ('FAIL client must not save party details for someone else (it succeeded)')::text);
  exception when others then
    results := array_append(results, ('PASS client cannot save party details for someone else')::text);
  end;

  reset role;

  -- ===========================================================================
  -- Acting as an ANONYMOUS visitor
  -- ===========================================================================
  perform set_config('request.jwt.claims', '', true);
  set local role anon;

  begin
    select count(*) into n from public.template_versions;
    results := array_append(results, ((case when n = 0 then 'PASS ' else 'FAIL ' end
      || 'anonymous visitor sees no template versions'))::text);
  exception when others then
    results := array_append(results, ('PASS anonymous visitor is blocked from template versions')::text);
  end;

  begin
    select count(*) into n from public.documents;
    results := array_append(results, ((case when n = 0 then 'PASS ' else 'FAIL ' end
      || 'anonymous visitor sees no documents'))::text);
  exception when others then
    results := array_append(results, ('PASS anonymous visitor is blocked from documents')::text);
  end;

  reset role;

  -- ===========================================================================
  -- Acting as the ADMIN
  -- ===========================================================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', admin_id, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.template_versions where id in (ver_id, draft_ver_id);
  results := array_append(results, ((case when n = 2 then 'PASS ' else 'FAIL ' end
    || 'admin can read published and unpublished versions'))::text);

  select count(*) into n from public.documents where id = client_doc;
  results := array_append(results, ((case when n = 0 then 'PASS ' else 'FAIL ' end
    || 'admin cannot read a client''s document'))::text);

  begin
    insert into public.document_templates (name, created_by) values ('policy check template', admin_id);
    results := array_append(results, ('PASS admin can create a template')::text);
  exception when others then
    results := array_append(results, (('FAIL admin could not create a template: ' || sqlerrm))::text);
  end;

  begin
    update public.template_versions set schema = '{}'::jsonb where id = ver_id;
    results := array_append(results, ('FAIL a published version must be frozen (its schema changed)')::text);
  exception when others then
    results := array_append(results, ('PASS a published version cannot be edited')::text);
  end;

  begin
    insert into public.template_questions (version_id, field_key, question_text, field_type, sort_order)
    values (ver_id, 'extra_question', 'Extra', 'text', 99);
    results := array_append(results, ('FAIL a question was added to a published version')::text);
  exception when others then
    results := array_append(results, ('PASS questions cannot be added to a published version')::text);
  end;

  begin
    delete from public.template_versions where id = ver_id;
    results := array_append(results, ('FAIL a published version was deleted')::text);
  exception when others then
    results := array_append(results, ('PASS a published version cannot be deleted')::text);
  end;

  update public.profiles set role = 'client' where id = admin_id;
  get diagnostics n = row_count;
  results := array_append(results, ((case when n = 0 then 'PASS ' else 'FAIL ' end
    || 'admin cannot change its own role'))::text);

  update public.profiles set role = 'client' where id = client_id;
  get diagnostics n = row_count;
  results := array_append(results, ((case when n = 1 then 'PASS ' else 'FAIL ' end
    || 'admin can change another user''s role'))::text);

  update public.template_versions set retired_at = now() where id = ver_id;
  get diagnostics n = row_count;
  results := array_append(results, ((case when n = 1 then 'PASS ' else 'FAIL ' end
    || 'admin can retire a published version'))::text);

  reset role;

  -- ===========================================================================
  -- The CLIENT again, now that the version is retired
  -- ===========================================================================
  perform set_config('request.jwt.claims',
    json_build_object('sub', client_id, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.template_versions where id = ver_id;
  results := array_append(results, ((case when n = 1 then 'PASS ' else 'FAIL ' end
    || 'client can still read a retired version behind its own document'))::text);

  select count(*) into n from public.template_questions where version_id = ver_id;
  results := array_append(results, ((case when n = 9 then 'PASS ' else 'FAIL ' end
    || 'client can still read the questions of a retired version (saw ' || n || ')'))::text);

  begin
    insert into public.documents (template_version_id, owner_id) values (ver_id, client_id);
    results := array_append(results, ('FAIL client must not start a new document on a retired version (it succeeded)')::text);
  exception when others then
    results := array_append(results, ('PASS client cannot start a new document on a retired version')::text);
  end;

  reset role;

  select count(*) into fails from unnest(results) r where r like 'FAIL%';
  raise exception E'\n% checks, % failed. Everything was rolled back.\n\n%',
    array_length(results, 1), fails, array_to_string(results, E'\n');
end
$checks$;
