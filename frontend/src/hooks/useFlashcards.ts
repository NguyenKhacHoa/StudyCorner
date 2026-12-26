"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import {
  DueFlashcardsResponseSchema,
  FlashcardReviewResponseSchema,
  advanceFlashcardQueue,
  type DueFlashcardsResponse,
  type FlashcardItem,
  type FlashcardRating,
  type FlashcardReviewResponse,
} from "@/lib/flashcard-utils";
import {
  enqueueSyncEvent,
  generateClientEventId,
  getQuizBundle,
} from "@/lib/offlineDb";
import { createClient } from "@/lib/supabase/client";
import { QuestionTypeSchema } from "@/types/quiz.schema";

export const DUE_FLASHCARDS_COUNT_KEY = [
  "studycorner",
  "flashcards",
  "due-count",
] as const;

export function useDueFlashcardCount() {
  const supabase = useMemo(() => createClient(), []);

  const query = useQuery<number, Error>({
    queryKey: DUE_FLASHCARDS_COUNT_KEY,
    queryFn: async () => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/flashcards/due?limit=1",
      );
      if (!response.ok) {
        return 0;
      }
      const parsed = DueFlashcardsResponseSchema.safeParse(payload);
      return parsed.success ? parsed.data.total_due : 0;
    },
    staleTime: 30_000,
  });

  return {
    dueCount: query.data ?? 0,
    isLoading: query.isLoading,
  };
}

