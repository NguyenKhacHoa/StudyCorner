-- ============================================================================
-- StudyCorner Migration 006: Scenario context_text, sub_questions & review_reason
-- ============================================================================

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS context_text text;

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS sub_questions jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS review_reason text;
