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

### Review

- Upload a text-based PDF or DOCX (up to 10 MB, PDF up to 50 pages).
- The original is stored privately in the `documents` Supabase Storage bucket and
  is downloadable only by its owner.
- Page-aware text is extracted and checked for unresolved placeholders, invalid dates,
  reversed start/end dates, missing signature wording in signable documents and
  documents with too little readable text.
- When **Residential tenancy agreement** is selected and an AI provider is
  configured, an AI-assisted pass also looks for missing core terms, conflicts,
  ambiguous obligations, potentially one-sided terms and broken cross-references.
- AI output is requested as strict JSON and validated locally before storage. Every
  AI finding must quote text that actually exists in one supplied page; findings
  with unverifiable evidence are discarded. The reviewer does not see raw model
  output.
- Each review and its findings are saved. Findings show evidence and a suggested
  next step, and the owner can confirm or dismiss each one.
- The review deliberately says it identifies potential issues; it does not certify
  legal compliance and does not replace a qualified lawyer.

The deterministic engine is `basic-checks-v1`. The optional AI pass is
`ai-tenancy-v1`; its criteria are a draft tenancy checklist (`tenancy-draft-v1`),
not lawyer-approved legal content. Cloudflare Workers AI is the preferred
provider, configured through `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_AI_MODEL` (default `@cf/openai/gpt-oss-20b`). It is called through the
Workers AI REST API with JSON-schema output. If Cloudflare is not configured, the
older OpenAI Responses adapter is used only when `OPENAI_API_KEY` is set. With no
provider configured, tenancy uploads still run basic checks and the saved review
says AI review was not configured. Image-only scans still need OCR, and sharing,
approvals and e-signature are not part of this slice.

- If the AI pass is skipped or fails transiently, its document page shows
  **Retry AI-assisted review**. The retry re-reads the private original and saves
  a new combined review; the original file does not need to be uploaded again.

### Email confirmation redirects

Sign-up sends `emailRedirectTo` to `<NEXT_PUBLIC_SITE_URL>/documents/auth/callback`.
In Supabase Authentication → URL Configuration, set the Site URL to the public app
origin and add the callback under Redirect URLs:

- `https://the-astral-demo.vercel.app/documents/auth/callback`
- `http://localhost:3000/documents/auth/callback` for local development

If a redirect URL is missing from the allow list, Supabase falls back to the Site
URL—often still `http://localhost:3000`, which makes a production confirmation
email point at localhost. Set `NEXT_PUBLIC_SITE_URL` to the production origin in
Vercel and redeploy after changing it.

### Google sign-in

The auth screens show **Continue with Google** only when Supabase reports that the
Google provider is enabled. To enable it, create a Google OAuth client, add the
Supabase callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`) as an
authorized redirect URI, then enable Google under Supabase Authentication →
Providers with the client ID and secret. Add
`<NEXT_PUBLIC_SITE_URL>/documents/auth/callback` to the Supabase redirect URLs.
Set `NEXT_PUBLIC_SITE_URL` to the app's public origin. Google client credentials
live in Supabase, not in this app's environment file.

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
4. `supabase/migrations/20261224120000_ai_review_findings.sql`

The third migration creates the private `documents` Storage bucket; the fourth adds
the finding categories used by AI-assisted review. To exercise Create with the
sample template, promote one account to `admin` and run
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
