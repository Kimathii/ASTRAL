import { describe, expect, it } from "vitest";
import { DOCX_MIME, MAX_UPLOAD_BYTES, PDF_MIME } from "../upload-config";
import {
  chooseDocumentTitle,
  cleanFileName,
  detectUploadFormat,
  uploadSizeError,
} from "./upload-validation";

describe("upload validation", () => {
  it("keeps only the final path component and removes control characters", () => {
    expect(cleanFileName("C:\\Users\\Ada\\Tenancy\u0000 Agreement.pdf")).toBe(
      "Tenancy Agreement.pdf"
    );
    expect(cleanFileName("../../")).toBe("document");
  });

  it("uses a supplied title or derives one from the file name", () => {
    expect(chooseDocumentTitle("  Jabi tenancy  ", "file.pdf")).toBe("Jabi tenancy");
    expect(chooseDocumentTitle("", "Commercial Lease.docx")).toBe("Commercial Lease");
    expect(chooseDocumentTitle("", ".pdf")).toBe("Uploaded document");
  });

  it("recognises PDFs by extension and file signature", () => {
    const pdf = new TextEncoder().encode("%PDF-1.7\n");
    expect(detectUploadFormat("agreement.pdf", pdf)).toEqual({
      extension: "pdf",
      mimeType: PDF_MIME,
    });
    expect(detectUploadFormat("agreement.docx", pdf)).toBeNull();
    expect(detectUploadFormat("agreement.pdf", new TextEncoder().encode("not a pdf"))).toBeNull();
  });

  it("recognises DOCX containers by extension and ZIP signature", () => {
    const docx = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
    expect(detectUploadFormat("agreement.docx", docx)).toEqual({
      extension: "docx",
      mimeType: DOCX_MIME,
    });
    expect(detectUploadFormat("agreement.pdf", docx)).toBeNull();
  });

  it("enforces a positive size up to and including 10 MB", () => {
    expect(uploadSizeError(0)).toBe("The file is empty.");
    expect(uploadSizeError(1)).toBeNull();
    expect(uploadSizeError(MAX_UPLOAD_BYTES)).toBeNull();
    expect(uploadSizeError(MAX_UPLOAD_BYTES + 1)).toBe("The file is larger than 10 MB.");
  });
});
