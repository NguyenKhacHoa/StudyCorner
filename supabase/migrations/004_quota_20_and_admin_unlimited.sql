-- ============================================================================
-- StudyCorner — Increase Default Daily File Quota to 20 (Admin Unlimited in BE)
-- Migration: 004_quota_20_and_admin_unlimited.sql
-- ============================================================================

-- 1. Update default daily_extraction_limit from 5 to 20 files/day (keep 100 pages/day)
ALTER TABLE public.profiles
  ALTER COLUMN daily_extraction_limit SET DEFAULT 20;

-- 2. Upgrade existing regular user accounts still on legacy default (< 20)
UPDATE public.profiles
SET daily_extraction_limit = 20
WHERE daily_extraction_limit < 20
  AND role = 'user';
