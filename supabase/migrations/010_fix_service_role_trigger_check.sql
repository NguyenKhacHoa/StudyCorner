-- ============================================================================
-- StudyCorner — Fix service_role detection in security triggers
-- Migration: 010_fix_service_role_trigger_check.sql
-- PostgREST v12+ / Supabase secret keys set `auth.role()` / `current_setting('role', true)`
-- to 'service_role' while `request.jwt.claim.role` may be empty.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.protect_profile_quota_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  effective_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(auth.role(), ''),
    nullif(current_setting('role', true), '')
  );
BEGIN
  IF effective_role NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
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

CREATE OR REPLACE FUNCTION public.protect_attempt_grading_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  effective_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(auth.role(), ''),
    nullif(current_setting('role', true), '')
  );
BEGIN
  IF effective_role NOT IN ('service_role', 'postgres', 'supabase_admin') THEN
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
