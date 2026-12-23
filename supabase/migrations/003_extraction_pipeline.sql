-- ============================================================================
-- StudyCorner — Extraction Pipeline Enhancements (Slice 2)
-- Migration: 003_extraction_pipeline.sql
-- Source of Truth: docs/SCHEMA.md (Changelog 2026-12-22)
-- ============================================================================

-- 1. Add raw_extracted_json column to store merged ExtractionResultSchema before quiz publish
ALTER TABLE public.extraction_jobs
  ADD COLUMN IF NOT EXISTS raw_extracted_json jsonb;

-- 2. Expand extraction_jobs.status constraint to include 'pending' and 'review_ready'
DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT con.conname
  INTO constraint_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'extraction_jobs'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) LIKE '%status%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.extraction_jobs DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE public.extraction_jobs
  ALTER COLUMN status SET DEFAULT 'pending';

ALTER TABLE public.extraction_jobs
  ADD CONSTRAINT extraction_jobs_status_check
  CHECK (status IN ('pending', 'queued', 'processing', 'review_ready', 'completed', 'failed'));

-- 3. Allow authenticated owners to INSERT their own pending jobs and DELETE their own upload history
DROP POLICY IF EXISTS "extraction_jobs_insert_own" ON public.extraction_jobs;
CREATE POLICY "extraction_jobs_insert_own"
  ON public.extraction_jobs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status IN ('pending', 'queued')
  );

DROP POLICY IF EXISTS "extraction_jobs_delete_own" ON public.extraction_jobs;
CREATE POLICY "extraction_jobs_delete_own"
  ON public.extraction_jobs
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());
