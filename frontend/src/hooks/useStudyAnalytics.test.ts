import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  computeStudyHistoryStats,
  groupWeakQuestionsByQuiz,
  type AttemptHistoryItem,
} from "./useStudyAnalytics";
import type { WeakQuestionSummary } from "@/lib/quiz-player-utils";

describe("useStudyAnalytics grouping & /history page tabs", () => {
  const weakList: WeakQuestionSummary[] = [
    {
      question_id: "q-1",
      quiz_id: "quiz-a",
      quiz_title: "SPQM Exam Review",
      stem: "What is SQA?",
      question_type: "short_answer",
      wrong_count: 3,
      last_wrong_at: "2026-12-23T10:00:00Z",
    },
    {
      question_id: "q-2",
      quiz_id: "quiz-a",
      quiz_title: "SPQM Exam Review",
      stem: "Define ISO 9000.",
      question_type: "short_answer",
      wrong_count: 1,
      last_wrong_at: "2026-12-23T09:00:00Z",
    },
    {
      question_id: "q-3",
      quiz_id: "quiz-b",
      quiz_title: "Giải tích 1",
      stem: "Tính đạo hàm $x^2$",
      question_type: "single_choice",
      wrong_count: 2,
      last_wrong_at: "2026-12-23T08:00:00Z",
    },
  ];

  it("groups weak questions by quiz_id and supports search + min wrong filter", () => {
    const allGroups = groupWeakQuestionsByQuiz(weakList);
    expect(allGroups).toHaveLength(2);
    expect(allGroups[0]!.quiz_id).toBe("quiz-a");
    expect(allGroups[0]!.items).toHaveLength(2);
    expect(allGroups[0]!.questionIds).toEqual(["q-1", "q-2"]);
    expect(allGroups[1]!.quiz_id).toBe("quiz-b");

    const filteredByWrongCount = groupWeakQuestionsByQuiz(weakList, {
      minWrongFilter: "2+",
    });
    expect(filteredByWrongCount).toHaveLength(2);
    expect(filteredByWrongCount[0]!.items).toHaveLength(1);
    expect(filteredByWrongCount[0]!.items[0]!.question_id).toBe("q-1");

    const filteredBySearch = groupWeakQuestionsByQuiz(weakList, {
      search: "giải tích",
    });
    expect(filteredBySearch).toHaveLength(1);
    expect(filteredBySearch[0]!.quiz_id).toBe("quiz-b");
  });

  it("computes quick study history stats accurately", () => {
    const attempts: AttemptHistoryItem[] = [
      {
        id: "a-1",
        quiz_id: "quiz-a",
        quiz_title: "SPQM Exam Review",
        subject_tag: "SPQM",
        mode: "exam",
        status: "submitted",
        total_questions: 10,
        answered_count: 10,
        correct_count: 8,
        score: 80,
        started_at: "2026-12-23T08:00:00Z",
        submitted_at: "2026-12-23T08:10:00Z",
      },
      {
        id: "a-2",
        quiz_id: "quiz-b",
        quiz_title: "Giải tích 1",
        subject_tag: "Toán",
        mode: "practice",
        status: "in_progress",
        total_questions: 10,
        answered_count: 4,
        correct_count: 0,
        score: null,
        started_at: "2026-12-23T09:00:00Z",
        submitted_at: null,
      },
    ];

    const stats = computeStudyHistoryStats(attempts, weakList);
    expect(stats.totalAttempts).toBe(2);
    expect(stats.submittedCount).toBe(1);
    expect(stats.averageScore).toBe(80);
    expect(stats.totalWeakQuestions).toBe(3);
    expect(stats.completionRate).toBe(50);
  });

  it("renders 2 tabs and grouped accordion without repeating quiz_title on individual weak rows in /history", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/app/history/page.tsx"),
      "utf-8",
    );

    // 2 tabs: attempts & weak
    expect(source).toContain('role="tablist"');
    expect(source).toContain('setActiveTab("attempts")');
    expect(source).toContain('setActiveTab("weak")');

    // Grouped accordion by quiz_id, NOT repeating item.quiz_title inside each question row
    expect(source).toContain("groupWeakQuestionsByQuiz");
    expect(source).toContain("aria-expanded={isExpanded}");
    expect(source).not.toContain("{item.quiz_title}");
  });
});
