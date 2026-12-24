import Link from "next/link";
import { PageShell } from "@/components/documents/PageShell";
import { UploadDocumentForm } from "@/components/documents/UploadDocumentForm";
import { requireSession } from "@/lib/documents/data";
import { uploadDocumentAction } from "@/lib/documents/review/actions";
import { isAiReviewConfigured } from "@/lib/documents/review/ai/provider";

export default async function UploadDocumentPage() {
  const { user } = await requireSession();

  return (
    <PageShell email={user.email ?? ""}>
      <Link href="/documents" className="text-sm text-slate hover:text-ink">
        Back to documents
      </Link>
      <h1 className="mt-2 text-2xl font-semibold text-navy">Upload for review</h1>
      <p className="mt-1 text-sm text-slate">
        Add a PDF or Word document to your private library and run the basic document check.
      </p>
      <UploadDocumentForm action={uploadDocumentAction} aiConfigured={isAiReviewConfigured()} />
    </PageShell>
  );
}
