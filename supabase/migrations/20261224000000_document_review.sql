-- =============================================================================
-- Astral Documents module: private uploads and basic document review (Review v1)
--
-- Adds uploaded documents alongside generated documents, private Storage rules
-- for original files, and persisted review findings with a human disposition.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Uploaded documents join the existing private document library
-- -----------------------------------------------------------------------------

alter table public.documents
  alter column template_version_id drop not null;

alter table public.documents
  add column source text not null default 'generated'
    constraint documents_source_check check (source in ('generated', 'uploaded')),
  add constraint documents_source_version_check check (
    (source = 'generated' and template_version_id is not null)
    or (source = 'uploaded' and template_version_id is null)
  );

-- An uploaded document is owned by the uploader, immutable, and needs no
-- published template version. Generated documents keep the original check.
drop policy documents_owner_insert on public.documents;

create policy documents_owner_insert
  on public.documents for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      (source = 'generated' and public.is_version_open(template_version_id))
      or (source = 'uploaded' and template_version_id is null and status = 'submitted')
    )
  );

create or replace function public.guard_document_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id <> old.owner_id
     or new.template_version_id is distinct from old.template_version_id
     or new.source is distinct from old.source then
    raise exception 'owner_id, template_version_id and source cannot be changed';
  end if;
  if old.source = 'uploaded'
     and (new.title is distinct from old.title or new.status is distinct from old.status) then
    raise exception 'An uploaded document cannot be edited';
  end if;
  if old.status = 'finalized' and new.status <> 'finalized' then
    raise exception 'A finalized document cannot be reopened';
  end if;
  return new;
end;
$$;


-- -----------------------------------------------------------------------------
-- 2. Private original files
-- -----------------------------------------------------------------------------

create table public.document_files (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null unique
    references public.documents (id) on delete cascade,
  file_name text not null
    check (char_length(file_name) between 1 and 255),
  mime_type text not null
    check (mime_type in (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    )),
  byte_size bigint not null
    check (byte_size > 0 and byte_size <= 10485760),
  sha256 text not null
    check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null unique,
  page_count integer
    check (page_count is null or page_count > 0),
  created_at timestamptz not null default now()
);

alter table public.document_files enable row level security;

create policy document_files_owner_select
  on public.document_files for select to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_files.document_id
        and d.owner_id = (select auth.uid())
    )
  );

create policy document_files_owner_insert
  on public.document_files for insert to authenticated
  with check (
    exists (
      select 1 from public.documents d
      where d.id = document_files.document_id
        and d.owner_id = (select auth.uid())
        and d.source = 'uploaded'
    )
  );

-- Copies of uploaded originals live in a private bucket. The first path
-- segment is the owning user's id: documents/<user-id>/<document-id>/source.pdf.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'documents',
  'documents',
  false,
  10485760,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy documents_storage_owner_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy documents_storage_owner_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy documents_storage_owner_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );


-- -----------------------------------------------------------------------------
-- 3. Persisted automated reviews and findings
-- -----------------------------------------------------------------------------

create table public.document_reviews (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null
    references public.documents (id) on delete cascade,
  engine_version text not null,
  summary text not null,
  finding_count integer not null default 0
    check (finding_count >= 0),
  created_at timestamptz not null default now()
);

create index document_reviews_document_id_idx
  on public.document_reviews (document_id, created_at desc);

alter table public.document_reviews enable row level security;

-- Reviews are owned through their document. There is deliberately no update or
-- delete policy for signed-in users: the record of what was checked is kept.
create policy document_reviews_owner_select
  on public.document_reviews for select to authenticated
  using (
    exists (
      select 1 from public.documents d
      where d.id = document_reviews.document_id
        and d.owner_id = (select auth.uid())
    )
  );

create policy document_reviews_owner_insert
  on public.document_reviews for insert to authenticated
  with check (
    exists (
      select 1 from public.documents d
      where d.id = document_reviews.document_id
        and d.owner_id = (select auth.uid())
        and d.source = 'uploaded'
    )
  );

create table public.document_findings (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null
    references public.document_reviews (id) on delete cascade,
  rule_code text not null,
  category text not null
    check (category in ('completeness', 'consistency', 'formatting', 'dates', 'signatures')),
  severity text not null
    check (severity in ('high', 'medium', 'low', 'info')),
  title text not null,
  explanation text not null,
  evidence text,
  evidence_location text,
  suggestion text not null,
  disposition text not null default 'open'
    check (disposition in ('open', 'confirmed', 'dismissed')),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint document_findings_resolution_check check (
    (disposition = 'open' and resolved_at is null)
    or (disposition in ('confirmed', 'dismissed') and resolved_at is not null)
  )
);

create index document_findings_review_id_idx
  on public.document_findings (review_id);

alter table public.document_findings enable row level security;

create policy document_findings_owner_select
  on public.document_findings for select to authenticated
  using (
    exists (
      select 1
      from public.document_reviews r
      join public.documents d on d.id = r.document_id
      where r.id = document_findings.review_id
        and d.owner_id = (select auth.uid())
    )
  );

create policy document_findings_owner_insert
  on public.document_findings for insert to authenticated
  with check (
    exists (
      select 1
      from public.document_reviews r
      join public.documents d on d.id = r.document_id
      where r.id = document_findings.review_id
        and d.owner_id = (select auth.uid())
    )
  );

create policy document_findings_owner_update
  on public.document_findings for update to authenticated
  using (
    exists (
      select 1
      from public.document_reviews r
      join public.documents d on d.id = r.document_id
      where r.id = document_findings.review_id
        and d.owner_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1
      from public.document_reviews r
      join public.documents d on d.id = r.document_id
      where r.id = document_findings.review_id
        and d.owner_id = (select auth.uid())
    )
  );

-- The automated finding's content and origin are immutable. A user may only
-- record their own disposition of that finding.
create function public.guard_document_finding_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.review_id is distinct from old.review_id
     or new.rule_code is distinct from old.rule_code
     or new.category is distinct from old.category
     or new.severity is distinct from old.severity
     or new.title is distinct from old.title
     or new.explanation is distinct from old.explanation
     or new.evidence is distinct from old.evidence
     or new.evidence_location is distinct from old.evidence_location
     or new.suggestion is distinct from old.suggestion
     or new.created_at is distinct from old.created_at then
    raise exception 'The content of a finding cannot be changed';
  end if;

  if (select auth.uid()) is not null then
    if new.disposition = 'open' then
      if new.resolved_by is not null or new.resolved_at is not null then
        raise exception 'An open finding cannot have a resolution';
      end if;
    else
      if new.resolved_by is distinct from (select auth.uid()) or new.resolved_at is null then
        raise exception 'A finding must be resolved by the signed-in user';
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_document_finding_update()
  from public, anon, authenticated;

create trigger document_findings_guard_update
before update on public.document_findings
for each row execute function public.guard_document_finding_update();
