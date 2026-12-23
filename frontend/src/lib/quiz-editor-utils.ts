import { z } from "zod";
import { sanitizeStorageFileName } from "@/lib/extraction-utils";
import {
  ConfidenceLevelSchema,
  QuestionOptionSchema,
  QuestionSchema,
  QuestionTypeSchema,
  QuizModeSchema,
  SubQuestionSchema,
  type ConfidenceLevel,
  type Question,
  type QuestionOption,
  type QuestionType,
  type QuizMode,
  type SubQuestion,
} from "@/types/quiz.schema";

export const QUESTION_IMAGES_BUCKET = "question-images";
export const SIGNED_IMAGE_URL_TTL_SECONDS = 600;

export type EditorFilter = "all" | "needs_review";
export type EditorSourceMode = "extraction_job" | "quiz";

export interface EditorQuestion extends Question {
  local_id: string;
  db_id: string | null;
  preview_image_url: string | null;
}

export const QuizMetadataFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tiêu đề bộ đề.")
    .max(200, "Tiêu đề bộ đề tối đa 200 ký tự."),
  subject_tag: z
    .string()
    .trim()
    .max(80, "Nhãn môn học tối đa 80 ký tự.")
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  description: z
    .string()
    .trim()
    .max(1000, "Mô tả tối đa 1000 ký tự.")
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  default_time_limit: z
    .number()
    .int("Thời gian làm bài phải là số nguyên (giây).")
    .positive("Thời gian làm bài phải lớn hơn 0 giây.")
    .nullable()
    .optional()
    .default(null),
  mode_default: QuizModeSchema.default("practice"),
});

export interface QuizMetadataState {
  title: string;
  subject_tag: string;
  description: string;
  default_time_limit: number | null;
  mode_default: QuizMode;
}

export type ValidatedQuizMetadata = z.infer<typeof QuizMetadataFormSchema>;

export const DbQuizRowSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid(),
  title: z.string(),
  subject_tag: z.string().nullable().optional().default(null),
  description: z.string().nullable().optional().default(null),
  default_time_limit: z.number().int().positive().nullable().optional().default(null),
  mode_default: QuizModeSchema,
});

export const DbQuestionRowSchema = z.object({
  id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  order_index: z.number().int().min(1),
  question_type: QuestionTypeSchema,
  stem: z.string(),
  context_text: z.string().nullable().optional().default(null),
  sub_questions: z.array(SubQuestionSchema).optional().default([]),
  options: z.array(QuestionOptionSchema).default([]),
  correct_answers: z.array(z.string()).default([]),
  explanation: z.string().nullable().optional().default(null),
  image_url: z.string().nullable().optional().default(null),
  source_page: z.number().int().min(1).nullable().optional().default(null),
  confidence_level: ConfidenceLevelSchema.default("high"),
  needs_review: z.boolean().default(false),
  review_reason: z.string().nullable().optional().default(null),
});

let localIdCounter = 0;

export function generateLocalQuestionId(): string {
  localIdCounter += 1;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `q-local-${Date.now()}-${localIdCounter}`;
}

export function reindexQuestions(questions: EditorQuestion[]): EditorQuestion[] {
  return questions.map((q, index) => ({
    ...q,
    order_index: index + 1,
  }));
}

export function createEmptyQuestion(orderIndex: number): EditorQuestion {
  return {
    local_id: generateLocalQuestionId(),
    db_id: null,
    preview_image_url: null,
    order_index: Math.max(1, orderIndex),
    question_type: "single_choice",
    stem: "",
    context_text: null,
    sub_questions: [],
    options: [
      { id: "A", label: "A", content: "" },
      { id: "B", label: "B", content: "" },
      { id: "C", label: "C", content: "" },
      { id: "D", label: "D", content: "" },
    ],
    correct_answers: [],
    explanation: null,
    image_url: null,
    source_page: null,
    confidence_level: "high",
    needs_review: true,
    review_reason: "Câu hỏi mới tạo, cần nhập nội dung và chọn đáp án đúng.",
  };
}

