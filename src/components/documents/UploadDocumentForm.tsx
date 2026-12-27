"use client";

import { useActionState, useState } from "react";
import type { UploadState } from "@/lib/documents/review/actions";
import { UPLOAD_ACCEPT } from "@/lib/documents/upload-config";
import { ReviewThinkingIndicator } from "./ReviewThinkingIndicator";

type Props = {
  action: (previous: UploadState, formData: FormData) => Promise<UploadState>;
  aiConfigured: boolean;
};

export function UploadDocumentForm({ action, aiConfigured }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const [documentType, setDocumentType] = useState<"tenancy" | "general">("tenancy");
  const aiWillRun = documentType === "tenancy" && aiConfigured;

  return (
    <form
      action={formAction}
      aria-busy={pending}
      className="mt-6 rounded-xl border border-line bg-white p-6"
    >
      {state?.error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {state.error}
        </p>
      )}

      <div className="flex flex-col gap-5">
        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          <span>
            Document title <span className="font-normal text-slate">(optional)</span>
          </span>
          <input
            name="title"
            type="text"
            maxLength={200}
            placeholder="Defaults to the file name"
            className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal text-ink focus:outline-none focus:ring-2 focus:ring-blue/30"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          Document type
          <select
            name="document_type"
            value={documentType}
            onChange={(event) => setDocumentType(event.target.value as "tenancy" | "general")}
            disabled={pending}
            className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal text-ink focus:outline-none focus:ring-2 focus:ring-blue/30"
          >
            <option value="tenancy">Residential tenancy agreement</option>
            <option value="general">Other document</option>
          </select>
          <span className="text-xs font-normal text-slate">
            {aiConfigured
              ? "Tenancy agreements receive the basic checks plus AI-assisted clause review. Other documents receive the basic checks only."
              : "AI-assisted clause review is not configured in this environment. Only the basic checks will run."}
          </span>
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-ink">
          PDF or Word document
          <input
            name="file"
            type="file"
            required
            accept={UPLOAD_ACCEPT}
            className="rounded-lg border border-dashed border-line bg-mist px-3 py-4 text-sm font-normal text-slate file:mr-4 file:rounded-lg file:border-0 file:bg-ice file:px-3 file:py-2 file:text-sm file:font-medium file:text-blue"
          />
          <span className="text-xs font-normal text-slate">
            Text-based PDF or DOCX, up to 10 MB. PDFs can be up to 50 pages.
          </span>
        </label>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-xl text-xs leading-relaxed text-slate">
          The original stays private to your account. Basic checks look for unresolved placeholders,
          invalid or conflicting dates, signature wording and documents with too little readable
          text. AI-assisted tenancy findings are draft review criteria and may be wrong. Both are
          automated screening, not legal advice or a compliance certification.
          {aiConfigured
            ? " AI-assisted review sends the extracted text to the configured AI provider."
            : ""}
        </p>
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Uploading..." : "Upload and check"}
        </button>
      </div>
      {pending && (
        <ReviewThinkingIndicator
          title={aiWillRun ? "AI is reviewing your document" : "Checking your document"}
          detail={
            aiWillRun
              ? "Reading clauses, checking evidence and preparing findings. Please keep this page open."
              : "Extracting the text and running the basic checks. Please keep this page open."
          }
        />
      )}
    </form>
  );
}
