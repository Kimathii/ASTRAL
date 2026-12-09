import type { Json } from "../types";
import type { Answers } from "../engine/schema";

export interface AnswerRow {
  field_key: string;
  answer: Json;
}

/** Builds the engine's answers from document_answers rows. A group is stored as one row whose key is the group key. */
export function answersFromRows(rows: AnswerRow[]): Answers {
  const answers: Answers = {};
  for (const row of rows) answers[row.field_key] = row.answer;
  return answers;
}

/**
 * Splits parsed answers into rows to upsert and keys to delete. The answer
 * column cannot hold null, so a cleared field is deleted.
 */
export function splitForSave(answers: Answers): { upserts: AnswerRow[]; deletes: string[] } {
  const upserts: AnswerRow[] = [];
  const deletes: string[] = [];
  for (const [key, value] of Object.entries(answers)) {
    const empty =
      value === null ||
      (Array.isArray(value) && value.length === 0) ||
      (typeof value === "string" && value.trim() === "");
    if (empty) deletes.push(key);
    else upserts.push({ field_key: key, answer: value });
  }
  return { upserts, deletes };
}