export function toEditorQuestion(
  question: Question,
  extras?: { db_id?: string | null; preview_image_url?: string | null },
): EditorQuestion {
  return {
    ...question,
    context_text: question.context_text ?? null,
    sub_questions: (question.sub_questions ?? []).map((sq) => ({ ...sq })),
    options: question.options.map((opt) => ({ ...opt })),
    correct_answers: [...question.correct_answers],
    local_id: generateLocalQuestionId(),
    db_id: extras?.db_id ?? null,
    preview_image_url: extras?.preview_image_url ?? null,
  };
}

export function isOpenEndedQuestionType(type: QuestionType): boolean {
  return type === "short_answer" || type === "long_answer";
}

export function shouldShowScenarioEditor(
  questionType: QuestionType,
  contextText: string | null | undefined,
  isExpanded: boolean,
): boolean {
  if (questionType !== "long_answer") {
    return false;
  }
  return Boolean(contextText?.trim()) || isExpanded;
}

export function shouldShowSubQuestionsEditor(
  questionType: QuestionType,
  subQuestions: readonly SubQuestion[] | undefined,
): boolean {
  return questionType === "long_answer" && (subQuestions?.length ?? 0) > 0;
}

export type QuestionValidationStatus =
  | "valid"
  | "needs_review"
  | "missing_answer";

export interface QuestionValidationState {
  status: QuestionValidationStatus;
  missingFields: string[];
  message?: string;
}

export function getQuestionValidationState(
  question: Pick<
    EditorQuestion,
    | "needs_review"
    | "confidence_level"
    | "correct_answers"
    | "question_type"
    | "options"
    | "sub_questions"
    | "review_reason"
  >,
): QuestionValidationState {
  if (question.question_type === "long_answer") {
    const subQuestions = question.sub_questions ?? [];
    if (subQuestions.length > 0) {
      const missingLabels: string[] = [];
      subQuestions.forEach((sq, index) => {
        if (!sq.answer.trim()) {
          missingLabels.push(sq.label.trim() || String(index + 1));
        }
      });
      if (missingLabels.length > 0) {
        return {
          status: "missing_answer",
          missingFields: missingLabels,
          message: `Thiếu đáp án ở ý ${missingLabels.join(", ")}`,
        };
      }
    } else {
      const hasAnswer = question.correct_answers.some((a) => a.trim().length > 0);
      if (!hasAnswer) {
        return {
          status: "missing_answer",
          missingFields: ["correct_answers"],
          message: "Chưa nhập đáp án mẫu",
        };
      }
    }
  } else if (question.question_type === "short_answer") {
    const hasAnswer = question.correct_answers.some((a) => a.trim().length > 0);
    if (!hasAnswer) {
      return {
        status: "missing_answer",
        missingFields: ["correct_answers"],
        message: "Chưa nhập đáp án đúng",
      };
    }
  } else {
    if (question.options.length < 2) {
      return {
        status: "missing_answer",
        missingFields: ["options"],
        message: "Cần ít nhất 2 lựa chọn",
      };
    }
    const optionIds = new Set(question.options.map((o) => o.id));
    const hasValidCorrect = question.correct_answers.some((a) =>
      optionIds.has(a),
    );
    if (!hasValidCorrect) {
      return {
        status: "missing_answer",
        missingFields: ["correct_answers"],
        message: "Chưa chọn đáp án đúng",
      };
    }
  }

  if (question.needs_review || question.confidence_level === "low") {
    return {
      status: "needs_review",
      missingFields: [],
      message: question.review_reason?.trim() || "Cần kiểm tra lại",
    };
  }

  return {
    status: "valid",
    missingFields: [],
  };
}

export function needsQuestionReview(
  question: Pick<
    EditorQuestion,
    | "needs_review"
    | "confidence_level"
    | "correct_answers"
    | "question_type"
    | "options"
    | "sub_questions"
    | "review_reason"
  >,
): boolean {
  return getQuestionValidationState(question).status !== "valid";
}

export function countQuestionsWithExplanation(
  questions: Pick<EditorQuestion, "explanation">[],
): number {
  return questions.reduce(
    (count, q) => count + (q.explanation?.trim() ? 1 : 0),
    0,
  );
}

export function nextSubQuestionLabel(existing: readonly SubQuestion[]): string {
  const used = new Set(existing.map((sq) => sq.label.trim().toLowerCase()));
  for (let code = 97; code <= 122; code += 1) {
    const letter = String.fromCharCode(code);
    if (!used.has(letter)) {
      return letter;
    }
  }
  return `y${existing.length + 1}`;
}

