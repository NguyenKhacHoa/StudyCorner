import { z } from "zod";
import {
  ALL_QUESTION_TYPES,
  GradingStatusSchema,
  QUESTION_TYPE_LABELS,
  QuestionOptionSchema,
  QuestionTypeSchema,
  QuizModeSchema,
  SubQuestionGradeResultSchema,
  isOptionBasedQuestionType,
  type QuestionOption,
  type QuestionType,
  type QuizMode,
} from "@/types/quiz.schema";

export const PlayableSubQuestionSchema = z.object({
  label: z.string().min(1),
  prompt: z.string().min(1),
  answer: z.string().optional(),
  translation: z.string().nullable().optional(),
});
export type PlayableSubQuestion = z.infer<typeof PlayableSubQuestionSchema>;

export const PlayableQuestionSchema = z.object({
  id: z.string().uuid(),
  order_index: z.number().int().min(1),
  question_type: QuestionTypeSchema,
  stem: z.string().min(1),
  context_text: z.string().nullable().optional().default(null),
  sub_questions: z.array(PlayableSubQuestionSchema).optional().default([]),
  options: z.array(QuestionOptionSchema).default([]),
  correct_answers: z.array(z.string()).optional(),
  explanation: z.string().nullable().optional(),
  image_url: z.string().nullable().optional().default(null),
  source_page: z.number().int().min(1).nullable().optional().default(null),
});
export type PlayableQuestion = z.infer<typeof PlayableQuestionSchema>;

export function getSubQuestionAnswer(
  selectedAnswers: readonly string[],
  label: string,
): string {
  const prefix = `${label.trim()}::`;
  const found = selectedAnswers.find((entry) => entry.startsWith(prefix));
  return found ? found.slice(prefix.length) : "";
}

export function setSubQuestionAnswer(
  selectedAnswers: readonly string[],
  label: string,
  value: string,
): string[] {
  const prefix = `${label.trim()}::`;
  const rest = selectedAnswers.filter((entry) => !entry.startsWith(prefix));
  if (!value.trim()) {
    return rest;
  }
  return [...rest, `${prefix}${value}`];
}

export type QuestionCompletionStatus = "complete" | "partial" | "unanswered";

export interface QuestionCompletionState {
  status: QuestionCompletionStatus;
  missingSubLabels: string[];
  isUnsaved?: boolean;
}

const OPTION_PREFIX_RE = /^\s*[A-Za-z]\s*[.):-]\s*/;

/**
 * Loại bỏ tiền tố nhãn cũ ở đầu nội dung đáp án như "A. ", "B) ", "c: ", "D - ".
 */
export function stripOptionPrefix(text: string): string {
  return text.replace(OPTION_PREFIX_RE, "").trimStart();
}

/**
 * Bộ sinh số ngẫu nhiên giả định (deterministic Mulberry32) từ chuỗi seed
 * để xáo trộn đáp án ổn định theo (attempt_id + question_id), F5 không bị xáo lại.
 */
export function createSeededRng(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DisplayOption {
  id: string;
  original_label: string;
  display_label: string;
  content: string;
}

/**
 * Chuẩn hóa danh sách đáp án hiển thị:
 * - Tách sạch nhãn cũ ở đầu nội dung bằng `stripOptionPrefix`.
 * - Nếu bật `shuffle`, xáo trộn theo `seed` ổn định (`attempt_id + question_id`).
 * - Luôn gán `display_label` cố định A, B, C, D... theo thứ tự hiển thị từ trên xuống,
 *   nhưng giữ nguyên `id` (original_key) để gửi lên Backend chấm điểm.
 */
export function formatDisplayOptions(
  options: readonly QuestionOption[],
  config?: { shuffle?: boolean; seed?: string },
): DisplayOption[] {
  const base = [...options];
  const ordered =
    config?.shuffle && base.length >= 2
      ? shuffleArray(
          base,
          config.seed ? createSeededRng(config.seed) : Math.random,
        )
      : base;

  return ordered.map((opt, idx) => ({
    id: opt.id,
    original_label: opt.label,
    display_label: String.fromCharCode(65 + idx),
    content: stripOptionPrefix(opt.content),
  }));
}

export function isTextBasedQuestionType(type: QuestionType): boolean {
  return type === "short_answer" || type === "long_answer";
}

function areAnswerArraysEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  const left = (a ?? []).map((x) => x.trim()).filter((x) => x.length > 0);
  const right = (b ?? []).map((x) => x.trim()).filter((x) => x.length > 0);
  if (left.length !== right.length) {
    return false;
  }
  return left.every((val, idx) => val === right[idx]);
}

