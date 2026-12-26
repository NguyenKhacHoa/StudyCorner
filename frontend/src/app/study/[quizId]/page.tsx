"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { AnswerDiffView } from "@/components/AnswerDiffView";
import { CommunityMnemonicsBox } from "@/components/CommunityMnemonicsBox";
import { MathContent } from "@/components/MathContent";
import { PomodoroWidget } from "@/components/PomodoroWidget";
import { QuestionAnnotationControls } from "@/components/QuestionAnnotationControls";
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconClock,
  IconFlag,
  IconRefresh,
  IconSparkles,
} from "@/components/ui/Icons";
import { useAnnotations } from "@/hooks/useAnnotations";
import { useQuizPlayer } from "@/hooks/useQuizPlayer";
import { useQuizTimer } from "@/hooks/useQuizTimer";
import {
  GRADING_STATUS_STYLES,
  getGradingStatusStyle,
  resolveGradingStatus,
} from "@/lib/answer-diff";
import {
  canCheckPracticeAnswer,
  computeActiveFilterLabel,
  formatDisplayOptions,
  formatDuration,
  getQuestionCompletionState,
  getSubQuestionAnswer,
  isQuestionAnswerDirty,
  isQuestionAnswerSaved,
  isTextBasedQuestionType,
  resolveStudyKeyboardShortcut,
} from "@/lib/quiz-player-utils";
import {
  ALL_QUESTION_TYPES,
  type QuizMode,
} from "@/types/quiz.schema";

