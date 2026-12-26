"use client";

import Link from "next/link";
import { useState, type ChangeEvent, type DragEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  IconCheckCircle,
  IconFileImage,
  IconFileText,
  IconRefresh,
  IconSparkles,
  IconTrash,
  IconUpload,
} from "@/components/ui/Icons";
import {
  useExtractionJob,
  type ExtractionJobMode,
} from "@/hooks/useExtractionJob";
import { useProfile } from "@/hooks/useProfile";
import {
  MAX_UPLOAD_SIZE_MB,
  formatFileSize,
  splitMiddleTruncatedName,
} from "@/lib/extraction-utils";
import {
  ALL_QUESTION_TYPES,
  SUPPORTED_QUESTION_TYPES,
  THEORY_BLOOM_DIFFICULTIES,
  type ExtractionStatus,
  type QuestionType,
  type TheoryDifficulty,
  type TheoryQuestionCountMode,
} from "@/types/quiz.schema";

const STATUS_BADGE_CLASSES: Record<ExtractionStatus, string> = {
  pending: "bg-zinc-100 text-zinc-700",
  queued: "bg-zinc-100 text-zinc-700",
  processing: "bg-amber-50 text-amber-700",
  review_ready: "bg-emerald-50 text-emerald-700",
  completed: "bg-emerald-50 text-emerald-700",
  failed: "bg-red-50 text-red-700",
};

const CUSTOM_COUNT_PRESETS = [15, 30, 50] as const;

