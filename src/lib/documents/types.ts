// Types for the Documents module. These match the applied migration
// 20261113120000_documents_foundation.sql exactly.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json }
  | Json[];

export type ProfileRole = "manager" | "agent" | "admin" | "client";
export type TemplateReviewStatus = "draft" | "pending_lawyer_review" | "approved";
export type DocumentStatus = "draft" | "submitted" | "finalized";
export type DocumentSource = "generated" | "uploaded";
export type PartyType = "landlord" | "tenant" | "guarantor" | "client";
export type FindingCategory =
  | "completeness"
  | "consistency"
  | "formatting"
  | "dates"
  | "signatures"
  | "risk"
  | "clarity";
export type FindingSeverity = "high" | "medium" | "low" | "info";
export type FindingDisposition = "open" | "confirmed" | "dismissed";

export interface Profile {
  id: string;
  role: ProfileRole;
  created_at: string;
}

export interface DocumentTemplate {
  id: string;
  name: string;
  description: string | null;
  created_by: string;
  created_at: string;
}

export interface TemplateVersion {
  id: string;
  template_id: string;
  version: number;
  schema: Json;
  published: boolean;
  review_status: TemplateReviewStatus;
  retired_at: string | null;
  created_at: string;
}

export type QuestionFieldType =
  | "text"
  | "textarea"
  | "number"
  | "money"
  | "date"
  | "select"
  | "yesno"
  | "email"
  | "phone";

export interface TemplateQuestion {
  id: string;
  version_id: string;
  /** Stable key answers are stored against. Group fields are "group.field", for example "tenants.name". */
  field_key: string;
  question_text: string;
  field_type: QuestionFieldType;
  /** Rules such as min, max, minLength, maxLength. Money limits are in kobo. */
  validation: Json | null;
  sort_order: number;
  required: boolean;
  /** Title of the questionnaire step this question appears on. */
  step: string;
  /** Set for fields of a repeating group, for example "tenants". */
  group_key: string | null;
  /** For select questions: an array of { value, label }. */
  options: Json | null;
  help_text: string | null;
  /** Optional expression. The question is shown only when it is true. */
  show_when: Json | null;
  created_at: string;
}

// Named DocumentRecord to avoid colliding with the browser's global Document type.
export interface DocumentRecord {
  id: string;
  template_version_id: string | null;
  owner_id: string;
  title: string;
  status: DocumentStatus;
  source: DocumentSource;
  created_at: string;
  updated_at: string;
}

export interface DocumentAnswer {
  id: string;
  document_id: string;
  field_key: string;
  answer: Json;
  created_at: string;
}

export interface PartyDetail {
  id: string;
  owner_id: string;
  type: PartyType;
  data: Json;
  created_at: string;
  updated_at: string;
}

export interface DocumentFile {
  id: string;
  document_id: string;
  file_name: string;
  mime_type: string;
  byte_size: number;
  sha256: string;
  storage_path: string;
  page_count: number | null;
  created_at: string;
}

export interface DocumentReview {
  id: string;
  document_id: string;
  engine_version: string;
  summary: string;
  finding_count: number;
  created_at: string;
}

export interface DocumentFinding {
  id: string;
  review_id: string;
  rule_code: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  explanation: string;
  evidence: string | null;
  evidence_location: string | null;
  suggestion: string;
  disposition: FindingDisposition;
  resolved_at: string | null;
  resolved_by: string | null;
  created_at: string;
}
