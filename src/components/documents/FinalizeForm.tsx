"use client";

import { useActionState } from "react";
import type { FinalizeState } from "@/lib/documents/document-actions";

type Props = {
  /** finalizeDocumentAction with the document id already bound. */
  action: () => Promise<FinalizeState>;
};

export function FinalizeForm({ action }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm("Finalize this document? Its answers can no longer be changed.")) {
          event.preventDefault();
        }
      }}
      className="flex flex-col items-start gap-2"
    >
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
      >
        {pending ? "Finalizing..." : "Finalize document"}
      </button>
      {state?.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}
