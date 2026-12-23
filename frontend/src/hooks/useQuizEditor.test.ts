import { describe, expect, it } from "vitest";
import {
  addNewQuestion,
  addQuestionOption,
  addSubQuestionItem,
  buildQuestionImageStoragePath,
  clearAllQuestionExplanations,
  clearEditorDraft,
  countNeedsReviewQuestions,
  countQuestionsWithExplanation,
  deleteQuestion,
  duplicateQuestion,
  filterEditorQuestions,
  getQuestionValidationState,
  loadEditorDraft,
  mergeQuestionsIntoLongAnswer,
  moveQuestion,
  needsQuestionReview,
  removeQuestionOption,
  removeSubQuestionItem,
  reorderQuestions,
  saveEditorDraft,
  setQuestionReviewStatus,
  setShortAnswerCorrectAnswers,
  shouldShowScenarioEditor,
  shouldShowSubQuestionsEditor,
  toEditorQuestion,
  toggleCorrectAnswer,
  updateQuestionItem,
  updateQuestionOption,
  updateQuestionType,
  updateSubQuestionItem,
  validateBeforePublish,
  type EditorQuestion,
  type QuizMetadataState,
} from "@/lib/quiz-editor-utils";

function makeSampleQuestion(overrides?: Partial<EditorQuestion>): EditorQuestion {
  const base = toEditorQuestion({
    order_index: 1,
    question_type: "single_choice",
    stem: "Tính đạo hàm của $f(x) = x^2$.",
    context_text: null,
    sub_questions: [],
    options: [
      { id: "A", label: "A", content: "$2x$" },
      { id: "B", label: "B", content: "$x$" },
      { id: "C", label: "C", content: "$x^2$" },
      { id: "D", label: "D", content: "$2$" },
    ],
    correct_answers: ["A"],
    explanation: null,
    image_url: null,
    source_page: 1,
    confidence_level: "high",
    needs_review: false,
    review_reason: null,
  });
  return { ...base, ...overrides };
}

const validMetadata: QuizMetadataState = {
  title: "Đề ôn tập Giải tích",
  subject_tag: "Toán học",
  description: "Đề luyện tập chương đạo hàm",
  default_time_limit: 1800,
  mode_default: "practice",
};

