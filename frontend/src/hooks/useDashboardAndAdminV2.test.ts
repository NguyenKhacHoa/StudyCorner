import { describe, expect, it } from "vitest";
import {
  getSubjectHealthTone,
  hasScoreTrendData,
  UserAnalyticsOverviewSchema,
} from "@/hooks/useUserAnalyticsOverview";
import {
  AdminAnalyticsSchema,
  computeFreeTierUsagePercent,
  SystemCleanupReportSchema,
} from "@/types/admin.schema";

describe("User Analytics Overview — Streak, Score Trend & Subject Health", () => {
  it("parses overview payload and detects empty vs populated score trend", () => {
    const emptyOverview = UserAnalyticsOverviewSchema.parse({
      streak_days: 0,
      total_attempts: 0,
      avg_score: null,
      total_questions_answered: 0,
      due_flashcards_count: 0,
      bookmarked_count: 0,
      score_trend: [
        { date: "2026-12-25", label: "25/12", avg_score: null, attempts_count: 0 },
        { date: "2026-12-26", label: "26/12", avg_score: null, attempts_count: 0 },
      ],
      subject_breakdown: [],
    });

    expect(emptyOverview.streak_days).toBe(0);
    expect(hasScoreTrendData(emptyOverview.score_trend)).toBe(false);

    const activeOverview = UserAnalyticsOverviewSchema.parse({
      streak_days: 5,
      total_attempts: 4,
      avg_score: 78.5,
      total_questions_answered: 60,
      due_flashcards_count: 12,
      bookmarked_count: 7,
      score_trend: [
        { date: "2026-12-25", label: "25/12", avg_score: 72.0, attempts_count: 2 },
        { date: "2026-12-26", label: "26/12", avg_score: 85.0, attempts_count: 2 },
      ],
      subject_breakdown: [
        {
          subject: "SPQM",
          accuracy_percent: 52.0,
          attempts_count: 2,
          total_questions: 25,
          correct_count: 13,
        },
        {
          subject: "Giải tích",
          accuracy_percent: 88.0,
          attempts_count: 2,
          total_questions: 25,
          correct_count: 22,
        },
      ],
    });

    expect(activeOverview.streak_days).toBe(5);
    expect(hasScoreTrendData(activeOverview.score_trend)).toBe(true);
    expect(getSubjectHealthTone(52.0)).toBe("danger");
    expect(getSubjectHealthTone(72.0)).toBe("warning");
    expect(getSubjectHealthTone(88.0)).toBe("good");
  });
});

describe("Admin Analytics & System Cleanup Schemas", () => {
  it("validates AdminAnalytics and Free Tier usage percentage", () => {
    const parsed = AdminAnalyticsSchema.parse({
      active_users_7d: 14,
      ai_calls_today: 1200,
      ai_calls_7d: 3500,
      rate_limited_today: 2,
      rate_limited_7d: 5,
      free_tier_daily_limit: 1500,
      ai_calls_by_action: { extract_exam: 10, explain: 25 },
      ai_daily_trend: [
        { date: "2026-12-26", label: "26/12", total_calls: 1200, rate_limited: 2 },
      ],
      quizzes_by_visibility: { public: 5, unlisted: 3, private: 12 },
      top_ai_users_today: [
        {
          user_id: "u1",
          display_name: "Nguyễn Văn A",
          email: "a@example.com",
          calls_today: 40,
          total_tokens_today: 18500,
        },
      ],
    });

    expect(parsed.ai_calls_today).toBe(1200);
    expect(
      computeFreeTierUsagePercent(
        parsed.ai_calls_today,
        parsed.free_tier_daily_limit,
      ),
    ).toBe(80);
  });

  it("validates SystemCleanupReport for preview and run modes", () => {
    const preview = SystemCleanupReportSchema.parse({
      dry_run: true,
      attempts_older_than_days: 30,
      jobs_older_than_days: 14,
      stale_attempts_found: 4,
      stale_jobs_found: 2,
      storage_files_found: 2,
      deleted_attempts: 0,
      deleted_jobs: 0,
      deleted_storage_files: 0,
    });
    expect(preview.dry_run).toBe(true);
    expect(preview.stale_attempts_found).toBe(4);
  });
});