export function useFlashcards(quizId?: string) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const [queue, setQueue] = useState<FlashcardItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showMcqOptions, setShowMcqOptions] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);

  const dueQuery = useQuery<DueFlashcardsResponse, Error>({
    queryKey: ["studycorner", "flashcards", "due", quizId ?? "all"],
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "100" });
      if (quizId) {
        params.set("quiz_id", quizId);
      }
      try {
        const { response, payload } = await fetchWithSupabaseAuth(
          supabase,
          `/api/flashcards/due?${params.toString()}`,
        );
        if (!response.ok) {
          throw new Error(
            parseApiErrorMessage(payload, "Không thể tải danh sách thẻ Flashcard."),
          );
        }
        const parsed = DueFlashcardsResponseSchema.safeParse(payload);
        if (!parsed.success) {
          throw new Error("Dữ liệu Flashcard từ máy chủ không khớp schema chuẩn.");
        }
        return parsed.data;
      } catch (err) {
        // Fallback đọc từ IndexedDB khi mất mạng và có lưu gói Offline cho bộ đề này
        if (quizId) {
          const cached = await getQuizBundle(quizId).catch(() => null);
          if (cached) {
            const reviewMap = new Map(
              cached.flashcard_reviews.map((r) => [r.question_id, r]),
            );
            const items: FlashcardItem[] = cached.questions.map((q) => {
              const rev = reviewMap.get(q.id);
              const qType = QuestionTypeSchema.safeParse(q.question_type);
              return {
                question_id: q.id,
                quiz_id: cached.quiz.id,
                quiz_title: cached.quiz.title,
                order_index: q.order_index,
                question_type: qType.success ? qType.data : "single_choice",
                stem: q.stem,
                context_text: q.context_text ?? null,
                sub_questions: [],
                options: q.options
                  .filter(
                    (o): o is { id: string; label: string; content: string } =>
                      typeof o.id === "string" &&
                      typeof o.label === "string" &&
                      typeof o.content === "string",
                  ),
                correct_answers: q.correct_answers,
                explanation: q.ai_explanation ?? q.explanation ?? null,
                image_url: null,
                ease_factor: rev?.ease_factor ?? 2.5,
                interval_days: rev?.interval_days ?? 0,
                repetitions: rev?.repetitions ?? 0,
                next_review_at: rev?.next_review_at ?? null,
                is_new: !rev,
                preview_intervals: {
                  again: "10 phút",
                  hard: "1 ngày",
                  good: "1 ngày",
                  easy: "4 ngày",
                },
              };
            });
            return {
              total_due: items.length,
              due_count: items.length,
              new_count: items.filter((i) => i.is_new).length,
              items,
            };
          }
        }
        throw err;
      }
    },
  });

  useEffect(() => {
    if (dueQuery.data) {
      setQueue(dueQuery.data.items);
      setCurrentIndex(0);
      setIsFlipped(false);
      setReviewedCount(0);
    }
  }, [dueQuery.data]);

  const reviewMutation = useMutation<
    FlashcardReviewResponse,
    Error,
    { card: FlashcardItem; rating: FlashcardRating }
  >({
    mutationFn: async ({ card, rating }) => {
      const reviewedAt = new Date().toISOString();
      const isOffline =
        typeof navigator !== "undefined" && navigator.onLine === false;

      if (isOffline) {
        await enqueueSyncEvent({
          client_event_id: generateClientEventId(),
          type: "flashcard_review",
          question_id: card.question_id,
          quiz_id: card.quiz_id,
          rating,
          reviewed_at: reviewedAt,
        });
        return {
          question_id: card.question_id,
          quiz_id: card.quiz_id,
          rating,
          ease_factor: card.ease_factor,
          interval_days: card.interval_days,
          repetitions: card.repetitions + 1,
          next_review_at: reviewedAt,
          last_reviewed_at: reviewedAt,
        };
      }

      try {
        const { response, payload } = await fetchWithSupabaseAuth(
          supabase,
          "/api/flashcards/review",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              question_id: card.question_id,
              quiz_id: card.quiz_id,
              rating,
            }),
          },
        );
        if (!response.ok) {
          throw new Error(
            parseApiErrorMessage(payload, "Không thể lưu kết quả ôn Flashcard."),
          );
        }
        const parsed = FlashcardReviewResponseSchema.safeParse(payload);
        if (!parsed.success) {
          throw new Error("Phản hồi lưu Flashcard không khớp schema chuẩn.");
        }
        return parsed.data;
      } catch (err) {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          await enqueueSyncEvent({
            client_event_id: generateClientEventId(),
            type: "flashcard_review",
            question_id: card.question_id,
            quiz_id: card.quiz_id,
            rating,
            reviewed_at: reviewedAt,
          });
          return {
            question_id: card.question_id,
            quiz_id: card.quiz_id,
            rating,
            ease_factor: card.ease_factor,
            interval_days: card.interval_days,
            repetitions: card.repetitions + 1,
            next_review_at: reviewedAt,
            last_reviewed_at: reviewedAt,
          };
        }
        throw err;
      }
    },
    onSuccess: (_data, variables) => {
      setReviewedCount((c) => c + 1);
      setQueue((prevQueue) => {
        const result = advanceFlashcardQueue(
          prevQueue,
          currentIndex,
          variables.rating,
        );
        setCurrentIndex(result.nextIndex);
        return result.nextQueue;
      });
      setIsFlipped(false);
      void queryClient.invalidateQueries({ queryKey: DUE_FLASHCARDS_COUNT_KEY });
    },
  });

  const currentCard = queue[currentIndex] ?? null;
  const isCompleted = queue.length > 0 && currentIndex >= queue.length;

  const flipCard = useCallback(() => {
    setIsFlipped((prev) => !prev);
  }, []);

  const rateCurrentCard = useCallback(
    (rating: FlashcardRating) => {
      if (!currentCard || reviewMutation.isPending) {
        return;
      }
      void reviewMutation.mutateAsync({ card: currentCard, rating }).catch(() => {
        // Lỗi hiển thị qua reviewError
      });
    },
    [currentCard, reviewMutation],
  );

  return {
    data: dueQuery.data ?? null,
    queue,
    currentIndex,
    currentCard,
    isCompleted,
    isFlipped,
    setIsFlipped,
    flipCard,
    showMcqOptions,
    setShowMcqOptions,
    reviewedCount,
    rateCurrentCard,
    isSubmittingReview: reviewMutation.isPending,
    reviewError: reviewMutation.error,
    isLoading: dueQuery.isLoading,
    isError: dueQuery.isError,
    error: dueQuery.error,
    refetch: dueQuery.refetch,
  };
}
