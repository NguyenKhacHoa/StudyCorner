-- ============================================================================
-- StudyCorner Migration 011: Public Quizzes & Community Library
-- Adds published_at and author_name to public.quizzes (never exposing profiles/email)
-- and ensures authenticated users can SELECT public quizzes & their questions
-- while keeping INSERT/UPDATE/DELETE strictly owner-only.
-- ============================================================================

ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS published_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS author_name text NULL;

CREATE INDEX IF NOT EXISTS idx_quizzes_public_published
  ON public.quizzes (is_public, published_at DESC)
  WHERE is_public = true;

-- Refresh SELECT RLS on public.quizzes for authenticated users:
-- Owner OR public quiz OR admin
DROP POLICY IF EXISTS "quizzes_select_own_or_public" ON public.quizzes;
CREATE POLICY "quizzes_select_own_or_public"
  ON public.quizzes
  FOR SELECT
  TO authenticated
  USING (
    owner_id = auth.uid()
    OR is_public = true
    OR public.is_admin()
  );

-- Keep INSERT / UPDATE / DELETE strictly owner-only
DROP POLICY IF EXISTS "quizzes_insert_own" ON public.quizzes;
CREATE POLICY "quizzes_insert_own"
  ON public.quizzes
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "quizzes_update_own" ON public.quizzes;
CREATE POLICY "quizzes_update_own"
  ON public.quizzes
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS "quizzes_delete_own" ON public.quizzes;
CREATE POLICY "quizzes_delete_own"
  ON public.quizzes
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- Refresh SELECT RLS on public.questions for authenticated users:
-- Readable if parent quiz belongs to user OR is_public = true OR admin
DROP POLICY IF EXISTS "questions_select_own_or_public" ON public.questions;
CREATE POLICY "questions_select_own_or_public"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = questions.quiz_id
        AND (q.owner_id = auth.uid() OR q.is_public = true OR public.is_admin())
    )
  );

-- Keep INSERT / UPDATE / DELETE on public.questions strictly owner-only
DROP POLICY IF EXISTS "questions_insert_own" ON public.questions;
CREATE POLICY "questions_insert_own"
  ON public.questions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = questions.quiz_id
        AND q.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "questions_update_own" ON public.questions;
CREATE POLICY "questions_update_own"
  ON public.questions
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = questions.quiz_id
        AND q.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = questions.quiz_id
        AND q.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "questions_delete_own" ON public.questions;
CREATE POLICY "questions_delete_own"
  ON public.questions
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = questions.quiz_id
        AND q.owner_id = auth.uid()
    )
  );
