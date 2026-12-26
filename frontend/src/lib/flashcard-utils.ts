import { z } from "zod";
import {
  QuestionOptionSchema,
  QuestionTypeSchema,
  SubQuestionSchema,
} from "@/types/quiz.schema";

export const FlashcardRatingSchema = z.enum(["again", "hard", "good", "easy"]);
export type FlashcardRating = z.infer<typeof FlashcardRatingSchema>;

export const FlashcardItemSchema = z.object({
  question_id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  quiz_title: z.string(),
  order_index: z.number().int().min(1),
  question_type: QuestionTypeSchema,
  stem: z.string(),
  context_text: z.string().nullable().optional().default(null),
  sub_questions: z.array(SubQuestionSchema).optional().default([]),
  options: z.array(QuestionOptionSchema).optional().default([]),
  correct_answers: z.array(z.string()).optional().default([]),
  explanation: z.string().nullable().optional().default(null),
  image_url: z.string().nullable().optional().default(null),
  ease_factor: z.number().min(1.3),
  interval_days: z.number().int().min(0),
  repetitions: z.number().int().min(0),
  next_review_at: z.string().nullable().optional().default(null),
  is_new: z.boolean().default(true),
  preview_intervals: z
    .record(z.string(), z.string())
    .optional()
    .default({}),
});
export type FlashcardItem = z.infer<typeof FlashcardItemSchema>;

export const DueFlashcardsResponseSchema = z.object({
  total_due: z.number().int().min(0),
  due_count: z.number().int().min(0),
  new_count: z.number().int().min(0),
  items: z.array(FlashcardItemSchema),
});
export type DueFlashcardsResponse = z.infer<typeof DueFlashcardsResponseSchema>;

export const FlashcardReviewResponseSchema = z.object({
  question_id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  rating: FlashcardRatingSchema,
  ease_factor: z.number().min(1.3),
  interval_days: z.number().int().min(0),
  repetitions: z.number().int().min(0),
  next_review_at: z.string(),
  last_reviewed_at: z.string(),
});
export type FlashcardReviewResponse = z.infer<
  typeof FlashcardReviewResponseSchema
>;

export type FlashcardShortcutAction =
  | { type: "none" }
  | { type: "flip" }
  | { type: "rate"; rating: FlashcardRating };

export function resolveFlashcardShortcut(
  event: { key: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean },
  context: { isFlipped: boolean; isSubmitting: boolean; isTypingInInput: boolean },
): FlashcardShortcutAction {
  if (context.isTypingInInput || event.ctrlKey || event.metaKey || event.altKey) {
    return { type: "none" };
  }
  if (event.key === " " || event.code === "Space") {
    return { type: "flip" };
  }
  if (!context.isFlipped || context.isSubmitting) {
    return { type: "none" };
  }
  if (event.key === "1") return { type: "rate", rating: "again" };
  if (event.key === "2") return { type: "rate", rating: "hard" };
  if (event.key === "3") return { type: "rate", rating: "good" };
  if (event.key === "4") return { type: "rate", rating: "easy" };
  return { type: "none" };
}

export function advanceFlashcardQueue<T>(
  queue: readonly T[],
  currentIndex: number,
  rating: FlashcardRating,
): { nextQueue: T[]; nextIndex: number; completed: boolean } {
  const current = queue[currentIndex];
  if (!current) {
    return { nextQueue: [...queue], nextIndex: queue.length, completed: true };
  }
  const nextQueue = [...queue];
  if (rating === "again") {
    nextQueue.push(current);
  }
  const nextIndex = currentIndex + 1;
  return {
    nextQueue,
    nextIndex,
    completed: nextIndex >= nextQueue.length,
  };
}