export function isQuestionAnswerDirty(
  question: PlayableQuestion | null,
  currentAnswers: readonly string[] | undefined,
  savedAnswersMap: Record<string, string[]> | undefined,
): boolean {
  if (!question || !isTextBasedQuestionType(question.question_type)) {
    return false;
  }
  const hasAnyText = (currentAnswers ?? []).some((e) => e.trim().length > 0);
  if (!hasAnyText) {
    return false;
  }
  if (!savedAnswersMap) {
    return false;
  }
  const saved = savedAnswersMap[question.id];
  return !areAnswerArraysEqual(currentAnswers, saved);
}

export function isQuestionAnswerSaved(
  question: PlayableQuestion | null,
  currentAnswers: readonly string[] | undefined,
  savedAnswersMap: Record<string, string[]> | undefined,
): boolean {
  if (!question || !isTextBasedQuestionType(question.question_type)) {
    return false;
  }
  const hasAnyText = (currentAnswers ?? []).some((e) => e.trim().length > 0);
  if (!hasAnyText || !savedAnswersMap) {
    return false;
  }
  const saved = savedAnswersMap[question.id];
  if (!saved || !saved.some((e) => e.trim().length > 0)) {
    return false;
  }
  return areAnswerArraysEqual(currentAnswers, saved);
}

export function getQuestionCompletionState(
  question: PlayableQuestion,
  selectedAnswers: readonly string[] | undefined,
  savedAnswersMap?: Record<string, string[]>,
): QuestionCompletionState {
  const answers = selectedAnswers ?? [];
  const subQuestions = question.sub_questions ?? [];

  // Trắc nghiệm: CHỈ có 2 trạng thái (Chưa làm | Đã làm đủ), không bao giờ có "Đang làm dở"
  if (!isTextBasedQuestionType(question.question_type)) {
    const hasNonEmpty = answers.some((entry) => entry.trim().length > 0);
    return {
      status: hasNonEmpty ? "complete" : "unanswered",
      missingSubLabels: [],
      isUnsaved: false,
    };
  }

  // Tự luận dài có ý con a, b, c, d
  if (question.question_type === "long_answer" && subQuestions.length > 0) {
    const missingSubLabels: string[] = [];
    let filledCount = 0;
    for (const sq of subQuestions) {
      const val = getSubQuestionAnswer(answers, sq.label);
      if (val.trim().length > 0) {
        filledCount += 1;
      } else {
        missingSubLabels.push(sq.label);
      }
    }
    if (filledCount === 0) {
      return savedAnswersMap
        ? { status: "unanswered", missingSubLabels, isUnsaved: false }
        : { status: "unanswered", missingSubLabels };
    }
    if (filledCount < subQuestions.length) {
      return savedAnswersMap
        ? { status: "partial", missingSubLabels, isUnsaved: true }
        : { status: "partial", missingSubLabels };
    }
    if (savedAnswersMap) {
      const isSaved = areAnswerArraysEqual(answers, savedAnswersMap[question.id]);
      return {
        status: isSaved ? "complete" : "partial",
        missingSubLabels: [],
        isUnsaved: !isSaved,
      };
    }
    return { status: "complete", missingSubLabels: [] };
  }

  // Trả lời ngắn hoặc Tự luận dài không có ý con
  const hasNonEmpty = answers.some((entry) => entry.trim().length > 0);
  if (!hasNonEmpty) {
    return savedAnswersMap
      ? { status: "unanswered", missingSubLabels: [], isUnsaved: false }
      : { status: "unanswered", missingSubLabels: [] };
  }
  if (savedAnswersMap) {
    const isSaved = areAnswerArraysEqual(answers, savedAnswersMap[question.id]);
    return {
      status: isSaved ? "complete" : "partial",
      missingSubLabels: [],
      isUnsaved: !isSaved,
    };
  }
  return { status: "complete", missingSubLabels: [] };
}

