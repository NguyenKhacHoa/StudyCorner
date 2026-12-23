"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import {
  aggregateWeakQuestions,
  buildRetryWrongUrl,
  type WeakQuestionSummary,
  type WrongAnswerRecord,
} from "@/lib/quiz-player-utils";
import { createClient } from "@/lib/supabase/client";
import { QuestionTypeSchema, QuizModeSchema } from "@/types/quiz.schema";

export const STUDY_ANALYTICS_QUERY_KEY = ["studycorner", "study-analytics"] as const;

const AttemptHistoryRowSchema = z.object({
  id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  mode: QuizModeSchema,
  status: z.enum(["in_progress", "submitted"]),
  total_questions: z.number().int().min(0),
  correct_count: z.number().int().min(0),
  score: z.union([z.number(), z.string()]).nullable().transform((val) => {
    if (val === null || val === undefined) return null;
    const n = typeof val === "number" ? val : Number(val);
    return Number.isFinite(n) ? n : null;
  }),
  started_at: z.string().datetime({ offset: true }),
  submitted_at: z.string().datetime({ offset: true }).nullable(),
  attempt_answers: z
    .array(z.object({ id: z.string().uuid() }))
    .optional()
    .default([]),
  quizzes: z
    .object({
      title: z.string(),
      subject_tag: z.string().nullable().optional().default(null),
    })
    .nullable()
    .optional(),
});

export interface AttemptHistoryItem {
  id: string;
  quiz_id: string;
  quiz_title: string;
  subject_tag: string | null;
  mode: "practice" | "exam";
  status: "in_progress" | "submitted";
  total_questions: number;
  answered_count: number;
  correct_count: number;
  score: number | null;
  started_at: string;
  submitted_at: string | null;
}

export function filterValidHistoryAttempts(
  items: readonly AttemptHistoryItem[],
): AttemptHistoryItem[] {
  return items.filter(
    (item) =>
      item.status === "submitted" ||
      (item.status === "in_progress" && item.answered_count > 0),
  );
}

export interface WeakQuestionQuizGroup {
  quiz_id: string;
  quiz_title: string;
  items: WeakQuestionSummary[];
  questionIds: string[];
  totalWrongCount: number;
}

export type WeakWrongCountFilter = "all" | "2+" | "3+";

/**
 * Gom nhóm danh sách câu hay sai theo `quiz_id`, hỗ trợ lọc theo từ khóa và số lần sai tối thiểu.
 */
export function groupWeakQuestionsByQuiz(
  weakQuestions: readonly WeakQuestionSummary[],
  options?: {
    search?: string;
    minWrongFilter?: WeakWrongCountFilter;
  },
): WeakQuestionQuizGroup[] {
  const keyword = (options?.search ?? "").trim().toLowerCase();
  const minWrong =
    options?.minWrongFilter === "3+"
      ? 3
      : options?.minWrongFilter === "2+"
        ? 2
        : 1;

  const groupMap = new Map<string, WeakQuestionQuizGroup>();
  for (const item of weakQuestions) {
    if (item.wrong_count < minWrong) {
      continue;
    }
    if (keyword) {
      const hay = `${item.quiz_title} ${item.stem}`.toLowerCase();
      if (!hay.includes(keyword)) {
        continue;
      }
    }

    const existing = groupMap.get(item.quiz_id);
    if (!existing) {
      groupMap.set(item.quiz_id, {
        quiz_id: item.quiz_id,
        quiz_title: item.quiz_title,
        items: [item],
        questionIds: [item.question_id],
        totalWrongCount: item.wrong_count,
      });
    } else {
      existing.items.push(item);
      existing.questionIds.push(item.question_id);
      existing.totalWrongCount += item.wrong_count;
    }
  }

  return Array.from(groupMap.values()).sort(
    (a, b) =>
      b.totalWrongCount - a.totalWrongCount || b.items.length - a.items.length,
  );
}

export interface StudyHistoryStats {
  totalAttempts: number;
  submittedCount: number;
  averageScore: number | null;
  totalWeakQuestions: number;
  completionRate: number;
}

export function computeStudyHistoryStats(
  attempts: readonly AttemptHistoryItem[],
  weakQuestions: readonly WeakQuestionSummary[],
): StudyHistoryStats {
  const totalAttempts = attempts.length;
  const submitted = attempts.filter((a) => a.status === "submitted");
  const submittedCount = submitted.length;

  const scores = submitted
    .map((a) => a.score)
    .filter((s): s is number => typeof s === "number" && Number.isFinite(s));
  const averageScore =
    scores.length > 0
      ? Math.round((scores.reduce((acc, s) => acc + s, 0) / scores.length) * 10) /
        10
      : null;

  const completionRate =
    totalAttempts > 0 ? Math.round((submittedCount / totalAttempts) * 100) : 0;

  return {
    totalAttempts,
    submittedCount,
    averageScore,
    totalWeakQuestions: weakQuestions.length,
    completionRate,
  };
}

