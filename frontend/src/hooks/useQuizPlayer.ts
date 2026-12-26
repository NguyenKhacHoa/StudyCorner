"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import {
  ExplainQuestionResponseSchema,
  StartQuizResponseSchema,
  SubmitAttemptResponseSchema,
  canStartQuizSession,
  clampQuestionLimit,
  clearQuizProgress,
  computeAvailableQuestionCount,
  computeIncompleteQuestions,
  countQuestionsByType,
  extractWrongQuestionIdsFromResult,
  getDefaultSelectedQuestionTypes,
  hasOptionBasedQuestionTypes,
  loadQuizProgress,
  saveQuizProgress,
  setSubQuestionAnswer,
  type AutosaveState,
  type ExplainQuestionResponse,
  type PlayableQuestion,
  type QuizSessionConfig,
  type SubmitAttemptResponse,
} from "@/lib/quiz-player-utils";
import { createClient } from "@/lib/supabase/client";
import {
  ALL_QUESTION_TYPES,
  QuestionTypeSchema,
  QuizModeSchema,
  type QuestionType,
  type QuizMode,
} from "@/types/quiz.schema";

export type PlayerPhase = "config" | "playing" | "submitted";

const QuizOverviewSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  subject_tag: z.string().nullable().optional().default(null),
  description: z.string().nullable().optional().default(null),
  default_time_limit: z.number().int().positive().nullable().optional().default(null),
  mode_default: QuizModeSchema,
  questions: z
    .array(
      z.object({
        id: z.string().uuid(),
        question_type: QuestionTypeSchema,
      }),
    )
    .optional()
    .default([]),
});

export interface QuizOverview {
  id: string;
  title: string;
  subject_tag: string | null;
  description: string | null;
  default_time_limit: number | null;
  mode_default: QuizMode;
  question_count: number;
  question_type_counts: Record<QuestionType, number>;
  submitted_attempts_count: number;
  best_score: number | null;
}