export interface IncompleteQuestionsSummary {
  unansweredQuestionIndices: number[];
  unsavedQuestionIndices: number[];
  incompleteSubQuestions: Record<number, string[]>;
  completeCount: number;
  partialCount: number;
}

export function computeIncompleteQuestions(
  questions: readonly PlayableQuestion[],
  answers: Record<string, string[]>,
  savedAnswersMap?: Record<string, string[]>,
): IncompleteQuestionsSummary {
  const unansweredQuestionIndices: number[] = [];
  const unsavedQuestionIndices: number[] = [];
  const incompleteSubQuestions: Record<number, string[]> = {};
  let completeCount = 0;
  let partialCount = 0;

  questions.forEach((q, idx) => {
    const state = getQuestionCompletionState(q, answers[q.id], savedAnswersMap);
    if (state.status === "complete") {
      completeCount += 1;
    } else {
      unansweredQuestionIndices.push(idx);
      if (state.status === "partial") {
        partialCount += 1;
        if (state.isUnsaved) {
          unsavedQuestionIndices.push(idx);
        }
      }
      if (state.missingSubLabels.length > 0) {
        incompleteSubQuestions[idx] = state.missingSubLabels;
      }
    }
  });

  return {
    unansweredQuestionIndices,
    unsavedQuestionIndices,
    incompleteSubQuestions,
    completeCount,
    partialCount,
  };
}

export type StudyShortcutAction =
  | { type: "none" }
  | { type: "blur_input" }
  | { type: "prev_question" }
  | { type: "next_question" }
  | { type: "save_and_check" }
  | { type: "toggle_flag" }
  | { type: "select_option"; optionIndex: number };

