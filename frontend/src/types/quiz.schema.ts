import { z } from "zod";

export const QuizModeSchema = z.enum(["practice", "exam"]);
export type QuizMode = z.infer<typeof QuizModeSchema>;

export const QuestionTypeSchema = z.enum([
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
  "long_answer",
]);
export type QuestionType = z.infer<typeof QuestionTypeSchema>;

export const ALL_QUESTION_TYPES: readonly QuestionType[] = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
  "long_answer",
] as const;

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: "Trắc nghiệm (1 đáp án)",
  multiple_choice: "Trắc nghiệm (nhiều đáp án)",
  true_false: "Đúng / Sai",
  short_answer: "Trả lời ngắn",
  long_answer: "Tự luận / Tình huống",
};

export interface SupportedQuestionTypeOption {
  value: QuestionType;
  label: string;
  shortDescription: string;
}

export const SUPPORTED_QUESTION_TYPES: readonly SupportedQuestionTypeOption[] = [
  {
    value: "single_choice",
    label: "Trắc nghiệm (1 đáp án)",
    shortDescription: "Chọn 1 đáp án đúng nhất trong các lựa chọn A–D",
  },
  {
    value: "multiple_choice",
    label: "Trắc nghiệm (nhiều đáp án)",
    shortDescription: "Chọn từ 2 đáp án đúng trở lên",
  },
  {
    value: "true_false",
    label: "Đúng / Sai",
    shortDescription: "Nhận định Đúng hoặc Sai dựa trên kiến thức bài học",
  },
  {
    value: "short_answer",
    label: "Trả lời ngắn",
    shortDescription: "Điền khái niệm, định nghĩa hoặc mệnh đề ngắn",
  },
  {
    value: "long_answer",
    label: "Tự luận / Tình huống",
    shortDescription: "Phân tích sâu hoặc giải quyết tình huống thực tế",
  },
] as const;

export type TheoryQuestionCountMode = "auto" | "custom";
export type TheoryDifficulty = "mixed" | "easy" | "medium" | "hard";

export interface TheoryBloomDifficultyOption {
  value: TheoryDifficulty;
  label: string;
  shortLabel: string;
  description: string;
}

export const THEORY_BLOOM_DIFFICULTIES: readonly TheoryBloomDifficultyOption[] = [
  {
    value: "mixed",
    label: "Hỗn hợp – Chuẩn đề thi",
    shortLabel: "Hỗn hợp",
    description:
      "~30% Nhận biết, 50% Hiểu & Vận dụng, 20% Phân tích tình huống — cân đối như đề thi thật.",
  },
  {
    value: "easy",
    label: "Dễ – Nhận biết",
    shortLabel: "Dễ",
    description:
      "Hỏi trực tiếp khái niệm, định nghĩa, liệt kê trong bài; đáp án nhiễu dễ phân biệt.",
  },
  {
    value: "medium",
    label: "Trung bình – Hiểu & Vận dụng",
    shortLabel: "Trung bình",
    description:
      "So sánh, giải thích nguyên lý, áp dụng vào ví dụ cụ thể; đáp án nhiễu hợp lý.",
  },
  {
    value: "hard",
    label: "Khó – Phân tích & Tình huống",
    shortLabel: "Khó",
    description:
      "Bài toán/tình huống thực tế (case study), tìm lỗi sai, tổng hợp nhiều ý; đáp án nhiễu rất sát.",
  },
] as const;

export function getBloomDifficultyDescription(difficulty: TheoryDifficulty): string {
  return (
    THEORY_BLOOM_DIFFICULTIES.find((d) => d.value === difficulty)?.description ??
    ""
  );
}

export function isOptionBasedQuestionType(type: QuestionType): boolean {
  return (
    type === "single_choice" ||
    type === "multiple_choice" ||
    type === "true_false"
  );
}

export const ConfidenceLevelSchema = z.enum(["high", "medium", "low"]);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const GradingStatusSchema = z.enum([
  "exact_match",
  "semantic_match",
  "partial",
  "incorrect",
]);
export type GradingStatus = z.infer<typeof GradingStatusSchema>;

export const SubQuestionGradeResultSchema = z
  .object({
    label: z.string().trim().min(1),
    is_correct: z.boolean(),
    grading_status: GradingStatusSchema,
    ai_feedback: z.string().nullable().optional().default(null),
  })
  .strict();
export type SubQuestionGradeResult = z.infer<typeof SubQuestionGradeResultSchema>;

export const ExtractionStatusSchema = z.enum([
  "pending",
  "queued",
  "processing",
  "review_ready",
  "completed",
  "failed",
]);
export type ExtractionStatus = z.infer<typeof ExtractionStatusSchema>;

export const SourceFileTypeSchema = z.enum(["pdf", "docx", "image"]);
export type SourceFileType = z.infer<typeof SourceFileTypeSchema>;

export const QuestionOptionSchema = z
  .object({
    id: z.string().trim().min(1),
    label: z.string().trim().min(1),
    content: z.string().trim().min(1),
  })
  .strict();
export type QuestionOption = z.infer<typeof QuestionOptionSchema>;

export const SubQuestionSchema = z
  .object({
    label: z.string().trim().min(1),
    prompt: z.string().trim().min(1),
    answer: z.string().trim().default(""),
    translation: z.string().trim().nullable().optional().default(null),
  })
  .strict();