const RawWrongAnswerRowSchema = z.object({
  question_id: z.string().uuid(),
  answered_at: z.string().datetime({ offset: true }),
  questions: z
    .object({
      id: z.string().uuid(),
      quiz_id: z.string().uuid(),
      stem: z.string(),
      question_type: QuestionTypeSchema,
      quizzes: z
        .object({
          title: z.string(),
        })
        .nullable()
        .optional(),
    })
    .nullable()
    .optional(),
});

export interface StudyAnalyticsData {
  attempts: AttemptHistoryItem[];
  weakQuestions: WeakQuestionSummary[];
}

export function useStudyAnalytics() {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const analyticsQuery = useQuery<StudyAnalyticsData, Error>({
    queryKey: STUDY_ANALYTICS_QUERY_KEY,
    queryFn: async () => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw new Error(userError.message);
      }
      if (!user) {
        return { attempts: [], weakQuestions: [] };
      }

      const { data: attemptsData, error: attemptsErr } = await supabase
        .from("attempts")
        .select(
          "id, quiz_id, mode, status, total_questions, correct_count, score, started_at, submitted_at, attempt_answers(id), quizzes(title, subject_tag)",
        )
        .eq("user_id", user.id)
        .order("started_at", { ascending: false })
        .limit(50);

      if (attemptsErr) {
        throw new Error(attemptsErr.message);
      }

      const rawAttempts: AttemptHistoryItem[] = [];
      for (const raw of attemptsData ?? []) {
        const parsed = AttemptHistoryRowSchema.safeParse(raw);
        if (parsed.success) {
          rawAttempts.push({
            id: parsed.data.id,
            quiz_id: parsed.data.quiz_id,
            quiz_title: parsed.data.quizzes?.title ?? "Bộ đề không xác định",
            subject_tag: parsed.data.quizzes?.subject_tag ?? null,
            mode: parsed.data.mode,
            status: parsed.data.status,
            total_questions: parsed.data.total_questions,
            answered_count: parsed.data.attempt_answers.length,
            correct_count: parsed.data.correct_count,
            score: parsed.data.score,
            started_at: parsed.data.started_at,
            submitted_at: parsed.data.submitted_at,
          });
        }
      }
      const attempts = filterValidHistoryAttempts(rawAttempts);

      const { data: wrongData, error: wrongErr } = await supabase
        .from("attempt_answers")
        .select(
          "question_id, answered_at, questions(id, quiz_id, stem, question_type, quizzes(title))",
        )
        .eq("is_correct", false)
        .order("answered_at", { ascending: false })
        .limit(200);

      if (wrongErr) {
        throw new Error(wrongErr.message);
      }

      const wrongRecords: WrongAnswerRecord[] = [];
      for (const raw of wrongData ?? []) {
        const parsed = RawWrongAnswerRowSchema.safeParse(raw);
        if (parsed.success && parsed.data.questions) {
          wrongRecords.push({
            question_id: parsed.data.question_id,
            quiz_id: parsed.data.questions.quiz_id,
            quiz_title:
              parsed.data.questions.quizzes?.title ?? "Bộ đề không xác định",
            stem: parsed.data.questions.stem,
            question_type: parsed.data.questions.question_type,
            answered_at: parsed.data.answered_at,
          });
        }
      }

      return {
        attempts,
        weakQuestions: aggregateWeakQuestions(wrongRecords),
      };
    },
  });

  const weakQuestionsByQuiz = useMemo(() => {
    const map = new Map<string, { quiz_title: string; questionIds: string[] }>();
    for (const item of analyticsQuery.data?.weakQuestions ?? []) {
      const existing = map.get(item.quiz_id);
      if (!existing) {
        map.set(item.quiz_id, {
          quiz_title: item.quiz_title,
          questionIds: [item.question_id],
        });
      } else {
        existing.questionIds.push(item.question_id);
      }
    }
    return map;
  }, [analyticsQuery.data?.weakQuestions]);

  const deleteAttemptMutation = useMutation<void, Error, string>({
    mutationFn: async (attemptId: string) => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/attempts/${encodeURIComponent(attemptId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể xóa lượt làm bài này."),
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: STUDY_ANALYTICS_QUERY_KEY });
    },
  });

  return {
    attempts: analyticsQuery.data?.attempts ?? [],
    weakQuestions: analyticsQuery.data?.weakQuestions ?? [],
    weakQuestionsByQuiz,
    buildRetryWrongUrl,
    deleteAttempt: deleteAttemptMutation.mutateAsync,
    isDeletingAttempt: deleteAttemptMutation.isPending,
    deleteAttemptError: deleteAttemptMutation.error,
    isLoading: analyticsQuery.isLoading,
    isError: analyticsQuery.isError,
    error: analyticsQuery.error,
    refetch: analyticsQuery.refetch,
  };
}
