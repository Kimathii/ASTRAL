import {
  getAnswers,
  getDocument,
  getTemplateSchema,
} from "@/lib/documents/data";
import { resolveDocument } from "@/lib/documents/engine";
import { buildDocumentDocx } from "@/lib/documents/export";
import { supabaseServer } from "@/lib/documents/supabase/server";

function safeFileName(title: string): string {
  const cleaned = title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  return (cleaned || "document").slice(0, 100);
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const document = await getDocument(supabase, id);
  const versionId = document?.template_version_id;
  if (!document || document.source !== "generated" || !versionId) {
    return new Response("Not found", { status: 404 });
  }

  const [answers, schema] = await Promise.all([
    getAnswers(supabase, id),
    getTemplateSchema(supabase, versionId),
  ]);
  if (!schema) return new Response("Template not found", { status: 404 });

  const resolved = resolveDocument(schema, answers, {
    reviewStatus: document.review_status ?? "draft",
  });
  const buffer = await buildDocumentDocx(resolved);
  const fileName = `${safeFileName(document.title)}.docx`;
  const asciiName = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");

  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
