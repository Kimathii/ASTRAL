# Astral

Astral is a real-estate transaction network with a Documents module that supports the
legal side of a deal. The repository contains two tracks:

- **Astral Link** — manager, agent and admin workspaces for verified property
  opportunities, deal stages, inspections, collaboration and commission attribution.
  The current Link UI is a product prototype backed by `src/lib/mock-data.ts`; its
  role switcher and data layer are not production authentication or persistence.
- **Documents** — a real Supabase-backed module for creating and checking legal
  documents. It is available from the existing **Documents** entry in the Link
  navigation.

## Documents

### Create

- Start a document from a published template and complete a guided, multi-step
  questionnaire.
- Answers support conditional questions, repeating groups, validation, money
  (stored as whole kobo) and per-step draft saving.
- Published template versions are frozen; finalized documents are read-only.
- A completed generated document can be previewed and downloaded as an editable
  Word (`.docx`) copy.

### Review v1

- Upload a text-based PDF or DOCX (up to 10 MB, PDF up to 50 pages).
- The original is stored privately in the `documents` Supabase Storage bucket and
  is downloadable only by its owner.
- Plain text is extracted and checked for unresolved placeholders, invalid dates,
  reversed start/end dates, missing signature wording in signable documents and
  documents with too little readable text.
- Each review and its findings are saved. Findings show evidence and a suggested
  next step, and the owner can confirm or dismiss each one.
- The review deliberately says it identifies potential issues; it does not certify
  legal compliance and does not replace a qualified lawyer.

This first review engine is deterministic text screening (`basic-checks-v1`). It
does not yet send documents to an AI model, perform OCR on image-only scans, review
arbitrary clause meaning, or support sharing, approvals and e-signature.

## Run locally

```bash
npm install
npm run dev
```

Copy `.env.example` to `.env.local` and fill in the Supabase project values. Apply
the SQL migrations in order using the Supabase CLI or SQL editor:

1. `supabase/migrations/20261113120000_documents_foundation.sql`
2. `supabase/migrations/20261124120000_questionnaire_support.sql`
3. `supabase/migrations/20261224000000_document_review.sql`

The third migration creates the private `documents` Storage bucket and needs to be
applied before using uploads or the updated document list. To exercise Create with
the sample template, promote one account to `admin` and run
`supabase/scripts/test_template_seed.sql`. That seeded tenancy agreement is test
content, not a lawyer-approved production contract.

Open `http://localhost:3000`. Documents lives at `/documents`; it has its own
Supabase email/password sign-in and remains separate from the mock Link role
switch until the identity layers are unified.

## Checks

```bash
npx vitest run --pool=threads
npx tsc --noEmit
npx eslint src/app/documents src/components/documents src/lib/documents
```

The fork-based default Vitest pool can hit a child-process permission error in a
restricted Windows sandbox; `--pool=threads` avoids that. Repository-wide lint
currently reports pre-existing errors in the public Link header and footer.

## Structure

```text
src/app/documents/                 authenticated Documents UI and file routes
src/components/documents/          Documents UI components
src/lib/documents/engine/          safe template interpreter and formatting
src/lib/documents/questionnaire/   steps, input, visibility, validation
src/lib/documents/review/          extraction, checks, upload and review actions
src/lib/documents/export.ts        editable Word copy of generated documents
supabase/migrations/               schema, RLS and private Storage policies
supabase/scripts/                  test template seed and policy checks
```
