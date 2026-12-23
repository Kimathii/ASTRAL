"use client";

import { useActionState } from "react";
import type { CreateState } from "@/lib/documents/document-actions";

type Props = {
  action: (previous: CreateState, formData: FormData) => Promise<CreateState>;
  templateId: string;
  defaultTitle: string;
};

export function NewDocumentForm({ action, templateId, defaultTitle }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
      <input type="hidden" name="template_id" value={templateId} />
      <label className="flex flex-1 flex-col gap-1 text-sm font-medium text-ink">
        Document title
        <input
          name="title"
          type="text"
          required
          maxLength={200}
          defaultValue={defaultTitle}
          className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-normal text-ink"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Creating..." : "Start document"}
      </button>
      {state?.error && (
        <p role="alert" className="text-sm text-red-700 sm:basis-full">
          {state.error}
        </p>
      )}
    </form>
  );
}
