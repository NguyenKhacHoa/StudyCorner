-- ============================================================================
-- StudyCorner Migration 005: Add 'long_answer' to questions.question_type
-- ============================================================================

DO $$
DECLARE
  constraint_name text;
BEGIN
  FOR constraint_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'questions'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%question_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS %I', constraint_name);
  END LOOP;
END $$;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_question_type_check
  CHECK (
    question_type IN (
      'single_choice',
      'multiple_choice',
      'true_false',
      'short_answer',
      'long_answer'
    )
  );
