"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import { createClient } from "@/lib/supabase/client";

export const QuestionAnnotationSchema = z.object({
  question_id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  is_bookmarked: z.boolean().default(false),
  note: z.string().nullable().optional().default(null),
  updated_at: z.string().nullable().optional().default(null),
});
export type QuestionAnnotation = z.infer<typeof QuestionAnnotationSchema>;

export const QuizAnnotationsResponseSchema = z.object({
  quiz_id: z.string().uuid(),
  items: z.array(QuestionAnnotationSchema),
});

export function quizAnnotationsQueryKey(quizId: string) {
  return ["studycorner", "quiz-annotations", quizId] as const;
}

export function buildAnnotationsMap(
  items: readonly QuestionAnnotation[],
): Record<string, QuestionAnnotation> {
  const map: Record<string, QuestionAnnotation> = {};
  for (const item of items) {
    map[item.question_id] = item;
  }
  return map;
}

export function useAnnotations(quizId: string | null | undefined) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const annotationsQuery = useQuery<QuestionAnnotation[], Error>({
    queryKey: quizAnnotationsQueryKey(quizId ?? ""),
    enabled: Boolean(quizId),
    queryFn: async () => {
      if (!quizId) return [];
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/quizzes/${encodeURIComponent(quizId)}/annotations`,
      );
      if (!response.ok) {
        return [];
      }
      const parsed = QuizAnnotationsResponseSchema.safeParse(payload);
      return parsed.success ? parsed.data.items : [];
    },
  });

  const upsertMutation = useMutation<
    QuestionAnnotation,
    Error,
    { questionId: string; is_bookmarked?: boolean; note?: string | null }
  >({
    mutationFn: async ({ questionId, is_bookmarked, note }) => {
      const body: Record<string, unknown> = {};
      if (is_bookmarked !== undefined) body.is_bookmarked = is_bookmarked;
      if (note !== undefined) body.note = note;

      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/questions/${encodeURIComponent(questionId)}/annotation`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể lưu ghi chú hoặc câu tủ."),
        );
      }
      const parsed = QuestionAnnotationSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi annotation không khớp schema chuẩn.");
      }
      return parsed.data;
    },
    onSuccess: (updated) => {
      const key = quizAnnotationsQueryKey(updated.quiz_id);
      queryClient.setQueryData<QuestionAnnotation[]>(key, (prev = []) => {
        const idx = prev.findIndex((i) => i.question_id === updated.question_id);
        if (idx === -1) return [...prev, updated];
        const next = [...prev];
        next[idx] = updated;
        return next;
      });
    },
  });

  const annotationsMap = useMemo(
    () => buildAnnotationsMap(annotationsQuery.data ?? []),
    [annotationsQuery.data],
  );

  const bookmarkedIds = useMemo(
    () =>
      (annotationsQuery.data ?? [])
        .filter((item) => item.is_bookmarked)
        .map((item) => item.question_id),
    [annotationsQuery.data],
  );

  async function toggleBookmark(questionId: string) {
    const current = annotationsMap[questionId]?.is_bookmarked ?? false;
    return upsertMutation.mutateAsync({
      questionId,
      is_bookmarked: !current,
    });
  }

  async function saveNote(questionId: string, note: string) {
    return upsertMutation.mutateAsync({
      questionId,
      note: note.trim() ? note.trim() : null,
    });
  }

  return {
    annotationsMap,
    bookmarkedIds,
    bookmarkedCount: bookmarkedIds.length,
    toggleBookmark,
    saveNote,
    isSaving: upsertMutation.isPending,
    saveError: upsertMutation.error,
  };
}
