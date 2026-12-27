import Link from "next/link";
import { notFound } from "next/navigation";
import { FindingCard } from "@/components/documents/FindingCard";
import { PageShell } from "@/components/documents/PageShell";
import { RetryAiReviewButton } from "@/components/documents/RetryAiReviewButton";
import { StatusBadge } from "@/components/documents/StatusBadge";
import {
  getAnswers,
  getDocument,
  getDocumentFile,
  getDocumentFindings,
  getLatestReview,
  getQuestions,
  requireSession,
} from "@/lib/documents/data";
import { formatFileSize, formatShortDate, reviewEngineLabel } from "@/lib/documents/display";
import { isAnswered } from "@/lib/documents/engine/values";
import {
  retryAiReviewAction,
  setFindingDispositionAction,
} from "@/lib/documents/review/actions";
import { aiReviewCanBeRetried } from "@/lib/documents/review/run";
import { buildSteps } from "@/lib/documents/questionnaire/steps";
import { validateAnswers } from "@/lib/documents/questionnaire/validate";
import type { FindingSeverity } from "@/lib/documents/types";

const SEVERITY_ORDER: Record<FindingSeverity, number> = {
  high: 0,
  medium: 1,
  low: 2,
  info: 3,
};

export default async function DocumentOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { supabase, user } = await requireSession();

  const document = await getDocument(supabase, id);
  if (!document) notFound();

  if (document.source === "uploaded") {
    const [file, review] = await Promise.all([
      getDocumentFile(supabase, id),
      getLatestReview(supabase, id),
    ]);
    const findings = review ? await getDocumentFindings(supabase, review.id) : [];
    const sortedFindings = [...findings].sort(
      (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
    );
    const openCount = findings.filter((finding) => finding.disposition === "open").length;
    const confirmedCount = findings.filter((finding) => finding.disposition === "confirmed").length;
    const dismissedCount = findings.filter((finding) => finding.disposition === "dismissed").length;
    const hasAiReview = review?.engine_version.includes("ai-tenancy-") ?? false;
    const canRetryAiReview = Boolean(review && file && aiReviewCanBeRetried(review.summary));

    return (
      <PageShell email={user.email ?? ""}>
        <Link href="/documents" className="text-sm text-slate hover:text-ink">
          Back to documents
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold text-navy">{document.title}</h1>
          <StatusBadge status={document.status} source={document.source} />
          {review && (
            <span className="rounded-full bg-ice px-2.5 py-0.5 text-xs font-medium text-blue">
              {openCount === 0 ? "No open findings" : `${openCount} open`}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-slate">
          {file
            ? `${file.file_name}${file.page_count ? ` · ${file.page_count} ${file.page_count === 1 ? "page" : "pages"}` : ""} · ${formatFileSize(file.byte_size)}`
            : "Uploaded document"}
        </p>
        <p className="mt-1 text-xs text-slate">Uploaded {formatShortDate(document.created_at)}</p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {file && (
            <a
              href={`/documents/${id}/file`}
              className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-mist"
            >
              Download original
            </a>
          )}
          <Link
            href="/documents/upload"
            className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-mist"
          >
            Check another document
          </Link>
        </div>

        {!review ? (
          <div className="mt-6 rounded-xl border border-line bg-white p-6 text-sm text-slate">
            This document has not been reviewed yet.
          </div>
        ) : (
          <>
            <section className="mt-6 rounded-xl border border-line bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate">
                Basic document check
              </p>
              <p className="mt-1 text-base font-semibold text-navy">{review.summary}</p>
              <p className="mt-1 text-xs text-slate">
                {reviewEngineLabel(review.engine_version)} · {formatShortDate(review.created_at)} ·{" "}
                {findings.length} {findings.length === 1 ? "finding" : "findings"}
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-ice px-2.5 py-0.5 font-medium text-blue">
                  {openCount} open
                </span>
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800">
                  {confirmedCount} confirmed
                </span>
                <span className="rounded-full bg-mist px-2.5 py-0.5 font-medium text-slate">
                  {dismissedCount} dismissed
                </span>
              </div>
              <p className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                {hasAiReview
                  ? "This review combines text-pattern checks with AI-assisted suggestions against draft tenancy criteria that have not yet been approved by a qualified lawyer."
                  : "This review checks text patterns only."}{" "}
                It can miss issues and may flag things that are fine. It does not certify legal
                compliance or replace advice from a qualified lawyer.
              </p>
              {canRetryAiReview && (
                <RetryAiReviewButton action={retryAiReviewAction.bind(null, id)} />
              )}
            </section>

            <section className="mt-6">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-slate">
                Findings to review
              </h2>
              {sortedFindings.length === 0 ? (
                <div className="mt-3 rounded-xl border border-line bg-white p-6 text-sm text-slate">
                  No issues were detected by the checks that ran.
                </div>
              ) : (
                <div className="mt-3 flex flex-col gap-3">
                  {sortedFindings.map((finding) => (
                    <FindingCard
                      key={finding.id}
                      finding={finding}
                      action={setFindingDispositionAction.bind(null, id, finding.id)}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </PageShell>
    );
  }

  const versionId = document.template_version_id;
  if (!versionId) notFound();

  const steps = buildSteps(await getQuestions(supabase, versionId));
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
        <StatusBadge status={document.status} source={document.source} />
      </div>
      <p className="mt-1 text-sm text-slate">
        {document.template_name ?? "Template"}
        {document.version ? ` (version ${document.version})` : ""}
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
