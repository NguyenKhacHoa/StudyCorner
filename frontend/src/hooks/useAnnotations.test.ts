import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  QuestionAnnotationSchema,
  buildAnnotationsMap,
} from "./useAnnotations";
import { filterQuizDetailQuestions, type QuizDetailQuestion } from "./useQuizDetail";

describe("Bookmarks, Personal Notes & Cheat Sheet (Wave 1/3)", () => {
  it("validates QuestionAnnotationSchema and filters bookmarked questions accurately", () => {
    const ann1 = QuestionAnnotationSchema.parse({
      question_id: "550e8400-e29b-41d4-a716-446655440001",
      quiz_id: "550e8400-e29b-41d4-a716-446655440010",
      is_bookmarked: true,
      note: "Nhớ kỹ định nghĩa ISO 9000",
      updated_at: "2026-12-26T15:00:00Z",
    });

    const map = buildAnnotationsMap([ann1]);
    expect(map[ann1.question_id]?.is_bookmarked).toBe(true);
    expect(map[ann1.question_id]?.note).toBe("Nhớ kỹ định nghĩa ISO 9000");

    const questions: QuizDetailQuestion[] = [
      {
        id: "550e8400-e29b-41d4-a716-446655440001",
        order_index: 1,
        question_type: "short_answer",
        stem: "Define ISO 9000",
        context_text: null,
        sub_questions: [],
        options: [],
        correct_answers: ["Quality management"],
        explanation: null,
      },
      {
        id: "550e8400-e29b-41d4-a716-446655440002",
        order_index: 2,
        question_type: "short_answer",
        stem: "Define CMMI",
        context_text: null,
        sub_questions: [],
        options: [],
        correct_answers: ["Capability Maturity Model Integration"],
        explanation: null,
      },
    ];

    const onlyBookmarked = filterQuizDetailQuestions(questions, {
      bookmarkedOnly: true,
      bookmarkedIds: [ann1.question_id],
    });
    expect(onlyBookmarked).toHaveLength(1);
    expect(onlyBookmarked[0]!.id).toBe(ann1.question_id);
  });

  it("renders Cheat Sheet tab, AI cache badge, and Bookmark/Note controls across /quizzes/[id] and /study/[quizId]", () => {
    const detailSource = readFileSync(
      resolve(process.cwd(), "src/app/quizzes/[id]/page.tsx"),
      "utf-8",
    );
    expect(detailSource).toContain('t("quizDetail.tabCheatSheet")');
    expect(detailSource).toContain('t("quizDetail.generateCheatSheet")');
    expect(detailSource).toContain("QuestionAnnotationControls");
    expect(detailSource).toContain('t("quizDetail.bookmarkedOnlyCta"');

    const studySource = readFileSync(
      resolve(process.cwd(), "src/app/study/[quizId]/page.tsx"),
      "utf-8",
    );
    expect(studySource).toContain('t("study.cachedBadge")');
    expect(studySource).toContain("QuestionAnnotationControls");
    expect(studySource).toContain('t("study.bookmarkedOnlyLabel"');
  });
});
