-- ============================================================================
-- StudyCorner Migration 014: Share Groups (visibility + share_code + grants),
-- Exam Mixer & Export Support
-- ============================================================================

-- 1. 3-level visibility & unique share_code on public.quizzes
ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'private'
    CHECK (visibility IN ('private', 'unlisted', 'public')),
  ADD COLUMN IF NOT EXISTS share_code varchar(12) UNIQUE NULL;

-- Sync legacy is_public = true rows to visibility = 'public'
UPDATE public.quizzes
SET visibility = 'public'
WHERE is_public = true AND visibility = 'private';

CREATE UNIQUE INDEX IF NOT EXISTS idx_quizzes_share_code_unique
  ON public.quizzes (share_code)
  WHERE share_code IS NOT NULL;

-- 2. Access grants table for users joining unlisted quizzes via share_code
CREATE TABLE IF NOT EXISTS public.quiz_access_grants (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, quiz_id)
);

CREATE INDEX IF NOT EXISTS idx_quiz_access_grants_user
  ON public.quiz_access_grants (user_id, granted_at DESC);

ALTER TABLE public.quiz_access_grants ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.quiz_access_grants FROM anon;
GRANT ALL ON TABLE public.quiz_access_grants TO service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.quiz_access_grants TO authenticated;

DROP POLICY IF EXISTS "quiz_access_grants_select_own" ON public.quiz_access_grants;
CREATE POLICY "quiz_access_grants_select_own"
  ON public.quiz_access_grants
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "quiz_access_grants_insert_own" ON public.quiz_access_grants;
CREATE POLICY "quiz_access_grants_insert_own"
  ON public.quiz_access_grants
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "quiz_access_grants_delete_own" ON public.quiz_access_grants;
CREATE POLICY "quiz_access_grants_delete_own"
  ON public.quiz_access_grants
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- 3. Update SELECT RLS on public.quizzes & public.questions to include quiz_access_grants
DROP POLICY IF EXISTS "quizzes_select_own_or_public" ON public.quizzes;
CREATE POLICY "quizzes_select_own_or_public"
  ON public.quizzes
  FOR SELECT
  TO authenticated
  USING (
    owner_id = auth.uid()
    OR is_public = true
    OR visibility = 'public'
    OR public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.quiz_access_grants g
      WHERE g.quiz_id = quizzes.id
        AND g.user_id = auth.uid()
    )
  );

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
        AND (
          q.owner_id = auth.uid()
          OR q.is_public = true
          OR q.visibility = 'public'
          OR public.is_admin()
          OR EXISTS (
            SELECT 1
            FROM public.quiz_access_grants g
            WHERE g.quiz_id = q.id
              AND g.user_id = auth.uid()
          )
        )
    )
  );