export default function StudyQuizPage() {
  const { t } = useTranslation();
  const params = useParams<{ quizId: string }>();
  const searchParams = useSearchParams();
  const quizId = typeof params?.quizId === "string" ? params.quizId : "";

  const initialModeParam = searchParams.get("mode");
  const initialMode: QuizMode | undefined =
    initialModeParam === "exam" || initialModeParam === "practice"
      ? initialModeParam
      : undefined;

  const initialQuestionIds = useMemo(() => {
    const retryParam = searchParams.get("retry");
    if (!retryParam) return undefined;
    const ids = retryParam
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return ids.length > 0 ? ids : undefined;
  }, [searchParams]);

  const initialBookmarkedOnly = searchParams.get("bookmarked") === "1";

  const player = useQuizPlayer(quizId, {
    initialMode,
    initialQuestionIds,
    initialBookmarkedOnly,
  });
  const annotations = useAnnotations(quizId);

  const timer = useQuizTimer({
    durationSeconds: player.activeMode === "exam" ? player.timeLimitSeconds : null,
    startedAtIso: player.startedAt,
    enabled: player.phase === "playing" && player.activeMode === "exam",
    onExpire: player.confirmSubmit,
  });

  const modalCancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!player.isSubmitModalOpen) {
      return;
    }
    modalCancelRef.current?.focus();
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        player.closeSubmitModal();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [player.isSubmitModalOpen, player.closeSubmitModal]);

  useEffect(() => {
    if (player.phase !== "playing" || player.isSubmitModalOpen) {
      return;
    }
    function handlePlayShortcut(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toLowerCase();
      const isTypingInInput = Boolean(
        tagName === "input" ||
          tagName === "textarea" ||
          target?.isContentEditable,
      );

      const q = player.currentQuestion;
      const isOptionBased = Boolean(
        q && !isTextBasedQuestionType(q.question_type) && q.options.length > 0,
      );

      const action = resolveStudyKeyboardShortcut(e, {
        isTypingInInput,
        isOptionBasedQuestion: isOptionBased,
        optionCount: q?.options.length ?? 0,
      });

      if (action.type === "none") {
        return;
      }

      e.preventDefault();
      if (action.type === "blur_input") {
        target?.blur();
      } else if (action.type === "prev_question") {
        player.prevQuestion();
      } else if (action.type === "next_question") {
        player.nextQuestion();
      } else if (action.type === "toggle_flag" && q) {
        player.toggleFlag(q.id);
      } else if (action.type === "select_option" && q) {
        const displayOpts = formatDisplayOptions(q.options);
        const picked = displayOpts[action.optionIndex];
        if (picked) {
          player.selectAnswer(q, picked.id);
        }
      } else if (action.type === "save_and_check" && q) {
        if (isTextBasedQuestionType(q.question_type)) {
          player.saveTextAnswer(q.id);
        }
        if (
          player.activeMode === "practice" &&
          canCheckPracticeAnswer(q, player.answers[q.id])
        ) {
          player.revealPracticeAnswer(q.id);
        }
      }
    }
    window.addEventListener("keydown", handlePlayShortcut);
    return () => window.removeEventListener("keydown", handlePlayShortcut);
  }, [player]);

  // 1. Loading
  if (player.isLoadingOverview) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <div className="h-6 w-56 animate-pulse rounded-lg bg-foreground/10" />
        <div role="status" className="rounded-xl border border-border bg-surface p-6 space-y-4">
          <div className="h-5 w-44 animate-pulse rounded bg-foreground/10" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-foreground/5" />
          <p className="sr-only">{t("study.loadingOverviewSr")}</p>
        </div>
      </main>
    );
  }

  // 2. Error + Retry
  if (player.isOverviewError) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <h1 className="text-xl font-semibold text-foreground">{t("study.pageTitleFallback")}</h1>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
        >
          <p className="text-sm font-medium text-red-700">{t("study.loadErrorTitle")}</p>
          <p className="text-sm text-red-700">
            {player.overviewError?.message ?? t("study.unknownError")}
          </p>
          <button
            type="button"
            onClick={() => void player.refetchOverview()}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconRefresh className="size-4" />
            {t("common.retry")}
          </button>
        </div>
      </main>
    );
  }

  // 3. Empty / Not Found
  if (player.isNotFound || !player.overview) {
    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <h1 className="text-xl font-semibold text-foreground">{t("study.pageTitleFallback")}</h1>
        <div className="rounded-xl border border-border bg-surface p-8 text-center space-y-3">
          <p className="text-base font-medium text-foreground">
            {t("study.notFoundTitle")}
          </p>
          <Link
            href="/quizzes"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            {t("study.backToLibrary")}
          </Link>
        </div>
      </main>
    );
  }

  // PHASE A: CẤU HÌNH TRƯỚC KHI LÀM BÀI
  if (player.phase === "config") {
    const activeTypeBreakdown = ALL_QUESTION_TYPES.filter(
      (qType) => (player.questionTypeCounts[qType] ?? 0) > 0,
    );

    return (
      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <header className="space-y-1">
          <Link
            href={`/quizzes/${quizId}`}
            className="text-xs font-medium text-muted hover:text-foreground"
          >
            {t("study.backToQuizDetail")}
          </Link>
          <h1 className="text-xl font-semibold text-foreground">
            {player.overview.title}
          </h1>
          <p className="text-sm tabular-nums text-muted">
            {player.overview.subject_tag ? `${player.overview.subject_tag} · ` : ""}
            {t("common.questionsCount", { count: player.overview.question_count })}
            {initialQuestionIds
              ? ` · ${t("study.retryWrongSubset", { count: initialQuestionIds.length })}`
              : ""}
          </p>
        </header>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Cột trái: Cấu hình lượt làm bài */}
          <div className="space-y-5 lg:col-span-7 xl:col-span-8">

        {player.savedDraft ? (
          <section
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3"
          >
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-amber-800">
                {t("study.savedDraftTitle")}
              </p>
              <p className="text-xs tabular-nums text-amber-800/80">
                {t("study.savedDraftMeta", {
                  mode:
                    player.savedDraft.mode === "exam"
                      ? t("study.examBadge")
                      : t("study.practiceBadge"),
                  answered: Object.keys(player.savedDraft.answers).length,
                  total: player.savedDraft.questions.length,
                })}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={player.resumeSavedProgress}
                className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                {t("study.resumeDraft")}
              </button>
              <button
                type="button"
                onClick={player.discardSavedProgress}
                className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
              >
                {t("study.discardDraft")}
              </button>
            </div>
          </section>
        ) : null}

        {player.startError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2.5 text-sm text-red-700"
          >
            <p>{player.startError.message}</p>
            <button
              type="button"
              onClick={() => {
              void player.startSession(undefined).catch(() => {
                // Lỗi đã được hiển thị qua player.startError
              });
            }}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              <IconRefresh className="size-3.5" />
              {t("common.retry")}
            </button>
          </div>
        ) : null}

        <section
          aria-labelledby="session-config-heading"
          className="rounded-xl border border-border bg-surface p-5 space-y-5"
        >
          <h2 id="session-config-heading" className="text-base font-semibold text-foreground">
            {t("study.configHeading")}
          </h2>

          <fieldset className="space-y-2.5">
            <legend className="text-sm font-medium text-foreground">
              {t("study.chooseModeLegend")}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-4 transition-colors ${
                  player.config.mode === "practice"
                    ? "border-focus bg-primary-light/50 ring-2 ring-focus"
                    : "border-border-strong bg-surface hover:bg-item-hover"
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <input
                    type="radio"
                    name="quiz-mode"
                    checked={player.config.mode === "practice"}
                    onChange={() => player.updateConfig({ mode: "practice" })}
                    className="size-4 accent-primary"
                  />
                  {t("study.practiceModeTitle")}
                </span>
                <span className="pl-6 text-xs text-muted">
                  {t("study.practiceModeDesc")}
                </span>
              </label>

              <label
                className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-4 transition-colors ${
                  player.config.mode === "exam"
                    ? "border-focus bg-primary-light/50 ring-2 ring-focus"
                    : "border-border-strong bg-surface hover:bg-item-hover"
                }`}
              >
                <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <input
                    type="radio"
                    name="quiz-mode"
                    checked={player.config.mode === "exam"}
                    onChange={() => player.updateConfig({ mode: "exam" })}
                    className="size-4 accent-primary"
                  />
                  {t("study.examModeTitle")}
                </span>
                <span className="pl-6 text-xs text-muted">
                  {t("study.examModeDesc")}
                </span>
              </label>
            </div>
          </fieldset>

          {/* Chọn loại câu hỏi */}
          {!initialQuestionIds ? (
            <fieldset className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <legend className="text-sm font-medium text-foreground">
                  {t("study.selectTypesLegend")}
                </legend>
                <button
                  type="button"
                  onClick={player.selectAllQuestionTypes}
                  className="cursor-pointer text-xs font-medium text-primary transition-colors hover:underline"
                >
                  {t("study.selectAllTypes")}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {ALL_QUESTION_TYPES.map((type) => {
                  const count = player.questionTypeCounts[type] ?? 0;
                  const disabled = count === 0;
                  const checked = player.selectedQuestionTypes.includes(type);
                  return (
                    <label
                      key={type}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors ${
                        disabled
                          ? "cursor-not-allowed border-border bg-background/60 text-muted opacity-50"
                          : checked
                            ? "cursor-pointer border-focus bg-primary-light/60 text-primary ring-1 ring-focus"
                            : "cursor-pointer border-border-strong bg-surface text-foreground hover:bg-item-hover"
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={disabled}
                        checked={checked}
                        onChange={() => player.toggleQuestionType(type)}
                        className="size-3.5 accent-primary disabled:cursor-not-allowed"
                      />
                      <span>{t(`questionTypes.${type}`)}</span>
                      <span className="tabular-nums opacity-75">({count})</span>
                    </label>
                  );
                })}
              </div>

              {player.selectedQuestionTypes.length === 0 ? (
                <p role="alert" className="text-xs font-medium text-rose-700">
                  {t("study.selectAtLeastOneType")}
                </p>
              ) : null}
            </fieldset>
          ) : null}

          <div className="flex flex-wrap gap-6 text-sm">
            {!initialQuestionIds && annotations.bookmarkedCount > 0 ? (
              <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-amber-800">
                <input
                  type="checkbox"
                  checked={player.bookmarkedOnly}
                  onChange={(e) => player.setBookmarkedOnly(e.target.checked)}
                  className="size-4 accent-amber-600"
                />
                {t("study.bookmarkedOnlyLabel", { count: annotations.bookmarkedCount })}
              </label>
            ) : null}
            <label className="inline-flex cursor-pointer items-center gap-2 text-foreground">
              <input
                type="checkbox"
                checked={player.config.shuffleQuestions}
                onChange={(e) =>
                  player.updateConfig({ shuffleQuestions: e.target.checked })
                }
                className="size-4 accent-primary"
              />
              {t("study.shuffleQuestions")}
            </label>
            <label
              className={`inline-flex items-center gap-2 ${
                player.hasOptionBasedQuestions
                  ? "cursor-pointer text-foreground"
                  : "cursor-not-allowed text-muted opacity-60"
              }`}
            >
              <input
                type="checkbox"
                disabled={!player.hasOptionBasedQuestions}
                checked={
                  player.hasOptionBasedQuestions && player.config.shuffleOptions
                }
                onChange={(e) =>
                  player.updateConfig({ shuffleOptions: e.target.checked })
                }
                className="size-4 accent-primary disabled:cursor-not-allowed"
              />
              <span>{t("study.shuffleOptions")}</span>
              {!player.hasOptionBasedQuestions ? (
                <span className="text-xs text-muted">
                  {t("study.shuffleOptionsHint")}
                </span>
              ) : null}
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {!initialQuestionIds ? (
              <div className="space-y-1.5">
                <label htmlFor="cfg-limit" className="block text-xs font-medium text-muted">
                  {t("study.questionLimitLabel", { max: player.availableQuestionCount })}
                </label>
                <input
                  id="cfg-limit"
                  type="number"
                  min={1}
                  max={Math.max(1, player.availableQuestionCount)}
                  disabled={player.availableQuestionCount === 0}
                  placeholder={t("study.questionLimitPlaceholder", {
                    count: player.availableQuestionCount,
                  })}
                  value={player.config.questionLimit ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = Number.parseInt(raw, 10);
                    player.updateConfig({
                      questionLimit:
                        raw && Number.isFinite(parsed) && parsed > 0
                          ? Math.min(parsed, player.availableQuestionCount)
                          : null,
                    });
                  }}
                  className="h-11 md:h-10 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            ) : null}

            {player.config.mode === "exam" ? (
              <div className="space-y-1.5">
                <label htmlFor="cfg-time" className="block text-xs font-medium text-muted">
                  {t("study.timeLimitLabel")}
                </label>
                <input
                  id="cfg-time"
                  type="number"
                  min={1}
                  placeholder={t("study.noTimeLimit")}
                  value={player.config.timeLimitMinutes ?? ""}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    const parsed = Number.parseInt(raw, 10);
                    player.updateConfig({
                      timeLimitMinutes:
                        raw && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
                    });
                  }}
                  className="h-11 md:h-10 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                />
              </div>
            ) : null}
          </div>

          <button
            type="button"
            disabled={!player.canStart}
            onClick={() => {
              void player.startSession(undefined).catch(() => {
                // Lỗi đã được hiển thị qua player.startError
              });
            }}
            className="inline-flex h-11 md:h-10 cursor-pointer items-center justify-center rounded-xl bg-primary px-6 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {player.isStarting ? t("study.startingSession") : t("study.startSession")}
          </button>
        </section>
          </div>

          {/* Cột phải: Thông tin & Thống kê bộ đề */}
          <aside
            aria-labelledby="quiz-stats-heading"
            className="rounded-xl border border-border bg-surface p-5 space-y-5 lg:col-span-5 xl:col-span-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="quiz-stats-heading"
                className="text-base font-semibold text-foreground"
              >
                {t("study.statsHeading")}
              </h2>
              {player.overview.subject_tag ? (
                <span className="truncate rounded-full bg-primary-light px-2.5 py-0.5 text-xs font-medium text-primary">
                  {player.overview.subject_tag}
                </span>
              ) : null}
            </div>

            {player.overview.description ? (
              <p className="text-sm text-muted">{player.overview.description}</p>
            ) : null}

            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-xl bg-background p-3">
                <p className="text-lg font-semibold tabular-nums text-foreground">
                  {player.overview.question_count}
                </p>
                <p className="text-[11px] text-muted">{t("study.statTotalQuestions")}</p>
              </div>
              <div className="rounded-xl bg-background p-3">
                <p className="text-lg font-semibold tabular-nums text-foreground">
                  {player.overview.submitted_attempts_count}
                </p>
                <p className="text-[11px] text-muted">{t("study.statAttempts")}</p>
              </div>
              <div className="rounded-xl bg-background p-3">
                <p className="text-lg font-semibold tabular-nums text-foreground">
                  {player.overview.best_score !== null
                    ? `${player.overview.best_score}`
                    : "—"}
                </p>
                <p className="text-[11px] text-muted">{t("study.statBestScore")}</p>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-border pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                {t("study.typeBreakdownHeading")}
              </h3>
              {activeTypeBreakdown.length === 0 ? (
                <p className="text-xs text-muted">{t("study.noQuestionsInQuiz")}</p>
              ) : (
                <ul className="space-y-2">
                  {activeTypeBreakdown.map((type) => {
                    const count = player.questionTypeCounts[type] ?? 0;
                    const pct =
                      player.overview!.question_count > 0
                        ? Math.round(
                            (count / player.overview!.question_count) * 100,
                          )
                        : 0;
                    return (
                      <li key={type} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-foreground">
                            {t(`questionTypes.${type}`)}
                          </span>
                          <span className="font-medium tabular-nums text-muted">
                            {t("study.typeCountPct", { count, pct })}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
                          <div
                            className="h-1.5 rounded-full bg-primary"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="border-t border-border pt-4">
              <Link
                href={`/editor/${quizId}`}
                className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
              >
                {t("study.editQuiz")}
              </Link>
            </div>
          </aside>
        </div>
      </main>
    );
  }

  // PHASE C: KẾT QUẢ SAU KHI NỘP BÀI
  if (player.phase === "submitted" && player.submitResult) {
    const resultMap = new Map(
      player.submitResult.results.map((r) => [r.question_id, r]),
    );

    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <header className="rounded-xl border border-border bg-surface p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted">
              {t("study.resultHeader", { title: player.quizTitle })}
            </span>
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
              {player.submitResult.mode === "exam"
                ? t("study.examModeTag")
                : t("study.practiceModeTag")}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-background p-4">
              <p className="text-xs text-muted">{t("study.scoreLabel")}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {player.submitResult.score}{" "}
                <span className="text-sm font-normal text-muted">/ 100</span>
              </p>
            </div>
            <div className="rounded-xl bg-background p-4">
              <p className="text-xs text-muted">{t("study.correctCountLabel")}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {player.submitResult.correct_count}{" "}
                <span className="text-sm font-normal text-muted">
                  / {player.submitResult.total_questions}
                </span>
              </p>
            </div>
            <div className="rounded-xl bg-background p-4">
              <p className="text-xs text-muted">{t("study.durationLabel")}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {formatDuration(player.submitResult.duration_seconds)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {player.wrongQuestionIds.length > 0 ? (
              <button
                type="button"
                disabled={player.isStarting}
                onClick={player.retryWrongAnswers}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
              >
                <IconRefresh className="size-4" />
                {player.isStarting
                  ? t("study.creatingRetrySession")
                  : t("study.retryWrongBtn", { count: player.wrongQuestionIds.length })}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => player.setPhase("config")}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              {t("study.retakeFromStart")}
            </button>
            <Link
              href="/history"
              className="inline-flex h-9 items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              {t("study.viewHistoryLink")}
            </Link>
          </div>
        </header>

        {player.explainError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {player.explainError}
          </div>
        ) : null}

        {/* Thanh tổng quan kết quả theo 4 màu trạng thái */}
        <section
          aria-label={t("study.statusOverviewAria")}
          className="rounded-xl border border-border bg-surface p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              {t("study.statusOverviewHeading", { count: player.questions.length })}
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
              {(
                [
                  "exact_match",
                  "semantic_match",
                  "partial",
                  "incorrect",
                ] as const
              ).map((st) => {
                const style = GRADING_STATUS_STYLES[st];
                return (
                  <span key={st} className="inline-flex items-center gap-1.5">
                    <span
                      className={`size-2.5 rounded-xs border ${style.legendDotClass}`}
                    />
                    {style.shortLabel}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {player.questions.map((q, idx) => {
              const graded = resultMap.get(q.id);
              const stStyle = getGradingStatusStyle(
                graded?.grading_status,
                graded?.is_correct,
              );
              return (
                <a
                  key={`nav-${q.id}`}
                  href={`#result-q-${idx + 1}`}
                  title={t("study.navTileTitle", {
                    index: idx + 1,
                    label: stStyle.label,
                  })}
                  className={`inline-flex size-8 items-center justify-center rounded-lg border text-xs font-medium tabular-nums transition-colors ${stStyle.navTileClass}`}
                >
                  {idx + 1}
                </a>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="review-answers-heading" className="space-y-4">
          <h2 id="review-answers-heading" className="text-lg font-semibold text-foreground">
            {t("study.reviewAnswersHeading")}
          </h2>

          <ol className="space-y-3">
            {player.questions.map((q, idx) => {
              const graded = resultMap.get(q.id);
              const resolvedStatus = resolveGradingStatus(
                graded?.grading_status,
                graded?.is_correct,
              );
              const statusStyle = getGradingStatusStyle(
                graded?.grading_status,
                graded?.is_correct,
              );
              const explanation =
                player.explanations[q.id] ?? graded?.explanation ?? null;
              const subResultMap = new Map(
                (graded?.sub_results ?? []).map((sr) => [sr.label, sr]),
              );
              const isOpenEndedWithoutSubs =
                (q.question_type === "short_answer" ||
                  q.question_type === "long_answer") &&
                (graded?.sub_questions?.length ?? 0) === 0 &&
                (q.sub_questions?.length ?? 0) === 0;
              const showDiff =
                isOpenEndedWithoutSubs &&
                resolvedStatus !== "exact_match" &&
                Boolean(graded?.selected_answers?.[0]?.trim()) &&
                Boolean(graded?.correct_answers?.[0]?.trim());

              return (
                <li
                  key={q.id}
                  id={`result-q-${idx + 1}`}
                  className={`scroll-mt-6 rounded-xl border bg-surface p-5 space-y-3 ${statusStyle.cardBorderClass}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      {t("study.questionNumber", { index: idx + 1 })}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyle.badgeClass}`}
                    >
                      {statusStyle.label}
                    </span>
                  </div>

                  {q.question_type === "long_answer" && q.context_text?.trim() ? (
                    <div className="rounded-xl border border-primary/20 bg-primary-light/30 p-3.5 space-y-1">
                      <p className="text-xs font-semibold text-primary">
                        {t("study.scenarioHeading")}
                      </p>
                      <MathContent
                        content={q.context_text}
                        className="text-sm text-foreground"
                      />
                    </div>
                  ) : null}

                  <MathContent content={q.stem} className="text-sm text-foreground" />

                  {(graded?.sub_questions?.length ?? 0) > 0 ||
                  (q.sub_questions?.length ?? 0) > 0 ? (
                    <div className="space-y-2.5">
                      {(graded?.sub_questions?.length
                        ? graded.sub_questions
                        : q.sub_questions
                      ).map((sq) => {
                        const userSubAns = getSubQuestionAnswer(
                          graded?.selected_answers ?? [],
                          sq.label,
                        );
                        const sr = subResultMap.get(sq.label);
                        const subStyle = sr
                          ? getGradingStatusStyle(sr.grading_status, sr.is_correct)
                          : null;
                        const subStatus = sr?.grading_status ?? "incorrect";
                        const showSubDiff =
                          Boolean(userSubAns.trim()) &&
                          Boolean(sq.answer?.trim()) &&
                          subStatus !== "exact_match";

                        return (
                          <div
                            key={`${q.id}-res-${sq.label}`}
                            className={`rounded-xl border bg-background p-3.5 space-y-2 text-xs ${
                              subStyle ? subStyle.cardBorderClass : "border-border"
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-semibold text-foreground">
                                {sq.label}){" "}
                                <MathContent
                                  content={sq.prompt}
                                  className="inline text-xs font-medium text-foreground"
                                />
                              </div>
                              {subStyle ? (
                                <span
                                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${subStyle.badgeClass}`}
                                >
                                  {subStyle.label}
                                </span>
                              ) : null}
                            </div>

                            {showSubDiff ? (
                              <AnswerDiffView
                                userAnswer={userSubAns}
                                expectedAnswer={sq.answer ?? ""}
                                gradingStatus={subStatus}
                                aiFeedback={sr?.ai_feedback ?? null}
                              />
                            ) : (
                              <>
                                <p className="text-foreground">
                                  <span className="text-muted">{t("study.yourAnswerPrefix")}</span>
                                  <strong>{userSubAns || t("study.notAnswered")}</strong>
                                </p>
                                {sq.answer ? (
                                  <div className="rounded-lg bg-emerald-50/70 p-2.5 text-emerald-900">
                                    <span className="font-semibold">{t("study.sampleAnswerPrefix")}</span>
                                    <MathContent
                                      content={sq.answer}
                                      className="inline text-xs"
                                    />
                                  </div>
                                ) : null}
                                {sr?.ai_feedback ? (
                                  <div
                                    className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                                      subStyle?.feedbackBoxClass ?? ""
                                    }`}
                                  >
                                    <span className="font-semibold">{t("study.feedbackPrefix")}</span>
                                    {sr.ai_feedback}
                                  </div>
                                ) : null}
                              </>
                            )}

                            {sq.translation ? (
                              <p className="text-muted">
                                <span className="font-medium">{t("study.translationPrefix")}</span>
                                {sq.translation}
                              </p>
                            ) : null}
                          </div>
                        );
                      })}
                      {graded?.ai_feedback ? (
                        <div
                          className={`rounded-lg border px-3 py-2 text-xs ${statusStyle.feedbackBoxClass}`}
                        >
                          <span className="font-semibold">{t("study.questionSummaryPrefix")}</span>
                          {graded.ai_feedback}
                        </div>
                      ) : null}
                    </div>
                  ) : showDiff ? (
                    <AnswerDiffView
                      userAnswer={graded!.selected_answers[0]!}
                      expectedAnswer={graded!.correct_answers[0]!}
                      gradingStatus={resolvedStatus}
                      aiFeedback={graded?.ai_feedback ?? null}
                    />
                  ) : (
                    <div className="space-y-2">
                      <div className="grid gap-2 rounded-xl bg-background p-3 text-xs sm:grid-cols-2">
                        <p className="text-foreground">
                          <span className="text-muted">{t("study.youSelectedPrefix")}</span>
                          <strong>
                            {graded?.selected_answers.length
                              ? graded.selected_answers.join(", ")
                              : t("study.notAnswered")}
                          </strong>
                        </p>
                        <p className="text-foreground">
                          <span className="text-muted">{t("study.correctAnswerPrefix")}</span>
                          <strong className="text-emerald-700">
                            {graded?.correct_answers.length
                              ? graded.correct_answers.join(", ")
                              : t("study.noAnswerKey")}
                          </strong>
                        </p>
                      </div>
                      {graded?.ai_feedback ? (
                        <div
                          className={`rounded-lg border px-3 py-2 text-xs ${statusStyle.feedbackBoxClass}`}
                        >
                          <span className="font-semibold">{t("study.gradingFeedbackPrefix")}</span>
                          {graded.ai_feedback}
                        </div>
                      ) : null}
                    </div>
                  )}

                  {explanation ? (
                    <div className="rounded-xl border border-primary/20 bg-primary-light/50 p-4 space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                        <IconSparkles className="size-3.5" />
                        {t("study.aiExplanationHeading")}
                      </p>
                      <MathContent content={explanation} className="text-sm text-foreground" />
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={player.explainingQuestionId === q.id}
                      onClick={() => void player.requestExplanation(q.id)}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover disabled:opacity-60"
                    >
                      <IconSparkles className="size-3.5 text-primary" />
                      {player.explainingQuestionId === q.id
                        ? t("study.aiExplainingLong")
                        : t("study.aiExplain")}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      </main>
    );
  }

  // PHASE B: ĐANG LÀM BÀI (Trải đều toàn màn hình + Top Bar sticky + Main Grid 12 cột)
  const currentQ = player.currentQuestion;
  const currentSelected = currentQ ? (player.answers[currentQ.id] ?? []) : [];
  const isFlagged = currentQ ? player.flaggedIds.includes(currentQ.id) : false;
  const isRevealed =
    currentQ &&
    player.activeMode === "practice" &&
    player.revealedIds.includes(currentQ.id);
  const progressPct =
    player.questions.length > 0
      ? Math.round((player.answeredCount * 100) / player.questions.length)
      : 0;
  const isLastQuestion =
    player.questions.length > 0 &&
    player.currentIndex >= player.questions.length - 1;
  const unansweredCount = player.unansweredQuestionIndices.length;
  const activeFilterLabel = computeActiveFilterLabel({
    questions: player.questions,
    attemptQuestionTypes: player.attemptQuestionTypes,
    quizTotalQuestions:
      player.quizTotalQuestions ?? player.overview?.question_count ?? null,
    overviewTypeCounts: player.overview?.question_type_counts ?? null,
    isSpecificSubset: Boolean(initialQuestionIds),
  });
  const canCheckCurrentAnswer = canCheckPracticeAnswer(
    currentQ,
    currentSelected,
  );
  const isCurrentTextQuestion = Boolean(
    currentQ && isTextBasedQuestionType(currentQ.question_type),
  );
  const isCurrentDirty = isQuestionAnswerDirty(
    currentQ,
    currentSelected,
    player.savedAnswers,
  );
  const isCurrentSaved = isQuestionAnswerSaved(
    currentQ,
    currentSelected,
    player.savedAnswers,
  );
  const currentDisplayOptions = currentQ
    ? formatDisplayOptions(currentQ.options)
    : [];

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Top Bar (sticky) */}
      <header className="sticky top-0 z-20 rounded-xl border border-border bg-surface/95 px-4 py-3 backdrop-blur-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-foreground sm:text-base">
                {player.quizTitle}
              </h1>
              <span
                className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  player.activeMode === "exam"
                    ? "bg-amber-50 text-amber-800 border border-amber-200"
                    : "bg-primary-light text-primary"
                }`}
              >
                {player.activeMode === "exam"
                  ? t("study.examBadge")
                  : t("study.practiceBadge")}
              </span>
              {activeFilterLabel ? (
                <span className="inline-flex shrink-0 items-center rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted">
                  {t("study.filterBadge", { label: activeFilterLabel })}
                </span>
              ) : null}
              <PomodoroWidget quizId={quizId} />
            </div>
            <div className="flex items-center gap-3">
              <span className="shrink-0 text-xs font-medium tabular-nums text-muted">
                {t("study.progressLabel", {
                  answered: player.answeredCount,
                  total: player.questions.length,
                  pct: progressPct,
                })}
              </span>
              <div className="h-1.5 max-w-xs flex-1 overflow-hidden rounded-full bg-foreground/10">
                <div
                  className="h-1.5 rounded-full bg-primary transition-all"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {timer.formattedTime ? (
              <div
                role="timer"
                aria-live="off"
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold tabular-nums ${
                  timer.isLowTime
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-border bg-background text-foreground"
                }`}
              >
                <IconClock className="size-4" />
                <span>{timer.formattedTime}</span>
              </div>
            ) : null}

            {/* Chỉ hiện trên mobile/tablet; trên desktop dùng duy nhất nút Nộp bài ở cột phải */}
            <button
              type="button"
              disabled={player.isSubmitting}
              onClick={player.openSubmitModal}
              className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60 lg:hidden"
            >
              {player.isSubmitting ? t("study.submitting") : t("study.submit")}
            </button>
          </div>
        </div>
      </header>

      {player.submitError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <p>{player.submitError.message}</p>
          <button
            type="button"
            onClick={player.confirmSubmit}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground"
          >
            <IconRefresh className="size-3.5" />
            {t("study.retrySubmit")}
          </button>
        </div>
      ) : null}

      {player.explainError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {player.explainError}
        </div>
      ) : null}

      {/* Main Grid 12 cột căn đỉnh tự nhiên (không kéo giãn card câu hỏi) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Cột trái (8 cột): Card câu hỏi */}
        <div className="min-w-0 lg:col-span-8">
          {currentQ ? (
            <article className="rounded-xl border border-border bg-surface p-5 sm:p-6">
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-7 items-center rounded-lg bg-primary-light px-2.5 text-xs font-semibold tabular-nums text-primary">
                      {t("study.questionProgress", {
                        current: player.currentIndex + 1,
                        total: player.questions.length,
                      })}
                    </span>
                    <span className="inline-flex h-6 items-center rounded-md bg-background px-2 text-xs font-medium text-muted">
                      {t(`questionTypes.${currentQ.question_type}`)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => player.toggleFlag(currentQ.id)}
                    aria-pressed={isFlagged}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                      isFlagged
                        ? "border-violet-300 bg-violet-50 text-violet-700"
                        : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
                    }`}
                  >
                    <span
                      className={`inline-flex size-4 items-center justify-center rounded-full ${
                        isFlagged
                          ? "bg-violet-600 text-white"
                          : "bg-violet-100 text-violet-600"
                      }`}
                    >
                      <IconFlag className="size-2.5" />
                    </span>
                    {isFlagged ? t("study.flagged") : t("study.flagForReview")}
                  </button>
                </div>

                {currentQ.question_type === "long_answer" &&
                currentQ.context_text?.trim() ? (
                  <div className="rounded-xl border border-primary/25 bg-primary-light/40 p-4 space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                      {t("study.scenarioHeading")}
                    </p>
                    <MathContent
                      content={currentQ.context_text}
                      className="text-sm leading-relaxed text-foreground"
                    />
                  </div>
                ) : null}

                <MathContent
                  content={currentQ.stem}
                  className="text-base leading-relaxed text-foreground"
                />

                {currentQ.image_url ? (
                  <img
                    src={currentQ.image_url}
                    alt={t("study.imageAlt", { index: player.currentIndex + 1 })}
                    className="max-h-72 rounded-xl border border-border object-contain"
                  />
                ) : null}

                {currentQ.question_type === "short_answer" ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="short-answer-input"
                      className="block text-xs font-medium text-muted"
                    >
                      {t("study.shortAnswerLabel")}
                    </label>
                    <textarea
                      id="short-answer-input"
                      rows={3}
                      value={currentSelected[0] ?? ""}
                      onChange={(e) => player.selectAnswer(currentQ, e.target.value)}
                      placeholder={t("study.shortAnswerPlaceholder")}
                      className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                    />
                  </div>
                ) : currentQ.question_type === "long_answer" &&
                  (currentQ.sub_questions?.length ?? 0) > 0 ? (
                  <div className="space-y-4">
                    {currentQ.sub_questions.map((sq) => {
                      const subVal = getSubQuestionAnswer(
                        currentSelected,
                        sq.label,
                      );
                      return (
                        <div
                          key={`${currentQ.id}-sub-${sq.label}`}
                          className="rounded-xl border border-border bg-background/50 p-4 space-y-2.5"
                        >
                          <label
                            htmlFor={`sub-ans-${currentQ.id}-${sq.label}`}
                            className="block text-sm font-medium text-foreground"
                          >
                            <span className="mr-1.5 font-semibold text-primary">
                              {sq.label})
                            </span>
                            <MathContent
                              content={sq.prompt}
                              className="inline text-sm text-foreground"
                            />
                          </label>
                          <textarea
                            id={`sub-ans-${currentQ.id}-${sq.label}`}
                            rows={4}
                            value={subVal}
                            onChange={(e) =>
                              player.selectSubQuestionAnswer(
                                currentQ.id,
                                sq.label,
                                e.target.value,
                              )
                            }
                            placeholder={t("study.subAnswerPlaceholder", { label: sq.label })}
                            className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                          />
                          {isRevealed && (sq.answer || sq.translation) ? (
                            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 space-y-1 text-xs">
                              {sq.answer ? (
                                <div className="text-emerald-900">
                                  <span className="font-semibold">{t("study.sampleAnswerPrefix")}</span>
                                  <MathContent
                                    content={sq.answer}
                                    className="inline text-xs"
                                  />
                                </div>
                              ) : null}
                              {sq.translation ? (
                                <p className="text-emerald-800/80">
                                  <span className="font-medium">{t("study.translationPrefix")}</span>
                                  {sq.translation}
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : currentQ.question_type === "long_answer" ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="long-answer-input"
                      className="block text-xs font-medium text-muted"
                    >
                      {t("study.longAnswerLabel")}
                    </label>
                    <textarea
                      id="long-answer-input"
                      rows={6}
                      value={currentSelected[0] ?? ""}
                      onChange={(e) => player.selectAnswer(currentQ, e.target.value)}
                      placeholder={t("study.longAnswerPlaceholder")}
                      className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm leading-relaxed text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                    />
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {currentDisplayOptions.map((opt) => {
                      const checked = currentSelected.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition-colors ${
                            checked
                              ? "border-focus bg-primary-light/50 ring-2 ring-focus"
                              : "border-border-strong bg-surface hover:bg-item-hover"
                          }`}
                        >
                          <input
                            type={
                              currentQ.question_type === "multiple_choice"
                                ? "checkbox"
                                : "radio"
                            }
                            name={`answer-${currentQ.id}`}
                            checked={checked}
                            onChange={() => player.selectAnswer(currentQ, opt.id)}
                            className="mt-1 size-4 accent-primary"
                          />
                          <span className="font-semibold text-foreground">
                            {opt.display_label}.
                          </span>
                          <MathContent
                            content={opt.content}
                            className="min-w-0 flex-1 text-foreground"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}

                {player.activeMode === "practice" && isRevealed ? (
                  <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700">
                    <strong>{t("study.correctAnswerPrefix")}</strong>
                    {currentQ.correct_answers?.length
                      ? currentQ.correct_answers
                          .map((ans) => {
                            const matchedOpt = currentDisplayOptions.find(
                              (opt) => opt.id === ans,
                            );
                            return matchedOpt
                              ? `${matchedOpt.display_label}. ${matchedOpt.content}`
                              : ans;
                          })
                          .join(", ")
                      : (currentQ.sub_questions?.length ?? 0) > 0
                        ? t("study.seeSampleAnswersAbove")
                        : t("study.noAnswerKey")}
                  </div>
                ) : null}

                {player.activeMode === "practice" &&
                player.explanations[currentQ.id] ? (
                  <div className="rounded-xl border border-primary/20 bg-primary-light/50 p-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                        <IconSparkles className="size-3.5" />
                        {t("study.aiExplanationHeading")}
                      </p>
                      {player.cachedExplanations[currentQ.id] ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          {t("study.cachedBadge")}
                        </span>
                      ) : null}
                    </div>
                    <MathContent
                      content={player.explanations[currentQ.id]!}
                      className="text-sm text-foreground"
                    />
                  </div>
                ) : null}

                <div className="flex flex-wrap items-start gap-2 pt-1">
                  <QuestionAnnotationControls
                    questionId={currentQ.id}
                    isBookmarked={Boolean(
                      annotations.annotationsMap[currentQ.id]?.is_bookmarked,
                    )}
                    note={annotations.annotationsMap[currentQ.id]?.note}
                    isSaving={annotations.isSaving}
                    onToggleBookmark={annotations.toggleBookmark}
                    onSaveNote={annotations.saveNote}
                  />
                  {player.activeMode === "practice" && isRevealed ? (
                    <CommunityMnemonicsBox questionId={currentQ.id} />
                  ) : null}
                </div>
              </div>

              {/* Chân card: nút Câu trước (phụ rõ nét), Lưu câu trả lời / Practice actions, Câu tiếp theo (nổi bật chính) */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                <button
                  type="button"
                  disabled={player.currentIndex === 0}
                  onClick={player.prevQuestion}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <span aria-hidden="true">←</span>
                  {t("study.prevQuestion")}
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {isCurrentTextQuestion ? (
                    <button
                      type="button"
                      disabled={!canCheckCurrentAnswer}
                      onClick={() => player.saveTextAnswer(currentQ.id)}
                      className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-3.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                        isCurrentDirty
                          ? "border-amber-500 bg-amber-500 text-white shadow-sm hover:bg-amber-600"
                          : isCurrentSaved
                            ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            : "border-slate-300 bg-surface text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {isCurrentDirty ? (
                        <>
                          <span className="size-2 rounded-full bg-white" />
                          {t("study.saveAnswerUnsaved")}
                        </>
                      ) : isCurrentSaved ? (
                        <>
                          <IconCheckCircle className="size-3.5 text-emerald-600" />
                          {t("study.answerSaved")}
                        </>
                      ) : (
                        t("study.saveAnswer")
                      )}
                    </button>
                  ) : null}

                  {player.activeMode === "practice" ? (
                    <>
                      <button
                        type="button"
                        disabled={!canCheckCurrentAnswer}
                        title={
                          !canCheckCurrentAnswer
                            ? t("study.checkAnswerDisabledTitle")
                            : t("study.checkAnswerTitle")
                        }
                        onClick={() => player.revealPracticeAnswer(currentQ.id)}
                        className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <IconCheckCircle className="size-3.5 text-emerald-600" />
                        {t("study.checkAnswer")}
                      </button>
                      <button
                        type="button"
                        disabled={player.explainingQuestionId === currentQ.id}
                        onClick={() => void player.requestExplanation(currentQ.id)}
                        className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover disabled:opacity-60"
                      >
                        <IconSparkles className="size-3.5 text-primary" />
                        {player.explainingQuestionId === currentQ.id
                          ? t("study.aiExplainingShort")
                          : t("study.aiExplanationHeading")}
                      </button>
                    </>
                  ) : null}
                </div>

                <button
                  type="button"
                  disabled={isLastQuestion}
                  onClick={player.nextQuestion}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t("study.nextQuestion")}
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </article>
          ) : null}

          {/* Dải gợi ý phím tắt & trạng thái tự lưu dưới Card câu hỏi */}
          {currentQ ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface/70 px-4 py-2.5 text-xs text-muted">
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-border-strong bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                    ← / →
                  </kbd>
                  <span>{t("study.shortcutOr")}</span>
                  <kbd className="rounded border border-border-strong bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                    Alt + ←/→
                  </kbd>
                  <span>{t("study.shortcutSwitch")}</span>
                </span>
                {!isCurrentTextQuestion ? (
                  <span className="inline-flex items-center gap-1">
                    <kbd className="rounded border border-border-strong bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                      1–4 / A–D
                    </kbd>
                    <span>{t("study.shortcutSelectOption")}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <kbd className="rounded border border-border-strong bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                      Esc
                    </kbd>
                    <span>{t("study.shortcutExitInput")}</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-border-strong bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                    Ctrl + Enter
                  </kbd>
                  <span>
                    {player.activeMode === "practice"
                      ? t("study.shortcutSaveAndCheck")
                      : t("study.saveAnswer")}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-border-strong bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                    F
                  </kbd>
                  <span>{t("study.shortcutFlag")}</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {player.flaggedIds.length > 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-violet-700">
                    <IconFlag className="size-3" />
                    {t("study.flaggedCount", { count: player.flaggedIds.length })}
                  </span>
                ) : null}
                <span>{t("study.autoSavedProgress")}</span>
              </div>
            </div>
          ) : null}
        </div>

        {/* Cột phải (4 cột): Bảng Danh sách câu hỏi sticky */}
        <aside className="lg:col-span-4">
          <div className="rounded-xl border border-border bg-surface p-4 space-y-4 lg:sticky lg:top-20">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                {t("study.questionListTitle")}
              </h2>
              <span className="text-xs tabular-nums text-muted">
                {t("study.completedProgress", {
                  answered: player.answeredCount,
                  total: player.questions.length,
                })}
              </span>
            </div>

            <div className="max-h-[calc(100vh-20rem)] overflow-y-auto pr-1">
              <nav
                aria-label={t("study.questionNavAria")}
                className="grid grid-cols-6 gap-1.5"
              >
                {player.questions.map((q, idx) => {
                  const completion = getQuestionCompletionState(
                    q,
                    player.answers[q.id],
                    player.savedAnswers,
                  );
                  const flagged = player.flaggedIds.includes(q.id);
                  const isCurrent = idx === player.currentIndex;

                  const baseStatusStyle =
                    completion.status === "complete"
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold hover:bg-emerald-100"
                      : completion.status === "partial"
                        ? "border-amber-400 bg-amber-50 text-amber-700 font-semibold hover:bg-amber-100"
                        : "border-slate-200 bg-white text-slate-600 font-medium hover:bg-slate-50";

                  const currentRing = isCurrent
                    ? "ring-2 ring-blue-600 ring-offset-2"
                    : "";

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => player.goToQuestion(idx)}
                      aria-current={isCurrent ? "step" : undefined}
                      title={
                        completion.status === "partial"
                          ? completion.missingSubLabels.length > 0
                            ? t("study.navPartialMissingSubs", {
                                index: idx + 1,
                                labels: completion.missingSubLabels.join(", "),
                              })
                            : t("study.navPartialUnsaved", { index: idx + 1 })
                          : completion.status === "complete"
                            ? t("study.navComplete", { index: idx + 1 })
                            : t("study.navUnanswered", { index: idx + 1 })
                      }
                      className={`relative flex h-9 cursor-pointer items-center justify-center rounded-lg border text-xs tabular-nums transition-colors ${baseStatusStyle} ${currentRing}`}
                    >
                      {idx + 1}
                      {flagged ? (
                        <span
                          aria-label={t("study.flagged")}
                          className="absolute -right-1 -top-1 inline-flex size-3.5 items-center justify-center rounded-full bg-violet-600 text-white ring-2 ring-surface"
                        >
                          <IconFlag className="size-2" />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Chú thích trạng thái */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border pt-3 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-slate-300 bg-white ring-2 ring-blue-600" />
                {t("study.legendViewing")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-emerald-500 bg-emerald-50" />
                {t("study.legendComplete")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-amber-400 bg-amber-50" />
                {t("study.legendPartial")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-slate-200 bg-white" />
                {t("study.legendUnanswered")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex size-3 items-center justify-center rounded-full bg-violet-600 text-white">
                  <IconFlag className="size-2" />
                </span>
                {t("study.flagForReview")}
              </span>
            </div>

            {/* Thống kê nhanh + nút Nộp bài */}
            <div className="grid grid-cols-2 gap-2 text-center text-xs">
              <div className="rounded-lg bg-background p-2">
                <p className="text-base font-semibold tabular-nums text-emerald-700">
                  {player.answeredCount}
                </p>
                <p className="text-[11px] text-muted">{t("study.statCompleted")}</p>
              </div>
              <div className="rounded-lg bg-background p-2">
                <p className="text-base font-semibold tabular-nums text-amber-700">
                  {unansweredCount}
                </p>
                <p className="text-[11px] text-muted">{t("study.statIncomplete")}</p>
              </div>
            </div>

            <button
              type="button"
              disabled={player.isSubmitting}
              onClick={player.openSubmitModal}
              className="h-10 w-full cursor-pointer rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              {player.isSubmitting ? t("study.submitting") : t("study.submit")}
            </button>
          </div>
        </aside>
      </div>

      {/* Modal xác nhận trước khi nộp bài */}
      {player.isSubmitModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-[1px]"
          onClick={player.closeSubmitModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-modal-title"
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            {unansweredCount > 0 ? (
              <>
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                    <IconAlertTriangle className="size-5" />
                  </span>
                  <div className="space-y-1">
                    <h2
                      id="submit-modal-title"
                      className="text-base font-semibold text-foreground"
                    >
                      {t("study.submitModalIncompleteTitle")}
                    </h2>
                    <p className="text-sm text-muted">
                      {t("study.submitModalIncompletePrefix")}{" "}
                      <strong className="text-foreground">
                        {t("study.submitModalIncompleteCount", { count: unansweredCount })}
                      </strong>{" "}
                      {t("study.submitModalIncompleteSuffix")}
                      {player.unsavedQuestionIndices.length > 0
                        ? ` ${t("study.submitModalUnsavedAutoCollect")}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="max-h-40 overflow-y-auto rounded-xl border border-border bg-background/60 p-3">
                  <p className="mb-2 text-[11px] font-medium text-muted">
                    {t("study.submitModalJumpHint")}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {player.unansweredQuestionIndices.map((qIdx) => {
                      const missingSubs = player.incompleteSubQuestions[qIdx];
                      const isUnsaved = player.unsavedQuestionIndices.includes(qIdx);
                      return (
                        <button
                          key={`missing-${qIdx}`}
                          type="button"
                          onClick={() => player.jumpToQuestionFromModal(qIdx)}
                          className="inline-flex h-7 cursor-pointer items-center rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-medium tabular-nums text-amber-800 transition-colors hover:bg-amber-100"
                        >
                          {t("study.questionNumber", { index: qIdx + 1 })}
                          {missingSubs && missingSubs.length > 0
                            ? ` ${t("study.missingSubsTag", { labels: missingSubs.join(", ") })}`
                            : isUnsaved
                              ? ` ${t("study.unsavedTag")}`
                              : ""}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button
                    ref={modalCancelRef}
                    type="button"
                    onClick={player.closeSubmitModal}
                    className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                  >
                    {t("study.backToReviewBtn")}
                  </button>
                  <button
                    type="button"
                    disabled={player.isSubmitting}
                    onClick={player.confirmSubmit}
                    className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover disabled:opacity-60"
                  >
                    {t("study.submitAnywayBtn")}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                    <IconCheckCircle className="size-5" />
                  </span>
                  <div className="space-y-1">
                    <h2
                      id="submit-modal-title"
                      className="text-base font-semibold text-foreground"
                    >
                      {t("study.submitModalConfirmTitle")}
                    </h2>
                    <p className="text-sm text-muted">
                      {t("study.submitModalConfirmPrefix")}{" "}
                      <strong className="text-foreground">
                        {t("study.submitModalConfirmCount", {
                          answered: player.questions.length,
                          total: player.questions.length,
                        })}
                      </strong>
                      {t("study.submitModalConfirmSuffix")}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  <button
                    ref={modalCancelRef}
                    type="button"
                    onClick={player.closeSubmitModal}
                    className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
                  >
                    {t("study.backToReviewBtn")}
                  </button>
                  <button
                    type="button"
                    disabled={player.isSubmitting}
                    onClick={player.confirmSubmit}
                    className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
                  >
                    {t("study.confirmSubmitBtn")}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </main>
  );
}
