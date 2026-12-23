-- ============================================================================
-- StudyCorner — Initial Database Schema, RLS Policies & Private Storage Setup
-- Migration: 001_init_schema.sql
-- Source of Truth: docs/SCHEMA.md & docs/RULES.md
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- Helper Function: auto-update updated_at timestamp
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. TABLE: profiles (User metadata & daily extraction/page quota)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  avatar_url text,
  daily_extraction_limit integer NOT NULL DEFAULT 5 CHECK (daily_extraction_limit >= 0),
  daily_extractions_used integer NOT NULL DEFAULT 0 CHECK (daily_extractions_used >= 0),
  daily_pages_limit integer NOT NULL DEFAULT 100 CHECK (daily_pages_limit >= 0),
  daily_pages_used integer NOT NULL DEFAULT 0 CHECK (daily_pages_used >= 0),
  quota_reset_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Prevent authenticated users from self-modifying quota columns directly
CREATE OR REPLACE FUNCTION public.protect_profile_quota_columns()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.role() = 'authenticated' THEN
    IF NEW.daily_extraction_limit IS DISTINCT FROM OLD.daily_extraction_limit
       OR NEW.daily_extractions_used IS DISTINCT FROM OLD.daily_extractions_used
       OR NEW.daily_pages_limit IS DISTINCT FROM OLD.daily_pages_limit
       OR NEW.daily_pages_used IS DISTINCT FROM OLD.daily_pages_used
       OR NEW.quota_reset_date IS DISTINCT FROM OLD.quota_reset_date THEN
      RAISE EXCEPTION 'Cannot directly modify quota columns';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_protect_quota
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_quota_columns();

-- Auto-create profile row when a new auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'),
    NEW.raw_user_meta_data ->> 'avatar_url'
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 2. TABLE: quizzes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  subject_tag text,
  description text,
  default_time_limit integer CHECK (default_time_limit IS NULL OR default_time_limit > 0),
  mode_default text NOT NULL DEFAULT 'practice' CHECK (mode_default IN ('practice', 'exam')),
  is_public boolean NOT NULL DEFAULT false,
  share_code text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quizzes_owner_updated
  ON public.quizzes (owner_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_quizzes_subject_tag
  ON public.quizzes (subject_tag);

CREATE UNIQUE INDEX IF NOT EXISTS idx_quizzes_share_code_not_null
  ON public.quizzes (share_code)
  WHERE share_code IS NOT NULL;

CREATE TRIGGER trg_quizzes_updated_at
  BEFORE UPDATE ON public.quizzes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. TABLE: extraction_jobs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.extraction_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  quiz_id uuid REFERENCES public.quizzes(id) ON DELETE SET NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  source_file_type text NOT NULL CHECK (source_file_type IN ('pdf', 'docx', 'image')),
  mime_type text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  total_pages integer NOT NULL DEFAULT 1 CHECK (total_pages >= 1),
  processed_pages integer NOT NULL DEFAULT 0 CHECK (processed_pages >= 0),
  progress_percent integer NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  current_step text,
  prompt_tokens integer NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
  candidates_tokens integer NOT NULL DEFAULT 0 CHECK (candidates_tokens >= 0),
  total_tokens integer NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  model_used text,
  error_code text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_extraction_jobs_user_created
  ON public.extraction_jobs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_extraction_jobs_status
  ON public.extraction_jobs (status);

CREATE TRIGGER trg_extraction_jobs_updated_at
  BEFORE UPDATE ON public.extraction_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 4. TABLE: questions
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  order_index integer NOT NULL CHECK (order_index >= 1),
  question_type text NOT NULL CHECK (
    question_type IN ('single_choice', 'multiple_choice', 'true_false', 'short_answer')
  ),
  stem text NOT NULL CHECK (char_length(trim(stem)) > 0),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  explanation text,
  image_url text,
  source_page integer CHECK (source_page IS NULL OR source_page >= 1),
  confidence_level text NOT NULL DEFAULT 'high' CHECK (confidence_level IN ('high', 'medium', 'low')),
  needs_review boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_questions_quiz_order
  ON public.questions (quiz_id, order_index);

CREATE TRIGGER trg_questions_updated_at
  BEFORE UPDATE ON public.questions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 5. TABLE: attempts
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('practice', 'exam')),
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted')),
  time_limit_seconds integer CHECK (time_limit_seconds IS NULL OR time_limit_seconds > 0),
  total_questions integer NOT NULL DEFAULT 0 CHECK (total_questions >= 0),
  correct_count integer NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  score numeric(5, 2) CHECK (score IS NULL OR (score >= 0 AND score <= 100)),
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_attempts_user_started
  ON public.attempts (user_id, started_at DESC);