export function useQuizPlayer(
  quizId: string,
  options?: {
    initialMode?: QuizMode;
    initialQuestionIds?: string[];
    initialBookmarkedOnly?: boolean;
  },
) {
  const supabase = useMemo(() => createClient(), []);

  const [phase, setPhase] = useState<PlayerPhase>("config");
  const [config, setConfig] = useState<QuizSessionConfig>({
    mode: options?.initialMode ?? "practice",
    shuffleQuestions: false,
    shuffleOptions: false,
    questionLimit: null,
    timeLimitMinutes: null,
  });
  const [selectedQuestionTypes, setSelectedQuestionTypes] = useState<
    QuestionType[]
  >([]);
  const [bookmarkedOnly, setBookmarkedOnly] = useState<boolean>(
    Boolean(options?.initialBookmarkedOnly),
  );

  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [quizTitle, setQuizTitle] = useState<string>("");
  const [activeMode, setActiveMode] = useState<QuizMode>(
    options?.initialMode ?? "practice",
  );
  const [timeLimitSeconds, setTimeLimitSeconds] = useState<number | null>(null);
  const [quizTotalQuestions, setQuizTotalQuestions] = useState<number | null>(
    null,
  );
  const [attemptQuestionTypes, setAttemptQuestionTypes] = useState<
    QuestionType[]
  >([]);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [questions, setQuestions] = useState<PlayableQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [savedAnswers, setSavedAnswers] = useState<Record<string, string[]>>({});
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [revealedIds, setRevealedIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);

  const [submitResult, setSubmitResult] = useState<SubmitAttemptResponse | null>(
    null,
  );
  const [explanations, setExplanations] = useState<Record<string, string>>({});
  const [cachedExplanations, setCachedExplanations] = useState<
    Record<string, boolean>
  >({});
  const [explainingQuestionId, setExplainingQuestionId] = useState<string | null>(
    null,
  );
  const [explainError, setExplainError] = useState<string | null>(null);
  const [savedDraft, setSavedDraft] = useState<AutosaveState | null>(null);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState<boolean>(false);

  const overviewQuery = useQuery<QuizOverview | null, Error>({
    queryKey: ["studycorner", "quiz-overview", quizId],
    enabled: Boolean(quizId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("quizzes")
        .select(
          "id, title, subject_tag, description, default_time_limit, mode_default, questions(id, question_type)",
        )
        .eq("id", quizId)
        .maybeSingle();

      if (error) {
        throw new Error(error.message);
      }
      if (!data) {
        return null;
      }

      const parsed = QuizOverviewSchema.safeParse(data);
      if (!parsed.success) {
        throw new Error("Dữ liệu bộ đề không khớp schema chuẩn.");
      }

      // Thống kê cá nhân cho bộ đề này (chỉ tính các lượt đã nộp bài)
      let submittedCount = 0;
      let bestScore: number | null = null;
      const { data: attemptsStats } = await supabase
        .from("attempts")
        .select("score")
        .eq("quiz_id", quizId)
        .eq("status", "submitted")
        .order("submitted_at", { ascending: false })
        .limit(50);

      if (Array.isArray(attemptsStats)) {
        submittedCount = attemptsStats.length;
        for (const row of attemptsStats) {
          const rawScore = (row as { score?: number | string | null }).score;
          const numeric =
            typeof rawScore === "number"
              ? rawScore
              : typeof rawScore === "string"
                ? Number(rawScore)
                : Number.NaN;
          if (Number.isFinite(numeric)) {
            bestScore =
              bestScore === null ? numeric : Math.max(bestScore, numeric);
          }
        }
      }

      return {
        id: parsed.data.id,
        title: parsed.data.title,
        subject_tag: parsed.data.subject_tag,
        description: parsed.data.description,
        default_time_limit: parsed.data.default_time_limit,
        mode_default: parsed.data.mode_default,
        question_count: parsed.data.questions.length,
        question_type_counts: countQuestionsByType(parsed.data.questions),
        submitted_attempts_count: submittedCount,
        best_score: bestScore,
      };
    },
  });

  // Đồng bộ cấu hình mặc định từ quiz metadata
  useEffect(() => {
    if (!overviewQuery.data) {
      return;
    }
    setQuizTitle(overviewQuery.data.title);
    const defaultTypes = getDefaultSelectedQuestionTypes(
      overviewQuery.data.question_type_counts,
    );
    setSelectedQuestionTypes(defaultTypes);
    setConfig((prev) => ({
      ...prev,
      mode: options?.initialMode ?? overviewQuery.data!.mode_default,
      timeLimitMinutes:
        overviewQuery.data!.default_time_limit !== null
          ? Math.max(1, Math.round(overviewQuery.data!.default_time_limit / 60))
          : null,
      shuffleOptions: hasOptionBasedQuestionTypes(defaultTypes)
        ? prev.shuffleOptions
        : false,
    }));
  }, [overviewQuery.data, options?.initialMode]);

  const questionTypeCounts = useMemo<Record<QuestionType, number>>(
    () =>
      overviewQuery.data?.question_type_counts ?? {
        single_choice: 0,
        multiple_choice: 0,
        true_false: 0,
        short_answer: 0,
        long_answer: 0,
      },
    [overviewQuery.data],
  );

  const availableQuestionCount = useMemo(
    () =>
      computeAvailableQuestionCount(questionTypeCounts, selectedQuestionTypes),
    [questionTypeCounts, selectedQuestionTypes],
  );

  const hasOptionBasedQuestions = useMemo(
    () => hasOptionBasedQuestionTypes(selectedQuestionTypes),
    [selectedQuestionTypes],
  );

  // Tự đồng bộ questionLimit và tắt shuffleOptions khi không có câu trắc nghiệm
  useEffect(() => {
    setConfig((prev) => {
      const nextLimit = clampQuestionLimit(
        prev.questionLimit,
        availableQuestionCount,
      );
      const nextShuffleOptions = hasOptionBasedQuestions
        ? prev.shuffleOptions
        : false;
      if (
        nextLimit === prev.questionLimit &&
        nextShuffleOptions === prev.shuffleOptions
      ) {
        return prev;
      }
      return {
        ...prev,
        questionLimit: nextLimit,
        shuffleOptions: nextShuffleOptions,
      };
    });
  }, [availableQuestionCount, hasOptionBasedQuestions]);

  const toggleQuestionType = useCallback(
    (type: QuestionType) => {
      if ((questionTypeCounts[type] ?? 0) <= 0) {
        return;
      }
      setSelectedQuestionTypes((prev) =>
        prev.includes(type)
          ? prev.filter((item) => item !== type)
          : ALL_QUESTION_TYPES.filter(
              (t) => t === type || prev.includes(t),
            ),
      );
    },
    [questionTypeCounts],
  );

  const selectAllQuestionTypes = useCallback(() => {
    setSelectedQuestionTypes(
      getDefaultSelectedQuestionTypes(questionTypeCounts),
    );
  }, [questionTypeCounts]);

  // Kiểm tra tiến độ autosave trong localStorage khi mở trang
  useEffect(() => {
    if (typeof window === "undefined" || !quizId) {
      return;
    }
    const existing = loadQuizProgress(window.localStorage, quizId);
    setSavedDraft(existing);
  }, [quizId]);

  // Tự động lưu tiến độ tạm vào localStorage khi đang làm bài
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      phase !== "playing" ||
      !attemptId ||
      !startedAt
    ) {
      return;
    }
    saveQuizProgress(window.localStorage, quizId, {
      version: 1,
      attempt_id: attemptId,
      quiz_id: quizId,
      quiz_title: quizTitle,
      mode: activeMode,
      time_limit_seconds: timeLimitSeconds,
      quiz_total_questions:
        quizTotalQuestions ?? overviewQuery.data?.question_count ?? undefined,
      selected_question_types:
        attemptQuestionTypes.length > 0 ? attemptQuestionTypes : undefined,
      started_at: startedAt,
      questions,
      answers,
      saved_answers: savedAnswers,
      flagged_ids: flaggedIds,
      current_index: currentIndex,
      saved_at: new Date().toISOString(),
    });
  }, [
    phase,
    attemptId,
    quizId,
    quizTitle,
    activeMode,
    timeLimitSeconds,
    quizTotalQuestions,
    attemptQuestionTypes,
    overviewQuery.data?.question_count,
    startedAt,
    questions,
    answers,
    savedAnswers,
    flaggedIds,
    currentIndex,
  ]);

  const startMutation = useMutation<
    void,
    Error,
    { overrideQuestionIds?: string[]; overrideMode?: QuizMode } | undefined
  >({
    mutationFn: async (startOpts) => {
      const targetMode = startOpts?.overrideMode ?? config.mode;
      const targetQuestionIds =
        startOpts?.overrideQuestionIds ?? options?.initialQuestionIds;
      const isSpecificSubset = Boolean(
        targetQuestionIds && targetQuestionIds.length > 0,
      );

      if (
        !isSpecificSubset &&
        (selectedQuestionTypes.length === 0 || availableQuestionCount === 0)
      ) {
        throw new Error("Vui lòng chọn ít nhất 1 loại câu hỏi.");
      }

      const timeSeconds =
        targetMode === "exam" && config.timeLimitMinutes && config.timeLimitMinutes > 0
          ? config.timeLimitMinutes * 60
          : null;

      const effectiveLimit = isSpecificSubset
        ? null
        : clampQuestionLimit(config.questionLimit, availableQuestionCount);

      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/quizzes/${encodeURIComponent(quizId)}/start`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: targetMode,
            time_limit_seconds: timeSeconds,
            question_ids: isSpecificSubset ? targetQuestionIds : null,
            question_types: isSpecificSubset ? null : selectedQuestionTypes,
            bookmarked_only: isSpecificSubset ? false : bookmarkedOnly,
            shuffle_questions: config.shuffleQuestions,
            shuffle_options: hasOptionBasedQuestions && config.shuffleOptions,
            question_limit: effectiveLimit,
          }),
        },
      );

      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(
            payload,
            `Không thể khởi tạo lượt làm bài (HTTP ${response.status}).`,
          ),
        );
      }

      const parsed = StartQuizResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu khởi tạo lượt làm bài không khớp schema chuẩn.");
      }

      const preparedQuestions = parsed.data.questions;

      const cachedExplanationsInit: Record<string, string> = {};
      const cachedFlagsInit: Record<string, boolean> = {};
      for (const q of preparedQuestions) {
        if (q.explanation) {
          cachedExplanationsInit[q.id] = q.explanation;
          cachedFlagsInit[q.id] = true;
        }
      }

      const derivedTypes =
        parsed.data.selected_question_types.length > 0
          ? parsed.data.selected_question_types
          : ALL_QUESTION_TYPES.filter((t) =>
              preparedQuestions.some((q) => q.question_type === t),
            );

      setAttemptId(parsed.data.attempt_id);
      setQuizTitle(parsed.data.quiz_title);
      setActiveMode(parsed.data.mode);
      setTimeLimitSeconds(parsed.data.time_limit_seconds);
      setQuizTotalQuestions(
        parsed.data.quiz_total_questions ??
          overviewQuery.data?.question_count ??
          preparedQuestions.length,
      );
      setAttemptQuestionTypes(derivedTypes);
      setStartedAt(parsed.data.started_at);
      setQuestions(preparedQuestions);
      setAnswers({});
      setSavedAnswers({});
      setFlaggedIds([]);
      setRevealedIds([]);
      setCurrentIndex(0);
      setSubmitResult(null);
      setExplanations(cachedExplanationsInit);
      setCachedExplanations(cachedFlagsInit);
      setExplainError(null);
      setSavedDraft(null);
      setPhase("playing");
    },
  });

  function resumeSavedProgress() {
    if (!savedDraft) {
      return;
    }
    setAttemptId(savedDraft.attempt_id);
    setQuizTitle(savedDraft.quiz_title);
    setActiveMode(savedDraft.mode);
    setTimeLimitSeconds(savedDraft.time_limit_seconds);
    setQuizTotalQuestions(
      savedDraft.quiz_total_questions ??
        overviewQuery.data?.question_count ??
        null,
    );
    setAttemptQuestionTypes(
      savedDraft.selected_question_types &&
        savedDraft.selected_question_types.length > 0
        ? savedDraft.selected_question_types
        : ALL_QUESTION_TYPES.filter((t) =>
            savedDraft.questions.some((q) => q.question_type === t),
          ),
    );
    setStartedAt(savedDraft.started_at);
    setQuestions(savedDraft.questions);
    setAnswers(savedDraft.answers);
    setSavedAnswers(savedDraft.saved_answers ?? savedDraft.answers);
    setFlaggedIds(savedDraft.flagged_ids);
    setCurrentIndex(
      Math.min(savedDraft.current_index, Math.max(0, savedDraft.questions.length - 1)),
    );
    setSubmitResult(null);
    setSavedDraft(null);
    setPhase("playing");
  }

  function discardSavedProgress() {
    if (typeof window !== "undefined") {
      clearQuizProgress(window.localStorage, quizId);
    }
    setSavedDraft(null);
  }

  const submitMutation = useMutation<SubmitAttemptResponse, Error, void>({
    mutationFn: async () => {
      if (!attemptId) {
        throw new Error("Chưa có lượt làm bài đang hoạt động.");
      }
      const answerPayload = questions.map((q) => ({
        question_id: q.id,
        selected_answers: answers[q.id] ?? [],
      }));

      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/attempts/${encodeURIComponent(attemptId)}/submit`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: answerPayload }),
        },
      );

      if (!response.ok) {
        throw new Error(parseApiErrorMessage(payload, "Không thể nộp bài."));
      }

      const parsed = SubmitAttemptResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Kết quả chấm điểm từ máy chủ không khớp schema chuẩn.");
      }

      return parsed.data;
    },
    onSuccess: (result) => {
      if (typeof window !== "undefined") {
        clearQuizProgress(window.localStorage, quizId);
      }
      setSubmitResult(result);
      setExplanations((prev) => {
        const next = { ...prev };
        for (const item of result.results) {
          if (item.explanation) {
            next[item.question_id] = item.explanation;
          }
        }
        return next;
      });
      setPhase("submitted");
    },
  });

  const submitAttempt = useCallback(() => {
    setIsSubmitModalOpen(false);
    if (phase !== "playing" || submitMutation.isPending) {
      return;
    }
    void submitMutation.mutateAsync().catch(() => {
      // Lỗi đã được hiển thị qua submitError
    });
  }, [phase, submitMutation]);

  const openSubmitModal = useCallback(() => {
    if (phase !== "playing" || submitMutation.isPending) {
      return;
    }
    setIsSubmitModalOpen(true);
  }, [phase, submitMutation.isPending]);

  const closeSubmitModal = useCallback(() => {
    setIsSubmitModalOpen(false);
  }, []);

  const confirmSubmit = useCallback(() => {
    submitAttempt();
  }, [submitAttempt]);

  const jumpToQuestionFromModal = useCallback(
    (index: number) => {
      setIsSubmitModalOpen(false);
      setCurrentIndex(
        Math.max(0, Math.min(index, Math.max(0, questions.length - 1))),
      );
    },
    [questions.length],
  );

  async function requestExplanation(
    questionId: string,
  ): Promise<ExplainQuestionResponse | null> {
    if (explanations[questionId]) {
      return {
        question_id: questionId,
        explanation: explanations[questionId]!,
        cached: true,
      };
    }

    setExplainError(null);
    setExplainingQuestionId(questionId);
    try {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/questions/${encodeURIComponent(questionId)}/explain`,
        { method: "POST" },
      );

      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể lấy lời giải thích từ AI."),
        );
      }

      const parsed = ExplainQuestionResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi giải thích AI không khớp schema chuẩn.");
      }

      setExplanations((prev) => ({
        ...prev,
        [questionId]: parsed.data.explanation,
      }));
      setCachedExplanations((prev) => ({
        ...prev,
        [questionId]: parsed.data.cached,
      }));
      return parsed.data;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Không thể lấy lời giải thích từ AI.";
      setExplainError(msg);
      return null;
    } finally {
      setExplainingQuestionId(null);
    }
  }

  function selectAnswer(question: PlayableQuestion, value: string) {
    setAnswers((prev) => {
      const current = prev[question.id] ?? [];
      if (
        question.question_type === "short_answer" ||
        question.question_type === "long_answer"
      ) {
        return { ...prev, [question.id]: value.trim() ? [value] : [] };
      }
      if (
        question.question_type === "single_choice" ||
        question.question_type === "true_false"
      ) {
        return { ...prev, [question.id]: [value] };
      }
      const exists = current.includes(value);
      return {
        ...prev,
        [question.id]: exists
          ? current.filter((v) => v !== value)
          : [...current, value],
      };
    });
  }

  function selectSubQuestionAnswer(
    questionId: string,
    label: string,
    value: string,
  ) {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: setSubQuestionAnswer(prev[questionId] ?? [], label, value),
    }));
  }

  function toggleFlag(questionId: string) {
    setFlaggedIds((prev) =>
      prev.includes(questionId)
        ? prev.filter((id) => id !== questionId)
        : [...prev, questionId],
    );
  }

  const saveTextAnswer = useCallback(
    (questionId: string) => {
      setSavedAnswers((prev) => ({
        ...prev,
        [questionId]: [...(answers[questionId] ?? [])],
      }));
    },
    [answers],
  );

  function revealPracticeAnswer(questionId: string) {
    if (activeMode !== "practice") {
      return;
    }
    setSavedAnswers((prev) => ({
      ...prev,
      [questionId]: [...(answers[questionId] ?? [])],
    }));
    setRevealedIds((prev) =>
      prev.includes(questionId) ? prev : [...prev, questionId],
    );
  }

  function retryWrongAnswers() {
    if (!submitResult) {
      return;
    }
    const wrongIds = extractWrongQuestionIdsFromResult(submitResult);
    if (wrongIds.length === 0) {
      return;
    }
    void startMutation.mutateAsync({
      overrideQuestionIds: wrongIds,
      overrideMode: "practice",
    });
  }

  const currentQuestion = questions[currentIndex] ?? null;
  const wrongQuestionIds = useMemo(
    () => (submitResult ? extractWrongQuestionIdsFromResult(submitResult) : []),
    [submitResult],
  );
  const completionSummary = useMemo(
    () => computeIncompleteQuestions(questions, answers, savedAnswers),
    [questions, answers, savedAnswers],
  );
  const answeredCount = completionSummary.completeCount;

  return {
    overview: overviewQuery.data ?? null,
    isLoadingOverview: overviewQuery.isLoading,
    isOverviewError: overviewQuery.isError,
    overviewError: overviewQuery.error,
    isNotFound:
      !overviewQuery.isLoading &&
      !overviewQuery.isError &&
      overviewQuery.data === null,
    refetchOverview: overviewQuery.refetch,

    phase,
    setPhase,
    config,
    updateConfig: (patch: Partial<QuizSessionConfig>) =>
      setConfig((prev) => ({ ...prev, ...patch })),

    questionTypeCounts,
    selectedQuestionTypes,
    toggleQuestionType,
    selectAllQuestionTypes,
    bookmarkedOnly,
    setBookmarkedOnly,
    availableQuestionCount,
    hasOptionBasedQuestions,
    canStart:
      Boolean(options?.initialQuestionIds?.length)
        ? !startMutation.isPending
        : canStartQuizSession(
            selectedQuestionTypes,
            availableQuestionCount,
            startMutation.isPending,
          ),

    savedDraft,
    resumeSavedProgress,
    discardSavedProgress,

    attemptId,
    quizTitle,
    activeMode,
    timeLimitSeconds,
    quizTotalQuestions,
    attemptQuestionTypes,
    startedAt,
    questions,
    currentIndex,
    currentQuestion,
    answers,
    savedAnswers,
    flaggedIds,
    revealedIds,
    answeredCount,
    partialCount: completionSummary.partialCount,
    unansweredQuestionIndices: completionSummary.unansweredQuestionIndices,
    unsavedQuestionIndices: completionSummary.unsavedQuestionIndices,
    incompleteSubQuestions: completionSummary.incompleteSubQuestions,

    isSubmitModalOpen,
    openSubmitModal,
    closeSubmitModal,
    confirmSubmit,
    jumpToQuestionFromModal,

    goToQuestion: (index: number) =>
      setCurrentIndex(Math.max(0, Math.min(index, Math.max(0, questions.length - 1)))),
    nextQuestion: () =>
      setCurrentIndex((i) => Math.min(i + 1, Math.max(0, questions.length - 1))),
    prevQuestion: () => setCurrentIndex((i) => Math.max(0, i - 1)),

    selectAnswer,
    selectSubQuestionAnswer,
    saveTextAnswer,
    toggleFlag,
    revealPracticeAnswer,

    startSession: startMutation.mutateAsync,
    isStarting: startMutation.isPending,
    startError: startMutation.error,

    submitAttempt,
    isSubmitting: submitMutation.isPending,
    submitError: submitMutation.error,
    submitResult,
    wrongQuestionIds,
    retryWrongAnswers,

    explanations,
    cachedExplanations,
    explainingQuestionId,
    explainError,
    requestExplanation,
  };
}