describe("useQuizEditor CRUD & ordering logic", () => {
  it("adds, updates, duplicates, moves, reorders, and deletes questions with clean reindexing", () => {
    const q1 = makeSampleQuestion({ stem: "Câu 1" });
    let list = [q1];

    // Add new question
    list = addNewQuestion(list);
    expect(list).toHaveLength(2);
    expect(list.map((q) => q.order_index)).toEqual([1, 2]);

    // Update stem
    const q2Id = list[1]!.local_id;
    list = updateQuestionItem(list, q2Id, (q) => ({ ...q, stem: "Câu 2 mới" }));
    expect(list[1]!.stem).toBe("Câu 2 mới");

    // Duplicate q1 -> inserted at index 1 with fresh local_id
    list = duplicateQuestion(list, q1.local_id);
    expect(list).toHaveLength(3);
    expect(list[1]!.local_id).not.toBe(q1.local_id);
    expect(list[1]!.stem).toBe("Câu 1");
    expect(list.map((q) => q.order_index)).toEqual([1, 2, 3]);

    // Move q2 up
    list = moveQuestion(list, q2Id, "up");
    expect(list[1]!.local_id).toBe(q2Id);
    expect(list.map((q) => q.order_index)).toEqual([1, 2, 3]);

    // Reorder index 0 to index 2
    list = reorderQuestions(list, 0, 2);
    expect(list[2]!.local_id).toBe(q1.local_id);
    expect(list.map((q) => q.order_index)).toEqual([1, 2, 3]);

    // Delete q2
    list = deleteQuestion(list, q2Id);
    expect(list).toHaveLength(2);
    expect(list.map((q) => q.order_index)).toEqual([1, 2]);
  });

  it("edits options and supports single & multiple correct answers", () => {
    let q = makeSampleQuestion({ question_type: "single_choice", correct_answers: ["A"] });

    // Single choice replaces previous answer
    q = toggleCorrectAnswer(q, "B");
    expect(q.correct_answers).toEqual(["B"]);

    // Switch to multiple_choice and toggle multiple answers
    q = updateQuestionType(q, "multiple_choice");
    q = toggleCorrectAnswer(q, "C");
    expect(q.correct_answers).toEqual(["B", "C"]);
    q = toggleCorrectAnswer(q, "B");
    expect(q.correct_answers).toEqual(["C"]);

    // Add, edit, and remove option (removing selected option clears it from correct_answers)
    q = addQuestionOption(q);
    expect(q.options.map((o) => o.id)).toEqual(["A", "B", "C", "D", "E"]);
    q = updateQuestionOption(q, "E", "$5x$");
    expect(q.options[4]!.content).toBe("$5x$");

    q = removeQuestionOption(q, "C");
    expect(q.options.map((o) => o.id)).toEqual(["A", "B", "D", "E"]);
    expect(q.correct_answers).toEqual([]);
  });

  it("handles switching to true_false and short_answer", () => {
    let q = makeSampleQuestion();

    q = updateQuestionType(q, "true_false");
    expect(q.options).toHaveLength(2);
    expect(q.options[0]!.content).toBe("Đúng");
    expect(q.options[1]!.content).toBe("Sai");

    q = updateQuestionType(q, "short_answer");
    expect(q.options).toEqual([]);
    q = setShortAnswerCorrectAnswers(q, [" 42 ", "bốn mươi hai", "42", ""]);
    expect(q.correct_answers).toEqual(["42", "bốn mươi hai"]);

    // Switching short_answer -> long_answer preserves existing answers
    q = updateQuestionType(q, "long_answer");
    expect(q.question_type).toBe("long_answer");
    expect(q.options).toEqual([]);
    expect(q.correct_answers).toEqual(["42", "bốn mươi hai"]);
  });

  it("counts and clears all question explanations in bulk", () => {
    const q1 = makeSampleQuestion({ explanation: "Dịch nghĩa 1" });
    const q2 = makeSampleQuestion({ explanation: null });
    const q3 = makeSampleQuestion({ explanation: "  Dịch nghĩa 3  " });

    expect(countQuestionsWithExplanation([q1, q2, q3])).toBe(2);

    const cleared = clearAllQuestionExplanations([q1, q2, q3]);
    expect(countQuestionsWithExplanation(cleared)).toBe(0);
    expect(cleared.every((q) => q.explanation === null)).toBe(true);
  });

  it("clears warning state when unchecking needs_review on a valid question", () => {
    const flagged = makeSampleQuestion({
      needs_review: true,
      confidence_level: "low",
      review_reason: "Thiếu thông tin",
      correct_answers: ["A"],
    });
    expect(needsQuestionReview(flagged)).toBe(true);

    const reviewed = setQuestionReviewStatus(flagged, false);
    expect(reviewed.needs_review).toBe(false);
    expect(reviewed.confidence_level).toBe("high");
    expect(reviewed.review_reason).toBeNull();
    expect(needsQuestionReview(reviewed)).toBe(false);
  });

  it("saves, loads, and clears editor draft in storage", () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };

    const q1 = makeSampleQuestion({ stem: "Câu đã sửa" });
    const saved = saveEditorDraft(fakeStorage, "job-123", {
      metadata: validMetadata,
      questions: [q1],
      savedAt: "2026-12-23T01:30:00.000Z",
    });
    expect(saved).toBe(true);

    const loaded = loadEditorDraft(fakeStorage, "job-123");
    expect(loaded).not.toBeNull();
    expect(loaded?.questions[0]?.stem).toBe("Câu đã sửa");

    clearEditorDraft(fakeStorage, "job-123");
    expect(loadEditorDraft(fakeStorage, "job-123")).toBeNull();
  });

  it("merges multiple split questions into one long_answer with sub_questions and supports sub_question CRUD", () => {
    const q1 = makeSampleQuestion({
      order_index: 1,
      question_type: "short_answer",
      stem: "a) Identify two problems in the current process.",
      options: [],
      correct_answers: ["No SLA tracking"],
      explanation: "Xác định hai vấn đề",
    });
    const q2 = makeSampleQuestion({
      order_index: 2,
      question_type: "short_answer",
      stem: "b) Propose two improvements.",
      options: [],
      correct_answers: ["Introduce ticketing and SLAs"],
      explanation: null,
    });
    const q3 = makeSampleQuestion({ order_index: 3 });

    const merged = mergeQuestionsIntoLongAnswer(
      [q1, q2, q3],
      [q1.local_id, q2.local_id],
      "Scenario: Support team lacks process.",
    );

    expect(merged).toHaveLength(2);
    const parent = merged[0]!;
    expect(parent.question_type).toBe("long_answer");
    expect(parent.context_text).toBe("Scenario: Support team lacks process.");
    expect(parent.sub_questions).toHaveLength(2);
    expect(parent.sub_questions[0]!.label).toBe("a");
    expect(parent.sub_questions[0]!.prompt).toBe(
      "Identify two problems in the current process.",
    );
    expect(parent.sub_questions[0]!.answer).toBe("No SLA tracking");
    expect(parent.sub_questions[1]!.label).toBe("b");
    expect(merged[1]!.order_index).toBe(2);

    let updated = addSubQuestionItem(parent);
    expect(updated.sub_questions).toHaveLength(3);
    expect(updated.sub_questions[2]!.label).toBe("c");

    updated = updateSubQuestionItem(updated, 2, {
      prompt: "Define metrics.",
      answer: "MTTR and CSAT",
    });
    expect(updated.sub_questions[2]!.answer).toBe("MTTR and CSAT");

    updated = removeSubQuestionItem(updated, 1);
    expect(updated.sub_questions).toHaveLength(2);
  });

  it("hides Scenario/sub_questions for non-long_answer and only shows them in long_answer when populated or toggled", () => {
    // Không bao giờ hiện cho short_answer hoặc single_choice
    expect(shouldShowScenarioEditor("short_answer", "Some text", true)).toBe(
      false,
    );
    expect(shouldShowScenarioEditor("single_choice", "Some text", true)).toBe(
      false,
    );
    expect(
      shouldShowSubQuestionsEditor("short_answer", [
        { label: "a", prompt: "P", answer: "A", translation: null },
      ]),
    ).toBe(false);

    // Với long_answer: chỉ hiện khi có dữ liệu hoặc khi user bấm mở (+ Thêm tình huống)
    expect(shouldShowScenarioEditor("long_answer", null, false)).toBe(false);
    expect(shouldShowScenarioEditor("long_answer", "   ", false)).toBe(false);
    expect(shouldShowScenarioEditor("long_answer", null, true)).toBe(true);
    expect(
      shouldShowScenarioEditor("long_answer", "Company X scenario...", false),
    ).toBe(true);

    // Đổi từ long_answer sang short_answer -> tự xóa context_text & sub_questions
    const longQ = makeSampleQuestion({
      question_type: "long_answer",
      options: [],
      correct_answers: ["Model answer"],
      context_text: "Scenario text",
      sub_questions: [
        { label: "a", prompt: "Sub A", answer: "Ans A", translation: null },
      ],
    });
    const switched = updateQuestionType(longQ, "short_answer");
    expect(switched.context_text).toBeNull();
    expect(switched.sub_questions).toEqual([]);
    expect(switched.correct_answers).toEqual(["Model answer"]);
  });

  it("computes single-source-of-truth validation state for long_answer with sub_questions and short_answer", () => {
    // 1. long_answer có correct_answers = [] nhưng đủ sub_questions[*].answer -> valid
    const validScenarioQ = makeSampleQuestion({
      question_type: "long_answer",
      options: [],
      correct_answers: [],
      needs_review: false,
      confidence_level: "high",
      context_text: "Company X scenario...",
      sub_questions: [
        { label: "a", prompt: "Prompt A", answer: "Answer A", translation: null },
        { label: "b", prompt: "Prompt B", answer: "Answer B", translation: null },
      ],
    });
    const state1 = getQuestionValidationState(validScenarioQ);
    expect(state1.status).toBe("valid");
    expect(state1.missingFields).toEqual([]);
    expect(needsQuestionReview(validScenarioQ)).toBe(false);

    // 2. long_answer có ý con b trống answer -> missing_answer với missingFields=['b']
    const missingSubQ = makeSampleQuestion({
      question_type: "long_answer",
      options: [],
      correct_answers: [],
      needs_review: false,
      confidence_level: "high",
      sub_questions: [
        { label: "a", prompt: "Prompt A", answer: "Answer A", translation: null },
        { label: "b", prompt: "Prompt B", answer: "   ", translation: null },
      ],
    });
    const state2 = getQuestionValidationState(missingSubQ);
    expect(state2.status).toBe("missing_answer");
    expect(state2.missingFields).toEqual(["b"]);
    expect(state2.message).toContain("b");

    // 3. short_answer trống correct_answers -> missing_answer
    const emptyShortQ = makeSampleQuestion({
      question_type: "short_answer",
      options: [],
      correct_answers: [],
      needs_review: false,
      confidence_level: "high",
    });
    const state3 = getQuestionValidationState(emptyShortQ);
    expect(state3.status).toBe("missing_answer");
    expect(state3.missingFields).toEqual(["correct_answers"]);
  });
});

