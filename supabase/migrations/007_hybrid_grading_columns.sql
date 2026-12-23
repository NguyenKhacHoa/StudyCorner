-- ============================================================================
-- StudyCorner Migration 007: Hybrid 2-Tier Grading columns on attempt_answers
-- ============================================================================

ALTER TABLE public.attempt_answers
  ADD COLUMN IF NOT EXISTS grading_status text
  CHECK (
    grading_status IS NULL
    OR grading_status IN ('exact_match', 'semantic_match', 'partial', 'incorrect')
  );

ALTER TABLE public.attempt_answers
  ADD COLUMN IF NOT EXISTS ai_feedback text;

ALTER TABLE public.attempt_answers
  ADD COLUMN IF NOT EXISTS sub_results jsonb;
