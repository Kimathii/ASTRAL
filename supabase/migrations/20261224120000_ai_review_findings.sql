-- =============================================================================
-- Astral Documents: AI-assisted review finding categories
--
-- The AI review pass reports potential risk and clarity issues in addition to
-- the categories used by the deterministic checks. AI findings use the same
-- findings table and human disposition workflow as every other finding.
-- =============================================================================

alter table public.document_findings
  drop constraint if exists document_findings_category_check;

alter table public.document_findings
  add constraint document_findings_category_check
  check (category in (
    'completeness',
    'consistency',
    'formatting',
    'dates',
    'signatures',
    'risk',
    'clarity'
  ));
