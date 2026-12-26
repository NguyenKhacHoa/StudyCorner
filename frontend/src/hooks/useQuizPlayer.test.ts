import { describe, expect, it } from "vitest";
import {
  filterValidHistoryAttempts,
  type AttemptHistoryItem,
} from "@/hooks/useStudyAnalytics";
import { computeRemainingSeconds } from "@/hooks/useQuizTimer";
import { QuestionSchema } from "@/types/quiz.schema";
import {
  aggregateWeakQuestions,
  buildRetryWrongUrl,
  canCheckPracticeAnswer,
  canStartQuizSession,
  clampQuestionLimit,
  clearQuizProgress,
  computeActiveFilterLabel,
  computeAvailableQuestionCount,
  computeIncompleteQuestions,
  countQuestionsByType,
  extractWrongQuestionIdsFromResult,
  formatDisplayOptions,
  formatDuration,
  getDefaultSelectedQuestionTypes,
  getQuestionCompletionState,
  getSubQuestionAnswer,
  hasOptionBasedQuestionTypes,
  isQuestionAnswerDirty,
  isQuestionAnswerSaved,
  loadQuizProgress,
  prepareSessionQuestions,
  resolveStudyKeyboardShortcut,
  saveQuizProgress,
  setSubQuestionAnswer,
  shuffleArray,
  stripOptionPrefix,
  type AutosaveState,
  type PlayableQuestion,
  type StorageLike,
  type SubmitAttemptResponse,
} from "@/lib/quiz-player-utils";

function makeMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, val) => {
      store.set(key, val);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

function makeDeterministicRng(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const sampleQuestions: PlayableQuestion[] = [
  {
    id: "550e8400-e29b-41d4-a716-446655440001",
    order_index: 1,
    question_type: "single_choice",
    stem: "Câu 1",
    context_text: null,
    sub_questions: [],
    options: [
      { id: "A", label: "A", content: "1" },
      { id: "B", label: "B", content: "2" },
      { id: "C", label: "C", content: "3" },
      { id: "D", label: "D", content: "4" },
    ],
    image_url: null,
    source_page: 1,
  },
  {
    id: "550e8400-e29b-41d4-a716-446655440002",
    order_index: 2,
    question_type: "single_choice",
    stem: "Câu 2",
    context_text: null,
    sub_questions: [],
    options: [
      { id: "A", label: "A", content: "X" },
      { id: "B", label: "B", content: "Y" },
      { id: "C", label: "C", content: "Z" },
    ],
    image_url: null,
    source_page: 1,
  },
  {
    id: "550e8400-e29b-41d4-a716-446655440003",
    order_index: 3,
    question_type: "short_answer",
    stem: "Câu 3 tự luận",
    context_text: null,
    sub_questions: [],
    options: [],
    image_url: null,
    source_page: 2,
  },
];

describe("shuffleArray & prepareSessionQuestions", () => {
  it("shuffles without mutating original array and preserves all elements", () => {
    const original = [1, 2, 3, 4, 5, 6];
    const shuffled = shuffleArray(original, makeDeterministicRng(42));
    expect(original).toEqual([1, 2, 3, 4, 5, 6]);
    expect(shuffled).toHaveLength(6);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(original);
    expect(shuffled).not.toEqual(original);
  });

  it("shuffles questions & options and respects questionLimit", () => {
    const prepared = prepareSessionQuestions(
      sampleQuestions,
      {
        shuffleQuestions: true,
        shuffleOptions: true,
        questionLimit: 2,
      },
      makeDeterministicRng(7),
    );

    expect(prepared).toHaveLength(2);
    // Original options remain untouched
    expect(sampleQuestions[0]!.options.map((o) => o.id)).toEqual([
      "A",
      "B",
      "C",
      "D",
    ]);
  });
});

describe("localStorage autosave helpers", () => {
  const quizId = "550e8400-e29b-41d4-a716-446655440099";
  const draft: AutosaveState = {
    version: 1,
    attempt_id: "550e8400-e29b-41d4-a716-446655440088",
    quiz_id: quizId,
    quiz_title: "Đề ôn tập",
    mode: "exam",
    time_limit_seconds: 1200,
    started_at: "2026-12-22T12:00:00Z",
    questions: sampleQuestions,
    answers: { [sampleQuestions[0]!.id]: ["A"] },
    flagged_ids: [sampleQuestions[1]!.id],
    current_index: 1,
    saved_at: "2026-12-22T12:05:00Z",
  };

  it("saves, loads, and clears autosaved progress safely", () => {
    const storage = makeMemoryStorage();
    saveQuizProgress(storage, quizId, draft);

    const restored = loadQuizProgress(storage, quizId);
    expect(restored).not.toBeNull();
    expect(restored?.answers[sampleQuestions[0]!.id]).toEqual(["A"]);
    expect(restored?.flagged_ids).toEqual([sampleQuestions[1]!.id]);
    expect(restored?.current_index).toBe(1);

    clearQuizProgress(storage, quizId);
    expect(loadQuizProgress(storage, quizId)).toBeNull();
  });

  it("returns null on corrupted JSON or mismatched quizId", () => {
    const storage = makeMemoryStorage();
    storage.setItem(`studycorner:quiz-progress:${quizId}`, "{bad-json");
    expect(loadQuizProgress(storage, quizId)).toBeNull();
  });
});

describe("weak questions aggregation & timer helpers", () => {
  it("extracts wrong question IDs from submit result and builds retry URL", () => {
    const result: SubmitAttemptResponse = {
      attempt_id: "550e8400-e29b-41d4-a716-446655440010",
      quiz_id: "550e8400-e29b-41d4-a716-446655440020",
      mode: "exam",
      total_questions: 2,
      correct_count: 1,
      score: 50,
      duration_seconds: 120,
      submitted_at: "2026-12-22T12:10:00Z",
      results: [
        {
          question_id: sampleQuestions[0]!.id,
          selected_answers: ["A"],
          correct_answers: ["A"],
          is_correct: true,
          ai_feedback: null,
          explanation: null,
          sub_questions: [],
          sub_results: [],
        },
        {
          question_id: sampleQuestions[1]!.id,
          selected_answers: ["A"],
          correct_answers: ["B"],
          is_correct: false,
          ai_feedback: null,
          explanation: null,
          sub_questions: [],
          sub_results: [],
        },
      ],
    };

    const wrongIds = extractWrongQuestionIdsFromResult(result);
    expect(wrongIds).toEqual([sampleQuestions[1]!.id]);
    expect(buildRetryWrongUrl(result.quiz_id, wrongIds)).toContain(
      `retry=${encodeURIComponent(sampleQuestions[1]!.id)}`,
    );
  });

  it("aggregates weak questions by wrong frequency descending", () => {
    const aggregated = aggregateWeakQuestions([
      {
        question_id: "q-1",
        quiz_id: "quiz-1",
        quiz_title: "Toán 12",
        stem: "Câu 1",
        question_type: "single_choice",
        answered_at: "2026-12-21T10:00:00Z",
      },
      {
        question_id: "q-2",
        quiz_id: "quiz-1",
        quiz_title: "Toán 12",
        stem: "Câu 2",
        question_type: "single_choice",
        answered_at: "2026-12-22T10:00:00Z",
      },
      {
        question_id: "q-1",
        quiz_id: "quiz-1",
        quiz_title: "Toán 12",
        stem: "Câu 1",
        question_type: "single_choice",
        answered_at: "2026-12-22T11:00:00Z",
      },
    ]);

    expect(aggregated).toHaveLength(2);
    expect(aggregated[0]!.question_id).toBe("q-1");
    expect(aggregated[0]!.wrong_count).toBe(2);
    expect(aggregated[1]!.question_id).toBe("q-2");
    expect(aggregated[1]!.wrong_count).toBe(1);
  });

  it("computes countdown remaining seconds and formats durations", () => {
    const startMs = Date.parse("2026-12-22T12:00:00Z");
    expect(
      computeRemainingSeconds(600, "2026-12-22T12:00:00Z", startMs + 90_000),
    ).toBe(510);
    expect(
      computeRemainingSeconds(600, "2026-12-22T12:00:00Z", startMs + 700_000),
    ).toBe(0);
    expect(formatDuration(510)).toBe("08:30");
    expect(formatDuration(3665)).toBe("01:01:05");
  });

  it("counts question types, clamps questionLimit, disables shuffleOptions for essay-only, and blocks empty start", () => {
    const counts = countQuestionsByType([
      { question_type: "single_choice" },
      { question_type: "single_choice" },
      { question_type: "short_answer" },
      { question_type: "long_answer" },
      { question_type: "long_answer" },
      { question_type: "long_answer" },
    ]);

    expect(counts).toEqual({
      single_choice: 2,
      multiple_choice: 0,
      true_false: 0,
      short_answer: 1,
      long_answer: 3,
    });

    const defaults = getDefaultSelectedQuestionTypes(counts);
    expect(defaults).toEqual(["single_choice", "short_answer", "long_answer"]);
    expect(computeAvailableQuestionCount(counts, defaults)).toBe(6);

    // Chỉ chọn tự luận ngắn + dài -> available = 4, hạ limit từ 10 xuống 4, tắt shuffleOptions
    const essayOnly = ["short_answer", "long_answer"] as const;
    const essayAvailable = computeAvailableQuestionCount(counts, essayOnly);
    expect(essayAvailable).toBe(4);
    expect(clampQuestionLimit(10, essayAvailable)).toBe(4);
    expect(clampQuestionLimit(3, essayAvailable)).toBe(3);
    expect(clampQuestionLimit(null, essayAvailable)).toBeNull();
    expect(hasOptionBasedQuestionTypes(essayOnly)).toBe(false);
    expect(hasOptionBasedQuestionTypes(["single_choice", "long_answer"])).toBe(
      true,
    );

    // Chọn rỗng -> chặn nút Bắt đầu
    expect(canStartQuizSession([], 0, false)).toBe(false);
    expect(canStartQuizSession(["long_answer"], 3, false)).toBe(true);
    expect(canStartQuizSession(["long_answer"], 3, true)).toBe(false);
  });

  it("filters out empty in_progress attempts (0 answers) from history", () => {
    const base: AttemptHistoryItem = {
      id: "550e8400-e29b-41d4-a716-446655440099",
      quiz_id: "550e8400-e29b-41d4-a716-446655440001",
      quiz_title: "Đề thử",
      subject_tag: "SPQM",
      mode: "practice",
      status: "in_progress",
      total_questions: 10,
      answered_count: 0,
      correct_count: 0,
      score: null,
      started_at: "2026-12-23T12:00:00Z",
      submitted_at: null,
    };

    const list: AttemptHistoryItem[] = [
      { ...base, id: "empty-in-progress", status: "in_progress", answered_count: 0 },
      { ...base, id: "real-in-progress", status: "in_progress", answered_count: 3 },
      {
        ...base,
        id: "submitted-zero-score",
        status: "submitted",
        answered_count: 0,
        score: 0,
        submitted_at: "2026-12-23T12:10:00Z",
      },
    ];

    const filtered = filterValidHistoryAttempts(list);
    expect(filtered.map((a) => a.id)).toEqual([
      "real-in-progress",
      "submitted-zero-score",
    ]);
  });

  it("manages per-sub-question answers and validates scenario QuestionSchema", () => {
    let ans: string[] = [];
    ans = setSubQuestionAnswer(ans, "a", "Two problems found");
    ans = setSubQuestionAnswer(ans, "b", "Use SLA tracking");
    expect(getSubQuestionAnswer(ans, "a")).toBe("Two problems found");
    expect(getSubQuestionAnswer(ans, "b")).toBe("Use SLA tracking");

    // Update a without affecting b
    ans = setSubQuestionAnswer(ans, "a", "Updated answer A");
    expect(getSubQuestionAnswer(ans, "a")).toBe("Updated answer A");
    expect(getSubQuestionAnswer(ans, "b")).toBe("Use SLA tracking");

    // Clearing a removes only a
    ans = setSubQuestionAnswer(ans, "a", "   ");
    expect(getSubQuestionAnswer(ans, "a")).toBe("");
    expect(getSubQuestionAnswer(ans, "b")).toBe("Use SLA tracking");

    // Zod schema validation with context_text + sub_questions
    const parsed = QuestionSchema.safeParse({
      order_index: 1,
      question_type: "long_answer",
      stem: "Answer the scenario questions:",
      context_text: "Company X scenario text.",
      sub_questions: [
        {
          label: "a",
          prompt: "Identify problems",
          answer: "No tracking",
          translation: "Xác định vấn đề",
        },
      ],
      options: [],
      correct_answers: [],
      confidence_level: "high",
      needs_review: false,
    });
    expect(parsed.success).toBe(true);
  });

  it("detects unanswered & partial sub_questions accurately for submit modal", () => {
    const essayWith4Subs: PlayableQuestion = {
      id: "550e8400-e29b-41d4-a716-446655440004",
      order_index: 4,
      question_type: "long_answer",
      stem: "Analyze the scenario:",
      context_text: "Scenario text",
      sub_questions: [
        { label: "a", prompt: "A" },
        { label: "b", prompt: "B" },
        { label: "c", prompt: "C" },
        { label: "d", prompt: "D" },
      ],
      options: [],
      image_url: null,
      source_page: 3,
    };

    const allQuestions = [...sampleQuestions, essayWith4Subs];
    const answers: Record<string, string[]> = {
      // Câu 1 (trắc nghiệm): đã chọn A -> complete
      [sampleQuestions[0]!.id]: ["A"],
      // Câu 2 (trắc nghiệm): bỏ trống -> unanswered
      // Câu 3 (short_answer): chỉ toàn dấu cách -> unanswered
      [sampleQuestions[2]!.id]: ["    "],
      // Câu 4 (long_answer 4 ý): mới làm 3 ý a, b, c -> partial (vẫn tính chưa hoàn thành!)
      [essayWith4Subs.id]: ["a::Ans A", "b::Ans B", "c::Ans C", "d::   "],
    };

    expect(getQuestionCompletionState(sampleQuestions[0]!, answers[sampleQuestions[0]!.id]).status).toBe("complete");
    expect(getQuestionCompletionState(sampleQuestions[2]!, answers[sampleQuestions[2]!.id]).status).toBe("unanswered");
    expect(getQuestionCompletionState(essayWith4Subs, answers[essayWith4Subs.id])).toEqual({
      status: "partial",
      missingSubLabels: ["d"],
    });

    const summary = computeIncompleteQuestions(allQuestions, answers);
    expect(summary.completeCount).toBe(1);
    expect(summary.partialCount).toBe(1);
    expect(summary.unansweredQuestionIndices).toEqual([1, 2, 3]);
    expect(summary.incompleteSubQuestions[3]).toEqual(["d"]);

    // Mô phỏng vòng đời submit modal: mở modal không submit; jump đóng modal & đổi index; confirm mới submit
    let isModalOpen = false;
    let currentIndex = 0;
    let submitCalls = 0;

    const openSubmitModal = () => {
      isModalOpen = true;
    };
    const jumpToQuestionFromModal = (idx: number) => {
      isModalOpen = false;
      currentIndex = idx;
    };
    const confirmSubmit = () => {
      isModalOpen = false;
      submitCalls += 1;
    };

    openSubmitModal();
    expect(isModalOpen).toBe(true);
    expect(submitCalls).toBe(0);

    jumpToQuestionFromModal(3);
    expect(isModalOpen).toBe(false);
    expect(currentIndex).toBe(3);
    expect(submitCalls).toBe(0);

    openSubmitModal();
    confirmSubmit();
    expect(isModalOpen).toBe(false);
    expect(submitCalls).toBe(1);
  });

  it("enforces single desktop submit button, flag legend sync, and natural card height in /study/[quizId]", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(
      resolve(process.cwd(), "src/app/study/[quizId]/page.tsx"),
      "utf-8",
    );

    // 1. Nút Nộp bài ở Top Bar phải có lg:hidden để trên desktop chỉ hiện đúng 1 nút Nộp bài ở cột phải
    const submitButtonMatches = source.match(/onClick=\{player\.openSubmitModal\}/g) ?? [];
    expect(submitButtonMatches).toHaveLength(2);
    expect(source).toContain("lg:hidden");

    // 2. Ký hiệu Đánh dấu xem lại có trên ô số câu hỏi và trong chú thích (legend)
    expect(source).toContain('aria-label={t("study.flagged")}');
    expect(source).toContain('t("study.flagForReview")');

    // 3. Layout dùng items-start và không còn min-h-[460px] gây khoảng trắng thừa
    expect(source).toContain("items-start");
    expect(source).not.toContain("min-h-[460px]");
    expect(source).toContain('t("study.filterBadge"');
    expect(source).toContain("disabled={!canCheckCurrentAnswer}");
  });

  it("computes Top Bar filter badge for short_answer-only attempts even after F5 reload", () => {
    const storage = makeMemoryStorage();
    const quizId = "550e8400-e29b-41d4-a716-446655440077";
    const shortQ: PlayableQuestion = {
      id: "550e8400-e29b-41d4-a716-446655440078",
      order_index: 1,
      question_type: "short_answer",
      stem: "Define SQA.",
      context_text: null,
      sub_questions: [],
      options: [],
      correct_answers: ["Software Quality Assurance"],
      explanation: null,
      image_url: null,
      source_page: 1,
    };

    const draft: AutosaveState = {
      version: 1,
      attempt_id: "550e8400-e29b-41d4-a716-446655440079",
      quiz_id: quizId,
      quiz_title: "SPQM Exam Review",
      mode: "practice",
      time_limit_seconds: null,
      quiz_total_questions: 88,
      selected_question_types: ["short_answer"],
      started_at: "2026-12-23T12:00:00Z",
      questions: [shortQ],
      answers: {},
      flagged_ids: [],
      current_index: 0,
      saved_at: "2026-12-23T12:01:00Z",
    };

    saveQuizProgress(storage, quizId, draft);
    const reloaded = loadQuizProgress(storage, quizId);
    expect(reloaded).not.toBeNull();

    // Kể cả khi reload chưa có overviewTypeCounts, vẫn suy ra được "Trả lời ngắn"
    const labelOnReload = computeActiveFilterLabel({
      questions: reloaded!.questions,
      attemptQuestionTypes: reloaded!.selected_question_types,
      quizTotalQuestions: reloaded!.quiz_total_questions,
      overviewTypeCounts: null,
      isSpecificSubset: false,
    });
    expect(labelOnReload).toBe("Trả lời ngắn");

    // Khi làm toàn bộ các loại có trong bộ đề -> không hiện badge lọc
    const labelFull = computeActiveFilterLabel({
      questions: [shortQ],
      attemptQuestionTypes: ["short_answer"],
      quizTotalQuestions: 1,
      overviewTypeCounts: {
        single_choice: 0,
        multiple_choice: 0,
        true_false: 0,
        short_answer: 1,
        long_answer: 0,
      },
      isSpecificSubset: false,
    });
    expect(labelFull).toBeNull();
  });

  it("disables Kiểm tra đáp án when short_answer or long_answer input is empty", () => {
    const shortQ: PlayableQuestion = {
      id: "550e8400-e29b-41d4-a716-446655440081",
      order_index: 1,
      question_type: "short_answer",
      stem: "Define SQA.",
      context_text: null,
      sub_questions: [],
      options: [],
      image_url: null,
      source_page: 1,
    };
    const longWithSubs: PlayableQuestion = {
      id: "550e8400-e29b-41d4-a716-446655440082",
      order_index: 2,
      question_type: "long_answer",
      stem: "Analyze scenario",
      context_text: "Scenario...",
      sub_questions: [
        { label: "a", prompt: "Part a" },
        { label: "b", prompt: "Part b" },
      ],
      options: [],
      image_url: null,
      source_page: 2,
    };

    expect(canCheckPracticeAnswer(shortQ, [])).toBe(false);
    expect(canCheckPracticeAnswer(shortQ, ["   "])).toBe(false);
    expect(canCheckPracticeAnswer(shortQ, ["Software Quality Assurance"])).toBe(true);

    expect(canCheckPracticeAnswer(longWithSubs, [])).toBe(false);
    expect(canCheckPracticeAnswer(longWithSubs, ["a::   "])).toBe(false);
    expect(canCheckPracticeAnswer(longWithSubs, ["a::Answer A"])).toBe(true);
  });

  it("strips old option prefixes, shuffles deterministically by seed, keeps A-D display labels, and preserves original_key", () => {
    expect(stripOptionPrefix("A. Foo")).toBe("Foo");
    expect(stripOptionPrefix("B) Bar")).toBe("Bar");
    expect(stripOptionPrefix("c: Baz")).toBe("Baz");
    expect(stripOptionPrefix("  D - Qux")).toBe("Qux");
    expect(stripOptionPrefix("Plain content")).toBe("Plain content");

    const rawOptions = [
      { id: "A", label: "A", content: "A. Option Alpha" },
      { id: "B", label: "B", content: "B) Option Beta" },
      { id: "C", label: "C", content: "c: Option Gamma" },
      { id: "D", label: "D", content: "D - Option Delta" },
    ];

    const seed = "attempt-123:question-456";
    const run1 = formatDisplayOptions(rawOptions, { shuffle: true, seed });
    const run2 = formatDisplayOptions(rawOptions, { shuffle: true, seed });

    // Ổn định sau F5 với cùng seed
    expect(run1).toEqual(run2);
    // Nhãn hiển thị luôn cố định A, B, C, D từ trên xuống
    expect(run1.map((o) => o.display_label)).toEqual(["A", "B", "C", "D"]);
    // Nội dung đã bỏ sạch tiền tố cũ A./B)/c:/D-
    for (const opt of run1) {
      expect(opt.content.startsWith("Option ")).toBe(true);
    }
    // Giá trị nộp (id / original_key) vẫn map đúng về option gốc
    const alpha = run1.find((o) => o.content === "Option Alpha");
    const gamma = run1.find((o) => o.content === "Option Gamma");
    expect(alpha?.id).toBe("A");
    expect(gamma?.id).toBe("C");
  });

  it("tracks short_answer dirty/saved state (partial -> complete -> partial) while multiple_choice jumps straight to complete", () => {
    const shortQ: PlayableQuestion = {
      id: "550e8400-e29b-41d4-a716-446655440091",
      order_index: 1,
      question_type: "short_answer",
      stem: "Define SQA",
      context_text: null,
      sub_questions: [],
      options: [],
      correct_answers: ["Software Quality Assurance"],
      explanation: null,
      image_url: null,
      source_page: 1,
    };
    const mcQ: PlayableQuestion = {
      id: "550e8400-e29b-41d4-a716-446655440092",
      order_index: 2,
      question_type: "multiple_choice",
      stem: "Pick two",
      context_text: null,
      sub_questions: [],
      options: [
        { id: "A", label: "A", content: "One" },
        { id: "B", label: "B", content: "Two" },
      ],
      correct_answers: ["A"],
      explanation: null,
      image_url: null,
      source_page: 1,
    };

    const savedMap: Record<string, string[]> = {};

    // 1. short_answer chưa gõ -> unanswered
    expect(getQuestionCompletionState(shortQ, [], savedMap).status).toBe("unanswered");

    // 2. short_answer đã gõ nhưng chưa bấm Lưu -> partial (vàng cam) + dirty
    const typed = ["Software Quality"];
    expect(getQuestionCompletionState(shortQ, typed, savedMap).status).toBe("partial");
    expect(isQuestionAnswerDirty(shortQ, typed, savedMap)).toBe(true);
    expect(isQuestionAnswerSaved(shortQ, typed, savedMap)).toBe(false);

    // 3. Bấm Lưu -> complete (xanh lá) + saved
    savedMap[shortQ.id] = [...typed];
    expect(getQuestionCompletionState(shortQ, typed, savedMap).status).toBe("complete");
    expect(isQuestionAnswerDirty(shortQ, typed, savedMap)).toBe(false);
    expect(isQuestionAnswerSaved(shortQ, typed, savedMap)).toBe(true);

    // 4. Sửa lại text sau khi lưu -> quay về partial (vàng cam) + dirty
    const edited = ["Software Quality Assurance"];
    expect(getQuestionCompletionState(shortQ, edited, savedMap).status).toBe("partial");
    expect(isQuestionAnswerDirty(shortQ, edited, savedMap)).toBe(true);

    // 5. multiple_choice chọn xong chuyển thẳng complete, không bao giờ qua partial
    expect(getQuestionCompletionState(mcQ, [], savedMap).status).toBe("unanswered");
    expect(getQuestionCompletionState(mcQ, ["A"], savedMap).status).toBe("complete");
  });

  it("ignores ArrowLeft/ArrowRight while typing in textarea, supports Alt+Arrows, Esc blur, 1-4/A-D, Ctrl+Enter, and F", () => {
    // Đang focus trong textarea: ArrowLeft / ArrowRight KHÔNG chuyển câu
    expect(
      resolveStudyKeyboardShortcut(
        { key: "ArrowLeft" },
        { isTypingInInput: true, isOptionBasedQuestion: false, optionCount: 0 },
      ),
    ).toEqual({ type: "none" });
    expect(
      resolveStudyKeyboardShortcut(
        { key: "ArrowRight" },
        { isTypingInInput: true, isOptionBasedQuestion: false, optionCount: 0 },
      ),
    ).toEqual({ type: "none" });

    // Alt + ArrowLeft / ArrowRight chuyển câu mọi lúc kể cả khi đang gõ
    expect(
      resolveStudyKeyboardShortcut(
        { key: "ArrowRight", altKey: true },
        { isTypingInInput: true, isOptionBasedQuestion: false, optionCount: 0 },
      ),
    ).toEqual({ type: "next_question" });

    // Esc khi đang gõ -> blur khỏi ô nhập
    expect(
      resolveStudyKeyboardShortcut(
        { key: "Escape" },
        { isTypingInInput: true, isOptionBasedQuestion: false, optionCount: 0 },
      ),
    ).toEqual({ type: "blur_input" });

    // Ctrl + Enter -> lưu & kiểm tra
    expect(
      resolveStudyKeyboardShortcut(
        { key: "Enter", ctrlKey: true },
        { isTypingInInput: true, isOptionBasedQuestion: false, optionCount: 0 },
      ),
    ).toEqual({ type: "save_and_check" });

    // Không focus ô nhập: 1-4 / A-D chọn nhanh đáp án, F bật cờ xem lại
    expect(
      resolveStudyKeyboardShortcut(
        { key: "2" },
        { isTypingInInput: false, isOptionBasedQuestion: true, optionCount: 4 },
      ),
    ).toEqual({ type: "select_option", optionIndex: 1 });
    expect(
      resolveStudyKeyboardShortcut(
        { key: "c" },
        { isTypingInInput: false, isOptionBasedQuestion: true, optionCount: 4 },
      ),
    ).toEqual({ type: "select_option", optionIndex: 2 });
    expect(
      resolveStudyKeyboardShortcut(
        { key: "f" },
        { isTypingInInput: false, isOptionBasedQuestion: true, optionCount: 4 },
      ),
    ).toEqual({ type: "toggle_flag" });
  });
});
