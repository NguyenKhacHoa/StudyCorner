import { z } from "zod";
import { UserRoleSchema } from "@/types/auth.schema";
import { ExtractionStatusSchema, SourceFileTypeSchema } from "@/types/quiz.schema";

export const AdminOverviewSchema = z
  .object({
    total_users: z.number().int().min(0),
    total_quizzes: z.number().int().min(0),
    total_attempts: z.number().int().min(0).default(0),
    total_jobs: z.number().int().min(0),
    jobs_completed: z.number().int().min(0),
    jobs_review_ready: z.number().int().min(0).default(0),
    jobs_failed: z.number().int().min(0),
    jobs_processing: z.number().int().min(0),
    total_pages_processed: z.number().int().min(0),
    total_tokens_used: z.number().int().min(0),
  })
  .strict();
export type AdminOverview = z.infer<typeof AdminOverviewSchema>;

export const AdminUserItemSchema = z
  .object({
    id: z.string().uuid(),
    email: z.string().nullable().optional().default(null),
    display_name: z.string().nullable().optional().default(null),
    avatar_url: z.string().nullable().optional().default(null),
    role: UserRoleSchema,
    daily_extraction_limit: z.number().int().min(0),
    daily_extractions_used: z.number().int().min(0),
    daily_pages_limit: z.number().int().min(0),
    daily_pages_used: z.number().int().min(0),
    quota_reset_date: z.string(),
    created_at: z.string(),
  })
  .strict();
export type AdminUserItem = z.infer<typeof AdminUserItemSchema>;

