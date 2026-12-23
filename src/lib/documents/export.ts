import { AlignmentType, Document as WordDocument, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import type { ResolvedClause, ResolvedDocument } from "./engine/schema";

function addClauseParagraphs(
  clauses: ResolvedClause[],
  depth: number,
  out: Paragraph[]
): void {
  for (const clause of clauses) {
    const left = depth * 360;
    const prefix = clause.number ? `${clause.number}. ` : "";
    if (clause.title) {
      out.push(
        new Paragraph({
          children: [
            new TextRun({ text: `${prefix}${clause.title}`, bold: true, size: 24, color: "0A1F44" }),
          ],
          indent: { left },
          spacing: { before: 180, after: 60 },
        })
      );
    }
    clause.paragraphs.forEach((paragraph, index) => {
      out.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `${index === 0 && !clause.title ? prefix : ""}${paragraph}`,
              size: 22,
              color: "0F1B33",
            }),
          ],
          indent: { left },
          spacing: { after: 100 },
        })
      );
    });
    addClauseParagraphs(clause.children, depth + 1, out);
  }
}

/** Builds an editable Word copy from the same resolved document shown in the preview. */
export async function buildDocumentDocx(document: ResolvedDocument): Promise<Buffer> {
  const children: Paragraph[] = [];
  for (const notice of [...new Set(document.notices)]) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: notice, italics: true, size: 18, color: "5B6B85" })],
        spacing: { after: 120 },
      })
    );
  }

  children.push(
    new Paragraph({
      children: [new TextRun({ text: document.title, bold: true, size: 32, color: "0A1F44" })],
      heading: HeadingLevel.TITLE,
      alignment: AlignmentType.CENTER,
      spacing: { before: 240, after: 240 },
    })
  );

  for (const section of document.sections) {
    if (section.heading) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: section.heading.toUpperCase(), bold: true, size: 20, color: "5B6B85" }),
          ],
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120 },
        })
      );
    }
    addClauseParagraphs(section.clauses, 0, children);
  }

  const file = new WordDocument({
    creator: "Astral Documents",
    title: document.title,
    sections: [{ children }],
  });
  return Packer.toBuffer(file);
}
