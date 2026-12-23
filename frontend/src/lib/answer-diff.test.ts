import { describe, expect, it } from "vitest";
import {
  computeAnswerDiff,
  getGradingStatusStyle,
  resolveGradingStatus,
} from "@/lib/answer-diff";
import { setShortAnswerCorrectAnswers, toEditorQuestion } from "@/lib/quiz-editor-utils";
import { GradedAnswerResultSchema } from "@/lib/quiz-player-utils";

describe("computeAnswerDiff", () => {
  it("highlights extra leading punctuation or wrong words in userSegments and missing words in expectedSegments", () => {
    const { userSegments, expectedSegments } = computeAnswerDiff(
      ": ISO 9000 defines qualty",
      "ISO 9000 defines quality standards",
    );

    const removedTexts = userSegments
      .filter((s) => s.kind === "removed")
      .map((s) => s.text.trim())
      .filter(Boolean);
    const addedTexts = expectedSegments
      .filter((s) => s.kind === "added")
      .map((s) => s.text.trim())
      .filter(Boolean);

    expect(removedTexts).toContain(":");
    expect(removedTexts).toContain("qualty");
    expect(addedTexts.join(" ")).toContain("quality");
    expect(addedTexts.join(" ")).toContain("standards");
  });

  it("preserves semicolons inside short_answer correct_answers without splitting", () => {
    const q = toEditorQuestion({
      order_index: 1,
      question_type: "short_answer",
      stem: "Explain verification vs validation.",
      context_text: null,
      sub_questions: [],
      options: [],
      correct_answers: [],
      explanation: null,
      image_url: null,
      source_page: 1,
      confidence_level: "high",
      needs_review: true,
      review_reason: null,
    });

    const updated = setShortAnswerCorrectAnswers(q, [
      "Verification checks building right; validation checks right product",
    ]);
    expect(updated.correct_answers).toEqual([
      "Verification checks building right; validation checks right product",
    ]);
  });

  it("maps all 4 grading statuses to distinct colors/labels and validates sub_results schema", () => {
    const exact = getGradingStatusStyle("exact_match");
    const semantic = getGradingStatusStyle("semantic_match");
    const partial = getGradingStatusStyle("partial");
    const incorrect = getGradingStatusStyle("incorrect");

    expect(exact.label).toBe("Đúng (Khớp mẫu)");
    expect(exact.badgeClass).toContain("emerald");

    expect(semantic.label).toBe("Đúng (Đạt yêu cầu)");
    expect(semantic.badgeClass).toContain("sky");

    expect(partial.label).toBe("Thiếu ý (0 điểm)");
    expect(partial.badgeClass).toContain("amber");

    expect(incorrect.label).toBe("Sai (0 điểm)");
    expect(incorrect.badgeClass).toContain("red");

    expect(resolveGradingStatus(undefined, true)).toBe("exact_match");
    expect(resolveGradingStatus(undefined, false)).toBe("incorrect");

    const parsed = GradedAnswerResultSchema.safeParse({
      question_id: "550e8400-e29b-41d4-a716-446655440001",
      selected_answers: ["a::ans a", "b::ans b"],
      correct_answers: [],
      is_correct: false,
      grading_status: "partial",
      ai_feedback: "Thiếu ý b",
      explanation: null,
      sub_questions: [
        { label: "a", prompt: "Prompt A", answer: "Ans A", translation: null },
      ],
      sub_results: [
        {
          label: "a",
          is_correct: true,
          grading_status: "semantic_match",
          ai_feedback: "Đạt yêu cầu",
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.sub_results[0]!.grading_status).toBe("semantic_match");
    }
  });
});
