"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid, requireSession } from "../data";
import { DOCUMENT_BUCKET } from "../upload-config";
import type { FindingDisposition } from "../types";
import {
  chooseDocumentTitle,
  cleanFileName,
  detectUploadFormat,
  uploadSizeError,
} from "./upload-validation";
import { DocumentExtractionError, extractDocumentText } from "./extract";
import { runBasicReview } from "./rules";
import {
  AI_TENANCY_ENGINE_VERSION,
  AI_TENANCY_PROFILE_VERSION,
  parseDocumentType,
} from "./ai/profile";
import { AiReviewError, isAiReviewConfigured, reviewWithAi } from "./ai/provider";

export type UploadState = { error?: string } | null;
export type FindingActionState = { error?: string } | null;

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

  const basicReview = runBasicReview(extracted.text);
  let aiFindings: typeof basicReview.findings = [];
  let aiCompleted = false;
  let aiProvider: string | null = null;
  let aiModel: string | null = null;
  let aiRejectedCount = 0;
  let aiNote: string | null = null;

  if (documentType === "tenancy") {
    if (basicReview.findings.some((finding) => finding.ruleCode === "insufficient-readable-text")) {
      aiNote = "AI-assisted review was skipped because there was not enough readable text.";
    } else if (!isAiReviewConfigured()) {
      aiNote = "AI-assisted review was not configured; only the basic checks were run.";
    } else {
      try {
        const aiOutcome = await reviewWithAi({
          title,
          fileName,
          pages: extracted.pages,
          existingFindings: basicReview.findings,
        });
        aiFindings = aiOutcome.findings;
        aiCompleted = true;
        aiProvider = aiOutcome.provider;
        aiModel = aiOutcome.model;
        aiRejectedCount = aiOutcome.rejectedCount;
      } catch (error) {
        const code = error instanceof AiReviewError ? error.code : "request_failed";
        aiNote =
          code === "document_too_long"
            ? "AI-assisted review was skipped because the document is too long; only the basic checks were run."
            : "AI-assisted review could not be completed; only the basic checks were saved.";
      }
    }
  }

  const findings = [...basicReview.findings, ...aiFindings];
  const engineVersion = aiCompleted
    ? `${basicReview.engineVersion}+${AI_TENANCY_ENGINE_VERSION}/${AI_TENANCY_PROFILE_VERSION}@${aiProvider ?? "unknown-provider"}:${aiModel ?? "unknown-model"}`
    : basicReview.engineVersion;
  let summary = basicReview.summary;
  if (aiCompleted) {
    summary =
      findings.length === 0
        ? "Basic and AI-assisted review completed. No issues were detected by the checks that ran."
        : `Basic and AI-assisted review completed with ${findings.length} potential ${findings.length === 1 ? "issue" : "issues"} to check.`;
    if (aiRejectedCount > 0) {
      summary +=
        aiRejectedCount === 1
          ? " 1 AI suggestion was discarded because its evidence could not be verified or it repeated an existing finding."
          : ` ${aiRejectedCount} AI suggestions were discarded because their evidence could not be verified or they repeated existing findings.`;
    }
  } else if (aiNote) {
    summary = `${basicReview.summary} ${aiNote}`;
  }

  const { data: reviewRow, error: reviewError } = await supabase
    .from("document_reviews")
    .insert({
      document_id: documentId,
      engine_version: engineVersion,
      summary,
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
