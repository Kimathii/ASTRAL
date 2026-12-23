import { getDocument, getDocumentFile } from "@/lib/documents/data";
import { supabaseServer } from "@/lib/documents/supabase/server";
import { DOCUMENT_BUCKET } from "@/lib/documents/upload-config";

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
  if (!document || document.source !== "uploaded") {
    return new Response("Not found", { status: 404 });
  }

  const file = await getDocumentFile(supabase, id);
  if (!file) return new Response("Not found", { status: 404 });

  const { data, error } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .download(file.storage_path);
  if (error || !data) return new Response("File not found", { status: 404 });

  const asciiName = file.file_name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(data, {
    headers: {
      "Content-Type": file.mime_type,
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(file.file_name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
