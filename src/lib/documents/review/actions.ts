"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  getDocument,
  getDocumentFile,
  getLatestReview,
  isUuid,
  requireSession,
} from "../data";
import {
  DOCUMENT_BUCKET,
  DOCX_MIME,
  PDF_MIME,
  type SupportedDocumentMime,
} from "../upload-config";
import type { FindingDisposition } from "../types";
import {
  chooseDocumentTitle,
  cleanFileName,
  detectUploadFormat,
  uploadSizeError,
} from "./upload-validation";
import { DocumentExtractionError, extractDocumentText } from "./extract";
import { parseDocumentType } from "./ai/profile";
import { isAiReviewConfigured } from "./ai/provider";
import { aiReviewCanBeRetried, buildDocumentReview } from "./run";

export type UploadState = { error?: string } | null;
export type FindingActionState = { error?: string } | null;
export type RetryAiReviewState = { error?: string } | null;

/**
 * Stores a private uploaded original, extracts its text, runs the basic review
 * and persists the findings. Ownership comes from the server session, never
 * from the submitted form.
 */
export async function uploadDocumentAction(
  _previous: UploadState,
  formData: FormData
): Promise<UploadState> {
  const { supabase, user } = await requireSession();
  const documentType = parseDocumentType(formData.get("document_type"));

  const rawTitle = formData.get("title");
  if (typeof rawTitle === "string" && rawTitle.trim().length > 200) {
    return { error: "Use a title of up to 200 characters." };
  }

  const entry = formData.get("file");
  if (!entry || typeof entry === "string" || typeof entry.arrayBuffer !== "function") {
    return { error: "Choose a PDF or DOCX file to upload." };
  }
  const file = entry as File;
  const fileName = cleanFileName(file.name);

  const sizeError = uploadSizeError(file.size);
  if (sizeError) return { error: sizeError };

  let buffer: Buffer;
  try {
    buffer = Buffer.from(await file.arrayBuffer());
  } catch {
    return { error: "The file could not be read. Please choose it again." };
  }
  const actualSizeError = uploadSizeError(buffer.length);
  if (actualSizeError) return { error: actualSizeError };

  const format = detectUploadFormat(fileName, new Uint8Array(buffer));
  if (!format) {
    return { error: "Upload a valid PDF or DOCX file." };
  }

  let extracted: Awaited<ReturnType<typeof extractDocumentText>>;
  try {
    extracted = await extractDocumentText(buffer, format.mimeType);
  } catch (error) {
    if (error instanceof DocumentExtractionError) return { error: error.message };
    return { error: "The document could not be read. Check the file and try again." };
  }

  const title = chooseDocumentTitle(typeof rawTitle === "string" ? rawTitle : "", fileName);
  const { data: created, error: createError } = await supabase
    .from("documents")
    .insert({
      template_version_id: null,
      owner_id: user.id,
      title,
      status: "submitted",
      source: "uploaded",
    })
    .select("id")
    .single();
  if (createError || !created) {
    return { error: "Could not create the document record. Please try again." };
  }

  const documentId = created.id as string;
  const storagePath = `${user.id}/${documentId}/source.${format.extension}`;

  async function removeStoredOriginal(): Promise<void> {
    await supabase.storage.from(DOCUMENT_BUCKET).remove([storagePath]);
  }

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .upload(storagePath, buffer, { contentType: format.mimeType, upsert: false });
  if (uploadError) {
    await supabase.from("documents").delete().eq("id", documentId);
    return { error: "Could not store the uploaded file. Please try again." };
  }

  const sha256 = createHash("sha256").update(buffer).digest("hex");
  const { error: fileError } = await supabase.from("document_files").insert({
    document_id: documentId,
    file_name: fileName,
    mime_type: format.mimeType,
    byte_size: buffer.length,
    sha256,
    storage_path: storagePath,
    page_count: extracted.pageCount,
  });
  if (fileError) {
    await removeStoredOriginal();
    await supabase.from("documents").delete().eq("id", documentId);
    return { error: "Could not save the uploaded file details. Please try again." };
  }

  const review = await buildDocumentReview({
    text: extracted.text,
    pages: extracted.pages,
    title,
    fileName,
    documentType,
  });
  const findings = review.findings;

  const { data: reviewRow, error: reviewError } = await supabase
    .from("document_reviews")
    .insert({
      document_id: documentId,
      engine_version: review.engineVersion,
      summary: review.summary,
      finding_count: findings.length,
    })
    .select("id")
    .single();
  if (reviewError || !reviewRow) {
    await removeStoredOriginal();
    await supabase.from("documents").delete().eq("id", documentId);
    return { error: "The document was stored, but its basic review could not be saved. Please try again." };
  }

  if (findings.length > 0) {
    const { error: findingsError } = await supabase.from("document_findings").insert(
      findings.map((finding) => ({
        review_id: reviewRow.id,
        rule_code: finding.ruleCode,
        category: finding.category,
        severity: finding.severity,
        title: finding.title,
        explanation: finding.explanation,
        evidence: finding.evidence,
        evidence_location: finding.evidenceLocation,
        suggestion: finding.suggestion,
      }))
    );
    if (findingsError) {
      await removeStoredOriginal();
      await supabase.from("documents").delete().eq("id", documentId);
      return { error: "The document was stored, but its review findings could not be saved. Please try again." };
    }
  }

  revalidatePath("/documents");
  redirect(`/documents/${documentId}`);
}

