"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, type ChangeEvent } from "react";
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
  QUESTION_TYPE_LABELS,
  type QuestionType,
  type QuizMode,
} from "@/types/quiz.schema";

function hasLatexSyntax(text: string): boolean {
  return /\$\$[\s\S]+?\$\$|\$[^$\n]+\$/.test(text);
}

export default function QuizEditorPage() {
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
    ? new Date(lastSavedAt).toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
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
            Đang tải dữ liệu bộ đề và danh sách câu hỏi...
          </p>
        </div>
      </main>
    );
  }

  // 2. Error + Retry
  if (isError) {
    return (
      <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <h1 className="text-xl font-semibold text-foreground">Biên tập bộ đề</h1>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
        >
          <p className="text-sm font-medium text-red-700">
            Không thể tải dữ liệu bộ đề
          </p>
          <p className="text-sm text-red-700">
            {error?.message ?? "Đã xảy ra lỗi không xác định."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              <IconRefresh className="size-4" />
              Thử lại
            </button>
            <Link
              href="/upload"
              className="inline-flex h-9 items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              Quay lại trang tải tài liệu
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
        <h1 className="text-xl font-semibold text-foreground">Biên tập bộ đề</h1>
        <div className="rounded-xl border border-border bg-surface p-8 text-center space-y-3">
          <p className="text-base font-medium text-foreground">
            Không tìm thấy bản nháp bóc tách hoặc bộ đề này
          </p>
          <p className="text-sm text-muted">
            Bạn có thể tải lên một tài liệu mới để hệ thống tự động bóc tách câu
            hỏi.
          </p>
          <Link
            href="/upload"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            Tải tài liệu mới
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
              ? "Duyệt & hoàn thiện bộ đề"
              : "Chỉnh sửa bộ đề"}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <span className="text-muted">{questions.length} câu hỏi</span>
            {needsReviewCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-700">
                <IconAlertTriangle className="size-3.5" />
                {needsReviewCount} cần kiểm tra
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700">
                <IconCheckCircle className="size-3.5" />
                Đã kiểm tra đủ
              </span>
            )}
            {isDirty ? (
              <span className="text-amber-700 font-medium">· Có thay đổi chưa lưu</span>
            ) : formattedSavedTime ? (
              <span className="text-emerald-700">
                · {restoredFromDraft ? "Đã khôi phục bản nháp" : "Đã lưu nháp"} lúc {formattedSavedTime}
              </span>
            ) : null}
            {restoredFromDraft ? (
              <button
                type="button"
                onClick={discardLocalDraft}
                className="cursor-pointer text-muted underline underline-offset-2 hover:text-foreground"
              >
                Khôi phục bản gốc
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
              {isPublic ? "Đang công khai" : "Riêng tư · Công khai"}
            </button>
          ) : null}
          <Link
            href="/quizzes"
            className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            Thư viện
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
              ? "Đang kiểm tra schema và lưu bộ đề vào cơ sở dữ liệu..."
              : "Đang nén ảnh sang .webp và tải lên kho lưu trữ bảo mật..."}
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
            Đã lưu bộ đề thành công! Bạn có thể bắt đầu luyện tập ngay.
          </div>
          <Link
            href={`/study/${publishedQuizId}`}
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            Mở màn hình làm bài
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
            Đóng
          </button>
        </div>
      ) : null}

      {publishMutationError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2.5"
        >
          <p className="text-sm font-medium text-red-700">Lỗi khi lưu bộ đề</p>
          <p className="text-sm text-red-700">{publishMutationError.message}</p>
          <button
            type="button"
            onClick={() => void publishQuiz({ confirmMissingAnswers: false })}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconRefresh className="size-3.5" />
            Thử lại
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
              ? "Cảnh báo trước khi xuất bản"
              : "Vui lòng sửa các lỗi sau trước khi lưu"}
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
                Lọc câu cần kiểm tra
              </button>
              <button
                type="button"
                disabled={isPublishing}
                onClick={() => void publishQuiz({ confirmMissingAnswers: true })}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                Vẫn lưu bộ đề (đánh dấu cần kiểm tra)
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
              Thông tin bộ đề
            </h2>
            {!metadataExpanded ? (
              <p className="mt-0.5 truncate text-xs text-muted">
                {metadata.title || "Chưa đặt tiêu đề"}
                {metadata.subject_tag ? ` · ${metadata.subject_tag}` : ""}
                {metadata.default_time_limit
                  ? ` · ${Math.round(metadata.default_time_limit / 60)} phút`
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
                Tiêu đề bộ đề *
              </label>
              <input
                id="quiz-title"
                type="text"
                required
                value={metadata.title}
                onChange={(e) => updateMetadata({ title: e.target.value })}
                placeholder="Ví dụ: Đề ôn tập Giải tích chương 1"
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="quiz-subject"
                className="block text-xs font-medium text-muted"
              >
                Môn học / Chủ đề
              </label>
              <input
                id="quiz-subject"
                type="text"
                value={metadata.subject_tag}
                onChange={(e) => updateMetadata({ subject_tag: e.target.value })}
                placeholder="Ví dụ: Toán học"
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="quiz-mode"
                className="block text-xs font-medium text-muted"
              >
                Chế độ mặc định
              </label>
              <select
                id="quiz-mode"
                value={metadata.mode_default}
                onChange={(e) =>
                  updateMetadata({ mode_default: e.target.value as QuizMode })
                }
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              >
                <option value="practice">Luyện tập (Practice)</option>
                <option value="exam">Thi thử (Exam)</option>
              </select>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="quiz-time-limit"
                className="block text-xs font-medium text-muted"
              >
                Thời gian (phút)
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
                placeholder="Không giới hạn"
                className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label
                htmlFor="quiz-description"
                className="block text-xs font-medium text-muted"
              >
                Mô tả ngắn
              </label>
              <input
                id="quiz-description"
                type="text"
                value={metadata.description}
                onChange={(e) => updateMetadata({ description: e.target.value })}
                placeholder="Phạm vi kiến thức..."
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
            aria-label="Bộ lọc câu hỏi"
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
              Tất cả ({questions.length})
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
              Cần kiểm tra ({needsReviewCount})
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
                  Gộp thành 1 câu Tự luận ({selectedForMerge.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedForMerge([])}
                  className="cursor-pointer text-muted hover:text-foreground"
                >
                  Hủy
                </button>
              </div>
            ) : null}

            {explanationCount > 0 ? (
              confirmClearExplanations ? (
                <div className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs">
                  <span className="font-medium text-red-700 tabular-nums">
                    Xóa {explanationCount} giải thích?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmClearExplanations}
                    className="cursor-pointer rounded bg-red-600 px-2 py-0.5 font-medium text-white transition-colors hover:bg-red-700"
                  >
                    Xác nhận
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearExplanations(false)}
                    className="cursor-pointer rounded px-1.5 py-0.5 text-red-700 transition-colors hover:bg-red-100"
                  >
                    Hủy
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearExplanations(true)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-rose-700 tabular-nums transition-colors hover:border-red-200 hover:bg-red-50"
                >
                  <IconTrash className="size-3.5" />
                  Xóa hết giải thích ({explanationCount})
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
                    Mở tất cả
                  </>
                ) : (
                  <>
                    <IconChevronUp className="size-3.5" />
                    Thu gọn tất cả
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
              Thêm câu
            </button>

            <button
              type="button"
              onClick={() => saveDraft()}
              title="Lưu nháp (Ctrl+S)"
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                isDirty
                  ? "border-primary bg-primary-light text-primary hover:bg-primary/15"
                  : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
              }`}
            >
              {isDirty ? "Lưu nháp *" : "Đã lưu nháp"}
            </button>

            <button
              type="button"
              disabled={isPublishing}
              onClick={() => void publishQuiz({ confirmMissingAnswers: false })}
              className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              {isPublishing ? "Đang lưu..." : "Xuất bản bộ đề"}
            </button>
          </div>
        </div>
      </div>

      {/* Nội dung chính 2 cột trên màn hình rộng: danh sách câu hỏi + mục lục nhảy nhanh */}
      <div className="flex items-start gap-6">
        <section aria-label="Danh sách câu hỏi" className="min-w-0 flex-1 space-y-3">
        {filteredQuestions.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-8 text-center space-y-3">
            {questions.length === 0 ? (
              <>
                <p className="text-sm font-medium text-foreground">
                  Bộ đề chưa có câu hỏi nào
                </p>
                <button
                  type="button"
                  onClick={addQuestion}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                >
                  <IconPlus className="size-4" />
                  Thêm câu hỏi đầu tiên
                </button>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground">
                  Không còn câu hỏi nào cần kiểm tra!
                </p>
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
                >
                  Xem tất cả {questions.length} câu hỏi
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
                    : `Đủ ${subCount} ý con`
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
                            ? `Mở rộng câu ${q.order_index}`
                            : `Thu gọn câu ${q.order_index}`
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
                        title="Chọn để gộp thành 1 câu Tự luận có tình huống"
                        aria-label={`Chọn câu ${q.order_index} để gộp`}
                        className="size-3.5 shrink-0 cursor-pointer accent-primary"
                      />

                      <span className="inline-flex h-6 shrink-0 items-center rounded-md bg-background px-2 font-semibold tabular-nums text-foreground">
                        Câu {q.order_index}
                      </span>

                      {isMissingAnswer ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 font-medium text-red-700">
                          <IconAlertTriangle className="size-3" />
                          Thiếu đáp án
                        </span>
                      ) : flagged ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
                          <IconAlertTriangle className="size-3" />
                          Cần kiểm tra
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
                            ? "Tin cậy thấp"
                            : "Tin cậy vừa"}
                        </span>
                      ) : null}

                      {q.source_page ? (
                        <span className="hidden shrink-0 text-muted sm:inline">
                          Tr. {q.source_page}
                        </span>
                      ) : null}

                      {isCollapsed ? (
                        <button
                          type="button"
                          onClick={() => toggleCollapse(q.local_id)}
                          className="min-w-0 flex-1 cursor-pointer truncate text-left text-sm text-foreground hover:text-primary"
                        >
                          {q.stem.trim() || "(Chưa nhập nội dung câu hỏi)"}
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
                            ? (validation.message ?? "Thiếu đáp án")
                            : correctLabels
                              ? `Đáp án: ${correctLabels}`
                              : "Ổn định"}
                        </span>
                      ) : (
                        <select
                          id={`q-type-${q.local_id}`}
                          aria-label={`Loại câu hỏi câu ${q.order_index}`}
                          value={q.question_type}
                          onChange={(e) =>
                            changeQuestionType(
                              q.local_id,
                              e.target.value as QuestionType,
                            )
                          }
                          className="h-7 rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground outline-hidden transition-colors hover:border-border-strong focus:border-focus"
                        >
                          {(
                            Object.keys(QUESTION_TYPE_LABELS) as QuestionType[]
                          ).map((typeKey) => (
                            <option key={typeKey} value={typeKey}>
                              {QUESTION_TYPE_LABELS[typeKey]}
                            </option>
                          ))}
                        </select>
                      )}

                      <button
                        type="button"
                        disabled={isFirst}
                        onClick={() => moveQuestion(q.local_id, "up")}
                        title="Đưa lên"
                        aria-label={`Đưa câu ${q.order_index} lên`}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-button-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <IconChevronUp className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isLast}
                        onClick={() => moveQuestion(q.local_id, "down")}
                        title="Đưa xuống"
                        aria-label={`Đưa câu ${q.order_index} xuống`}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-button-hover hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        <IconChevronDown className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => duplicateQuestion(q.local_id)}
                        title="Nhân bản câu hỏi"
                        aria-label={`Nhân bản câu ${q.order_index}`}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-button-hover hover:text-foreground"
                      >
                        <IconCopy className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteQuestion(q.local_id)}
                        title="Xóa câu hỏi"
                        aria-label={`Xóa câu ${q.order_index}`}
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
                          <strong>Thiếu đáp án:</strong> {validation.message}
                        </div>
                      ) : null}

                      {q.review_reason ? (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                          <strong>Ghi chú kiểm tra:</strong> {q.review_reason}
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
                              Tình huống / Ngữ cảnh chung (Scenario)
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
                              Xóa tình huống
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
                            placeholder="Nhập nguyên văn đoạn tình huống (Scenario) và bản dịch nếu có..."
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
                          Nội dung câu hỏi {q.order_index}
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
                          placeholder="Nhập nội dung câu hỏi (hỗ trợ Markdown & LaTeX $...$)..."
                          className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                        />
                        {showStemPreview && q.stem.trim() ? (
                          <div className="rounded-lg bg-background px-3 py-2 text-sm">
                            <span className="mb-0.5 block text-[11px] font-medium text-muted">
                              Xem trước LaTeX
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
                              alt={`Ảnh minh họa câu ${q.order_index}`}
                              className="max-h-52 rounded-lg border border-border object-contain"
                            />
                          ) : (
                            <p className="text-xs text-muted break-all">
                              Đã đính kèm ảnh: {q.image_url}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => void removeQuestionImage(q.local_id)}
                            className="h-7 cursor-pointer rounded-md px-2 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/10"
                          >
                            Xóa ảnh
                          </button>
                        </div>
                      ) : null}

                      {/* Lựa chọn / Đáp án đúng — dạng danh sách dòng gọn, không lồng card */}
                      {q.question_type === "short_answer" ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-muted">
                              Đáp án trả lời ngắn chấp nhận được (giữ nguyên dấu `;` trong câu)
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
                              Thêm đáp án chấp nhận khác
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
                                      ? "Nhập đáp án đúng..."
                                      : `Đáp án chấp nhận khác #${ansIdx + 1}...`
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
                                    aria-label={`Xóa đáp án #${ansIdx + 1}`}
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
                                Đáp án mẫu / Ý chính trả lời dài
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
                                placeholder="Nhập đáp án tự luận mẫu hoặc các ý chính cần có..."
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
                                  Các ý con (a, b, c, d...) ({(q.sub_questions ?? []).length})
                                </span>
                                <button
                                  type="button"
                                  onClick={() => addSubQuestion(q.local_id)}
                                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md px-2 text-xs font-medium text-primary transition-colors hover:bg-primary-light"
                                >
                                  <IconPlus className="size-3.5" />
                                  Thêm ý con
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
                                      aria-label="Ký hiệu ý con"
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
                                      placeholder="Nội dung yêu cầu ý con..."
                                      className="h-8 min-w-0 flex-1 rounded-md border border-border-strong bg-surface px-2.5 text-sm text-foreground outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        removeSubQuestion(q.local_id, sqIdx)
                                      }
                                      aria-label={`Xóa ý con ${sq.label}`}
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
                                    placeholder={`Đáp án mẫu cho ý ${sq.label})...`}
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
                                    placeholder="Bản dịch tiếng Việt (tùy chọn)..."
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
                                    aria-label={`Chọn ${opt.label} là đáp án đúng`}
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
                                    placeholder={`Nội dung lựa chọn ${opt.label}`}
                                    className={`h-9 min-w-0 flex-1 rounded-lg border px-3 text-sm text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus ${
                                      isChecked
                                        ? "border-emerald-200 bg-surface"
                                        : "border-border bg-surface"
                                    }`}
                                  />
                                  {isChecked ? (
                                    <span className="hidden shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700 sm:inline-flex">
                                      Đúng
                                    </span>
                                  ) : null}
                                  <button
                                    type="button"
                                    disabled={q.options.length <= 2}
                                    onClick={() =>
                                      removeOption(q.local_id, opt.id)
                                    }
                                    aria-label={`Xóa lựa chọn ${opt.label}`}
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
                              Thêm lựa chọn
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
                              Giải thích đáp án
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
                                Ẩn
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
                            placeholder="Nhập giải thích chi tiết (tùy chọn)..."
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
                              ? "Đang tải ảnh..."
                              : q.image_url
                                ? "Đổi ảnh"
                                : "Thêm ảnh"}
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
                              Thêm tình huống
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
                              Thêm ý con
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
                              Thêm giải thích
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
                                Ẩn LaTeX
                              </>
                            ) : (
                              <>
                                <IconEye className="size-3.5" />
                                Xem LaTeX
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
                            Cần kiểm tra lại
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
            aria-label="Mục lục câu hỏi"
            className="hidden xl:block sticky top-16 w-72 shrink-0 rounded-xl border border-border bg-surface p-4 space-y-3"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-foreground">
                Mục lục câu hỏi
              </span>
              <span className="tabular-nums text-muted">
                {filteredQuestions.length} câu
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
                          ? `Câu ${q.order_index} — ${navValidation.message}`
                          : `Câu ${q.order_index}`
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
                Ổn định
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-amber-300 bg-amber-50" />
                Cần kiểm tra
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2.5 rounded-xs border border-red-200 bg-red-50" />
                Thiếu đáp án
              </span>
            </div>
          </aside>
        ) : null}
      </div>

      <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
        <span className="text-xs tabular-nums text-muted">
          {quizId ? `Mã bộ đề: ${quizId}` : "Bản nháp chưa xuất bản"}
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={addQuestion}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconPlus className="size-4" />
            Thêm câu mới
          </button>
          <button
            type="button"
            onClick={() => saveDraft()}
            className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            Lưu nháp
          </button>
          <button
            type="button"
            disabled={isPublishing}
            onClick={() => void publishQuiz({ confirmMissingAnswers: false })}
            className="inline-flex h-9 cursor-pointer items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-60"
          >
            {isPublishing ? "Đang lưu bộ đề..." : "Xuất bản bộ đề"}
          </button>
        </div>
      </footer>
    </main>
  );
}
