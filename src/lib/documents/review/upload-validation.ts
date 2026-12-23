import {
  DOCX_MIME,
  MAX_UPLOAD_BYTES,
  PDF_MIME,
  type SupportedDocumentMime,
} from "../upload-config";

export interface UploadFormat {
  extension: "pdf" | "docx";
  mimeType: SupportedDocumentMime;
}

/** Removes path components and control characters while preserving the readable file name. */
export function cleanFileName(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "document";
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return (cleaned || "document").slice(0, 255);
}

/** Use the user's title when supplied, otherwise derive a sensible title from the file name. */
export function chooseDocumentTitle(rawTitle: string, fileName: string): string {
  const supplied = rawTitle.trim();
  if (supplied !== "") return supplied.slice(0, 200);
  const withoutExtension = fileName.replace(/\.[^.]+$/, "").trim();
  return (withoutExtension || "Uploaded document").slice(0, 200);
}

function isPdf(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function isZipContainer(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06)
  );
}

/**
 * Checks both the extension and the file signature. Browsers are inconsistent
 * about MIME types, so the declared File.type is deliberately not trusted.
 */
export function detectUploadFormat(fileName: string, bytes: Uint8Array): UploadFormat | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith(".pdf") && isPdf(bytes)) {
    return { extension: "pdf", mimeType: PDF_MIME };
  }
  if (lower.endsWith(".docx") && isZipContainer(bytes)) {
    return { extension: "docx", mimeType: DOCX_MIME };
  }
  return null;
}

export function uploadSizeError(byteSize: number): string | null {
  if (byteSize <= 0) return "The file is empty.";
  if (byteSize > MAX_UPLOAD_BYTES) return "The file is larger than 10 MB.";
  return null;
}
