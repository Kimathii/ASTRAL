import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DocumentPreview } from "@/components/documents/DocumentPreview";
import { FinalizeForm } from "@/components/documents/FinalizeForm";
import { PageShell } from "@/components/documents/PageShell";
import { StatusBadge } from "@/components/documents/StatusBadge";
import {
  getAnswers,
  getDocument,
  getQuestions,
  getTemplateSchema,
  requireSession,
} from "@/lib/documents/data";
import { formatShortDate } from "@/lib/documents/display";
import { finalizeDocumentAction } from "@/lib/documents/document-actions";
import { resolveDocument } from "@/lib/documents/engine";
import { buildReviewItems, canFinalize } from "@/lib/documents/questionnaire/review";
import { buildSteps } from "@/lib/documents/questionnaire/steps";
import { validateAnswers } from "@/lib/documents/questionnaire/validate";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requireSession();

  const document = await getDocument(supabase, id);
  if (!document) notFound();
  if (document.source === "uploaded" || !document.template_version_id) {
    redirect(`/documents/${id}`);
  }
  const versionId = document.template_version_id;

  const [questions, answers, schema] = await Promise.all([
    getQuestions(supabase, versionId),
    getAnswers(supabase, id),
    getTemplateSchema(supabase, versionId),
  ]);

  const header = (
    <>
      <Link href={`/documents/${id}`} className="text-sm text-slate hover:text-ink">
        Back to overview
      </Link>
      <div className="mt-2 flex items-center gap-3">
        <h1 className="text-2xl font-semibold text-navy">{document.title}</h1>
        <StatusBadge status={document.status} source={document.source} />
      </div>
    </>
  );

  if (!schema) {
    return (
      <PageShell email={user.email ?? ""}>
        {header}
        <p className="mt-6 rounded-xl border border-line bg-white p-6 text-sm text-slate">
          This template cannot be shown. Please contact support.
        </p>
      </PageShell>
    );
  }

  const steps = buildSteps(questions);
  const resolved = resolveDocument(schema, answers, {
    reviewStatus: document.review_status ?? "draft",
  });
  const errors = validateAnswers(steps, answers);
  const items = buildReviewItems(steps, errors, resolved.issues);
  const isDraft = document.status === "draft";
  const ready = isDraft && canFinalize(errors, resolved.issues);

  return (
    <PageShell email={user.email ?? ""}>
      {header}
      <div className="mt-3">
        <a
          href={`/documents/${id}/download`}
          className="inline-block rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-mist"
        >
          Download Word copy
        </a>
      </div>

      {isDraft ? (
        <div className="mt-6 rounded-xl border border-line bg-white p-5">
          {ready ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-ink">
                Everything is answered and the document has no gaps. Read it through below. When you
                finalize it, its answers are locked.
              </p>
              <FinalizeForm action={finalizeDocumentAction.bind(null, id)} />
            </div>
          ) : (
            <div>
              <p className="text-sm font-medium text-ink">
                {items.length} {items.length === 1 ? "thing needs" : "things need"} attention before
                this can be finalized.
              </p>
              <ul className="mt-3 flex flex-col gap-2">
                {items.map((item, index) => (
                  <li
                    key={index}
                    className="flex items-start justify-between gap-4 rounded-lg bg-mist px-3 py-2"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">{item.label}</p>
                      <p className="text-xs text-slate">
                        {item.message}
                        {item.stepTitle ? ` (step: ${item.stepTitle})` : ""}
                      </p>
                    </div>
                    {item.step !== null && (
                      <Link
                        href={`/documents/${id}/step/${item.step}`}
                        className="shrink-0 text-sm font-medium text-blue"
                      >
                        Fix
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <p className="mt-6 text-sm text-slate">
          This document was finalized on {formatShortDate(document.updated_at)} and cannot be edited.
        </p>
      )}

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wide text-slate">
        {isDraft ? "Preview" : "Document"}
      </h2>
      <div className="mt-3">
        <DocumentPreview document={resolved} />
      </div>
    </PageShell>
  );
}
