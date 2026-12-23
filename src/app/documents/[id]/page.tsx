import Link from "next/link";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/documents/PageShell";
import { StatusBadge } from "@/components/documents/StatusBadge";
import { getAnswers, getDocument, getQuestions, requireSession } from "@/lib/documents/data";
import { isAnswered } from "@/lib/documents/engine/values";
import { buildSteps } from "@/lib/documents/questionnaire/steps";
import { validateAnswers } from "@/lib/documents/questionnaire/validate";

export default async function DocumentOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, user } = await requireSession();

  const document = await getDocument(supabase, id);
  if (!document) notFound();

  const steps = buildSteps(await getQuestions(supabase, document.template_version_id));
  const answers = await getAnswers(supabase, id);
  const isDraft = document.status === "draft";

  const rows = steps.map((step, index) => {
    const problems = Object.keys(validateAnswers([step], answers)).length;
    const keys = step.items.map((item) =>
      item.kind === "field" ? item.question.field_key : item.groupKey
    );
    const answered = keys.filter((key) => isAnswered(answers[key])).length;
    const status =
      problems === 0 ? "Complete" : answered === 0 ? "Not started" : "In progress";
    return { number: index + 1, title: step.title, problems, status };
  });
  const nextStep = rows.find((row) => row.status !== "Complete");

  return (
    <PageShell email={user.email ?? ""}>
      <Link href="/documents" className="text-sm text-slate hover:text-ink">
        Back to documents
      </Link>
      <div className="mt-2 flex items-center gap-3">
        <h1 className="text-2xl font-semibold text-navy">{document.title}</h1>
        <StatusBadge status={document.status} />
      </div>
      <p className="mt-1 text-sm text-slate">
        {document.template_name} (version {document.version})
      </p>

      {document.review_status !== "approved" && (
        <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          This document is made from a draft template pending review by a qualified lawyer. It is
          not legal advice and has not been certified as compliant.
        </p>
      )}

      {steps.length === 0 ? (
        <div className="mt-6 rounded-xl border border-line bg-white p-8 text-center text-sm text-slate">
          This template has no questions yet.
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {rows.map((row) => {
            const body = (
              <>
                <span className="text-sm font-medium text-ink">
                  {row.number}. {row.title}
                </span>
                <span
                  className={`text-xs font-medium ${
                    row.status === "Complete" ? "text-navy" : "text-slate"
                  }`}
                >
                  {row.status}
                  {row.status === "In progress" ? `, ${row.problems} to fix` : ""}
                </span>
              </>
            );
            return (
              <li key={row.number}>
                {isDraft ? (
                  <Link
                    href={`/documents/${id}/step/${row.number}`}
                    className="flex items-center justify-between rounded-xl border border-line bg-white p-4 hover:bg-mist"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center justify-between rounded-xl border border-line bg-white p-4">
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {isDraft && steps.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {nextStep ? (
            <Link
              href={`/documents/${id}/step/${nextStep.number}`}
              className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white"
            >
              {nextStep.status === "Not started" && nextStep.number === 1
                ? "Start"
                : `Continue with step ${nextStep.number}`}
            </Link>
          ) : (
            <Link
              href={`/documents/${id}/review`}
              className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white"
            >
              Review and finalize
            </Link>
          )}
          {nextStep && (
            <Link
              href={`/documents/${id}/review`}
              className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-mist"
            >
              Preview
            </Link>
          )}
        </div>
      )}
      {!isDraft && (
        <div className="mt-6 flex flex-col items-start gap-3">
          <p className="text-sm text-slate">This document is finalized and cannot be edited.</p>
          <Link
            href={`/documents/${id}/review`}
            className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white"
          >
            View document
          </Link>
        </div>
      )}
    </PageShell>
  );
}