export interface ShortcutEventLike {
  key: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

export function resolveStudyKeyboardShortcut(
  event: ShortcutEventLike,
  context: {
    isTypingInInput: boolean;
    isOptionBasedQuestion: boolean;
    optionCount: number;
  },
): StudyShortcutAction {
  const key = event.key;
  const ctrlOrMeta = Boolean(event.ctrlKey || event.metaKey);
  const alt = Boolean(event.altKey);

  // Esc: thoát focus khỏi ô input/textarea
  if (key === "Escape" && context.isTypingInInput) {
    return { type: "blur_input" };
  }

  // Ctrl/Cmd + Enter: lưu câu trả lời (và chấm ngay ở Practice Mode)
  if (ctrlOrMeta && key === "Enter") {
    return { type: "save_and_check" };
  }

  // Alt + Left / Right: chuyển câu mọi lúc kể cả khi đang gõ
  if (alt && key === "ArrowLeft") {
    return { type: "prev_question" };
  }
  if (alt && key === "ArrowRight") {
    return { type: "next_question" };
  }

  // Các phím dưới đây KHÔNG hoạt động khi đang focus trong input/textarea
  if (context.isTypingInInput || ctrlOrMeta || alt) {
    return { type: "none" };
  }

  if (key === "ArrowLeft") {
    return { type: "prev_question" };
  }
  if (key === "ArrowRight") {
    return { type: "next_question" };
  }
  if (key.toLowerCase() === "f") {
    return { type: "toggle_flag" };
  }

  // 1-4 hoặc A-D: chọn nhanh đáp án trắc nghiệm theo thứ tự hiển thị
  if (context.isOptionBasedQuestion && context.optionCount > 0) {
    const lower = key.toLowerCase();
    let idx = -1;
    if (lower >= "1" && lower <= "9") {
      idx = Number.parseInt(lower, 10) - 1;
    } else if (lower >= "a" && lower <= "f") {
      idx = lower.charCodeAt(0) - 97;
    }
    if (idx >= 0 && idx < context.optionCount) {
      return { type: "select_option", optionIndex: idx };
    }
  }

  return { type: "none" };
}

export const StartQuizResponseSchema = z.object({
  attempt_id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  quiz_title: z.string(),
  mode: QuizModeSchema,
  time_limit_seconds: z.number().int().positive().nullable().optional().default(null),
  total_questions: z.number().int().min(0),
  quiz_total_questions: z.number().int().min(0).optional(),
  selected_question_types: z.array(QuestionTypeSchema).optional().default([]),
  started_at: z.string().datetime({ offset: true }),
  questions: z.array(PlayableQuestionSchema),
});
export type StartQuizResponse = z.infer<typeof StartQuizResponseSchema>;

export const GradedAnswerResultSchema = z.object({
  question_id: z.string().uuid(),
  selected_answers: z.array(z.string()),
  correct_answers: z.array(z.string()),
  is_correct: z.boolean(),
  grading_status: GradingStatusSchema.optional(),
  ai_feedback: z.string().nullable().optional().default(null),
  explanation: z.string().nullable().optional().default(null),
  sub_questions: z.array(PlayableSubQuestionSchema).optional().default([]),
  sub_results: z.array(SubQuestionGradeResultSchema).optional().default([]),
});
export type GradedAnswerResult = z.infer<typeof GradedAnswerResultSchema>;

export const SubmitAttemptResponseSchema = z.object({
  attempt_id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  mode: QuizModeSchema,
  total_questions: z.number().int().min(0),
  correct_count: z.number().int().min(0),
  score: z.number().min(0).max(100),
  duration_seconds: z.number().int().min(0),
  submitted_at: z.string().datetime({ offset: true }),
  results: z.array(GradedAnswerResultSchema),
});
export type SubmitAttemptResponse = z.infer<typeof SubmitAttemptResponseSchema>;

export const ExplainQuestionResponseSchema = z.object({
  question_id: z.string().uuid(),
  explanation: z.string().min(1),
  cached: z.boolean(),
});
export type ExplainQuestionResponse = z.infer<typeof ExplainQuestionResponseSchema>;

export interface QuizSessionConfig {
  mode: QuizMode;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  questionLimit: number | null;
  timeLimitMinutes: number | null;
}

export const AutosaveStateSchema = z.object({
  version: z.literal(1),
  attempt_id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  quiz_title: z.string(),
  mode: QuizModeSchema,
  time_limit_seconds: z.number().int().positive().nullable(),
  quiz_total_questions: z.number().int().min(0).optional(),
  selected_question_types: z.array(QuestionTypeSchema).optional(),
  started_at: z.string().datetime({ offset: true }),
  questions: z.array(PlayableQuestionSchema),
  answers: z.record(z.string(), z.array(z.string())),
  saved_answers: z.record(z.string(), z.array(z.string())).optional(),
  flagged_ids: z.array(z.string()),
  current_index: z.number().int().min(0),
  saved_at: z.string().datetime({ offset: true }),
});
export type AutosaveState = z.infer<typeof AutosaveStateSchema>;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function countQuestionsByType(
  questions: readonly { question_type: QuestionType }[],
): Record<QuestionType, number> {
  const counts: Record<QuestionType, number> = {
    single_choice: 0,
    multiple_choice: 0,
    true_false: 0,
    short_answer: 0,
    long_answer: 0,
  };
  for (const q of questions) {
    counts[q.question_type] += 1;
  }
  return counts;
}

export function getDefaultSelectedQuestionTypes(
  counts: Record<QuestionType, number>,
): QuestionType[] {
  return ALL_QUESTION_TYPES.filter((type) => counts[type] > 0);
}

/**
 * Suy ra nhãn bộ lọc loại câu hỏi hiển thị trên Top Bar khi đang làm bài
 * (giữ nguyên kể cả khi F5 reload dựa trên attempt questions + quiz_total_questions).
 */
export function computeActiveFilterLabel(params: {
  questions: readonly { question_type: QuestionType }[];
  attemptQuestionTypes?: readonly QuestionType[];
  quizTotalQuestions?: number | null;
  overviewTypeCounts?: Record<QuestionType, number> | null;
  isSpecificSubset?: boolean;
}): string | null {
  const {
    questions,
    attemptQuestionTypes,
    quizTotalQuestions,
    overviewTypeCounts,
    isSpecificSubset,
  } = params;

  if (isSpecificSubset || questions.length === 0) {
    return null;
  }

  const derivedSet = new Set<QuestionType>();
  if (attemptQuestionTypes && attemptQuestionTypes.length > 0) {
    for (const t of attemptQuestionTypes) {
      derivedSet.add(t);
    }
  } else {
    for (const q of questions) {
      derivedSet.add(q.question_type);
    }
  }

  const activeInAttempt = ALL_QUESTION_TYPES.filter((t) => derivedSet.has(t));
  if (activeInAttempt.length === 0) {
    return null;
  }

  const overviewActiveTypes = overviewTypeCounts
    ? ALL_QUESTION_TYPES.filter((t) => (overviewTypeCounts[t] ?? 0) > 0)
    : [];

  const isFilteredByTypes =
    overviewActiveTypes.length > 0
      ? activeInAttempt.length < overviewActiveTypes.length
      : typeof quizTotalQuestions === "number" &&
        quizTotalQuestions > 0 &&
        questions.length < quizTotalQuestions;

  if (!isFilteredByTypes) {
    return null;
  }

  return activeInAttempt.map((t) => QUESTION_TYPE_LABELS[t]).join(", ");
}

/**
 * Với câu trả lời ngắn / trả lời dài chưa nhập gì thì disable nút "Kiểm tra đáp án"
 * để tránh bấm nhầm bị chấm sai 0 điểm.
 */
export function canCheckPracticeAnswer(
  question: PlayableQuestion | null,
  selectedAnswers: readonly string[] | undefined,
): boolean {
  if (!question) {
    return false;
  }
  const answers = selectedAnswers ?? [];
  if (question.question_type === "short_answer") {
    return (answers[0] ?? "").trim().length > 0;
  }
  if (question.question_type === "long_answer") {
    if ((question.sub_questions?.length ?? 0) > 0) {
      return question.sub_questions.some(
        (sq) => getSubQuestionAnswer(answers, sq.label).trim().length > 0,
      );
    }
    return (answers[0] ?? "").trim().length > 0;
  }
  return true;
}

export function computeAvailableQuestionCount(
  counts: Record<QuestionType, number>,
  selectedTypes: readonly QuestionType[],
): number {
  const unique = new Set(selectedTypes);
  let total = 0;
  for (const type of unique) {
    total += counts[type] ?? 0;
  }
  return total;
}

export function hasOptionBasedQuestionTypes(
  selectedTypes: readonly QuestionType[],
): boolean {
  return selectedTypes.some((type) => isOptionBasedQuestionType(type));
}

export function clampQuestionLimit(
  currentLimit: number | null,
  availableCount: number,
): number | null {
  if (currentLimit === null) {
    return null;
  }
  if (availableCount <= 0) {
    return null;
  }
  return currentLimit > availableCount ? availableCount : currentLimit;
}

export function canStartQuizSession(
  selectedTypes: readonly QuestionType[],
  availableCount: number,
  isStarting: boolean,
): boolean {
  return !isStarting && selectedTypes.length > 0 && availableCount > 0;
}

export function shuffleArray<T>(
  items: readonly T[],
  rng: () => number = Math.random,
): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i]!;
    result[i] = result[j]!;
    result[j] = tmp;
  }
  return result;
}

