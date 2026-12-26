"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import { MathContent } from "@/components/MathContent";
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconEye,
  IconEyeOff,
  IconFileImage,
  IconMessageSquare,
  IconPlus,
  IconRefresh,
  IconTrash,
} from "@/components/ui/Icons";
import { useQuizEditor } from "@/hooks/useQuizEditor";
import {
  getQuestionValidationState,
  shouldShowScenarioEditor,
  shouldShowSubQuestionsEditor,
} from "@/lib/quiz-editor-utils";
import {
  ALL_QUESTION_TYPES,
  type QuestionType,
  type QuizMode,
} from "@/types/quiz.schema";

function hasLatexSyntax(text: string): boolean {
  return /\$\$[\s\S]+?\$\$|\$[^$\n]+\$/.test(text);
}

export default function QuizEditorPage() {
  const { t, i18n } = useTranslation();
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";

  const {
    sourceMode,
    quizId,
    isPublic,
    toggleVisibility,
    isTogglingVisibility,
    visibilityError,
    isLoading,
    isError,
    error,
    isNotFound,
    refetch,
    metadata,
    updateMetadata,
    questions,
    filteredQuestions,
    filter,
    setFilter,
    needsReviewCount,
    explanationCount,
    isDirty,
    lastSavedAt,
    restoredFromDraft,
    updateQuestion,
    changeQuestionType,
    updateOption,
    addOption,
    removeOption,
    toggleAnswer,
    toggleNeedsReview,
    updateShortAnswers,
    addSubQuestion,
    updateSubQuestion,
    removeSubQuestion,
    mergeQuestions,
    clearAllExplanations,
    saveDraft,
    discardLocalDraft,
    addQuestion,
    duplicateQuestion,
    deleteQuestion,
    moveQuestion,
    uploadQuestionImage,
    removeQuestionImage,
    uploadingQuestionId,
    imageUploadError,
    clearImageUploadError,
    publishQuiz,
    isPublishing,
    publishMutationError,
    publishErrors,
    needsMissingAnswerConfirmation,
    publishedQuizId,
  } = useQuizEditor(id);

  // undefined = tự động chỉ hiện khi có LaTeX ($...$); true/false = người dùng chủ động bật/tắt
  const [previewMap, setPreviewMap] = useState<Record<string, boolean>>({});
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [expandedExplanations, setExpandedExplanations] = useState<
    Record<string, boolean>
  >({});
  const [metadataExpanded, setMetadataExpanded] = useState(true);
  const [confirmClearExplanations, setConfirmClearExplanations] =
    useState(false);
  const [selectedForMerge, setSelectedForMerge] = useState<string[]>([]);
  const [expandedContexts, setExpandedContexts] = useState<
    Record<string, boolean>
  >({});

  function toggleSelectForMerge(localId: string) {
    setSelectedForMerge((prev) =>
      prev.includes(localId)
        ? prev.filter((item) => item !== localId)
        : [...prev, localId],
    );
  }

  function handleMergeSelected() {
    if (selectedForMerge.length < 2) {
      return;
    }
    mergeQuestions(selectedForMerge);
    setSelectedForMerge([]);
  }

  // Phím tắt Ctrl+S / Cmd+S để lưu nháp nhanh
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveDraft();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [saveDraft]);

  const formattedSavedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString(
        i18n.language === "en" ? "en-US" : "vi-VN",
        {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        },
      )
    : null;

  function handleConfirmClearExplanations() {
    clearAllExplanations();
    setExpandedExplanations({});
    setConfirmClearExplanations(false);
  }

  function togglePreview(localId: string, currentlyVisible: boolean) {
    setPreviewMap((prev) => ({ ...prev, [localId]: !currentlyVisible }));
  }

  function toggleCollapse(localId: string) {
    setCollapsedMap((prev) => ({ ...prev, [localId]: !prev[localId] }));
  }

  const allCollapsed =
    filteredQuestions.length > 0 &&
    filteredQuestions.every((q) => Boolean(collapsedMap[q.local_id]));

  function toggleCollapseAll() {
    const nextState = !allCollapsed;
    const nextMap: Record<string, boolean> = { ...collapsedMap };
    for (const q of filteredQuestions) {
      nextMap[q.local_id] = nextState;
    }
    setCollapsedMap(nextMap);
  }

  async function handleImageChange(
    localId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    try {
      await uploadQuestionImage(localId, file);
    } catch {
      // Lỗi đã được hiển thị qua imageUploadError
    }
  }

  // 1. Loading
  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <div className="h-6 w-48 animate-pulse rounded-lg bg-foreground/10" />
        <div
          role="status"
          className="rounded-xl border border-border bg-surface p-6 space-y-4"
        >
          <div className="h-5 w-40 animate-pulse rounded bg-foreground/10" />
          <div className="h-10 w-full animate-pulse rounded-xl bg-foreground/5" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-foreground/5" />
          <p className="sr-only">
            {t("editor.loadingSr")}
          </p>
        </div>
      </main>
    );
  }

  // 2. Error + Retry
  if (isError) {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <h1 className="text-xl font-semibold text-foreground">{t("editor.pageTitleFallback")}</h1>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
        >
          <p className="text-sm font-medium text-red-700">
            {t("editor.loadErrorTitle")}
          </p>
          <p className="text-sm text-red-700">
            {error?.message ?? t("editor.unknownError")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              <IconRefresh className="size-4" />
              {t("common.retry")}
            </button>
            <Link
              href="/upload"
              className="inline-flex h-9 items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              {t("editor.backToUpload")}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  // 3. Empty / Not Found
  if (isNotFound) {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <h1 className="text-xl font-semibold text-foreground">{t("editor.pageTitleFallback")}</h1>
        <div className="rounded-xl border border-border bg-surface p-8 text-center space-y-3">
          <p className="text-base font-medium text-foreground">
            {t("editor.notFoundTitle")}
          </p>
          <p className="text-sm text-muted">
            {t("editor.notFoundDesc")}
          </p>
          <Link
            href="/upload"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            {t("editor.uploadNewDoc")}
          </Link>
        </div>
      </main>
    );
  }

  const timeLimitMinutes =
    metadata.default_time_limit !== null
      ? Math.round(metadata.default_time_limit / 60)
      : "";

  return (
    <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      {/* Header tiêu đề */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-foreground">
            {sourceMode === "extraction_job"
              ? t("editor.titleReview")
              : t("editor.titleEdit")}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <span className="text-muted">
              {t("common.questionsCount", { count: questions.length })}
            </span>
            {needsReviewCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-700">
                <IconAlertTriangle className="size-3.5" />
                {t("editor.needsReviewBadge", { count: needsReviewCount })}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700">
                <IconCheckCircle className="size-3.5" />
                {t("editor.allReviewedBadge")}
              </span>
            )}
            {isDirty ? (
              <span className="text-amber-700 font-medium">· {t("editor.unsavedChanges")}</span>
            ) : formattedSavedTime ? (
              <span className="text-emerald-700">
                ·{" "}
                {restoredFromDraft
                  ? t("editor.restoredDraftAt", { time: formattedSavedTime })
                  : t("editor.savedDraftAt", { time: formattedSavedTime })}
              </span>
            ) : null}
            {restoredFromDraft ? (
              <button
                type="button"
                onClick={discardLocalDraft}
                className="cursor-pointer text-muted underline underline-offset-2 hover:text-foreground"
              >
                {t("editor.restoreOriginal")}
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          {quizId || publishedQuizId ? (
            <button
              type="button"
              disabled={isTogglingVisibility}
              onClick={() => {
                void toggleVisibility(!isPublic).catch(() => {
                  // Lỗi đã hiển thị bên dưới
                });
              }}
              className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors disabled:opacity-50 ${
                isPublic
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
              }`}
            >
              <span
                className={`size-2 rounded-full ${
                  isPublic ? "bg-emerald-500" : "bg-zinc-400"
                }`}
              />
              {isPublic ? t("editor.visibilityPublic") : t("editor.visibilityPrivateAction")}
            </button>
          ) : null}
          <Link
            href={quizId || publishedQuizId ? `/quizzes/${quizId ?? publishedQuizId}` : "/quizzes"}
            className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            {quizId || publishedQuizId ? t("editor.backToQuiz") : t("editor.libraryLink")}
          </Link>
        </div>
      </header>

      {visibilityError ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {visibilityError.message}
        </div>
      ) : null}

      {/* 4. Progress bar khi đang xuất bản hoặc nén/upload ảnh */}
      {isPublishing || uploadingQuestionId ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-border bg-surface p-4 space-y-2"
        >
          <p className="text-sm font-medium text-foreground">
            {isPublishing
              ? t("editor.publishingProgress")
              : t("editor.uploadingImageProgress")}
          </p>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
            <div className="h-1.5 w-2/3 animate-pulse rounded-full bg-primary" />
          </div>
        </div>
      ) : null}

      {publishedQuizId ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
            <IconCheckCircle className="size-4 shrink-0" />
            {t("editor.publishSuccess")}
          </div>
          <Link
            href={`/study/${publishedQuizId}`}
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            {t("editor.openStudyScreen")}
          </Link>
        </div>
      ) : null}

      {imageUploadError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <p>{imageUploadError}</p>
          <button
            type="button"
            onClick={clearImageUploadError}
            className="shrink-0 cursor-pointer text-xs font-medium underline underline-offset-2"
          >
            {t("common.close")}
          </button>
        </div>
      ) : null}

      {publishMutationError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2.5"
        >
          <p className="text-sm font-medium text-red-700">{t("editor.publishErrorTitle")}</p>
          <p className="text-sm text-red-700">{publishMutationError.message}</p>
          <button
            type="button"
            onClick={() => void publishQuiz({ confirmMissingAnswers: false })}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconRefresh className="size-3.5" />
            {t("common.retry")}
          </button>
        </div>
      ) : null}

      {publishErrors.length > 0 ? (
        <div
          role="alert"
          className={`rounded-xl border p-4 space-y-3 ${
            needsMissingAnswerConfirmation
              ? "border-amber-200 bg-amber-50 text-amber-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <p className="text-sm font-semibold">
            {needsMissingAnswerConfirmation
              ? t("editor.publishWarningTitle")
              : t("editor.publishValidationErrorTitle")}
          </p>
          <ul className="list-disc pl-5 text-sm space-y-1">
            {publishErrors.map((msg, idx) => (
              <li key={idx}>{msg}</li>
            ))}
          </ul>
          {needsMissingAnswerConfirmation ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setFilter("needs_review")}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
              >
                {t("editor.filterNeedsReviewBtn")}
              </button>
              <button
                type="button"
                disabled={isPublishing}
                onClick={() => void publishQuiz({ confirmMissingAnswers: true })}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                {t("editor.publishAnywayBtn")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Metadata bộ đề (có thể thu gọn để tập trung sửa câu hỏi) */}
      <section
        aria-labelledby="quiz-metadata-heading"
        className="rounded-xl border border-border bg-surface"
      >
        <button
          type="button"
          onClick={() => setMetadataExpanded((prev) => !prev)}
          aria-expanded={metadataExpanded}
          className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-3.5 text-left"
        >
          <div className="min-w-0 flex-1">
            <h2
              id="quiz-metadata-heading"
              className="text-sm font-semibold text-foreground"
            >
              {t("editor.metadataTitle")}
            </h2>
            {!metadataExpanded ? (
              <p className="mt-0.5 truncate text-xs text-muted">
                {metadata.title || t("editor.untitled")}
                {metadata.subject_tag ? ` · ${metadata.subject_tag}` : ""}
                {metadata.default_time_limit
                  ? ` · ${t("editor.minutesShort", { count: Math.round(metadata.default_time_limit / 60) })}`
                  : ""}
              </p>
            ) : null}
          </div>
          {metadataExpanded ? (
            <IconChevronUp className="size-4 text-muted" />
          ) : (
            <IconChevronDown className="size-4 text-muted" />
          )}
        </button>

        {metadataExpanded ? (
          <div className="border-t border-border px-5 py-4 grid gap-3.5 sm:grid-cols-6">
            <div className="space-y-1 sm:col-span-4">
              <label
                htmlFor="quiz-title"
                className="block text-xs font-medium text-muted"
              >
                {t("editor.titleLabel")}
              </label>
              <input
                id="quiz-title"
                type="text"
                required
                value={metadata.title}
                onChange={(e) => updateMetadata({ title: e.target.value })}
                placeholder={t("editor.titlePlaceholder")}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="quiz-subject"
                className="block text-xs font-medium text-muted"
              >
                {t("editor.subjectLabel")}
              </label>
              <input
                id="quiz-subject"
                type="text"
                value={metadata.subject_tag}
                onChange={(e) => updateMetadata({ subject_tag: e.target.value })}
                placeholder={t("editor.subjectPlaceholder")}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="quiz-mode"
                className="block text-xs font-medium text-muted"
              >
                {t("editor.defaultModeLabel")}
              </label>
              <select
                id="quiz-mode"
                value={metadata.mode_default}
                onChange={(e) =>
                  updateMetadata({ mode_default: e.target.value as QuizMode })
                }
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              >
                <option value="practice">{t("editor.modePractice")}</option>
                <option value="exam">{t("editor.modeExam")}</option>
              </select>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="quiz-time-limit"
                className="block text-xs font-medium text-muted"
              >
                {t("editor.timeLimitLabel")}
              </label>
              <input
                id="quiz-time-limit"
                type="number"
                min={1}
                value={timeLimitMinutes}
                onChange={(e) => {
                  const raw = e.target.value.trim();
                  if (!raw) {
                    updateMetadata({ default_time_limit: null });
                  } else {
                    const mins = Number.parseInt(raw, 10);
                    if (Number.isFinite(mins) && mins > 0) {
                      updateMetadata({ default_time_limit: mins * 60 });
                    }
                  }
                }}
                placeholder={t("editor.noTimeLimitPlaceholder")}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="quiz-description"
                className="block text-xs font-medium text-muted"
              >
                {t("editor.descriptionLabel")}
              </label>
              <input
                id="quiz-description"
                type="text"
                value={metadata.description}
                onChange={(e) => updateMetadata({ description: e.target.value })}
                placeholder={t("editor.descriptionPlaceholder")}
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>
          </div>
        ) : null}
      </section>

      {/* Sticky Toolbar: lọc + thu gọn + thêm câu + xuất bản */}
      <div className="sticky top-0 z-20 -mx-4 border-y border-border bg-background/95 px-4 py-2.5 backdrop-blur-xs sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label={t("editor.filterTablistAria")}
            className="inline-flex rounded-lg border border-border bg-surface p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filter === "all"}
              onClick={() => setFilter("all")}
              className={`h-8 cursor-pointer rounded-md px-3 text-xs font-medium tabular-nums transition-colors ${
                filter === "all"
                  ? "bg-tab-selected text-foreground"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {t("editor.filterAll", { count: questions.length })}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === "needs_review"}
              onClick={() => setFilter("needs_review")}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium tabular-nums transition-colors ${
                filter === "needs_review"
                  ? "bg-amber-50 text-amber-700"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {t("editor.filterNeedsReview", { count: needsReviewCount })}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedForMerge.length >= 2 ? (
              <div className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary bg-primary-light px-2.5 text-xs">
                <button
                  type="button"
                  onClick={handleMergeSelected}
                  className="cursor-pointer font-semibold text-primary hover:underline"
                >
                  {t("editor.mergeSelectedBtn", { count: selectedForMerge.length })}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedForMerge([])}
                  className="cursor-pointer text-muted hover:text-foreground"
                >
                  {t("common.cancel")}
                </button>
              </div>
            ) : null}

            {explanationCount > 0 ? (
              confirmClearExplanations ? (
                <div className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs">
                  <span className="font-medium text-red-700 tabular-nums">
                    {t("editor.confirmClearExplanationsPrompt", { count: explanationCount })}
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmClearExplanations}
                    className="cursor-pointer rounded bg-red-600 px-2 py-0.5 font-medium text-white transition-colors hover:bg-red-700"
                  >
                    {t("editor.confirmBtn")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearExplanations(false)}
                    className="cursor-pointer rounded px-1.5 py-0.5 text-red-700 transition-colors hover:bg-red-100"
                  >
                    {t("common.cancel")}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearExplanations(true)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-rose-700 tabular-nums transition-colors hover:border-red-200 hover:bg-red-50"
                >
                  <IconTrash className="size-3.5" />
                  {t("editor.clearAllExplanationsBtn", { count: explanationCount })}
                </button>
              )
            ) : null}

            {filteredQuestions.length > 0 ? (
              <button
                type="button"
                onClick={toggleCollapseAll}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
              >
                {allCollapsed ? (
                  <>
                    <IconChevronDown className="size-3.5" />
                    {t("editor.expandAll")}
                  </>
                ) : (
                  <>
                    <IconChevronUp className="size-3.5" />
                    {t("editor.collapseAll")}
                  </>
                )}
              </button>
            ) : null}

            <button
              type="button"
              onClick={addQuestion}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              <IconPlus className="size-3.5" />
              {t("editor.addQuestionShort")}
            </button>

            <button
              type="button"
              onClick={() => saveDraft()}
              title={t("editor.saveDraftTooltip")}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                isDirty
                  ? "border-primary bg-primary-light text-primary hover:bg-primary/15"
                  : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
              }`}
            >
              {isDirty ? t("editor.saveDraftDirty") : t("editor.draftSavedBtn")}
            </button>

            <button
              type="button"
              disabled={isPublishing}
              onClick={() => void publishQuiz({ confirmMissingAnswers: false })}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              {isPublishing ? t("editor.savingBtn") : t("editor.publishBtn")}
            </button>
          </div>
        </div>
      </div>

      {/* Nội dung chính 2 cột trên màn hình rộng: danh sách câu hỏi + mục lục nhảy nhanh */}
      <div className="flex items-start gap-6">
        <section aria-label={t("editor.questionListAria")} className="min-w-0 flex-1 space-y-3">
        {filteredQuestions.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center space-y-3">
            {questions.length === 0 ? (
              <>
                <p className="text-sm font-medium text-foreground">
                  {t("editor.noQuestionsYet")}
                </p>
                <button
                  type="button"
                  onClick={addQuestion}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                >
                  <IconPlus className="size-4" />
                  {t("editor.addFirstQuestion")}
                </button>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground">
                  {t("editor.noNeedsReviewLeft")}
                </p>
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
                >
                  {t("editor.viewAllQuestions", { count: questions.length })}
                </button>
              </>
            )}
          </div>
        ) : (
          <ol className="space-y-3">
            {filteredQuestions.map((q) => {
              const validation = getQuestionValidationState(q);
              const isMissingAnswer = validation.status === "missing_answer";
              const flagged = validation.status !== "valid";
              const isCollapsed = Boolean(collapsedMap[q.local_id]);
              const manualPreview = previewMap[q.local_id];
              const stemHasMath = hasLatexSyntax(q.stem);
              const anyOptionHasMath = q.options.some((o) =>
                hasLatexSyntax(o.content),
              );
              const showStemPreview =
                manualPreview !== undefined ? manualPreview : stemHasMath;
              const showAnyPreview =
                manualPreview !== undefined
                  ? manualPreview
                  : stemHasMath || anyOptionHasMath;
              const isFirst = q.order_index === 1;
              const isLast = q.order_index === questions.length;
              const hasExplanation = Boolean(q.explanation?.trim());
              const showExplanationInput =
                hasExplanation || Boolean(expandedExplanations[q.local_id]);

              const subCount = (q.sub_questions ?? []).length;
              const correctLabels =
                q.question_type === "long_answer" && subCount > 0
                  ? isMissingAnswer
                    ? ""
                    : t("editor.subQuestionsComplete", { count: subCount })
                  : q.question_type === "short_answer" ||
                      q.question_type === "long_answer"
                    ? q.correct_answers.join("; ")
                    : q.options
                        .filter((o) => q.correct_answers.includes(o.id))
                        .map((o) => o.label)
                        .join(", ");

              return (
                <li
                  key={q.local_id}
                  id={`question-${q.order_index}`}
                  className={`scroll-mt-20 rounded-xl border bg-surface transition-colors ${
                    isMissingAnswer
                      ? "border-red-300 ring-1 ring-red-200/70"
                      : flagged
                        ? "border-amber-300 ring-1 ring-amber-200/60"
                        : "border-border"
                  }`}
                >
                  {/* Đầu thẻ 1 hàng gọn */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => toggleCollapse(q.local_id)}
                        aria-expanded={!isCollapsed}
                        aria-label={
                          isCollapsed
                            ? t("editor.expandQuestionAria", { index: q.order_index })
                            : t("editor.collapseQuestionAria", { index: q.order_index })
                        }
                        className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-button-hover hover:text-foreground"
                      >
                        {isCollapsed ? (
                          <IconChevronDown className="size-4" />
                        ) : (
                          <IconChevronUp className="size-4" />
                        )}
                      </button>

                      <input
                        type="checkbox"
                        checked={selectedForMerge.includes(q.local_id)}
                        onChange={() => toggleSelectForMerge(q.local_id)}
                        title={t("editor.selectForMergeTitle")}
                        aria-label={t("editor.selectForMergeAria", { index: q.order_index })}
                        className="size-3.5 shrink-0 cursor-pointer accent-primary"
                      />

                      <span className="inline-flex h-6 shrink-0 items-center rounded-md bg-background px-2 font-semibold tabular-nums text-foreground">
                        {t("editor.questionNumber", { index: q.order_index })}
                      </span>

                      {isMissingAnswer ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700">
                          <IconAlertTriangle className="size-3" />
                          {t("editor.missingAnswerBadge")}
                        </span>
                      ) : flagged ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
                          <IconAlertTriangle className="size-3" />
                          {t("editor.needsReviewLabel")}
                        </span>
                      ) : null}

                      {q.confidence_level !== "high" ? (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-medium ${
                            q.confidence_level === "low"
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {q.confidence_level === "low"
                            ? t("editor.confidenceLow")
                            : t("editor.confidenceMedium")}
                        </span>
                      ) : null}

                      {q.source_page ? (
                        <span className="hidden shrink-0 text-muted sm:inline">
                          {t("editor.sourcePageShort", { page: q.source_page })}
                        </span>
                      ) : null}

                      {isCollapsed ? (
                        <button
                          type="button"
                          onClick={() => toggleCollapse(q.local_id)}
                          className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm text-foreground hover:text-primary"
                        >
                          {q.stem.trim() || t("editor.emptyStemPlaceholder")}
                        </button>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {isCollapsed ? (
                        <span
                          className={`mr-1 max-w-44 truncate rounded-md px-2 py-0.5 text-xs font-medium ${
                            isMissingAnswer
                              ? "bg-red-50 text-red-700"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {isMissingAnswer
                            ? (validation.message ?? t("editor.missingAnswerBadge"))
                            : correctLabels
                              ? t("editor.answerPrefix", { labels: correctLabels })
                              : t("editor.statusOk")}
                        </span>
                      ) : (
                        <select
                          id={`q-type-${q.local_id}`}
                          aria-label={t("editor.questionTypeAria", { index: q.order_index })}
                          value={q.question_type}
                          onChange={(e) =>
                            changeQuestionType(
                              q.local_id,
                              e.target.value as QuestionType,
                            )
                          }
                          className="h-7 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground outline-hidden transition-colors hover:border-border-strong focus:border-focus"
                        >
                          {ALL_QUESTION_TYPES.map((typeKey) => (
                            <option key={typeKey} value={typeKey}>
                              {t(`questionTypes.${typeKey}`)}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        disabled={isFirst}
                        onClick={() => moveQuestion(q.local_id, "up")}
                        title={t("editor.moveUpTitle")}
                        aria-label={t("editor.moveUpAria", { index: q.order_index })}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-button-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <IconChevronUp className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isLast}
                        onClick={() => moveQuestion(q.local_id, "down")}
                        title={t("editor.moveDownTitle")}
                        aria-label={t("editor.moveDownAria", { index: q.order_index })}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-button-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <IconChevronDown className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateQuestion(q.local_id)}
                        title={t("editor.duplicateTitle")}
                        aria-label={t("editor.duplicateAria", { index: q.order_index })}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-button-hover hover:text-foreground"
                      >
                        <IconCopy className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteQuestion(q.local_id)}
                        title={t("editor.deleteQuestionTitle")}
                        aria-label={t("editor.deleteQuestionAria", { index: q.order_index })}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-rose-500/10 hover:text-rose-700"
                      >
                        <IconTrash className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Nội dung chi tiết khi mở rộng */}
                  {!isCollapsed ? (
                    <div className="border-t border-border px-4 py-4 space-y-4">
                      {isMissingAnswer && validation.message ? (
                        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                          <strong>{t("editor.missingAnswerPrefix")}</strong> {validation.message}
                        </div>
                      ) : null}

                      {q.review_reason ? (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          <strong>{t("editor.reviewNotePrefix")}</strong> {q.review_reason}
                        </div>
                      ) : null}

                      {/* Tình huống / Ngữ cảnh chung (Scenario) — CHỈ hiển thị cho long_answer khi có dữ liệu hoặc user bấm Thêm tình huống */}
                      {shouldShowScenarioEditor(
                        q.question_type,
                        q.context_text,
                        Boolean(expandedContexts[q.local_id]),
                      ) ? (
                        <div className="space-y-1.5 rounded-xl border border-primary/20 bg-primary-light/30 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor={`q-context-${q.local_id}`}
                              className="text-xs font-semibold text-primary"
                            >
                              {t("editor.scenarioLabel")}
                            </label>
                            <button
                              type="button"
                              onClick={() => {
                                updateQuestion(q.local_id, (prev) => ({
                                  ...prev,
                                  context_text: null,
                                }));
                                setExpandedContexts((prev) => ({
                                  ...prev,
                                  [q.local_id]: false,
                                }));
                              }}
                              className="cursor-pointer text-xs font-medium text-rose-700 hover:underline"
                            >
                              {t("editor.removeScenario")}
                            </button>
                          </div>
                          <textarea
                            id={`q-context-${q.local_id}`}
                            rows={3}
                            value={q.context_text ?? ""}
                            onChange={(e) =>
                              updateQuestion(q.local_id, (prev) => ({
                                ...prev,
                                context_text: e.target.value,
                              }))
                            }
                            placeholder={t("editor.scenarioPlaceholder")}
                            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                          />
                        </div>
                      ) : null}

                      {/* Nội dung câu hỏi */}
                      <div className="space-y-1.5">
                        <label
                          htmlFor={`q-stem-${q.local_id}`}
                          className="sr-only"
                        >
                          {t("editor.stemSrLabel", { index: q.order_index })}
                        </label>
                        <textarea
                          id={`q-stem-${q.local_id}`}
                          rows={2}
                          value={q.stem}
                          onChange={(e) =>
                            updateQuestion(q.local_id, (prev) => ({
                              ...prev,
                              stem: e.target.value,
                            }))
                          }
                          placeholder={t("editor.stemPlaceholder")}
                          className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                        />
                        {showStemPreview && q.stem.trim() ? (
                          <div className="rounded-lg bg-background px-3 py-2 text-sm">
                            <span className="mb-0.5 block text-[11px] font-medium text-muted">
                              {t("editor.latexPreviewLabel")}
                            </span>
                            <MathContent content={q.stem} />
                          </div>
                        ) : null}
                      </div>

                      {/* Ảnh minh họa (chỉ hiển thị khối khi đã có ảnh) */}
                      {q.preview_image_url || q.image_url ? (
                        <div className="flex flex-wrap items-start gap-3">
                          {q.preview_image_url ? (
                            <img
                              src={q.preview_image_url}
                              alt={t("editor.imageAlt", { index: q.order_index })}
                              className="max-h-52 rounded-lg border border-border object-contain"
                            />
                          ) : (
                            <p className="text-xs text-muted break-all">
                              {t("editor.imageAttached", { url: q.image_url })}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => void removeQuestionImage(q.local_id)}
                            className="h-7 cursor-pointer rounded-md px-2 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/10"
                          >
                            {t("editor.removeImage")}
                          </button>
                        </div>
                      ) : null}

                      {/* Lựa chọn / Đáp án đúng — dạng danh sách dòng gọn, không lồng card */}
                      {q.question_type === "short_answer" ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-muted">
                              {t("editor.shortAnswerLabel")}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateQuestion(q.local_id, (prev) => ({
                                  ...prev,
                                  correct_answers:
                                    prev.correct_answers.length > 0
                                      ? [...prev.correct_answers, ""]
                                      : ["", ""],
                                }))
                              }
                              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-light"
                            >
                              <IconPlus className="size-3.5" />
                              {t("editor.addAcceptedAnswer")}
                            </button>
                          </div>

                          <div className="space-y-1.5">
                            {(q.correct_answers.length > 0
                              ? q.correct_answers
                              : [""]
                            ).map((ansValue, ansIdx, list) => (
                              <div
                                key={`${q.local_id}-sa-${ansIdx}`}
                                className="flex items-center gap-2"
                              >
                                <input
                                  id={
                                    ansIdx === 0
                                      ? `q-short-ans-${q.local_id}`
                                      : undefined
                                  }
                                  type="text"
                                  value={ansValue}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    updateQuestion(q.local_id, (prev) => {
                                      const base =
                                        prev.correct_answers.length > 0
                                          ? [...prev.correct_answers]
                                          : [""];
                                      base[ansIdx] = nextVal;
                                      return {
                                        ...prev,
                                        correct_answers: base,
                                      };
                                    });
                                  }}
                                  placeholder={
                                    ansIdx === 0
                                      ? t("editor.shortAnswerPlaceholderFirst")
                                      : t("editor.shortAnswerPlaceholderOther", { index: ansIdx + 1 })
                                  }
                                  className={`h-9 min-w-0 flex-1 rounded-lg border bg-surface px-3 text-sm text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus ${
                                    isMissingAnswer &&
                                    validation.missingFields.includes(
                                      "correct_answers",
                                    )
                                      ? "border-red-400 ring-1 ring-red-200"
                                      : "border-border-strong"
                                  }`}
                                />
                                {list.length > 1 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateQuestion(q.local_id, (prev) => ({
                                        ...prev,
                                        correct_answers:
                                          prev.correct_answers.filter(
                                            (_, i) => i !== ansIdx,
                                          ),
                                      }))
                                    }
                                    aria-label={t("editor.deleteAnswerAria", { index: ansIdx + 1 })}
                                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-rose-500/10 hover:text-rose-700"
                                  >
                                    <IconTrash className="size-3.5" />
                                  </button>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : q.question_type === "long_answer" ? (
                        <div className="space-y-3">
                          {(q.sub_questions ?? []).length === 0 ? (
                            <div className="space-y-1.5">
                              <label
                                htmlFor={`q-long-ans-${q.local_id}`}
                                className="block text-xs font-medium text-muted"
                              >
                                {t("editor.longAnswerLabel")}
                              </label>
                              <textarea
                                id={`q-long-ans-${q.local_id}`}
                                rows={3}
                                value={q.correct_answers.join("\n")}
                                onChange={(e) =>
                                  updateShortAnswers(
                                    q.local_id,
                                    e.target.value.trim() ? [e.target.value] : [],
                                  )
                                }
                                placeholder={t("editor.longAnswerPlaceholder")}
                                className={`w-full rounded-lg border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus ${
                                  isMissingAnswer &&
                                  validation.missingFields.includes("correct_answers")
                                    ? "border-red-400 ring-1 ring-red-200"
                                    : "border-border-strong"
                                }`}
                              />
                            </div>
                          ) : null}

                          {/* Danh sách ý con (chỉ hiện khi đã có ít nhất 1 ý con) */}
                          {shouldShowSubQuestionsEditor(
                            q.question_type,
                            q.sub_questions,
                          ) ? (
                            <div className="space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-foreground">
                                  {t("editor.subQuestionsHeading", { count: (q.sub_questions ?? []).length })}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addSubQuestion(q.local_id)}
                                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-light"
                                >
                                  <IconPlus className="size-3.5" />
                                  {t("editor.addSubQuestion")}
                                </button>
                              </div>

                              {(q.sub_questions ?? []).map((sq, sqIdx) => (
                                <div
                                  key={`${q.local_id}-sq-${sqIdx}`}
                                  className="rounded-lg border border-border bg-background/60 p-3 space-y-2"
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={sq.label}
                                      onChange={(e) =>
                                        updateSubQuestion(q.local_id, sqIdx, {
                                          label: e.target.value,
                                        })
                                      }
                                      aria-label={t("editor.subQuestionLabelAria")}
                                      className="h-8 w-12 rounded-md border border-border-strong bg-surface px-2 text-center text-xs font-semibold text-foreground"
                                    />
                                    <input
                                      type="text"
                                      value={sq.prompt}
                                      onChange={(e) =>
                                        updateSubQuestion(q.local_id, sqIdx, {
                                          prompt: e.target.value,
                                        })
                                      }
                                      placeholder={t("editor.subQuestionPromptPlaceholder")}
                                      className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2.5 text-sm text-foreground outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        removeSubQuestion(q.local_id, sqIdx)
                                      }
                                      aria-label={t("editor.deleteSubQuestionAria", { label: sq.label })}
                                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted hover:bg-rose-500/10 hover:text-rose-700"
                                    >
                                      <IconTrash className="size-3.5" />
                                    </button>
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={sq.answer}
                                    onChange={(e) =>
                                      updateSubQuestion(q.local_id, sqIdx, {
                                        answer: e.target.value,
                                      })
                                    }
                                    placeholder={t("editor.subQuestionAnswerPlaceholder", { label: sq.label })}
                                    className={`w-full rounded-md border bg-surface px-2.5 py-1.5 text-xs text-foreground placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus ${
                                      !sq.answer.trim()
                                        ? "border-red-400 ring-1 ring-red-200"
                                        : "border-border"
                                    }`}
                                  />
                                  <input
                                    type="text"
                                    value={sq.translation ?? ""}
                                    onChange={(e) =>
                                      updateSubQuestion(q.local_id, sqIdx, {
                                        translation: e.target.value || null,
                                      })
                                    }
                                    placeholder={t("editor.subQuestionTranslationPlaceholder")}
                                    className="h-8 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-muted placeholder:text-muted/70 outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
                                  />
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <div
                          className={`space-y-1.5 ${
                            isMissingAnswer
                              ? "rounded-xl border border-red-300 bg-red-50/25 p-2"
                              : ""
                          }`}
                        >
                          {q.options.map((opt) => {
                            const isChecked = q.correct_answers.includes(opt.id);
                            const optShowPreview =
                              manualPreview !== undefined
                                ? manualPreview
                                : hasLatexSyntax(opt.content);

                            return (
                              <div
                                key={opt.id}
                                className={`rounded-lg px-2 py-1 transition-colors ${
                                  isChecked
                                    ? "bg-emerald-50/70"
                                    : "hover:bg-background/70"
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <input
                                    type={
                                      q.question_type === "multiple_choice"
                                        ? "checkbox"
                                        : "radio"
                                    }
                                    name={`correct-${q.local_id}`}
                                    checked={isChecked}
                                    onChange={() =>
                                      toggleAnswer(q.local_id, opt.id)
                                    }
                                    aria-label={t("editor.selectCorrectOptionAria", { label: opt.label })}
                                    className="size-4 shrink-0 cursor-pointer accent-emerald-600"
                                  />
                                  <span
                                    className={`w-5 shrink-0 text-xs font-semibold ${
                                      isChecked
                                        ? "text-emerald-700"
                                        : "text-muted"
                                    }`}
                                  >
                                    {opt.label}.
                                  </span>
                                  <input
                                    type="text"
                                    value={opt.content}
                                    onChange={(e) =>
                                      updateOption(
                                        q.local_id,
                                        opt.id,
                                        e.target.value,
                                      )
                                    }
                                    placeholder={t("editor.optionContentPlaceholder", { label: opt.label })}
                                    className={`h-9 min-w-0 flex-1 rounded-lg border px-3 text-sm text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus ${
                                      isChecked
                                        ? "border-emerald-200 bg-surface"
                                        : "border-border bg-surface"
                                    }`}
                                  />
                                  {isChecked ? (
                                    <span className="hidden shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex">
                                      {t("editor.correctBadge")}
                                    </span>
                                  ) : null}
                                  <button
                                    type="button"
                                    disabled={q.options.length <= 2}
                                    onClick={() =>
                                      removeOption(q.local_id, opt.id)
                                    }
                                    aria-label={t("editor.deleteOptionAria", { label: opt.label })}
                                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-rose-500/10 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-30"
                                  >
                                    <IconTrash className="size-3.5" />
                                  </button>
                                </div>

                                {optShowPreview && opt.content.trim() ? (
                                  <div className="mt-1 pl-11 text-xs text-foreground">
                                    <MathContent content={opt.content} />
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}

                          <div className="pt-1 pl-2">
                            <button
                              type="button"
                              onClick={() => addOption(q.local_id)}
                              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-light"
                            >
                              <IconPlus className="size-3.5" />
                              {t("editor.addOption")}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Ô giải thích (chỉ hiện khi có dữ liệu hoặc user bấm Thêm giải thích) */}
                      {showExplanationInput ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor={`q-exp-${q.local_id}`}
                              className="text-xs font-medium text-muted"
                            >
                              {t("editor.explanationLabel")}
                            </label>
                            {!hasExplanation ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedExplanations((prev) => ({
                                    ...prev,
                                    [q.local_id]: false,
                                  }))
                                }
                                className="cursor-pointer text-xs text-muted hover:text-foreground"
                              >
                                {t("editor.hideBtn")}
                              </button>
                            ) : null}
                          </div>
                          <textarea
                            id={`q-exp-${q.local_id}`}
                            rows={2}
                            value={q.explanation ?? ""}
                            onChange={(e) =>
                              updateQuestion(q.local_id, (prev) => ({
                                ...prev,
                                explanation: e.target.value || null,
                              }))
                            }
                            placeholder={t("editor.explanationPlaceholder")}
                            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                          />
                        </div>
                      ) : null}

                      {/* Chân thẻ: các thao tác phụ gọn gàng */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs">
                        <div className="flex flex-wrap items-center gap-1">
                          <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium text-muted transition-colors hover:bg-button-hover hover:text-foreground">
                            <IconFileImage className="size-3.5" />
                            <input
                              type="file"
                              accept=".png,.jpg,.jpeg,.webp"
                              disabled={uploadingQuestionId === q.local_id}
                              onChange={(e) =>
                                void handleImageChange(q.local_id, e)
                              }
                              className="sr-only"
                            />
                            {uploadingQuestionId === q.local_id
                              ? t("editor.uploadingImage")
                              : q.image_url
                                ? t("editor.changeImage")
                                : t("editor.addImage")}
                          </label>

                          {q.question_type === "long_answer" &&
                          !shouldShowScenarioEditor(
                            q.question_type,
                            q.context_text,
                            Boolean(expandedContexts[q.local_id]),
                          ) ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedContexts((prev) => ({
                                  ...prev,
                                  [q.local_id]: true,
                                }))
                              }
                              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium text-muted transition-colors hover:bg-button-hover hover:text-foreground"
                            >
                              <IconPlus className="size-3.5" />
                              {t("editor.addScenario")}
                            </button>
                          ) : null}

                          {q.question_type === "long_answer" &&
                          !shouldShowSubQuestionsEditor(
                            q.question_type,
                            q.sub_questions,
                          ) ? (
                            <button
                              type="button"
                              onClick={() => addSubQuestion(q.local_id)}
                              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium text-muted transition-colors hover:bg-button-hover hover:text-foreground"
                            >
                              <IconPlus className="size-3.5" />
                              {t("editor.addSubQuestion")}
                            </button>
                          ) : null}

                          {!showExplanationInput ? (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedExplanations((prev) => ({
                                  ...prev,
                                  [q.local_id]: true,
                                }))
                              }
                              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium text-muted transition-colors hover:bg-button-hover hover:text-foreground"
                            >
                              <IconMessageSquare className="size-3.5" />
                              {t("editor.addExplanation")}
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() =>
                              togglePreview(q.local_id, showAnyPreview)
                            }
                            className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 font-medium text-muted transition-colors hover:bg-button-hover hover:text-foreground"
                          >
                            {showAnyPreview ? (
                              <>
                                <IconEyeOff className="size-3.5" />
                                {t("editor.hideLatex")}
                              </>
                            ) : (
                              <>
                                <IconEye className="size-3.5" />
                                {t("editor.showLatex")}
                              </>
                            )}
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          {isMissingAnswer && validation.message ? (
                            <span className="text-[11px] font-medium text-red-700">
                              ({validation.message})
                            </span>
                          ) : null}
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted hover:text-foreground">
                            <input
                              type="checkbox"
                              checked={q.needs_review}
                              onChange={(e) =>
                                toggleNeedsReview(q.local_id, e.target.checked)
                              }
                              className="size-3.5 accent-amber-600"
                            />
                            {t("editor.needsReviewCheckbox")}
                          </label>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
      </section>

        {/* Mục lục câu hỏi dính bên phải (Desktop rộng) */}
        {filteredQuestions.length > 0 ? (
          <aside
            aria-label={t("editor.tocAria")}
            className="hidden xl:block sticky top-16 w-72 shrink-0 rounded-xl border border-border bg-surface p-4 space-y-3"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">
                {t("editor.tocTitle")}
              </span>
              <span className="tabular-nums text-muted">
                {t("editor.questionsShort", { count: filteredQuestions.length })}
              </span>
            </div>

            <div className="max-h-[calc(100vh-14rem)] overflow-y-auto pr-1">
              <div className="grid grid-cols-6 gap-1.5">
                {filteredQuestions.map((q) => {
                  const navValidation = getQuestionValidationState(q);
                  return (
                    <a
                      key={q.local_id}
                      href={`#question-${q.order_index}`}
                      title={
                        navValidation.message
                          ? t("editor.tocItemWithMsg", {
                              index: q.order_index,
                              message: navValidation.message,
                            })
                          : t("editor.questionNumber", { index: q.order_index })
                      }
                      className={`inline-flex h-8 items-center justify-center rounded-lg border text-xs font-medium tabular-nums transition-colors ${
                        navValidation.status === "missing_answer"
                          ? "border-red-300 bg-red-50 text-red-700 hover:bg-red-100"
                          : navValidation.status === "needs_review"
                            ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                            : "border-border bg-background text-foreground hover:border-primary hover:text-primary"
                      }`}
                    >
                      {q.order_index}
                    </a>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-2.5 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-border bg-background" />
                {t("editor.statusOk")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-amber-300 bg-amber-50" />
                {t("editor.needsReviewLabel")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-red-200 bg-red-50" />
                {t("editor.missingAnswerBadge")}
              </span>
            </div>
          </aside>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <span className="text-xs tabular-nums text-muted">
          {quizId
            ? t("editor.quizCodeLabel", { id: quizId })
            : t("editor.unpublishedDraft")}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={addQuestion}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconPlus className="size-4" />
            {t("editor.addNewQuestion")}
          </button>
          <button
            type="button"
            onClick={() => saveDraft()}
            className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            {t("editor.saveDraft")}
          </button>
          <button
            type="button"
            disabled={isPublishing}
            onClick={() => void publishQuiz({ confirmMissingAnswers: false })}
            className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
          >
            {isPublishing ? t("editor.savingQuiz") : t("editor.publishBtn")}
          </button>
        </div>
      </footer>
    </main>
  );
}
