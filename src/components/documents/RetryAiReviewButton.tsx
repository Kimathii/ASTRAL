"use client";

import { useActionState } from "react";
import type { RetryAiReviewState } from "@/lib/documents/review/actions";

type Props = {
  action: () => Promise<RetryAiReviewState>;
};

export function RetryAiReviewButton({ action }: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 flex flex-col items-start gap-2">
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-navy px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
      >
        {pending ? "Retrying AI review..." : "Retry AI-assisted review"}
      </button>
      {state?.error && (
        <p role="alert" className="text-xs text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}
