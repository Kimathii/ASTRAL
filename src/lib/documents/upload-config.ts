export const DOCUMENT_BUCKET = "documents";

/** Ten megabytes. Keep the bucket, RLS policies and client hint in step with this. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Text-based files only for now. Scanned pages need OCR, which is not part of this slice. */
export const MAX_PDF_PAGES = 50;

/** Refuse unusually large extracted text rather than sending huge payloads through review. */
export const MAX_EXTRACTED_CHARACTERS = 250_000;

export type SupportedDocumentMime =
  | "application/pdf"
  | "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const PDF_MIME: SupportedDocumentMime = "application/pdf";
export const DOCX_MIME: SupportedDocumentMime =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export const UPLOAD_ACCEPT =
  ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
