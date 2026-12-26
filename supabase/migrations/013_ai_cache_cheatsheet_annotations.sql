-- ============================================================================
-- StudyCorner Migration 013: AI Explanation Cache, Cheat Sheet & User Annotations
-- ============================================================================

-- 1. Cache Giải thích AI trên bảng questions
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS ai_explanation text NULL,
  ADD COLUMN IF NOT EXISTS ai_explanation_updated_at timestamptz NULL;

-- 2. Bảng tóm tắt ý chính (Cheat Sheet Markdown + KaTeX) trên bảng quizzes
ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS cheat_sheet_md text NULL;

-- 3. Ghi chú cá nhân & Đánh dấu câu tủ theo từng user & câu hỏi
CREATE TABLE IF NOT EXISTS public.user_question_annotations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  is_bookmarked boolean NOT NULL DEFAULT false,
  note text NULL CHECK (note IS NULL OR char_length(note) <= 2000),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_question_annotations UNIQUE (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_user_question_annotations_user_quiz
  ON public.user_question_annotations (user_id, quiz_id);

CREATE INDEX IF NOT EXISTS idx_user_question_annotations_bookmarks
  ON public.user_question_annotations (user_id, updated_at DESC)
  WHERE is_bookmarked = true;

DROP TRIGGER IF EXISTS trg_user_question_annotations_updated_at ON public.user_question_annotations;
CREATE TRIGGER trg_user_question_annotations_updated_at
  BEFORE UPDATE ON public.user_question_annotations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_question_annotations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.user_question_annotations FROM anon;
GRANT ALL ON TABLE public.user_question_annotations TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.user_question_annotations TO authenticated;

DROP POLICY IF EXISTS "user_question_annotations_select_own" ON public.user_question_annotations;
CREATE POLICY "user_question_annotations_select_own"
  ON public.user_question_annotations
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "user_question_annotations_insert_own" ON public.user_question_annotations;
CREATE POLICY "user_question_annotations_insert_own"
  ON public.user_question_annotations
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_question_annotations_update_own" ON public.user_question_annotations;
CREATE POLICY "user_question_annotations_update_own"
  ON public.user_question_annotations
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_question_annotations_delete_own" ON public.user_question_annotations;
CREATE POLICY "user_question_annotations_delete_own"
  ON public.user_question_annotations
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());