describe("useQuizEditor filtering (needs_review & low confidence)", () => {
  it("filters questions needing review accurately", () => {
    const okQ = makeSampleQuestion({
      needs_review: false,
      confidence_level: "high",
      correct_answers: ["A"],
    });
    const lowConfQ = makeSampleQuestion({
      needs_review: false,
      confidence_level: "low",
      correct_answers: ["A"],
    });
    const noAnsQ = makeSampleQuestion({
      needs_review: false,
      confidence_level: "high",
      correct_answers: [],
    });
    const flaggedQ = makeSampleQuestion({
      needs_review: true,
      confidence_level: "medium",
      correct_answers: ["B"],
    });

    const list = [okQ, lowConfQ, noAnsQ, flaggedQ];

    expect(needsQuestionReview(okQ)).toBe(false);
    expect(needsQuestionReview(lowConfQ)).toBe(true);
    expect(needsQuestionReview(noAnsQ)).toBe(true);
    expect(needsQuestionReview(flaggedQ)).toBe(true);

    expect(countNeedsReviewQuestions(list)).toBe(3);
    expect(filterEditorQuestions(list, "all")).toHaveLength(4);
    expect(filterEditorQuestions(list, "needs_review")).toHaveLength(3);
  });
});

describe("useQuizEditor publish validation & storage path", () => {
  it("builds owner-scoped question-images storage path", () => {
    const path = buildQuestionImageStoragePath(
      "user-1",
      "quiz-9",
      "q-abc",
      "Hình vẽ đề 1.webp",
    );
    expect(path).toBe("user-1/quizzes/quiz-9/q-q-abc-Hinh-ve-de-1.webp");
  });

  it("blocks publish on missing title, empty questions, or empty stem", () => {
    const emptyTitleRes = validateBeforePublish(
      { ...validMetadata, title: "   " },
      [makeSampleQuestion()],
    );
    expect(emptyTitleRes.ok).toBe(false);
    if (!emptyTitleRes.ok) {
      expect(emptyTitleRes.needsConfirmation).toBe(false);
    }

    const noQuestionsRes = validateBeforePublish(validMetadata, []);
    expect(noQuestionsRes.ok).toBe(false);

    const emptyStemRes = validateBeforePublish(validMetadata, [
      makeSampleQuestion({ stem: "   " }),
    ]);
    expect(emptyStemRes.ok).toBe(false);
  });

  it("warns when questions are missing correct_answers and allows confirmed publish", () => {
    const q1 = makeSampleQuestion();
    const q2 = makeSampleQuestion({
      correct_answers: [],
      needs_review: false,
    });

    const firstAttempt = validateBeforePublish(validMetadata, [q1, q2], {
      allowMissingAnswers: false,
    });
    expect(firstAttempt.ok).toBe(false);
    if (!firstAttempt.ok) {
      expect(firstAttempt.needsConfirmation).toBe(true);
      expect(firstAttempt.missingAnswerIndices).toEqual([2]);
    }

    const confirmed = validateBeforePublish(validMetadata, [q1, q2], {
      allowMissingAnswers: true,
    });
    expect(confirmed.ok).toBe(true);
    if (confirmed.ok) {
      expect(confirmed.questions).toHaveLength(2);
      expect(confirmed.questions[1]!.needs_review).toBe(true);
      expect(confirmed.questions[1]!.confidence_level).toBe("low");
    }
  });

  it("passes Zod validation cleanly for complete quiz", () => {
    const result = validateBeforePublish(validMetadata, [makeSampleQuestion()]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.metadata.title).toBe("Đề ôn tập Giải tích");
      expect(result.questions[0]!.order_index).toBe(1);
      expect(result.missingAnswerIndices).toEqual([]);
    }
  });
});