export function addSubQuestionItem(question: EditorQuestion): EditorQuestion {
  const current = question.sub_questions ?? [];
  const label = nextSubQuestionLabel(current);
  return {
    ...question,
    sub_questions: [
      ...current,
      { label, prompt: "", answer: "", translation: null },
    ],
  };
}

export function updateSubQuestionItem(
  question: EditorQuestion,
  index: number,
  patch: Partial<SubQuestion>,
): EditorQuestion {
  const current = question.sub_questions ?? [];
  return {
    ...question,
    sub_questions: current.map((sq, i) =>
      i === index ? { ...sq, ...patch } : sq,
    ),
  };
}

export function removeSubQuestionItem(
  question: EditorQuestion,
  index: number,
): EditorQuestion {
  const current = question.sub_questions ?? [];
  return {
    ...question,
    sub_questions: current.filter((_, i) => i !== index),
  };
}

function stripLeadingSubPrefix(text: string): string {
  return text.replace(/^(?:\(?[a-z]\)|[a-z]\.)\s+/i, "").trim();
}

export function mergeQuestionsIntoLongAnswer(
  questions: EditorQuestion[],
  selectedLocalIds: readonly string[],
  overrideContextText?: string,
): EditorQuestion[] {
  const selectedSet = new Set(selectedLocalIds);
  const selected = questions.filter((q) => selectedSet.has(q.local_id));
  if (selected.length < 2) {
    return questions;
  }

  const firstIndex = questions.findIndex((q) => selectedSet.has(q.local_id));
  const firstQuestion = selected[0]!;
  const existingContext =
    overrideContextText ??
    selected.find((q) => q.context_text?.trim())?.context_text ??
    "";

  const mergedSubQuestions: SubQuestion[] = [];
  for (const item of selected) {
    if (item.sub_questions && item.sub_questions.length > 0) {
      for (const sq of item.sub_questions) {
        mergedSubQuestions.push({
          label: nextSubQuestionLabel(mergedSubQuestions),
          prompt: sq.prompt,
          answer: sq.answer,
          translation: sq.translation ?? null,
        });
      }
    } else {
      mergedSubQuestions.push({
        label: nextSubQuestionLabel(mergedSubQuestions),
        prompt: stripLeadingSubPrefix(item.stem) || item.stem.trim(),
        answer: item.correct_answers.join("\n").trim(),
        translation: item.explanation?.trim() || null,
      });
    }
  }

  const mergedQuestion: EditorQuestion = {
    local_id: generateLocalQuestionId(),
    db_id: null,
    preview_image_url: firstQuestion.preview_image_url,
    order_index: firstIndex + 1,
    question_type: "long_answer",
    stem: "Phân tích tình huống và trả lời các ý sau:",
    context_text: existingContext,
    sub_questions: mergedSubQuestions,
    options: [],
    correct_answers: [],
    explanation: null,
    image_url: firstQuestion.image_url,
    source_page: firstQuestion.source_page,
    confidence_level: "medium",
    needs_review: true,
    review_reason:
      "Đã gộp thành câu tự luận có tình huống — vui lòng bổ sung nội dung Scenario và kiểm tra đáp án các ý con.",
  };

  const nextList: EditorQuestion[] = [];
  let inserted = false;
  for (const q of questions) {
    if (selectedSet.has(q.local_id)) {
      if (!inserted) {
        nextList.push(mergedQuestion);
        inserted = true;
      }
    } else {
      nextList.push(q);
    }
  }

  return reindexQuestions(nextList);
}

export function clearAllQuestionExplanations(
  questions: EditorQuestion[],
): EditorQuestion[] {
  return questions.map((q) =>
    q.explanation !== null ? { ...q, explanation: null } : q,
  );
}

export function setQuestionReviewStatus(
  question: EditorQuestion,
  needsReview: boolean,
): EditorQuestion {
  if (!needsReview) {
    return {
      ...question,
      needs_review: false,
      confidence_level:
        question.confidence_level === "low" ? "high" : question.confidence_level,
      review_reason: null,
    };
  }
  return {
    ...question,
    needs_review: true,
  };
}

