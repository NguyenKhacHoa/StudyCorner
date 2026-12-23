import { describe, expect, it } from "vitest";
import {
  ExtractionJobStatusSchema,
  ExtractionResultSchema,
  QuestionForExamSchema,
  QuestionSchema,
} from "./quiz.schema";

const validSingleChoiceQuestion = {
  order_index: 1,
  question_type: "single_choice" as const,
  stem: "Tính đạo hàm của hàm số $f(x) = x^3$.",
  options: [
    { id: "A", label: "A", content: "$3x^2$" },
    { id: "B", label: "B", content: "$x^2$" },
    { id: "C", label: "C", content: "$3x$" },
    { id: "D", label: "D", content: "$x^3$" },
  ],
  correct_answers: ["A"],
  explanation: "Áp dụng công thức $(x^n)' = n x^{n-1}$.",
  image_url: null,
  source_page: 1,
  confidence_level: "high" as const,
  needs_review: false,
  review_reason: null,
};

describe("QuestionSchema", () => {
  it("accepts a valid single_choice question", () => {
    const parsed = QuestionSchema.parse(validSingleChoiceQuestion);
    expect(parsed.question_type).toBe("single_choice");
    expect(parsed.correct_answers).toEqual(["A"]);
  });

  it("accepts a valid multiple_choice question with multiple answers", () => {
    const parsed = QuestionSchema.parse({
      ...validSingleChoiceQuestion,
      question_type: "multiple_choice",
      correct_answers: ["A", "C"],
    });
    expect(parsed.correct_answers).toEqual(["A", "C"]);
  });

  it("accepts a valid short_answer question with empty options", () => {
    const parsed = QuestionSchema.parse({
      order_index: 2,
      question_type: "short_answer",
      stem: "Kết quả của $2 + 2$ là bao nhiêu?",
      options: [],
      correct_answers: ["4", "bốn"],
      source_page: 2,
      confidence_level: "high",
      needs_review: false,
    });
    expect(parsed.options).toEqual([]);
    expect(parsed.explanation).toBeNull();
  });

  it("accepts question without correct_answers when needs_review is true", () => {
    const parsed = QuestionSchema.parse({
      ...validSingleChoiceQuestion,
      correct_answers: [],
      confidence_level: "low",
      needs_review: true,
      review_reason: "Tài liệu gốc không có bảng đáp án",
    });
    expect(parsed.needs_review).toBe(true);
  });

  it("rejects question without correct_answers when needs_review is false", () => {
    const result = QuestionSchema.safeParse({
      ...validSingleChoiceQuestion,
      correct_answers: [],
      needs_review: false,
    });
    expect(result.success).toBe(false);
  });

  it("rejects single_choice with more than 1 correct answer", () => {
    const result = QuestionSchema.safeParse({
      ...validSingleChoiceQuestion,
      correct_answers: ["A", "B"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects correct_answers referencing nonexistent option ID", () => {
    const result = QuestionSchema.safeParse({
      ...validSingleChoiceQuestion,
      correct_answers: ["Z"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects duplicate option IDs", () => {
    const result = QuestionSchema.safeParse({
      ...validSingleChoiceQuestion,
      options: [
        { id: "A", label: "A", content: "1" },
        { id: "A", label: "B", content: "2" },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects short_answer with non-empty options", () => {
    const result = QuestionSchema.safeParse({
      ...validSingleChoiceQuestion,
      question_type: "short_answer",
    });
    expect(result.success).toBe(false);
  });

  it("rejects unknown extra fields", () => {
    const result = QuestionSchema.safeParse({
      ...validSingleChoiceQuestion,
      injected_field: "hack",
    });
    expect(result.success).toBe(false);
  });
});

describe("QuestionForExamSchema", () => {
  it("accepts a valid exam question without answers or explanation", () => {
    const parsed = QuestionForExamSchema.parse({
      id: "550e8400-e29b-41d4-a716-446655440000",
      order_index: 1,
      question_type: "single_choice",
      stem: "Câu 1",
      options: validSingleChoiceQuestion.options,
      image_url: null,
      source_page: 1,
    });
    expect(parsed.order_index).toBe(1);
  });

  it("rejects leaking correct_answers into Exam Mode DTO", () => {
    const result = QuestionForExamSchema.safeParse({
      id: "550e8400-e29b-41d4-a716-446655440000",
      order_index: 1,
      question_type: "single_choice",
      stem: "Câu 1",
      options: validSingleChoiceQuestion.options,
      correct_answers: ["A"],
    });
    expect(result.success).toBe(false);
  });
});

describe("ExtractionResultSchema", () => {
  it("accepts a valid extraction result payload", () => {
    const parsed = ExtractionResultSchema.parse({
      detected_subject: "Toán học",
      detected_title: "Đề kiểm tra Giải tích",
      questions: [validSingleChoiceQuestion],
    });
    expect(parsed.questions).toHaveLength(1);
  });

  it("rejects extraction result containing invalid question", () => {
    const result = ExtractionResultSchema.safeParse({
      detected_subject: "Toán học",
      questions: [{ ...validSingleChoiceQuestion, order_index: 0 }],
    });
    expect(result.success).toBe(false);
  });
});

describe("ExtractionJobStatusSchema", () => {
  const validJob = {
    job_id: "550e8400-e29b-41d4-a716-446655440000",
    status: "processing" as const,
    file_name: "de-thi-toan-12.pdf",
    source_file_type: "pdf" as const,
    total_pages: 10,
    processed_pages: 4,
    progress_percent: 40,
    current_step: "Extracting chunk 1/3",
    quiz_id: null,
    error_code: null,
    error_message: null,
    total_tokens_used: 1200,
    created_at: "2026-12-22T12:00:00Z",
    updated_at: "2026-12-22T12:00:10Z",
  };

  it("accepts a valid processing job status", () => {
    const parsed = ExtractionJobStatusSchema.parse(validJob);
    expect(parsed.progress_percent).toBe(40);
  });

  it("accepts a completed job at 100%", () => {
    const parsed = ExtractionJobStatusSchema.parse({
      ...validJob,
      status: "completed",
      processed_pages: 10,
      progress_percent: 100,
      quiz_id: "660e8400-e29b-41d4-a716-446655440000",
    });
    expect(parsed.status).toBe("completed");
  });

  it("rejects processed_pages greater than total_pages", () => {
    const result = ExtractionJobStatusSchema.safeParse({
      ...validJob,
      processed_pages: 11,
    });
    expect(result.success).toBe(false);
  });

  it("rejects completed job when progress_percent is not 100", () => {
    const result = ExtractionJobStatusSchema.safeParse({
      ...validJob,
      status: "completed",
      progress_percent: 90,
    });
    expect(result.success).toBe(false);
  });

  it("rejects failed job without error_code or error_message", () => {
    const result = ExtractionJobStatusSchema.safeParse({
      ...validJob,
      status: "failed",
      error_code: null,
      error_message: null,
    });
    expect(result.success).toBe(false);
  });
});
