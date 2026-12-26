-- ============================================================================
-- StudyCorner Migration 012: Flashcard Spaced Repetition (SM-2)
-- Creates public.flashcard_reviews with strict per-user RLS and indexes.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.flashcard_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  ease_factor numeric(4, 2) NOT NULL DEFAULT 2.50 CHECK (ease_factor >= 1.30),
  interval_days integer NOT NULL DEFAULT 0 CHECK (interval_days >= 0),
  repetitions integer NOT NULL DEFAULT 0 CHECK (repetitions >= 0),
  next_review_at timestamptz NOT NULL DEFAULT now(),
  last_reviewed_at timestamptz NULL,
  CONSTRAINT uq_flashcard_reviews_user_question UNIQUE (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_user_next_review
  ON public.flashcard_reviews (user_id, next_review_at);

CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_user_quiz
  ON public.flashcard_reviews (user_id, quiz_id);

ALTER TABLE public.flashcard_reviews ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.flashcard_reviews FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.flashcard_reviews TO authenticated;

DROP POLICY IF EXISTS "flashcard_reviews_select_own" ON public.flashcard_reviews;
CREATE POLICY "flashcard_reviews_select_own"
  ON public.flashcard_reviews
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "flashcard_reviews_insert_own" ON public.flashcard_reviews;
CREATE POLICY "flashcard_reviews_insert_own"
  ON public.flashcard_reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "flashcard_reviews_update_own" ON public.flashcard_reviews;
CREATE POLICY "flashcard_reviews_update_own"
  ON public.flashcard_reviews
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "flashcard_reviews_delete_own" ON public.flashcard_reviews;
CREATE POLICY "flashcard_reviews_delete_own"
  ON public.flashcard_reviews
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());
