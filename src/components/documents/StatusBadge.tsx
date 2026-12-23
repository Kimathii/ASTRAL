import { STATUS_LABELS } from "@/lib/documents/display";
import type { DocumentSource, DocumentStatus } from "@/lib/documents/types";

export function StatusBadge({
  status,
  source = "generated",
}: {
  status: DocumentStatus;
  source?: DocumentSource;
}) {
  const style =
    source === "uploaded"
      ? "bg-ice text-blue"
      : status === "draft"
      ? "bg-ice text-blue"
      : status === "finalized"
        ? "bg-navy text-white"
        : "bg-mist text-ink";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${style}`}>
      {source === "uploaded" ? "Uploaded" : STATUS_LABELS[status]}
    </span>
  );
}
