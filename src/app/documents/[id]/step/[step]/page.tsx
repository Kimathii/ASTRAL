import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageShell } from "@/components/documents/PageShell";
import { StepForm } from "@/components/documents/StepForm";
import { getAnswers, getDocument, getQuestions, requireSession } from "@/lib/documents/data";
import { saveStepAction } from "@/lib/documents/document-actions";
import { answersToFormValues } from "@/lib/documents/questionnaire/form";
import { buildSteps } from "@/lib/documents/questionnaire/steps";

export default async function StepPage({
  params,
}: {
  params: Promise<{ id: string; step: string }>;
}) {
  const { id, step: stepParam } = await params;
  const stepNumber = Number(stepParam);
  if (!Number.isInteger(stepNumber) || stepNumber < 1) notFound();

  const { supabase, user } = await requireSession();

  const document = await getDocument(supabase, id);
  if (!document) notFound();
  if (document.status !== "draft") redirect(`/documents/${id}`);
  const versionId = document.template_version_id;
  if (!versionId) notFound();

  const steps = buildSteps(await getQuestions(supabase, versionId));
  const step = steps[stepNumber - 1];
  if (!step) notFound();

  const answers = await getAnswers(supabase, id);
  const { values, rowCounts } = answersToFormValues(step, answers);

  return (
    <PageShell email={user.email ?? ""}>
      <Link href={`/documents/${id}`} className="text-sm text-slate hover:text-ink">
        Back to overview
      </Link>
      <p className="mt-2 text-xs font-medium uppercase tracking-wide text-slate">
        {document.title} · Step {stepNumber} of {steps.length}
      </p>
      <h1 className="mt-1 text-2xl font-semibold text-navy">{step.title}</h1>

      <div className="mt-6">
        <StepForm
          key={`${id}-${stepNumber}`}
          action={saveStepAction.bind(null, id, stepNumber)}
          step={step}
          initialValues={values}
          initialRowCounts={rowCounts}
          storedAnswers={answers}
          stepNumber={stepNumber}
          totalSteps={steps.length}
        />
      </div>
    </PageShell>
  );
}
