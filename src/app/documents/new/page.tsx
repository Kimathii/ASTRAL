import Link from "next/link";
import { NewDocumentForm } from "@/components/documents/NewDocumentForm";
import { PageShell } from "@/components/documents/PageShell";
import { listOpenTemplates, requireSession } from "@/lib/documents/data";
import { createDocumentAction } from "@/lib/documents/document-actions";

export default async function NewDocumentPage() {
  const { supabase, user } = await requireSession();
  const templates = await listOpenTemplates(supabase);

  return (
    <PageShell email={user.email ?? ""}>
      <Link href="/documents" className="text-sm text-slate hover:text-ink">
        Back to documents
      </Link>
      <h1 className="mt-2 text-2xl font-semibold text-navy">New document</h1>
      <p className="mt-1 text-sm text-slate">Choose a template to start from.</p>

      {templates.length === 0 ? (
        <div className="mt-6 rounded-xl border border-line bg-white p-8 text-center text-sm text-slate">
          No templates are available yet.
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-4">
          {templates.map((template) => (
            <li key={template.id} className="rounded-xl border border-line bg-white p-5">
              <h2 className="text-base font-semibold text-navy">{template.name}</h2>
              {template.description && (
                <p className="mt-1 text-sm text-slate">{template.description}</p>
              )}
              {template.review_status !== "approved" && (
                <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  This template is a draft pending review by a qualified lawyer. Documents made
                  from it are not legal advice and have not been certified as compliant.
                </p>
              )}
              <NewDocumentForm
                action={createDocumentAction}
                templateId={template.id}
                defaultTitle={template.name}
              />
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