export type SubQuestion = z.infer<typeof SubQuestionSchema>;

export const SubQuestionForExamSchema = z
  .object({
    label: z.string().trim().min(1),
    prompt: z.string().trim().min(1),
  })
  .strict();
export type SubQuestionForExam = z.infer<typeof SubQuestionForExamSchema>;

export const QuestionSchema = z
  .object({
    order_index: z.number().int().min(1),
    question_type: QuestionTypeSchema,
    stem: z.string().trim().min(1),
    context_text: z.string().trim().nullable().optional().default(null),
    sub_questions: z.array(SubQuestionSchema).default([]),
    options: z.array(QuestionOptionSchema).default([]),
    correct_answers: z.array(z.string().trim().min(1)).default([]),
    explanation: z.string().trim().nullable().optional().default(null),
    image_url: z.string().trim().nullable().optional().default(null),
    source_page: z.number().int().min(1).nullable().optional().default(null),
    confidence_level: ConfidenceLevelSchema,
    needs_review: z.boolean(),
    review_reason: z.string().trim().nullable().optional().default(null),
  })
  .strict()
  .superRefine((data, ctx) => {
    const optionIds = data.options.map((opt) => opt.id);
    if (new Set(optionIds).size !== optionIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["options"],
        message: "Option IDs must be unique within a question.",
      });
    }

    if (
      data.question_type === "short_answer" ||
      data.question_type === "long_answer"
    ) {
      if (data.options.length !== 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options"],
          message: `${data.question_type} questions must have an empty options list.`,
        });
      }
    } else {
      if (data.options.length < 2 && !data.needs_review) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options"],
          message: `${data.question_type} questions with fewer than 2 options must have needs_review=true.`,
        });
      }

      const optionIdSet = new Set(optionIds);
      const invalidAnswers = data.correct_answers.filter(
        (ans) => !optionIdSet.has(ans),
      );
      if (invalidAnswers.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["correct_answers"],
          message: `correct_answers contain IDs not found in options: ${invalidAnswers.join(", ")}`,
        });
      }

      if (
        (data.question_type === "single_choice" ||
          data.question_type === "true_false") &&
        data.correct_answers.length > 1
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["correct_answers"],
          message: `${data.question_type} questions cannot have more than 1 correct answer.`,
        });
      }
    }

    const hasCompleteSubAnswers =
      data.sub_questions.length > 0 &&
      data.sub_questions.every((sq) => sq.answer.trim().length > 0);

    if (
      data.correct_answers.length === 0 &&
      !hasCompleteSubAnswers &&
      !data.needs_review
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["needs_review"],
        message: "Questions without correct_answers must have needs_review=true.",
      });
    }
  });
export type Question = z.infer<typeof QuestionSchema>;

/**
 * DTO câu hỏi ở chế độ Exam Mode — TUYỆT ĐỐI KHÔNG chứa correct_answers, explanation hay sub_questions[*].answer/translation.
 */
export const QuestionForExamSchema = z
  .object({
    id: z.string().uuid(),
    order_index: z.number().int().min(1),
    question_type: QuestionTypeSchema,
    stem: z.string().trim().min(1),
    context_text: z.string().trim().nullable().optional().default(null),
    sub_questions: z.array(SubQuestionForExamSchema).default([]),
    options: z.array(QuestionOptionSchema).default([]),
    image_url: z.string().trim().nullable().optional().default(null),
    source_page: z.number().int().min(1).nullable().optional().default(null),
  })
  .strict();
export type QuestionForExam = z.infer<typeof QuestionForExamSchema>;

export const ExtractionResultSchema = z
  .object({
    detected_subject: z.string().trim().nullable().optional().default(null),
    detected_title: z.string().trim().nullable().optional().default(null),
    cheat_sheet_md: z.string().nullable().optional().default(null),
    questions: z.array(QuestionSchema).default([]),
  })
  .strict();
export type ExtractionResult = z.infer<typeof ExtractionResultSchema>;

export const ExtractionJobStatusSchema = z
  .object({
    job_id: z.string().uuid(),
    status: ExtractionStatusSchema,
    file_name: z.string().trim().min(1),
    source_file_type: SourceFileTypeSchema,
    total_pages: z.number().int().min(1),
    processed_pages: z.number().int().min(0),
    progress_percent: z.number().int().min(0).max(100),
    current_step: z.string().trim().nullable().optional().default(null),
    quiz_id: z.string().uuid().nullable().optional().default(null),
    error_code: z.string().trim().nullable().optional().default(null),
    error_message: z.string().trim().nullable().optional().default(null),
    total_tokens_used: z.number().int().min(0).default(0),
    created_at: z.string().datetime({ offset: true }),
    updated_at: z.string().datetime({ offset: true }),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.processed_pages > data.total_pages) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["processed_pages"],
        message: "processed_pages cannot exceed total_pages.",
      });
    }
    if (
      (data.status === "completed" || data.status === "review_ready") &&
      data.progress_percent !== 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["progress_percent"],
        message: `${data.status} job must have progress_percent equal to 100.`,
      });
    }
    if (data.status === "failed" && !data.error_code && !data.error_message) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["error_code"],
        message: "failed job must include error_code or error_message.",
      });
    }
  });
export type ExtractionJobStatus = z.infer<typeof ExtractionJobStatusSchema>;