export default function UploadPage() {
  const { t } = useTranslation();
  const {
    history,
    isHistoryLoading,
    isHistoryError,
    historyError,
    refetchHistory,
    activeJob,
    activeJobId,
    selectJob,
    activeJobError,
    refetchActiveJob,
    uploadDocument,
    isUploading,
    uploadError,
    resetUploadError,
    retryJob,
    isRetrying,
    retryError,
    deleteJob,
    isDeleting,
  } = useExtractionJob();

  const { isAdmin, dailyQuota } = useProfile();

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadMode, setUploadMode] =
    useState<ExtractionJobMode>("extract_exam");
  const [countMode, setCountMode] = useState<TheoryQuestionCountMode>("auto");
  const [customCount, setCustomCount] = useState<number>(20);
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>([
    "single_choice",
    "short_answer",
  ]);
  const [difficulty, setDifficulty] = useState<TheoryDifficulty>("mixed");
  const [generateCheatSheet, setGenerateCheatSheet] = useState<boolean>(true);
  const [autoSolveMissingAnswers, setAutoSolveMissingAnswers] =
    useState<boolean>(false);

  function toggleQuestionType(t: QuestionType) {
    setSelectedTypes((prev) => {
      if (prev.includes(t)) {
        return prev.length > 1 ? prev.filter((item) => item !== t) : prev;
      }
      return ALL_QUESTION_TYPES.filter((item) => item === t || prev.includes(item));
    });
  }

  function selectAllTypes() {
    setSelectedTypes([...ALL_QUESTION_TYPES]);
  }

  function handlePickFile(files: FileList | null) {
    const first = files?.[0];
    if (!first) return;
    resetUploadError();
    setSelectedFile(first);
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    handlePickFile(event.target.files);
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    handlePickFile(event.dataTransfer.files);
  }

  async function handleStartSubmit() {
    if (!selectedFile || isUploading) return;
    resetUploadError();
    const clampedCustom = Math.max(5, Math.min(100, Math.round(customCount || 15)));
    try {
      await uploadDocument(selectedFile, {
        mode: uploadMode,
        question_count_mode: countMode,
        question_count: countMode === "custom" ? clampedCustom : null,
        question_types: selectedTypes,
        difficulty,
        generate_cheat_sheet: generateCheatSheet,
        auto_solve_missing_answers:
          uploadMode === "extract_exam" ? autoSolveMissingAnswers : false,
      });
      setSelectedFile(null);
    } catch {
      // Lỗi đã được quản lý trong uploadError state
    }
  }

  const combinedError = uploadError ?? retryError ?? activeJobError;
  const activeBloomDescription = t(`upload.difficultyDesc_${difficulty}`);

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 space-y-6">
      <header className="space-y-1">
        <h1 className="text-xl font-semibold text-foreground">
          {t("upload.title")}
        </h1>
        <p className="text-sm text-muted">
          {t("upload.subtitle")}
        </p>
      </header>

      {/* Bố cục 2 cột thoáng mắt: Trái (Tải & cấu hình) | Phải (Hạn mức + Lịch sử sticky) */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        {/* CỘT TRÁI: Không gian tải & cấu hình */}
        <div className="min-w-0 space-y-5">
          {/* Card chính hợp nhất: Chế độ + Cấu hình + Dropzone + Nút CTA */}
          <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-6">
            {/* Thanh chọn 2 chế độ dạng 2 thẻ gọn */}
            <div
              role="radiogroup"
              aria-label={t("upload.modeAriaLabel")}
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              <button
                type="button"
                role="radio"
                aria-checked={uploadMode === "extract_exam"}
                onClick={() => setUploadMode("extract_exam")}
                className={`cursor-pointer rounded-xl border p-4 text-left transition-all ${
                  uploadMode === "extract_exam"
                    ? "border-blue-600 bg-blue-50/60 ring-1 ring-blue-600"
                    : "border-border-strong bg-background/40 hover:bg-item-hover"
                }`}
              >
                <p className="text-sm font-semibold text-foreground">
                  {t("upload.extractExamMode")}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {t("upload.extractExamDesc")}
                </p>
              </button>

              <button
                type="button"
                role="radio"
                aria-checked={uploadMode === "generate_from_theory"}
                onClick={() => setUploadMode("generate_from_theory")}
                className={`cursor-pointer rounded-xl border p-4 text-left transition-all ${
                  uploadMode === "generate_from_theory"
                    ? "border-blue-600 bg-blue-50/60 ring-1 ring-blue-600"
                    : "border-border-strong bg-background/40 hover:bg-item-hover"
                }`}
              >
                <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <IconSparkles className="size-4 text-blue-600" />
                  {t("upload.generateTheoryMode")}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {t("upload.generateTheoryDesc")}
                </p>
              </button>
            </div>

            {/* Tùy chọn cho chế độ Bóc tách đề thi */}
            {uploadMode === "extract_exam" ? (
              <div className="border-t border-border pt-4">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border-strong bg-background/50 p-3.5 transition-colors hover:bg-item-hover">
                  <input
                    type="checkbox"
                    checked={autoSolveMissingAnswers}
                    onChange={(e) => setAutoSolveMissingAnswers(e.target.checked)}
                    className="mt-0.5 size-4 shrink-0 rounded accent-blue-600"
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-medium text-foreground">
                      {t("upload.autoSolveLabel")}
                    </p>
                    <p className="text-xs leading-relaxed text-muted">
                      {t(
                        autoSolveMissingAnswers
                          ? "upload.autoSolveDescOn"
                          : "upload.autoSolveDescOff",
                      )}
                    </p>
                  </div>
                </label>
              </div>
            ) : null}

            {/* Khối cấu hình xếp theo từng hàng ngang rõ ràng (khi chọn Tạo câu hỏi từ lý thuyết) */}
            {uploadMode === "generate_from_theory" ? (
              <div className="space-y-5 border-t border-border pt-5">
                {/* Hàng 1: Số lượng câu hỏi (Tự động / Tùy chỉnh) */}
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
                    {t("upload.stepQuestionCount")}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={countMode === "auto"}
                      onClick={() => setCountMode("auto")}
                      className={`h-9 cursor-pointer rounded-lg border px-3.5 text-xs font-medium transition-colors ${
                        countMode === "auto"
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
                      }`}
                    >
                      {t("upload.countAuto")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={countMode === "custom"}
                      onClick={() => setCountMode("custom")}
                      className={`h-9 cursor-pointer rounded-lg border px-3.5 text-xs font-medium transition-colors ${
                        countMode === "custom"
                          ? "border-blue-600 bg-blue-600 text-white"
                          : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
                      }`}
                    >
                      {t("upload.countCustom")}
                    </button>
                  </div>

                  {countMode === "auto" ? (
                    <p className="text-xs text-slate-500">
                      {t("upload.countAutoDesc")}
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <label htmlFor="theory-custom-count" className="sr-only">
                        {t("upload.countCustomAria")}
                      </label>
                      <input
                        id="theory-custom-count"
                        type="number"
                        min={5}
                        max={100}
                        value={customCount}
                        onChange={(e) => {
                          const parsed = Number.parseInt(e.target.value, 10);
                          setCustomCount(Number.isFinite(parsed) ? parsed : 5);
                        }}
                        className="h-9 w-24 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium tabular-nums text-foreground outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
                      />
                      <span className="text-xs text-muted">{t("upload.countCustomUnit")}</span>
                      <div className="flex items-center gap-1.5 pl-1">
                        {CUSTOM_COUNT_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setCustomCount(preset)}
                            className={`h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-medium tabular-nums transition-colors ${
                              customCount === preset
                                ? "border-blue-600 bg-blue-50 text-blue-700"
                                : "border-border-strong bg-surface text-muted hover:text-foreground"
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Hàng 2: Loại câu hỏi (đầy đủ SUPPORTED_QUESTION_TYPES + Chọn tất cả) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
                      {t("upload.stepQuestionTypes")}
                    </p>
                    <button
                      type="button"
                      onClick={selectAllTypes}
                      className="cursor-pointer text-xs font-medium text-primary hover:underline"
                    >
                      {t("upload.selectAll")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {SUPPORTED_QUESTION_TYPES.map((item) => {
                      const checked = selectedTypes.includes(item.value);
                      return (
                        <button
                          key={item.value}
                          type="button"
                          aria-pressed={checked}
                          title={t(`upload.typeDesc_${item.value}`)}
                          onClick={() => toggleQuestionType(item.value)}
                          className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                            checked
                              ? "border-blue-600 bg-blue-50 text-blue-700"
                              : "border-border-strong bg-surface text-muted hover:text-foreground"
                          }`}
                        >
                          <span
                            className={`size-2 rounded-full ${
                              checked ? "bg-blue-600" : "bg-slate-300"
                            }`}
                          />
                          {t(`questionTypes.${item.value}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Hàng 3: Độ khó (Thang tư duy Bloom) */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
                    {t("upload.stepDifficulty")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {THEORY_BLOOM_DIFFICULTIES.map((d) => {
                      const active = difficulty === d.value;
                      return (
                        <button
                          key={d.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDifficulty(d.value)}
                          className={`h-9 cursor-pointer rounded-lg border px-3.5 text-xs font-medium transition-colors ${
                            active
                              ? "border-blue-600 bg-blue-600 text-white"
                              : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
                          }`}
                        >
                          {t(`upload.difficulty_${d.value}`)}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-slate-500">
                    {activeBloomDescription}
                  </p>
                </div>

                {/* Checkbox tạo kèm Cheat Sheet mặc định bật */}
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={generateCheatSheet}
                    onChange={(e) => setGenerateCheatSheet(e.target.checked)}
                    className="size-4 accent-blue-600"
                  />
                  {t("upload.generateCheatSheet")}
                </label>
              </div>
            ) : null}

            {/* Vùng kéo thả tệp gọn gàng */}
            <div className="space-y-3 border-t border-border pt-5">
              <label
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`flex cursor-pointer flex-col items-center rounded-xl border border-dashed px-6 py-8 text-center transition-colors ${
                  isDragging
                    ? "border-blue-500 bg-blue-50/50"
                    : "border-border-strong bg-background/50 hover:bg-item-hover"
                } ${isUploading ? "pointer-events-none opacity-60" : ""}`}
              >
                <input
                  type="file"
                  accept=".pdf,.docx,.png,.jpg,.jpeg,.webp"
                  disabled={isUploading}
                  onChange={handleInputChange}
                  className="sr-only"
                />
                <span className="inline-flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <IconUpload className="size-5" />
                </span>
                <p className="mt-3 text-sm font-medium text-foreground">
                  {isDragging
                    ? t("upload.dropHere")
                    : t("upload.dropzonePrompt")}
                </p>
                <p className="mt-1 text-xs text-muted">
                  {t("upload.supportedFormats", { maxMb: MAX_UPLOAD_SIZE_MB })}
                </p>
              </label>

              {/* Hiển thị tệp đã chọn + nút hành động chính */}
              {selectedFile ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <IconFileText className="size-4 shrink-0 text-blue-600" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {selectedFile.name}
                      </p>
                      <p className="text-xs tabular-nums text-muted">
                        {formatFileSize(selectedFile.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => setSelectedFile(null)}
                    className="cursor-pointer text-xs font-medium text-rose-700 hover:underline disabled:opacity-50"
                  >
                    {t("upload.clearFile")}
                  </button>
                </div>
              ) : null}

              <button
                type="button"
                disabled={!selectedFile || isUploading}
                onClick={() => void handleStartSubmit()}
                className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <IconSparkles className="size-4" />
                {isUploading
                  ? t("upload.uploadingCta")
                  : uploadMode === "generate_from_theory"
                    ? t("upload.generateCta")
                    : t("upload.extractCta")}
              </button>

              {combinedError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2.5"
                >
                  <p className="text-sm font-medium text-red-700">
                    {t("upload.actionFailed")}
                  </p>
                  <p className="text-sm text-red-700">{combinedError.message}</p>
                  <div className="flex flex-wrap gap-2">
                    {activeJobId ? (
                      <button
                        type="button"
                        onClick={() => void refetchActiveJob()}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground"
                      >
                        <IconRefresh className="size-3.5" />
                        {t("upload.reloadProgress")}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={resetUploadError}
                      className="inline-flex h-8 cursor-pointer items-center rounded-lg px-3 text-xs font-medium text-red-700 hover:bg-red-100"
                    >
                      {t("upload.dismissError")}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          {/* Active Job Progress Card */}
          {activeJob ? (
            <section
              aria-labelledby="active-job-heading"
              className="rounded-2xl border border-border bg-surface p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2
                  id="active-job-heading"
                  className="text-base font-semibold text-foreground"
                >
                  {t("upload.progressHeading")}
                </h2>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[activeJob.status]}`}
                >
                  {t(`upload.status_${activeJob.status}`)}
                </span>
              </div>

              <p className="text-sm font-medium text-foreground break-all">
                {activeJob.file_name}
              </p>

              {activeJob.status === "pending" ||
              activeJob.status === "queued" ||
              activeJob.status === "processing" ? (
                <div className="space-y-2" role="status" aria-live="polite">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums text-muted">
                    <span>{activeJob.current_step ?? t("upload.processingDoc")}</span>
                    <span>
                      {t("upload.pagesProgress", {
                        processed: activeJob.processed_pages,
                        total: activeJob.total_pages,
                      })}{" "}
                      ·{" "}
                      <strong className="font-medium text-foreground">
                        {activeJob.progress_percent}%
                      </strong>
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={activeJob.progress_percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={t("upload.progressAria", { fileName: activeJob.file_name })}
                    className="h-1.5 w-full rounded-full bg-foreground/10"
                  >
                    <div
                      className="h-1.5 rounded-full bg-blue-600 transition-all duration-300"
                      style={{ width: `${activeJob.progress_percent}%` }}
                    />
                  </div>
                </div>
              ) : null}

              {activeJob.status === "review_ready" ||
              activeJob.status === "completed" ? (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 p-4"
                >
                  <div className="flex items-start gap-2.5 text-sm text-emerald-700">
                    <IconCheckCircle className="mt-0.5 size-4 shrink-0" />
                    <span>
                      {activeJob.current_step ?? t("upload.readyDefaultStep")}
                    </span>
                  </div>
                  <Link
                    href={
                      activeJob.quiz_id
                        ? `/editor/${activeJob.quiz_id}`
                        : `/editor/${activeJob.job_id}`
                    }
                    className="inline-flex h-9 shrink-0 items-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    {t("upload.openReviewEditor")}
                  </Link>
                </div>
              ) : null}

              {activeJob.status === "failed" ? (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-3"
                >
                  <p className="text-sm text-red-700">
                    {activeJob.error_message ?? t("upload.unknownProcessingError")}
                  </p>
                  <button
                    type="button"
                    disabled={isRetrying}
                    onClick={() => void retryJob(activeJob.job_id)}
                    className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
                  >
                    <IconRefresh className="size-4" />
                    {isRetrying ? t("upload.retrying") : t("common.retry")}
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        {/* CỘT PHẢI: Sticky Hạn mức hôm nay + Lịch sử tài liệu đã tải lên */}
        <aside className="space-y-4 lg:sticky lg:top-6">
          {/* Thẻ tóm tắt Hạn mức hôm nay */}
          <section
            aria-label={t("upload.quotaAria")}
            className="rounded-2xl border border-border bg-surface p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                {t("nav.dailyQuota")}
              </h2>
              <Link
                href="/profile"
                className="text-xs font-medium text-primary hover:underline"
              >
                {t("upload.quotaDetails")}
              </Link>
            </div>

            {dailyQuota ? (
              isAdmin || dailyQuota.isUnlimited ? (
                <div className="rounded-xl bg-blue-50/70 px-3.5 py-3 text-xs">
                  <p className="font-semibold text-blue-700">
                    {t("nav.unlimitedAdmin")}
                  </p>
                  <p className="mt-0.5 tabular-nums text-muted">
                    {t("upload.quotaUsedSummary", {
                      files: dailyQuota.filesUsed,
                      pages: dailyQuota.pagesUsed,
                    })}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 text-xs">
                  <div className="space-y-1">
                    <div className="flex justify-between tabular-nums">
                      <span className="text-muted">{t("upload.quotaFilesLabel")}</span>
                      <span className="font-medium text-foreground">
                        {t("upload.quotaFilesValue", {
                          used: dailyQuota.filesUsed,
                          limit: dailyQuota.filesLimit,
                        })}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-foreground/10">
                      <div
                        className="h-1.5 rounded-full bg-blue-600"
                        style={{
                          width: `${Math.min(100, dailyQuota.filesPercent)}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between tabular-nums">
                      <span className="text-muted">{t("upload.quotaPagesLabel")}</span>
                      <span className="font-medium text-foreground">
                        {t("upload.quotaPagesValue", {
                          used: dailyQuota.pagesUsed,
                          limit: dailyQuota.pagesLimit,
                        })}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-foreground/10">
                      <div
                        className="h-1.5 rounded-full bg-emerald-600"
                        style={{
                          width: `${Math.min(100, dailyQuota.pagesPercent)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              )
            ) : (
              <div className="h-12 animate-pulse rounded-xl bg-foreground/5" />
            )}
          </section>

          {/* Card Lịch sử tài liệu đã tải lên */}
          <section
            aria-labelledby="upload-history-heading"
            className="rounded-2xl border border-border bg-surface p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="upload-history-heading"
                className="text-sm font-semibold text-foreground"
              >
                {t("upload.historyHeading")}
              </h2>
              <button
                type="button"
                onClick={() => void refetchHistory()}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground hover:bg-button-hover"
              >
                <IconRefresh className="size-3.5" />
                {t("common.refresh")}
              </button>
            </div>

            {isHistoryLoading ? (
              <div role="status" className="space-y-2.5">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-14 animate-pulse rounded-xl bg-foreground/5"
                  />
                ))}
                <p className="sr-only">{t("upload.historyLoading")}</p>
              </div>
            ) : isHistoryError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 space-y-2"
              >
                <p>{historyError?.message ?? t("upload.historyLoadError")}</p>
                <button
                  type="button"
                  onClick={() => void refetchHistory()}
                  className="inline-flex h-7 cursor-pointer items-center rounded-md border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground"
                >
                  {t("common.retry")}
                </button>
              </div>
            ) : history.length === 0 ? (
              <p className="rounded-xl bg-background/60 p-5 text-center text-xs text-muted">
                {t("upload.historyEmpty")}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {history.slice(0, 12).map((item) => {
                  const { head, tail } = splitMiddleTruncatedName(item.file_name);
                  const isSelected = activeJobId === item.id;
                  const canReview =
                    item.status === "review_ready" ||
                    item.status === "completed";

                  return (
                    <li key={item.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => selectJob(item.id)}
                          className={`flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left ${
                            isSelected ? "text-blue-600" : "text-foreground"
                          }`}
                        >
                          {item.source_file_type === "image" ? (
                            <IconFileImage className="mt-0.5 size-4 shrink-0 text-muted" />
                          ) : (
                            <IconFileText className="mt-0.5 size-4 shrink-0 text-muted" />
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="flex text-xs font-medium leading-snug">
                              <span className="truncate">{head}</span>
                              {tail ? <span className="shrink-0">{tail}</span> : null}
                            </span>
                            <span className="mt-0.5 block text-[11px] tabular-nums text-muted">
                              {formatFileSize(item.file_size_bytes)} ·{" "}
                              {t("upload.pagesCount", { count: item.total_pages })}
                            </span>
                          </span>
                        </button>

                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_BADGE_CLASSES[item.status]}`}
                        >
                          {t(`upload.status_${item.status}`)}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-1.5">
                        {canReview ? (
                          <Link
                            href={
                              item.quiz_id
                                ? `/editor/${item.quiz_id}`
                                : `/editor/${item.id}`
                            }
                            className="inline-flex h-7 items-center rounded-lg bg-primary-light px-2.5 text-[11px] font-semibold text-primary hover:bg-blue-100"
                          >
                            {t("upload.reviewQuiz")}
                          </Link>
                        ) : item.status === "failed" ? (
                          <button
                            type="button"
                            disabled={isRetrying}
                            onClick={() => void retryJob(item.id)}
                            className="inline-flex h-7 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-2.5 text-[11px] font-medium text-foreground hover:bg-button-hover"
                          >
                            {t("common.retry")}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          disabled={isDeleting}
                          aria-label={t("upload.deleteFileAria", { fileName: item.file_name })}
                          onClick={() =>
                            void deleteJob({
                              id: item.id,
                              storage_path: item.storage_path,
                            })
                          }
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                        >
                          <IconTrash className="size-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
