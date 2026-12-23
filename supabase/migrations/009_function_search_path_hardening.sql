-- ============================================================================
-- StudyCorner — PostgreSQL Function search_path Hardening
-- Migration: 009_function_search_path_hardening.sql
-- Ensures all trigger/helper functions explicitly pin `SET search_path = public`
-- to prevent search_path hijacking attacks.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;