export function prepareSessionQuestions(
  questions: readonly PlayableQuestion[],
  options: Pick<QuizSessionConfig, "shuffleQuestions" | "shuffleOptions" | "questionLimit">,
  rng: () => number = Math.random,
): PlayableQuestion[] {
  let prepared: PlayableQuestion[] = questions.map((q) => ({
    ...q,
    options: q.options.map((opt) => ({ ...opt })),
    correct_answers: q.correct_answers ? [...q.correct_answers] : undefined,
  }));

  if (options.shuffleQuestions) {
    prepared = shuffleArray(prepared, rng);
  }

  if (
    options.questionLimit !== null &&
    options.questionLimit > 0 &&
    options.questionLimit < prepared.length
  ) {
    prepared = prepared.slice(0, options.questionLimit);
  }

  if (options.shuffleOptions) {
    prepared = prepared.map((q) => {
      if (
        q.question_type === "short_answer" ||
        q.question_type === "long_answer" ||
        q.options.length < 2
      ) {
        return q;
      }
      const shuffledOpts: QuestionOption[] = shuffleArray(q.options, rng).map(
        (opt, idx) => ({
          ...opt,
          label: String.fromCharCode(65 + idx),
          content: stripOptionPrefix(opt.content),
        }),
      );
      return { ...q, options: shuffledOpts };
    });
  }

  return prepared;
}

