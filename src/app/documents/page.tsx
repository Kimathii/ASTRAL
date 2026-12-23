import Link from "next/link";
import { PageShell } from "@/components/documents/PageShell";
import { StatusBadge } from "@/components/documents/StatusBadge";
import { DeleteDocumentButton } from "@/components/documents/DeleteDocumentButton";
import { listDocuments, requireSession } from "@/lib/documents/data";
import { formatShortDate } from "@/lib/documents/display";
import { deleteDocumentAction } from "@/lib/documents/document-actions";

export default async function DocumentsPage() {
  const { supabase, user } = await requireSession();
  const documents = await listDocuments(supabase);

  return (
    <PageShell email={user.email ?? ""}>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-navy">Documents</h1>
        <Link
          href="/documents/new"
          className="rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white"
        >
          New document
        </Link>
      </div>

      {documents.length === 0 ? (
        <div className="mt-6 rounded-xl border border-line bg-white p-8 text-center">
          <p className="text-sm text-slate">You have no documents yet.</p>
          <Link href="/documents/new" className="mt-2 inline-block text-sm font-medium text-blue">
            Create your first document
          </Link>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {documents.map((document) => (
            <li
              key={document.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-line bg-white p-4"
            >
              <div className="min-w-0">
                <Link
                  href={`/documents/${document.id}`}
                  className="block truncate text-sm font-semibold text-navy hover:underline"
                >
                  {document.title}
                </Link>
                <p className="mt-1 text-xs text-slate">
                  {document.template_name} (version {document.version}), updated{" "}
                  {formatShortDate(document.updated_at)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-4">
                <StatusBadge status={document.status} />
                <Link href={`/documents/${document.id}`} className="text-sm font-medium text-blue">
                  {document.status === "draft" ? "Continue" : "Open"}
                </Link>
                {document.status === "draft" && (
                  <DeleteDocumentButton action={deleteDocumentAction.bind(null, document.id)} />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
