import { STATUS_LABELS } from "@/lib/documents/display";
import type { DocumentStatus } from "@/lib/documents/types";

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const style =
    status === "draft"
      ? "bg-ice text-blue"
      : status === "finalized"
        ? "bg-navy text-white"
        : "bg-mist text-ink";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${style}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}