export function buildAutosaveKey(quizId: string): string {
  return `studycorner:quiz-progress:${quizId}`;
}

export function saveQuizProgress(
  storage: StorageLike | null | undefined,
  quizId: string,
  state: AutosaveState,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(buildAutosaveKey(quizId), JSON.stringify(state));
  } catch {
    // Bỏ qua khi quota localStorage đầy (không làm gián đoạn bài làm)
  }
}

export function loadQuizProgress(
  storage: StorageLike | null | undefined,
  quizId: string,
): AutosaveState | null {
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(buildAutosaveKey(quizId));
    if (!raw) {
      return null;
    }
    const parsedJson: unknown = JSON.parse(raw);
    const parsed = AutosaveStateSchema.safeParse(parsedJson);
    if (!parsed.success || parsed.data.quiz_id !== quizId) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

export function clearQuizProgress(
  storage: StorageLike | null | undefined,
  quizId: string,
): void {
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(buildAutosaveKey(quizId));
  } catch {
    // Ignore storage removal errors
  }
}

export function extractWrongQuestionIdsFromResult(
  result: SubmitAttemptResponse,
): string[] {
  return result.results
    .filter((item) => !item.is_correct)
    .map((item) => item.question_id);
}

export interface WrongAnswerRecord {
  question_id: string;
  quiz_id: string;
  quiz_title: string;
  stem: string;
  question_type: QuestionType;
  answered_at: string;
}

export interface WeakQuestionSummary {
  question_id: string;
  quiz_id: string;
  quiz_title: string;
  stem: string;
  question_type: QuestionType;
  wrong_count: number;
  last_wrong_at: string;
}

export function aggregateWeakQuestions(
  records: readonly WrongAnswerRecord[],
): WeakQuestionSummary[] {
  const map = new Map<string, WeakQuestionSummary>();

  for (const rec of records) {
    const existing = map.get(rec.question_id);
    if (!existing) {
      map.set(rec.question_id, {
        question_id: rec.question_id,
        quiz_id: rec.quiz_id,
        quiz_title: rec.quiz_title,
        stem: rec.stem,
        question_type: rec.question_type,
        wrong_count: 1,
        last_wrong_at: rec.answered_at,
      });
    } else {
      existing.wrong_count += 1;
      if (rec.answered_at > existing.last_wrong_at) {
        existing.last_wrong_at = rec.answered_at;
      }
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    if (b.wrong_count !== a.wrong_count) {
      return b.wrong_count - a.wrong_count;
    }
    return b.last_wrong_at.localeCompare(a.last_wrong_at);
  });
}

export function buildRetryWrongUrl(quizId: string, questionIds: readonly string[]): string {
  const uniqueIds = Array.from(new Set(questionIds.filter((id) => id.trim().length > 0)));
  if (uniqueIds.length === 0) {
    return `/study/${encodeURIComponent(quizId)}`;
  }
  return `/study/${encodeURIComponent(quizId)}?retry=${encodeURIComponent(uniqueIds.join(","))}&mode=practice`;
}

export function formatDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}