export interface EditorDraftStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface EditorDraftSnapshot {
  metadata: QuizMetadataState;
  questions: EditorQuestion[];
  savedAt: string;
}

export function buildEditorDraftKey(id: string): string {
  return `studycorner:editor-draft:${id}`;
}

export function saveEditorDraft(
  storage: EditorDraftStorageLike | null | undefined,
  id: string,
  snapshot: EditorDraftSnapshot,
): boolean {
  if (!storage || !id) {
    return false;
  }
  try {
    storage.setItem(buildEditorDraftKey(id), JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadEditorDraft(
  storage: EditorDraftStorageLike | null | undefined,
  id: string,
): EditorDraftSnapshot | null {
  if (!storage || !id) {
    return null;
  }
  try {
    const raw = storage.getItem(buildEditorDraftKey(id));
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("metadata" in parsed) ||
      !("questions" in parsed) ||
      !Array.isArray((parsed as { questions: unknown }).questions)
    ) {
      return null;
    }
    const snap = parsed as EditorDraftSnapshot;
    if (
      typeof snap.metadata?.title !== "string" ||
      typeof snap.savedAt !== "string"
    ) {
      return null;
    }
    return snap;
  } catch {
    return null;
  }
}

export function clearEditorDraft(
  storage: EditorDraftStorageLike | null | undefined,
  id: string,
): void {
  if (!storage || !id) {
    return;
  }
  try {
    storage.removeItem(buildEditorDraftKey(id));
  } catch {
    // Bỏ qua lỗi storage
  }
}

export function filterEditorQuestions(
  questions: EditorQuestion[],
  filter: EditorFilter,
): EditorQuestion[] {
  if (filter === "all") {
    return questions;
  }
  return questions.filter((q) => needsQuestionReview(q));
}

export function countNeedsReviewQuestions(questions: EditorQuestion[]): number {
  return questions.reduce(
    (count, q) => count + (needsQuestionReview(q) ? 1 : 0),
    0,
  );
}

export function updateQuestionItem(
  questions: EditorQuestion[],
  localId: string,
  updater: (question: EditorQuestion) => EditorQuestion,
): EditorQuestion[] {
  return questions.map((q) => (q.local_id === localId ? updater(q) : q));
}

export function nextOptionLabel(existingOptions: QuestionOption[]): string {
  const used = new Set(existingOptions.map((o) => o.id.toUpperCase()));
  for (let code = 65; code <= 90; code += 1) {
    const letter = String.fromCharCode(code);
    if (!used.has(letter)) {
      return letter;
    }
  }
  return `OPT${existingOptions.length + 1}`;
}

export function updateQuestionType(
  question: EditorQuestion,
  nextType: QuestionType,
): EditorQuestion {
  if (question.question_type === nextType) {
    return question;
  }

  if (isOpenEndedQuestionType(nextType)) {
    const keepAnswers = isOpenEndedQuestionType(question.question_type);
    return {
      ...question,
      question_type: nextType,
      context_text: nextType === "long_answer" ? question.context_text : null,
      sub_questions: nextType === "long_answer" ? question.sub_questions : [],
      options: [],
      correct_answers: keepAnswers ? [...question.correct_answers] : [],
    };
  }

  if (nextType === "true_false") {
    const options: QuestionOption[] = [
      { id: "A", label: "A", content: "Đúng" },
      { id: "B", label: "B", content: "Sai" },
    ];
    const validIds = new Set(options.map((o) => o.id));
    const filtered = question.correct_answers.filter((a) => validIds.has(a));
    return {
      ...question,
      question_type: "true_false",
      context_text: null,
      sub_questions: [],
      options,
      correct_answers: filtered.slice(0, 1),
    };
  }

  const options =
    question.options.length >= 2
      ? question.options
      : [
          { id: "A", label: "A", content: "" },
          { id: "B", label: "B", content: "" },
        ];
  const validIds = new Set(options.map((o) => o.id));
  const filtered = question.correct_answers.filter((a) => validIds.has(a));

  return {
    ...question,
    question_type: nextType,
    context_text: null,
    sub_questions: [],
    options,
    correct_answers: nextType === "single_choice" ? filtered.slice(0, 1) : filtered,
  };
}

export function updateQuestionOption(
  question: EditorQuestion,
  optionId: string,
  content: string,
): EditorQuestion {
  return {
    ...question,
    options: question.options.map((opt) =>
      opt.id === optionId ? { ...opt, content } : opt,
    ),
  };
}

export function addQuestionOption(question: EditorQuestion): EditorQuestion {
  if (isOpenEndedQuestionType(question.question_type)) {
    return question;
  }
  const label = nextOptionLabel(question.options);
  return {
    ...question,
    options: [...question.options, { id: label, label, content: "" }],
  };
}

export function removeQuestionOption(
  question: EditorQuestion,
  optionId: string,
): EditorQuestion {
  return {
    ...question,
    options: question.options.filter((opt) => opt.id !== optionId),
    correct_answers: question.correct_answers.filter((ans) => ans !== optionId),
  };
}

export function toggleCorrectAnswer(
  question: EditorQuestion,
  optionId: string,
): EditorQuestion {
  if (isOpenEndedQuestionType(question.question_type)) {
    return question;
  }

  const optionExists = question.options.some((opt) => opt.id === optionId);
  if (!optionExists) {
    return question;
  }

  if (
    question.question_type === "single_choice" ||
    question.question_type === "true_false"
  ) {
    return {
      ...question,
      correct_answers: [optionId],
    };
  }

  const exists = question.correct_answers.includes(optionId);
  const nextAnswers = exists
    ? question.correct_answers.filter((ans) => ans !== optionId)
    : [...question.correct_answers, optionId];

  return {
    ...question,
    correct_answers: nextAnswers,
  };
}

export function setShortAnswerCorrectAnswers(
  question: EditorQuestion,
  answers: string[],
): EditorQuestion {
  const cleaned = answers.map((a) => a.trim()).filter((a) => a.length > 0);
  return {
    ...question,
    correct_answers: Array.from(new Set(cleaned)),
  };
}

export function addNewQuestion(questions: EditorQuestion[]): EditorQuestion[] {
  return reindexQuestions([
    ...questions,
    createEmptyQuestion(questions.length + 1),
  ]);
}

export function duplicateQuestion(
  questions: EditorQuestion[],
  localId: string,
): EditorQuestion[] {
  const idx = questions.findIndex((q) => q.local_id === localId);
  if (idx === -1) {
    return questions;
  }
  const source = questions[idx];
  if (!source) {
    return questions;
  }
  const copy: EditorQuestion = {
    ...source,
    local_id: generateLocalQuestionId(),
    db_id: null,
    options: source.options.map((opt) => ({ ...opt })),
    correct_answers: [...source.correct_answers],
  };
  const next = [...questions.slice(0, idx + 1), copy, ...questions.slice(idx + 1)];
  return reindexQuestions(next);
}

export function deleteQuestion(
  questions: EditorQuestion[],
  localId: string,
): EditorQuestion[] {
  return reindexQuestions(questions.filter((q) => q.local_id !== localId));
}

export function reorderQuestions(
  questions: EditorQuestion[],
  fromIndex: number,
  toIndex: number,
): EditorQuestion[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= questions.length ||
    toIndex >= questions.length
  ) {
    return questions;
  }
  const copy = [...questions];
  const [moved] = copy.splice(fromIndex, 1);
  if (!moved) {
    return questions;
  }
  copy.splice(toIndex, 0, moved);
  return reindexQuestions(copy);
}

export function moveQuestion(
  questions: EditorQuestion[],
  localId: string,
  direction: "up" | "down",
): EditorQuestion[] {
  const index = questions.findIndex((q) => q.local_id === localId);
  if (index === -1) {
    return questions;
  }
  const target = direction === "up" ? index - 1 : index + 1;
  return reorderQuestions(questions, index, target);
}

export function buildQuestionImageStoragePath(
  userId: string,
  targetId: string,
  questionLocalId: string,
  fileName: string,
): string {
  const safeId = questionLocalId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32) || "q";
  return `${userId}/quizzes/${targetId}/q-${safeId}-${sanitizeStorageFileName(fileName)}`;
}

