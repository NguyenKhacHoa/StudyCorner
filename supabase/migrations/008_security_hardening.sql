-- ============================================================================
-- StudyCorner Migration 008: Security Hardening (RLS, Anti-Escalation, Anti-Tampering)
-- ============================================================================

-- 1. Revoke ALL anonymous (unauthenticated) access on private application tables
REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.quizzes FROM anon;
REVOKE ALL ON public.questions FROM anon;
REVOKE ALL ON public.extraction_jobs FROM anon;
REVOKE ALL ON public.attempts FROM anon;
REVOKE ALL ON public.attempt_answers FROM anon;

-- 2. Harden public.profiles trigger: ONLY service_role (FastAPI Admin) may alter
--    role or quota columns; normal authenticated users can only update display_name,
--    avatar_url, and study_goal.
CREATE OR REPLACE FUNCTION public.protect_profile_quota_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Forbidden: role column can only be modified by service_role';
    END IF;
    IF NEW.daily_extraction_limit IS DISTINCT FROM OLD.daily_extraction_limit
       OR NEW.daily_extractions_used IS DISTINCT FROM OLD.daily_extractions_used
       OR NEW.daily_pages_limit IS DISTINCT FROM OLD.daily_pages_limit
       OR NEW.daily_pages_used IS DISTINCT FROM OLD.daily_pages_used
       OR NEW.quota_reset_date IS DISTINCT FROM OLD.quota_reset_date THEN
      RAISE EXCEPTION 'Forbidden: quota columns can only be modified by service_role';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_protect_quota ON public.profiles;
CREATE TRIGGER trg_profiles_protect_quota
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_quota_columns();

-- 3. Prevent direct score/grading tampering on public.attempts & public.attempt_answers
--    All attempt creation, submission, and grading MUST go through FastAPI (service_role).
DROP POLICY IF EXISTS "attempts_insert_own" ON public.attempts;
DROP POLICY IF EXISTS "attempts_update_own" ON public.attempts;
DROP POLICY IF EXISTS "attempt_answers_insert_own" ON public.attempt_answers;
DROP POLICY IF EXISTS "attempt_answers_update_own" ON public.attempt_answers;

CREATE OR REPLACE FUNCTION public.protect_attempt_grading_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    IF TG_TABLE_NAME = 'attempts' THEN
      IF NEW.score IS DISTINCT FROM OLD.score
         OR NEW.correct_count IS DISTINCT FROM OLD.correct_count
         OR NEW.status IS DISTINCT FROM OLD.status
         OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
        RAISE EXCEPTION 'Forbidden: attempt grading fields can only be modified by service_role';
      END IF;
    ELSIF TG_TABLE_NAME = 'attempt_answers' THEN
      IF NEW.is_correct IS DISTINCT FROM OLD.is_correct
         OR NEW.grading_status IS DISTINCT FROM OLD.grading_status
         OR NEW.ai_feedback IS DISTINCT FROM OLD.ai_feedback
         OR NEW.sub_results IS DISTINCT FROM OLD.sub_results THEN
        RAISE EXCEPTION 'Forbidden: attempt_answers grading fields can only be modified by service_role';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_attempts_protect_grading ON public.attempts;
CREATE TRIGGER trg_attempts_protect_grading
  BEFORE UPDATE ON public.attempts
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_attempt_grading_columns();

DROP TRIGGER IF EXISTS trg_attempt_answers_protect_grading ON public.attempt_answers;
CREATE TRIGGER trg_attempt_answers_protect_grading
  BEFORE UPDATE ON public.attempt_answers
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_attempt_grading_columns();

-- 4. Ensure RLS remains strictly enabled on all 6 core tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.extraction_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attempt_answers ENABLE ROW LEVEL SECURITY;