export const AdminUsersListSchema = z
  .object({
    items: z.array(AdminUserItemSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    page_size: z.number().int().min(1),
  })
  .strict();
export type AdminUsersList = z.infer<typeof AdminUsersListSchema>;

export const AdminUpdateUserInputSchema = z
  .object({
    daily_page_quota: z.number().int().min(0).max(10000).optional(),
    daily_extraction_limit: z.number().int().min(0).max(1000).optional(),
    role: UserRoleSchema.optional(),
    reset_daily_usage: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.daily_page_quota !== undefined ||
      data.daily_extraction_limit !== undefined ||
      data.role !== undefined ||
      data.reset_daily_usage === true,
    "Cần ít nhất một trường để cập nhật.",
  );
export type AdminUpdateUserInput = z.infer<typeof AdminUpdateUserInputSchema>;

export const AdminJobItemSchema = z
  .object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    file_name: z.string(),
    source_file_type: SourceFileTypeSchema,
    status: ExtractionStatusSchema,
    total_pages: z.number().int().min(1),
    processed_pages: z.number().int().min(0),
    progress_percent: z.number().int().min(0).max(100),
    current_step: z.string().nullable().optional().default(null),
    total_tokens: z.number().int().min(0).default(0),
    error_code: z.string().nullable().optional().default(null),
    error_message: z.string().nullable().optional().default(null),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .strict();
export type AdminJobItem = z.infer<typeof AdminJobItemSchema>;

export const AdminJobsListSchema = z
  .object({
    items: z.array(AdminJobItemSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    page_size: z.number().int().min(1),
  })
  .strict();
export type AdminJobsList = z.infer<typeof AdminJobsListSchema>;

export const AdminCleanupSummarySchema = z
  .object({
    scanned: z.number().int().min(0),
    cleaned: z.number().int().min(0),
    storage_deleted: z.number().int().min(0),
    failed_deletes: z.number().int().min(0),
    cleaned_job_ids: z.array(z.string()),
    dry_run: z.boolean(),
  })
  .strict();
export type AdminCleanupSummary = z.infer<typeof AdminCleanupSummarySchema>;

export const AdminQuizItemSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string(),
    subject_tag: z.string().nullable().optional().default(null),
    owner_id: z.string().uuid(),
    owner_name: z.string().nullable().optional().default(null),
    owner_email: z.string().nullable().optional().default(null),
    question_count: z.number().int().min(0).default(0),
    is_public: z.boolean().default(false),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .strict();
export type AdminQuizItem = z.infer<typeof AdminQuizItemSchema>;

export const AdminQuizzesListSchema = z
  .object({
    items: z.array(AdminQuizItemSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    page_size: z.number().int().min(1),
  })
  .strict();
export type AdminQuizzesList = z.infer<typeof AdminQuizzesListSchema>;

export const AdminDeleteQuizResponseSchema = z
  .object({
    deleted: z.boolean(),
    quiz_id: z.string().uuid(),
  })
  .strict();
export type AdminDeleteQuizResponse = z.infer<typeof AdminDeleteQuizResponseSchema>;

export const AdminUnpublishQuizResponseSchema = z
  .object({
    quiz_id: z.string().uuid(),
    is_public: z.boolean(),
  })
  .strict();
export type AdminUnpublishQuizResponse = z.infer<
  typeof AdminUnpublishQuizResponseSchema
>;

export function computeJobStatusPercentages(overview: AdminOverview): {
  completedPct: number;
  processingPct: number;
  failedPct: number;
} {
  if (overview.total_jobs <= 0) {
    return { completedPct: 0, processingPct: 0, failedPct: 0 };
  }
  const completedPct = Math.round(
    (overview.jobs_completed * 100) / overview.total_jobs,
  );
  const processingPct = Math.round(
    (overview.jobs_processing * 100) / overview.total_jobs,
  );
  const failedPct = Math.max(0, 100 - completedPct - processingPct);
  return { completedPct, processingPct, failedPct };
}

export const AdminAiDailyPointSchema = z
  .object({
    date: z.string(),
    label: z.string(),
    total_calls: z.number().int().min(0),
    rate_limited: z.number().int().min(0),
  })
  .strict();

export const AdminTopAiUserItemSchema = z
  .object({
    user_id: z.string(),
    display_name: z.string().nullable().optional().default(null),
    email: z.string().nullable().optional().default(null),
    calls_today: z.number().int().min(0),
    total_tokens_today: z.number().int().min(0),
  })
  .strict();

export const AdminQuizVisibilityCountsSchema = z
  .object({
    public: z.number().int().min(0),
    unlisted: z.number().int().min(0),
    private: z.number().int().min(0),
  })
  .strict();

export const AdminAnalyticsSchema = z
  .object({
    active_users_7d: z.number().int().min(0),
    ai_calls_today: z.number().int().min(0),
    ai_calls_7d: z.number().int().min(0),
    rate_limited_today: z.number().int().min(0),
    rate_limited_7d: z.number().int().min(0),
    free_tier_daily_limit: z.number().int().min(1),
    ai_calls_by_action: z.record(z.string(), z.number().int().min(0)),
    ai_daily_trend: z.array(AdminAiDailyPointSchema),
    quizzes_by_visibility: AdminQuizVisibilityCountsSchema,
    top_ai_users_today: z.array(AdminTopAiUserItemSchema),
  })
  .strict();
export type AdminAnalytics = z.infer<typeof AdminAnalyticsSchema>;

export const SystemCleanupReportSchema = z
  .object({
    dry_run: z.boolean(),
    attempts_older_than_days: z.number().int().min(1),
    jobs_older_than_days: z.number().int().min(1),
    stale_attempts_found: z.number().int().min(0),
    stale_jobs_found: z.number().int().min(0),
    storage_files_found: z.number().int().min(0),
    deleted_attempts: z.number().int().min(0),
    deleted_jobs: z.number().int().min(0),
    deleted_storage_files: z.number().int().min(0),
  })
  .strict();
export type SystemCleanupReport = z.infer<typeof SystemCleanupReportSchema>;

export function computeFreeTierUsagePercent(
  callsToday: number,
  dailyLimit: number,
): number {
  if (dailyLimit <= 0) return 0;
  return Math.min(100, Math.round((callsToday * 100) / dailyLimit));
}