/** Records the owner's disposition of one automated finding. */
export async function setFindingDispositionAction(
  documentId: string,
  findingId: string,
  _previous: FindingActionState,
  formData: FormData
): Promise<FindingActionState> {
  const requested = formData.get("disposition");
  if (
    typeof requested !== "string" ||
    !["open", "confirmed", "dismissed"].includes(requested)
  ) {
    return { error: "Choose how to handle this finding." };
  }
  const disposition = requested as FindingDisposition;
  if (!isUuid(documentId) || !isUuid(findingId)) {
    return { error: "That finding no longer exists." };
  }

  const { supabase, user } = await requireSession();
  const { data: document, error: documentError } = await supabase
    .from("documents")
    .select("id, source")
    .eq("id", documentId)
    .maybeSingle();
  if (documentError || !document || document.source !== "uploaded") {
    return { error: "That document no longer exists." };
  }

  const { data: reviews, error: reviewsError } = await supabase
    .from("document_reviews")
    .select("id")
    .eq("document_id", documentId);
  if (reviewsError || !reviews || reviews.length === 0) {
    return { error: "That review no longer exists." };
  }

  const { data: finding, error: findingError } = await supabase
    .from("document_findings")
    .select("id")
    .eq("id", findingId)
    .in(
      "review_id",
      reviews.map((review) => review.id)
    )
    .maybeSingle();
  if (findingError || !finding) {
    return { error: "That finding no longer exists." };
  }

  const update =
    disposition === "open"
      ? { disposition, resolved_at: null, resolved_by: null }
      : { disposition, resolved_at: new Date().toISOString(), resolved_by: user.id };
  const { data: updated, error: updateError } = await supabase
    .from("document_findings")
    .update(update)
    .eq("id", findingId)
    .select("id");
  if (updateError || !updated || updated.length === 0) {
    return { error: "Could not update this finding. Please try again." };
  }

  revalidatePath(`/documents/${documentId}`);
  return null;
}

/**
 * Re-runs the basic and tenancy AI review for an existing uploaded document
 * after its previous AI pass was skipped or failed. The original file is read
 * from private storage; the browser does not send a new copy.
 */
export async function retryAiReviewAction(documentId: string): Promise<RetryAiReviewState> {
  if (!isUuid(documentId)) return { error: "That document no longer exists." };
  const { supabase } = await requireSession();
  const document = await getDocument(supabase, documentId);
  if (!document || document.source !== "uploaded") {
    return { error: "That document no longer exists." };
  }

  const latestReview = await getLatestReview(supabase, documentId);
  if (!latestReview || !aiReviewCanBeRetried(latestReview.summary)) {
    return { error: "This document does not have an AI review to retry." };
  }
  if (!isAiReviewConfigured()) {
    return { error: "AI-assisted review is not configured on this environment." };
  }

  const file = await getDocumentFile(supabase, documentId);
  if (!file) return { error: "The uploaded original could not be found." };
  if (file.mime_type !== PDF_MIME && file.mime_type !== DOCX_MIME) {
    return { error: "The stored file type is not supported for AI review." };
  }

  const { data: blob, error: downloadError } = await supabase.storage
    .from(DOCUMENT_BUCKET)
    .download(file.storage_path);
  if (downloadError || !blob) {
    return { error: "The uploaded original could not be loaded." };
  }

  let extracted: Awaited<ReturnType<typeof extractDocumentText>>;
  try {
    extracted = await extractDocumentText(
      Buffer.from(await blob.arrayBuffer()),
      file.mime_type as SupportedDocumentMime
    );
  } catch (error) {
    if (error instanceof DocumentExtractionError) return { error: error.message };
    return { error: "The uploaded document could not be read again." };
  }

  const review = await buildDocumentReview({
    text: extracted.text,
    pages: extracted.pages,
    title: document.title,
    fileName: file.file_name,
    documentType: "tenancy",
  });
  if (!review.aiCompleted) {
    return { error: "AI-assisted review could not be completed. Please try again." };
  }

  const { data: reviewRow, error: reviewError } = await supabase
    .from("document_reviews")
    .insert({
      document_id: documentId,
      engine_version: review.engineVersion,
      summary: review.summary,
      finding_count: review.findings.length,
    })
    .select("id")
    .single();
  if (reviewError || !reviewRow) {
    return { error: "Could not save the retried review. Please try again." };
  }

  if (review.findings.length > 0) {
    const { error: findingsError } = await supabase.from("document_findings").insert(
      review.findings.map((finding) => ({
        review_id: reviewRow.id,
        rule_code: finding.ruleCode,
        category: finding.category,
        severity: finding.severity,
        title: finding.title,
        explanation: finding.explanation,
        evidence: finding.evidence,
        evidence_location: finding.evidenceLocation,
        suggestion: finding.suggestion,
      }))
    );
    if (findingsError) {
      return {
        error:
          "The retried review was created, but its findings could not be saved. Please upload the document again.",
      };
    }
  }

  revalidatePath(`/documents/${documentId}`);
  revalidatePath("/documents");
  return null;
}
