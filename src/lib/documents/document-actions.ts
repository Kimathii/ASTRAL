"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAnswers, getDocument, getQuestions, getTemplateSchema, isUuid, requireSession } from "./data";
import { resolveDocument } from "./engine";
import { splitForSave } from "./questionnaire/answers";
import { canFinalize } from "./questionnaire/review";
import { parseStepInput } from "./questionnaire/input";
import type { FieldErrors } from "./questionnaire/model";
import { buildSteps } from "./questionnaire/steps";
import { validateAnswers } from "./questionnaire/validate";
import { pickLatestOpenVersion } from "./templates";

// Every action verifies the user itself and uses the session client, so row
// level security applies to everything written here.

export type CreateState = { error?: string } | null;
export type FinalizeState = { error?: string } | null;
export type StepState = { errors?: FieldErrors; message?: string; saved?: boolean } | null;

function formDataToValues(formData: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") values[key] = value;
  }
  return values;
}

export async function createDocumentAction(
  _previous: CreateState,
  formData: FormData
): Promise<CreateState> {
  const templateId = formData.get("template_id");
  const rawTitle = formData.get("title");
  if (typeof templateId !== "string" || !isUuid(templateId)) {
    return { error: "Choose a template." };
  }
  const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
  if (title === "" || title.length > 200) {
    return { error: "Enter a title of up to 200 characters." };
  }

  const { supabase, user } = await requireSession();

  const { data: versions, error: versionError } = await supabase
    .from("template_versions")
    .select("id, version, published, retired_at")
    .eq("template_id", templateId);
  if (versionError) return { error: "Could not load the template. Please try again." };

  const version = pickLatestOpenVersion(versions ?? []);
  if (!version) return { error: "That template is not available." };

  const { data: created, error } = await supabase
    .from("documents")
    .insert({ template_version_id: version.id, owner_id: user.id, title })
    .select("id")
    .single();
  if (error || !created) return { error: "Could not create the document. Please try again." };

  redirect(`/documents/${created.id}`);
}

/**
 * Saves one step of the questionnaire. Bind the document id and step number
 * before passing it to useActionState. Required fields are checked later, on
 * review, so a draft can be saved half finished. Values that cannot be read
 * (a bad date, an amount that is not a number) are reported here and nothing is saved.
 */
export async function saveStepAction(
  documentId: string,
  stepNumber: number,
  _previous: StepState,
  formData: FormData
): Promise<StepState> {
  const { supabase } = await requireSession();

  const document = await getDocument(supabase, documentId);
  if (!document) return { message: "This document no longer exists." };
  if (document.status !== "draft") {
    return { message: "This document is finalized and can no longer be edited." };
  }
  const versionId = document.template_version_id;
  if (!versionId) return { message: "This document has no template to edit." };

  const steps = buildSteps(await getQuestions(supabase, versionId));
  const step = steps[stepNumber - 1];
  if (!step) return { message: "That step does not exist." };

  const { answers, errors } = parseStepInput(step, formDataToValues(formData));
  if (Object.keys(errors).length > 0) return { errors };

  const { upserts, deletes } = splitForSave(answers);

  if (upserts.length > 0) {
    const { error } = await supabase.from("document_answers").upsert(
      upserts.map((row) => ({
        document_id: documentId,
        field_key: row.field_key,
        answer: row.answer,
      })),
      { onConflict: "document_id,field_key" }
    );
    if (error) return { message: "Could not save your answers. Please try again." };
  }

  if (deletes.length > 0) {
    const { error } = await supabase
      .from("document_answers")
      .delete()
      .eq("document_id", documentId)
      .in("field_key", deletes);
    if (error) return { message: "Could not save your answers. Please try again." };
  }

  // Touch the document so the list shows it as recently updated.
  await supabase.from("documents").update({ title: document.title }).eq("id", documentId);

  revalidatePath(`/documents/${documentId}`);

  const intent = formData.get("intent");
  if (intent === "next") {
    redirect(
      stepNumber < steps.length
        ? `/documents/${documentId}/step/${stepNumber + 1}`
        : `/documents/${documentId}`
    );
  }
  if (intent === "back") {
    redirect(
      stepNumber > 1 ? `/documents/${documentId}/step/${stepNumber - 1}` : `/documents/${documentId}`
    );
  }
  return { saved: true };
}

/** Deletes a draft. Bind the document id before using it as a form action. */
export async function deleteDocumentAction(documentId: string): Promise<void> {
  if (!isUuid(documentId)) return;
  const { supabase } = await requireSession();
  await supabase.from("documents").delete().eq("id", documentId).eq("status", "draft");
  revalidatePath("/documents");
  redirect("/documents");
}

/**
 * Locks a document. It re-checks everything on the server, so a stale page or
 * a hand-made request cannot finalize an incomplete document. Bind the document
 * id before using it with useActionState. Once finalized, the database refuses
 * any change to the answers or any move back to draft.
 */
export async function finalizeDocumentAction(documentId: string): Promise<FinalizeState> {
  const { supabase } = await requireSession();

  const document = await getDocument(supabase, documentId);
  if (!document) return { error: "This document no longer exists." };
  if (document.status !== "draft") return { error: "This document is already finalized." };
  const versionId = document.template_version_id;
  if (!versionId) return { error: "This document has no template to finalize." };

  const [questions, answers, schema] = await Promise.all([
    getQuestions(supabase, versionId),
    getAnswers(supabase, documentId),
    getTemplateSchema(supabase, versionId),
  ]);
  if (!schema) return { error: "This template cannot be shown, so the document cannot be finalized." };

  const errors = validateAnswers(buildSteps(questions), answers);
  const resolved = resolveDocument(schema, answers, {
    reviewStatus: document.review_status ?? "draft",
  });
  if (!canFinalize(errors, resolved.issues)) {
    return { error: "Some answers are missing or invalid. Fix them before finalizing." };
  }

  const { data, error } = await supabase
    .from("documents")
    .update({ status: "finalized" })
    .eq("id", documentId)
    .eq("status", "draft")
    .select("id");
  if (error || !data || data.length === 0) {
    return { error: "Could not finalize the document. Please try again." };
  }

  revalidatePath(`/documents/${documentId}`);
  redirect(`/documents/${documentId}/review`);
}
