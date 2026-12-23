-- ============================================================================
-- StudyCorner — Admin Role, Non-Recursive RLS & Google OAuth Profile Trigger
-- Migration: 003_admin_role_and_oauth.sql
-- ============================================================================

-- 1. Add role column to public.profiles (idempotent)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_role_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check CHECK (role IN ('user', 'admin'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_role
  ON public.profiles (role);

-- 2. Helper function public.is_admin() with SECURITY DEFINER (avoids RLS recursion)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;

-- 3. Trigger protection: normal users CANNOT escalate role or modify quota columns
CREATE OR REPLACE FUNCTION public.protect_profile_quota_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'authenticated' AND NOT public.is_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Cannot directly modify role column';
    END IF;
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

-- 4. Update RLS policies for Admin access & strict non-escalation

-- profiles
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

DROP POLICY IF EXISTS "profiles_update_admin" ON public.profiles;
CREATE POLICY "profiles_update_admin"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- extraction_jobs
DROP POLICY IF EXISTS "extraction_jobs_select_own" ON public.extraction_jobs;
CREATE POLICY "extraction_jobs_select_own_or_admin"
  ON public.extraction_jobs
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- quizzes
DROP POLICY IF EXISTS "quizzes_select_own_or_public" ON public.quizzes;
CREATE POLICY "quizzes_select_own_public_or_admin"
  ON public.quizzes
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid() OR is_public = true OR public.is_admin());

-- questions
DROP POLICY IF EXISTS "questions_select_owner_only" ON public.questions;
CREATE POLICY "questions_select_owner_or_admin"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = questions.quiz_id
        AND q.owner_id = auth.uid()
    )
  );

-- attempts
DROP POLICY IF EXISTS "attempts_select_own" ON public.attempts;
CREATE POLICY "attempts_select_own_or_admin"
  ON public.attempts
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- 5. Update auto-create profile trigger for Google OAuth (full_name & avatar_url/picture)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    display_name,
    avatar_url,
    study_goal,
    role
  )
  VALUES (
    NEW.id,
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
      split_part(COALESCE(NEW.email, ''), '@', 1)
    ),
    COALESCE(
      NULLIF(trim(NEW.raw_user_meta_data ->> 'avatar_url'), ''),
      NULLIF(trim(NEW.raw_user_meta_data ->> 'picture'), '')
    ),
    NEW.raw_user_meta_data ->> 'study_goal',
    'user'
  )
  ON CONFLICT (id) DO UPDATE
  SET
    display_name = COALESCE(public.profiles.display_name, EXCLUDED.display_name),
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();
