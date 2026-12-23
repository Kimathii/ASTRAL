import "server-only";

import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { parseTemplateSchema } from "./engine/parse";
import type { Answers, TemplateSchema } from "./engine/schema";
import { answersFromRows, type AnswerRow } from "./questionnaire/answers";
import { supabaseServer } from "./supabase/server";
import { pickLatestOpenVersion, type VersionSummary } from "./templates";
import type { DocumentRecord, TemplateQuestion, TemplateReviewStatus } from "./types";

// Every read here uses the session client, so row level security decides what
// comes back. Nothing in this file uses the admin client.

export type DbClient = Awaited<ReturnType<typeof supabaseServer>>;

export interface Session {
  supabase: DbClient;
  user: User;
}

/** Verifies the user on the server. The proxy only does an optimistic check. */
export async function requireSession(): Promise<Session> {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/documents/signin");
  return { supabase, user };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export interface DocumentDetail extends DocumentRecord {
  version: number;
  review_status: TemplateReviewStatus;
  template_name: string;
}

type One<T> = T | T[] | null;

interface DocumentRow {
  id: string;
  template_version_id: string;
  owner_id: string;
  title: string;
  status: DocumentRecord["status"];
  created_at: string;
  updated_at: string;
  template_versions: One<{
    version: number;
    review_status: TemplateReviewStatus;
    document_templates: One<{ name: string }>;
  }>;
}

const DOCUMENT_SELECT =
  "id, template_version_id, owner_id, title, status, created_at, updated_at, template_versions(version, review_status, document_templates(name))";

function first<T>(value: One<T> | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function toDetail(row: DocumentRow): DocumentDetail {
  const version = first(row.template_versions);
  const template = version ? first(version.document_templates) : null;
  return {
    id: row.id,
    template_version_id: row.template_version_id,
    owner_id: row.owner_id,
    title: row.title,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    version: version?.version ?? 0,
    review_status: version?.review_status ?? "draft",
    template_name: template?.name ?? "Template",
  };
}

export async function listDocuments(db: DbClient): Promise<DocumentDetail[]> {
  const { data, error } = await db
    .from("documents")
    .select(DOCUMENT_SELECT)
    .order("updated_at", { ascending: false });
  if (error) throw new Error("Could not load your documents.");
  return ((data ?? []) as DocumentRow[]).map(toDetail);
}

export async function getDocument(db: DbClient, id: string): Promise<DocumentDetail | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db.from("documents").select(DOCUMENT_SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load the document.");
  return data ? toDetail(data as DocumentRow) : null;
}

export async function getQuestions(db: DbClient, versionId: string): Promise<TemplateQuestion[]> {
  const { data, error } = await db
    .from("template_questions")
    .select("*")
    .eq("version_id", versionId)
    .order("sort_order", { ascending: true });
  if (error) throw new Error("Could not load the questions.");
  return (data ?? []) as TemplateQuestion[];
}

export async function getAnswers(db: DbClient, documentId: string): Promise<Answers> {
  const { data, error } = await db
    .from("document_answers")
    .select("field_key, answer")
    .eq("document_id", documentId);
  if (error) throw new Error("Could not load your answers.");
  return answersFromRows((data ?? []) as AnswerRow[]);
}

/** The template content for a version, or null when what is stored is not a usable template. */
export async function getTemplateSchema(db: DbClient, versionId: string): Promise<TemplateSchema | null> {
  const { data, error } = await db
    .from("template_versions")
    .select("schema")
    .eq("id", versionId)
    .maybeSingle();
  if (error) throw new Error("Could not load the template.");
  return data ? parseTemplateSchema(data.schema) : null;
}

export interface OpenTemplate {
  id: string;
  name: string;
  description: string | null;
  version: number;
  review_status: TemplateReviewStatus;
}

interface TemplateRow {
  id: string;
  name: string;
  description: string | null;
  template_versions: Array<VersionSummary & { review_status: TemplateReviewStatus }> | null;
}

/** Templates that have a published, unretired version to start a document from. */
export async function listOpenTemplates(db: DbClient): Promise<OpenTemplate[]> {
  const { data, error } = await db
    .from("document_templates")
    .select("id, name, description, template_versions(id, version, published, retired_at, review_status)")
    .order("name", { ascending: true });
  if (error) throw new Error("Could not load the templates.");

  const open: OpenTemplate[] = [];
  for (const row of (data ?? []) as TemplateRow[]) {
    const version = pickLatestOpenVersion(row.template_versions ?? []);
    if (version) {
      open.push({
        id: row.id,
        name: row.name,
        description: row.description,
        version: version.version,
        review_status: version.review_status,
      });
    }
  }
  return open;
}