export type PublishValidationResult =
  | {
      ok: true;
      metadata: ValidatedQuizMetadata;
      questions: Question[];
      missingAnswerIndices: number[];
    }
  | {
      ok: false;
      needsConfirmation: boolean;
      errors: string[];
      missingAnswerIndices: number[];
    };

export function validateBeforePublish(
  metadata: QuizMetadataState,
  questions: EditorQuestion[],
  options?: { allowMissingAnswers?: boolean },
): PublishValidationResult {
  const errors: string[] = [];
  const metaParsed = QuizMetadataFormSchema.safeParse({
    title: metadata.title,
    subject_tag: metadata.subject_tag,
    description: metadata.description,
    default_time_limit: metadata.default_time_limit,
    mode_default: metadata.mode_default,
  });

  if (!metaParsed.success) {
    for (const issue of metaParsed.error.issues) {
      errors.push(issue.message);
    }
  }

  if (questions.length === 0) {
    errors.push("Bộ đề cần có ít nhất 1 câu hỏi trước khi xuất bản.");
  }

  const reindexed = reindexQuestions(questions);
  const missingAnswerIndices: number[] = [];
  const validatedQuestions: Question[] = [];

  for (const q of reindexed) {
    const isLongAnswer = q.question_type === "long_answer";
    const cleanedAnswers = q.correct_answers
      .map((a) => a.trim())
      .filter((a) => a.length > 0);
    const cleanedSubs = isLongAnswer
      ? (q.sub_questions ?? []).map((sq) => ({
          label: sq.label.trim(),
          prompt: sq.prompt.trim(),
          answer: sq.answer.trim(),
          translation: sq.translation?.trim() ? sq.translation.trim() : null,
        }))
      : [];

    const validationState = getQuestionValidationState({
      ...q,
      correct_answers: cleanedAnswers,
      sub_questions: cleanedSubs,
    });
    const isMissingAnswer = validationState.status === "missing_answer";

    if (isMissingAnswer) {
      missingAnswerIndices.push(q.order_index);
    }

    const effectiveNeedsReview = isMissingAnswer ? true : q.needs_review;
    const effectiveConfidence: ConfidenceLevel =
      isMissingAnswer && q.confidence_level === "high"
        ? "low"
        : q.confidence_level;

    const candidate = {
      order_index: q.order_index,
      question_type: q.question_type,
      stem: q.stem,
      context_text:
        isLongAnswer && q.context_text?.trim() ? q.context_text.trim() : null,
      sub_questions: cleanedSubs,
      options: isOpenEndedQuestionType(q.question_type) ? [] : q.options,
      correct_answers: cleanedAnswers,
      explanation: q.explanation?.trim() ? q.explanation.trim() : null,
      image_url: q.image_url?.trim() ? q.image_url.trim() : null,
      source_page: q.source_page,
      confidence_level: effectiveConfidence,
      needs_review: effectiveNeedsReview,
      review_reason: effectiveNeedsReview
        ? q.review_reason?.trim() ||
          (isMissingAnswer ? (validationState.message ?? "Chưa chọn đáp án đúng.") : null)
        : null,
    };

    const parsedQ = QuestionSchema.safeParse(candidate);
    if (!parsedQ.success) {
      const firstMsg =
        parsedQ.error.issues[0]?.message ?? "Dữ liệu câu hỏi không hợp lệ.";
      errors.push(`Câu ${q.order_index}: ${firstMsg}`);
    } else {
      validatedQuestions.push(parsedQ.data);
    }
  }

  if (errors.length > 0 || !metaParsed.success) {
    return {
      ok: false,
      needsConfirmation: false,
      errors,
      missingAnswerIndices,
    };
  }

  if (missingAnswerIndices.length > 0 && !options?.allowMissingAnswers) {
    return {
      ok: false,
      needsConfirmation: true,
      errors: [
        `Còn ${missingAnswerIndices.length} câu chưa chọn đáp án đúng (Câu ${missingAnswerIndices.join(", ")}). Bạn có thể chọn đáp án ngay hoặc xác nhận vẫn lưu bộ đề.`,
      ],
      missingAnswerIndices,
    };
  }

  return {
    ok: true,
    metadata: metaParsed.data,
    questions: validatedQuestions,
    missingAnswerIndices,
  };
}
