"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import { createClient } from "@/lib/supabase/client";

export const DailyScorePointSchema = z.object({
  date: z.string(),
  label: z.string(),
  avg_score: z.number().nullable(),
  attempts_count: z.number().int().min(0),
});

export const SubjectBreakdownItemSchema = z.object({
  subject: z.string(),
  accuracy_percent: z.number().min(0).max(100),
  attempts_count: z.number().int().min(0),
  total_questions: z.number().int().min(0),
  correct_count: z.number().int().min(0),
});

export const UserAnalyticsOverviewSchema = z.object({
  streak_days: z.number().int().min(0),
  total_attempts: z.number().int().min(0),
  avg_score: z.number().nullable(),
  total_questions_answered: z.number().int().min(0),
  due_flashcards_count: z.number().int().min(0),
  bookmarked_count: z.number().int().min(0),
  focus_minutes_today: z.number().int().min(0).optional().default(0),
  focus_minutes_7d: z.number().int().min(0).optional().default(0),
  focus_minutes_total: z.number().int().min(0).optional().default(0),
  score_trend: z.array(DailyScorePointSchema),
  subject_breakdown: z.array(SubjectBreakdownItemSchema),
});

export type DailyScorePoint = z.infer<typeof DailyScorePointSchema>;
export type SubjectBreakdownItem = z.infer<typeof SubjectBreakdownItemSchema>;
export type UserAnalyticsOverview = z.infer<typeof UserAnalyticsOverviewSchema>;

export function hasScoreTrendData(points: readonly DailyScorePoint[]): boolean {
  return points.some((p) => p.avg_score !== null && p.attempts_count > 0);
}

export function getSubjectHealthTone(
  accuracyPercent: number,
): "danger" | "warning" | "good" {
  if (accuracyPercent < 60) return "danger";
  if (accuracyPercent < 80) return "warning";
  return "good";
}

export function useUserAnalyticsOverview() {
  const supabase = useMemo(() => createClient(), []);

  return useQuery<UserAnalyticsOverview, Error>({
    queryKey: ["studycorner", "user-analytics-overview"],
    queryFn: async () => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/analytics/overview",
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tải thống kê tiến độ học tập."),
        );
      }
      const parsed = UserAnalyticsOverviewSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu thống kê tiến độ không khớp schema chuẩn.");
      }
      return parsed.data;
    },
  });
}
