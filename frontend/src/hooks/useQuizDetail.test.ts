import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  canShowQuizManagementActions,
  filterQuizDetailQuestions,
  getAvailableDetailTypeFilters,
  type QuizDetailQuestion,
} from "./useQuizDetail";

describe("Quiz Detail Hub (/quizzes/[id]) — 2-column sticky layout & filters", () => {
  const sampleQuestions: QuizDetailQuestion[] = [
    {
      id: "550e8400-e29b-41d4-a716-446655440001",
      order_index: 1,
      question_type: "single_choice",
      stem: "What is Software Quality Assurance?",
      context_text: null,
      sub_questions: [],
      options: [
        { id: "A", label: "A", content: "Process assurance" },
        { id: "B", label: "B", content: "Hardware" },
      ],
      correct_answers: ["A"],
      explanation: null,
    },
    {
      id: "550e8400-e29b-41d4-a716-446655440002",
      order_index: 2,
      question_type: "short_answer",
      stem: "Define ISO 9000 in one sentence.",
      context_text: null,
      sub_questions: [],
      options: [],
      correct_answers: ["Quality management standards"],
      explanation: null,
    },
    {
      id: "550e8400-e29b-41d4-a716-446655440003",
      order_index: 3,
      question_type: "long_answer",
      stem: "Analyze the support team case study.",
      context_text: "A software company has recurring ticket delays.",
      sub_questions: [{ label: "a", prompt: "Identify two root causes", answer: "No SLA", translation: null }],
      options: [],
      correct_answers: [],
      explanation: null,
    },
  ];

  it("hides management actions (Edit, Delete, Visibility) for non-owners viewing community quizzes", () => {
    const ownerId = "550e8400-e29b-41d4-a716-446655440001";
    const viewerId = "550e8400-e29b-41d4-a716-446655440002";

    expect(canShowQuizManagementActions(ownerId, ownerId)).toBe(true);
    expect(canShowQuizManagementActions(ownerId, viewerId)).toBe(false);
    expect(canShowQuizManagementActions(ownerId, null)).toBe(false);
  });

  it("filters questions accurately by search keyword and type without mutating total list", () => {
    expect(getAvailableDetailTypeFilters(sampleQuestions)).toEqual([
      "mcq",
      "short_answer",
      "long_answer",
    ]);

    const onlyMcq = filterQuizDetailQuestions(sampleQuestions, {
      typeFilter: "mcq",
    });
    expect(onlyMcq).toHaveLength(1);
    expect(onlyMcq[0]!.order_index).toBe(1);

    const searchIso = filterQuizDetailQuestions(sampleQuestions, {
      search: "ISO 9000",
    });
    expect(searchIso).toHaveLength(1);
    expect(searchIso[0]!.question_type).toBe("short_answer");

    const searchInSubPrompt = filterQuizDetailQuestions(sampleQuestions, {
      search: "root causes",
      typeFilter: "long_answer",
    });
    expect(searchInSubPrompt).toHaveLength(1);
    expect(searchInSubPrompt[0]!.order_index).toBe(3);

    // Mảng gốc không bị thay đổi số tổng
    expect(sampleQuestions).toHaveLength(3);
  });

  it("renders 2-column sticky layout, 3 study modes, owner gating, quick filter, and default hidden answers", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/app/quizzes/[id]/page.tsx"),
      "utf-8",
    );

    // Bố cục 2 cột sticky không nested scroll
    expect(source).toContain("max-w-7xl");
    expect(source).toContain("lg:grid-cols-[360px_minmax(0,1fr)]");
    expect(source).toContain("lg:sticky lg:top-6");
    expect(source).not.toContain("overflow-y-auto");

    // 3 chế độ học chính trong cột điều khiển (dùng key i18n)
    expect(source).toContain('t("quizDetail.practiceTitle")');
    expect(source).toContain('t("quizDetail.examTitle")');
    expect(source).toContain('t("quizDetail.flashcardTitle")');
    expect(source).toContain("?mode=practice");
    expect(source).toContain("?mode=exam");
    expect(source).toContain("/flashcards");

    // Tìm nhanh & lọc câu hỏi nhưng giữ tổng số câu trên Tab
    expect(source).toContain('t("quizDetail.searchQuestionsPlaceholder")');
    expect(source).toContain('t("quizDetail.tabQuestions"');

    // Ẩn cụm quản lý khi không phải chủ sở hữu & ẩn đáp án mặc định
    expect(source).toContain("{quiz.isOwner ? (");
    expect(source).toContain("useState<boolean>(false)");
    expect(source).toContain('t("quizDetail.showSampleAnswers")');
  });
});
