"use client";

import { useActionState } from "react";
import {
  CATEGORY_LABELS,
  DISPOSITION_LABELS,
  SEVERITY_LABELS,
} from "@/lib/documents/display";
import type { FindingActionState } from "@/lib/documents/review/actions";
import type { DocumentFinding } from "@/lib/documents/types";

type Props = {
  finding: DocumentFinding;
  action: (
    previous: FindingActionState,
    formData: FormData
  ) => Promise<FindingActionState>;
};

const SEVERITY_STYLES: Record<DocumentFinding["severity"], string> = {
  high: "border-red-200 bg-red-50 text-red-800",
  medium: "border-amber-200 bg-amber-50 text-amber-800",
  low: "border-blue/20 bg-ice text-blue",
  info: "border-line bg-mist text-slate",
};

const DISPOSITION_STYLES: Record<DocumentFinding["disposition"], string> = {
  open: "bg-ice text-blue",
  confirmed: "bg-amber-50 text-amber-800",
  dismissed: "bg-mist text-slate",
};

export function FindingCard({ finding, action }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const isAiFinding = finding.rule_code.startsWith("ai.");

  return (
    <article className="rounded-xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${SEVERITY_STYLES[finding.severity]}`}
        >
          {SEVERITY_LABELS[finding.severity]}
        </span>
        <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs text-slate">
          {CATEGORY_LABELS[finding.category]}
        </span>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
            isAiFinding ? "bg-blue/10 text-blue" : "bg-mist text-slate"
          }`}
        >
          {isAiFinding ? "AI-assisted" : "Basic check"}
        </span>
        <span
          className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-medium ${DISPOSITION_STYLES[finding.disposition]}`}
        >
          {DISPOSITION_LABELS[finding.disposition]}
        </span>
      </div>

      <h3 className="mt-3 text-base font-semibold text-navy">{finding.title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-ink">{finding.explanation}</p>

      {finding.evidence && (
        <div className="mt-4 rounded-lg border border-line bg-mist px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate">Evidence from the document</p>
          <blockquote className="mt-1 break-words text-sm text-ink">“{finding.evidence}”</blockquote>
          {finding.evidence_location && (
            <p className="mt-1 text-xs text-slate">{finding.evidence_location}</p>
          )}
        </div>
      )}

      <p className="mt-3 text-sm leading-relaxed text-slate">
        <span className="font-medium text-ink">Suggested next step: </span>
        {finding.suggestion}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3">
        <form action={formAction} className="flex flex-wrap items-center gap-2">
          {finding.disposition === "open" ? (
            <>
              <button
                type="submit"
                name="disposition"
                value="confirmed"
                disabled={pending}
                className="rounded-lg bg-navy px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
              >
                Confirm issue
              </button>
              <button
                type="submit"
                name="disposition"
                value="dismissed"
                disabled={pending}
                className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink hover:bg-mist disabled:opacity-60"
              >
                Dismiss
              </button>
            </>
          ) : (
            <button
              type="submit"
              name="disposition"
              value="open"
              disabled={pending}
              className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-medium text-ink hover:bg-mist disabled:opacity-60"
            >
              Reopen finding
            </button>
          )}
        </form>
        {state?.error && (
          <p role="alert" className="text-xs text-red-700">
            {state.error}
          </p>
        )}
      </div>
    </article>
  );
}
