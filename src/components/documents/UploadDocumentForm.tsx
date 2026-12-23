"use client";

import { useActionState } from "react";
import type { UploadState } from "@/lib/documents/review/actions";
import { UPLOAD_ACCEPT } from "@/lib/documents/upload-config";

type Props = {
  action: (previous: UploadState, formData: FormData) => Promise<UploadState>;
};

export function UploadDocumentForm({ action }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-6 rounded-xl border border-line bg-white p-6">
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
          Document title <span className="font-normal text-slate">(optional)</span>
          <input
            name="title"
            type="text"
            maxLength={200}
            placeholder="Defaults to the file name"
            className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal text-ink focus:outline-none focus:ring-2 focus:ring-blue/30"
          />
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
          The original stays private to your account. This first review checks the extracted text for
          unresolved placeholders, invalid or conflicting dates, signature wording and documents
          with too little readable text. It is automated screening, not legal advice.
        </p>
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "Uploading and checking..." : "Upload and check"}
        </button>
      </div>
    </form>
  );
}
