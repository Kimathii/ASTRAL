import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";
import {
  MAX_EXTRACTED_CHARACTERS,
  MAX_PDF_PAGES,
  type SupportedDocumentMime,
} from "../upload-config";

export class DocumentExtractionError extends Error {
  constructor(
    message: string,
    readonly code: "invalid_file" | "too_many_pages" | "text_too_long" = "invalid_file"
  ) {
    super(message);
    this.name = "DocumentExtractionError";
  }
}

export interface ExtractedPage {
  /** One-based PDF page number. DOCX text is not paginated without a layout engine, so it is null. */
  pageNumber: number | null;
  text: string;
}

export interface ExtractedDocument {
  /** All pages joined for the deterministic checks and the generated-document helpers. */
  text: string;
  /** Page-aware text for locating evidence precisely. */
  pages: ExtractedPage[];
  pageCount: number | null;
}

/** Keep the extracted text predictable for checks without rewriting its meaning. */
export function normaliseExtractedText(value: string): string {
  return value
    .replace(/\u0000/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts plain text from the two formats accepted by the upload form. This
 * is a text-level review input, not a rendering or layout representation.
 */
export async function extractDocumentText(
  buffer: Buffer,
  mimeType: SupportedDocumentMime
): Promise<ExtractedDocument> {
  let pages: ExtractedPage[];
  let pageCount: number | null = null;

  if (mimeType === "application/pdf") {
    let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null;
    try {
      pdf = await getDocumentProxy(new Uint8Array(buffer), {
        maxImageSize: 16_777_216,
      });
      if (pdf.numPages > MAX_PDF_PAGES) {
        throw new DocumentExtractionError(
          `This PDF has ${pdf.numPages} pages. The basic review accepts up to ${MAX_PDF_PAGES} pages.`,
          "too_many_pages"
        );
      }
      pageCount = pdf.numPages;
      const extracted = await extractText(pdf, { mergePages: false });
      const pageTexts = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text)];
      pages = pageTexts.map((pageText, index) => ({
        pageNumber: index + 1,
        text: normaliseExtractedText(String(pageText)),
      }));
    } catch (error) {
      if (error instanceof DocumentExtractionError) throw error;
      throw new DocumentExtractionError("The PDF could not be read. It may be damaged or password-protected.");
    } finally {
      if (pdf) {
        try {
          await pdf.loadingTask.destroy();
        } catch {
          // Best-effort cleanup of PDF.js resources.
        }
      }
    }
  } else {
    try {
      const extracted = await mammoth.extractRawText({ buffer });
      pages = [{ pageNumber: null, text: normaliseExtractedText(extracted.value) }];
    } catch {
      throw new DocumentExtractionError("The Word document could not be read. It may be damaged.");
    }
  }

  const text = pages
    .map((page) => page.text)
    .filter((pageText) => pageText !== "")
    .join("\n\n");
  if (text.length > MAX_EXTRACTED_CHARACTERS) {
    throw new DocumentExtractionError(
      "This document contains too much text for the basic review. Try a shorter document.",
      "text_too_long"
    );
  }

  return { text, pages, pageCount };
}