CREATE INDEX IF NOT EXISTS idx_attempts_quiz_user
  ON public.attempts (quiz_id, user_id);

-- ============================================================================
-- 6. TABLE: attempt_answers
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.attempt_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_correct boolean,
  answered_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_attempt_answers_attempt_question UNIQUE (attempt_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_attempt_answers_attempt
  ON public.attempt_answers (attempt_id);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) — ENABLED ON ALL TABLES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extraction_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempt_answers ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- RLS Policies: profiles
-- ----------------------------------------------------------------------------
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid());

CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- ----------------------------------------------------------------------------
-- RLS Policies: quizzes
-- ----------------------------------------------------------------------------
CREATE POLICY "quizzes_select_own_or_public"
  ON public.quizzes
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR is_public = true);

CREATE POLICY "quizzes_insert_own"
  ON public.quizzes
  FOR INSERT
  TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "quizzes_update_own"
  ON public.quizzes
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "quizzes_delete_own"
  ON public.quizzes
  FOR DELETE
  TO authenticated
  USING (owner_id = auth.uid());

-- ----------------------------------------------------------------------------
-- RLS Policies: extraction_jobs
-- ----------------------------------------------------------------------------
CREATE POLICY "extraction_jobs_select_own"
  ON public.extraction_jobs
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- Note: INSERT/UPDATE/DELETE on extraction_jobs are performed by Backend (service_role)
-- to enforce MIME validation, size/page checks, and daily quota accounting.

-- ----------------------------------------------------------------------------
-- RLS Policies: questions
-- Note: Only quiz owners may read questions directly via PostgREST/Supabase client.
-- Non-owners playing public quizzes MUST fetch questions via Backend API so
-- Exam Mode never leaks `correct_answers` or `explanation` before submission.
-- ----------------------------------------------------------------------------
CREATE POLICY "questions_select_owner_only"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = questions.quiz_id
        AND q.owner_id = auth.uid()
    )
  );

CREATE POLICY "questions_insert_owner_only"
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

CREATE POLICY "questions_update_owner_only"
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

CREATE POLICY "questions_delete_owner_only"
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

-- ----------------------------------------------------------------------------
-- RLS Policies: attempts
-- ----------------------------------------------------------------------------
CREATE POLICY "attempts_select_own"
  ON public.attempts
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "attempts_insert_own"
  ON public.attempts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = attempts.quiz_id
        AND (q.owner_id = auth.uid() OR q.is_public = true)
    )
  );

CREATE POLICY "attempts_update_own"
  ON public.attempts
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- RLS Policies: attempt_answers
-- ----------------------------------------------------------------------------
CREATE POLICY "attempt_answers_select_own"
  ON public.attempt_answers
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.attempts a
      WHERE a.id = attempt_answers.attempt_id
        AND a.user_id = auth.uid()
    )
  );

CREATE POLICY "attempt_answers_insert_own"
  ON public.attempt_answers
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.attempts a
      WHERE a.id = attempt_answers.attempt_id
        AND a.user_id = auth.uid()
        AND a.status = 'in_progress'
    )
  );

CREATE POLICY "attempt_answers_update_own"
  ON public.attempt_answers
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.attempts a
      WHERE a.id = attempt_answers.attempt_id
        AND a.user_id = auth.uid()
        AND a.status = 'in_progress'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.attempts a
      WHERE a.id = attempt_answers.attempt_id
        AND a.user_id = auth.uid()
        AND a.status = 'in_progress'
    )
  );

-- ============================================================================
-- PRIVATE STORAGE BUCKETS & OWNER-ONLY POLICIES
-- Path convention: {user_id}/...
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('study-documents', 'study-documents', false),
  ('question-images', 'question-images', false)
ON CONFLICT (id) DO UPDATE
SET public = false;

-- study-documents: owner-only SELECT, INSERT, UPDATE, DELETE
CREATE POLICY "study_documents_select_own"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "study_documents_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "study_documents_update_own"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "study_documents_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'study-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- question-images: owner-only SELECT, INSERT, UPDATE, DELETE
CREATE POLICY "question_images_select_own"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'question-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "question_images_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'question-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "question_images_update_own"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'question-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'question-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "question_images_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'question-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
