"use client";

import Link from "next/link";
import { useState, type ChangeEvent, type DragEvent } from "react";
import {
  IconCheckCircle,
  IconFileImage,
  IconFileText,
  IconRefresh,
  IconTrash,
  IconUpload,
} from "@/components/ui/Icons";
import { useExtractionJob } from "@/hooks/useExtractionJob";
import {
  MAX_UPLOAD_SIZE_MB,
  formatFileSize,
  splitMiddleTruncatedName,
} from "@/lib/extraction-utils";
import type { ExtractionStatus } from "@/types/quiz.schema";

const STATUS_LABELS: Record<ExtractionStatus, string> = {
  pending: "Đang chờ xử lý",
  queued: "Trong hàng đợi",
  processing: "Đang bóc tách",
  review_ready: "Sẵn sàng duyệt",
  completed: "Đã xuất bản",
  failed: "Thất bại",
};

const STATUS_BADGE_CLASSES: Record<ExtractionStatus, string> = {
  pending: "bg-zinc-100 text-zinc-700",
  queued: "bg-zinc-100 text-zinc-700",
  processing: "bg-amber-50 text-amber-700",
  review_ready: "bg-emerald-50 text-emerald-700",
  completed: "bg-emerald-50 text-emerald-700",
  failed: "bg-red-50 text-red-700",
};

export default function UploadPage() {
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

  const [isDragging, setIsDragging] = useState(false);

  async function handleFileList(files: FileList | null) {
    const firstFile = files?.[0];
    if (!firstFile) {
      return;
    }
    resetUploadError();
    try {
      await uploadDocument(firstFile);
    } catch {
      // Lỗi đã được quản lý trong uploadError state của mutation
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    void handleFileList(event.target.files);
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    if (!isDragging) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    void handleFileList(event.dataTransfer.files);
  }

  const combinedError = uploadError ?? retryError ?? activeJobError;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-foreground">Tải tài liệu lên</h1>
          <p className="mt-1 max-w-[55ch] text-sm text-pretty text-muted">
            Tải đề thi PDF, Word (.docx) hoặc ảnh chụp để hệ thống tự động bóc tách thành bộ câu hỏi ôn tập.
          </p>
        </div>
        <Link
          href="/profile"
          className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
        >
          Xem hạn mức ngày
        </Link>
      </header>

      {/* Card Dropzone theo components/file-upload.md */}
      <section
        aria-labelledby="upload-dropzone-heading"
        className="rounded-xl border border-border bg-surface p-5 space-y-4"
      >
        <h2 id="upload-dropzone-heading" className="sr-only">
          Chọn tệp tải lên
        </h2>

        <label
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center rounded-xl border border-dashed px-6 py-9 text-center transition-colors ${
            isDragging
              ? "border-foreground/40 bg-background"
              : "border-border-strong bg-background/60 hover:bg-item-hover"
          } ${isUploading ? "pointer-events-none opacity-60" : ""}`}
        >
          <input
            type="file"
            accept=".pdf,.docx,.png,.jpg,.jpeg,.webp"
            disabled={isUploading}
            onChange={handleInputChange}
            className="sr-only"
          />
          <p className="text-sm font-medium text-foreground [@media(hover:none)]:hidden">
            {isDragging ? "Thả tệp để tải lên" : "Kéo thả tài liệu vào đây"}
          </p>
          <p className="mt-1 text-pretty text-sm text-muted">
            PDF, Word (.docx), ảnh PNG, JPG hoặc WEBP. Tối đa {MAX_UPLOAD_SIZE_MB} MB mỗi tệp.
          </p>
          <span className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground">
            <IconUpload className="size-4" />
            {isUploading ? "Đang nén và tải tệp lên..." : "Chọn tệp"}
          </span>
        </label>

        {combinedError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-2.5"
          >
            <p className="text-sm font-medium text-red-700">
              Không thể hoàn tất thao tác
            </p>
            <p className="text-sm text-red-700">{combinedError.message}</p>
            <div className="flex flex-wrap gap-2">
              {activeJobId ? (
                <button
                  type="button"
                  onClick={() => void refetchActiveJob()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                >
                  <IconRefresh className="size-3.5" />
                  Thử tải lại tiến trình
                </button>
              ) : null}
              <button
                type="button"
                onClick={resetUploadError}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg px-3 text-xs font-medium text-red-700 hover:bg-red-100"
              >
                Đóng thông báo
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Active Job Progress Card */}
      {activeJob ? (
        <section
          aria-labelledby="active-job-heading"
          className="rounded-xl border border-border bg-surface p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="active-job-heading" className="text-base font-semibold text-foreground">
              Tiến trình bóc tách
            </h2>
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[activeJob.status]}`}
            >
              {STATUS_LABELS[activeJob.status]}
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
                <span>{activeJob.current_step ?? "Đang xử lý tài liệu..."}</span>
                <span>
                  {activeJob.processed_pages} / {activeJob.total_pages} trang ·{" "}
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
                aria-label={`Tiến độ bóc tách ${activeJob.file_name}`}
                className="h-1.5 w-full rounded-full bg-foreground/10"
              >
                <div
                  className="h-1.5 rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${activeJob.progress_percent}%` }}
                />
              </div>
              {activeJob.status === "pending" && activeJob.progress_percent === 0 ? (
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={isRetrying}
                    onClick={() => void retryJob(activeJob.job_id)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover disabled:opacity-60"
                  >
                    <IconRefresh className="size-3.5" />
                    {isRetrying ? "Đang kích hoạt lại..." : "Kích hoạt xử lý ngay"}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {activeJob.status === "review_ready" || activeJob.status === "completed" ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-50 p-4"
            >
              <div className="flex items-start gap-2.5 text-sm text-emerald-700">
                <IconCheckCircle className="mt-0.5 size-4 shrink-0" />
                <span>
                  {activeJob.current_step ?? "Đã bóc tách xong và sẵn sàng kiểm tra lại câu hỏi."}{" "}
                  ({activeJob.processed_pages}/{activeJob.total_pages} trang)
                </span>
              </div>
              <Link
                href={
                  activeJob.quiz_id
                    ? `/editor/${activeJob.quiz_id}`
                    : `/editor/${activeJob.job_id}`
                }
                className="inline-flex h-9 shrink-0 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                Mở màn hình duyệt câu hỏi
              </Link>
            </div>
          ) : null}

          {activeJob.status === "failed" ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-3"
            >
              <p className="text-sm text-red-700">
                {activeJob.error_message ?? "Quá trình bóc tách gặp lỗi không xác định."}
              </p>
              <button
                type="button"
                disabled={isRetrying}
                onClick={() => void retryJob(activeJob.job_id)}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover disabled:opacity-60"
              >
                <IconRefresh className="size-4" />
                {isRetrying ? "Đang gửi yêu cầu chạy lại..." : "Thử lại"}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {/* Upload History Card */}
      <section
        aria-labelledby="upload-history-heading"
        className="rounded-xl border border-border bg-surface p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="upload-history-heading" className="text-base font-semibold text-foreground">
            Lịch sử tài liệu đã tải lên
          </h2>
          <button
            type="button"
            onClick={() => void refetchHistory()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconRefresh className="size-3.5" />
            Làm mới
          </button>
        </div>

        {isHistoryLoading ? (
          <div role="status" className="space-y-3 py-2">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="flex items-center gap-3 py-2">
                <div className="size-5 animate-pulse rounded bg-foreground/10" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-4 w-1/2 animate-pulse rounded bg-foreground/10" />
                  <div className="h-3 w-1/3 animate-pulse rounded bg-foreground/5" />
                </div>
              </div>
            ))}
            <p className="sr-only">Đang tải danh sách tài liệu đã tải lên...</p>
          </div>
        ) : isHistoryError ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 space-y-3"
          >
            <p className="text-sm text-red-700">
              Không thể tải lịch sử tải lên: {historyError?.message ?? "Lỗi không xác định."}
            </p>
            <button
              type="button"
              onClick={() => void refetchHistory()}
              className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              <IconRefresh className="size-4" />
              Thử lại
            </button>
          </div>
        ) : history.length === 0 ? (
          <div className="rounded-xl bg-background/60 p-8 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">
              Chưa có tài liệu nào được tải lên
            </p>
            <p className="text-sm text-muted">
              Chọn một tệp PDF, Word (.docx) hoặc ảnh đề thi ở khung phía trên để bắt đầu bóc tách câu hỏi đầu tiên.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {history.map((item) => {
              const { head, tail } = splitMiddleTruncatedName(item.file_name);
              const isSelected = activeJobId === item.id;
              const isInProgress =
                item.status === "pending" ||
                item.status === "queued" ||
                item.status === "processing";
              const FileIcon =
                item.source_file_type === "image" ? IconFileImage : IconFileText;

              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center gap-3 py-3.5 first:pt-1 last:pb-1"
                >
                  <FileIcon className="size-5 shrink-0 text-muted" />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-3">
                      <p
                        className="flex min-w-0 flex-1 text-sm font-medium text-foreground"
                        title={tail ? item.file_name : undefined}
                      >
                        <span className="truncate">{head}</span>
                        {tail ? <span className="shrink-0">{tail}</span> : null}
                      </p>
                      {isInProgress ? (
                        <span className="shrink-0 text-xs tabular-nums text-muted">
                          {item.progress_percent}%
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1 min-h-5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      {isInProgress ? (
                        <div className="h-1 w-full rounded-full bg-foreground/10">
                          <div
                            className="h-1 rounded-full bg-primary transition-all"
                            style={{ width: `${item.progress_percent}%` }}
                          />
                        </div>
                      ) : item.status === "failed" ? (
                        <p className="text-xs text-red-600">
                          {item.error_message ?? "Xử lý thất bại"}
                          {" · "}
                          <button
                            type="button"
                            disabled={isRetrying}
                            onClick={() => void retryJob(item.id)}
                            className="cursor-pointer font-medium text-foreground hover:underline underline-offset-2"
                          >
                            Thử lại
                          </button>
                        </p>
                      ) : (
                        <p className="flex items-center gap-1.5 text-xs tabular-nums text-muted">
                          <IconCheckCircle className="size-3.5 text-emerald-600" />
                          <span>{STATUS_LABELS[item.status]}</span>
                          <span>·</span>
                          <span>{formatFileSize(item.file_size_bytes)}</span>
                          <span>·</span>
                          <span>
                            {item.processed_pages}/{item.total_pages} trang
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {item.status === "review_ready" || item.status === "completed" ? (
                      <Link
                        href={
                          item.quiz_id
                            ? `/editor/${item.quiz_id}`
                            : `/editor/${item.id}`
                        }
                        className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                      >
                        Duyệt đề
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => selectJob(item.id)}
                        className={`inline-flex h-8 cursor-pointer items-center rounded-lg border px-3 text-xs font-medium transition-colors ${
                          isSelected
                            ? "border-primary bg-primary-light text-primary"
                            : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
                        }`}
                      >
                        {isSelected ? "Đang theo dõi" : "Xem tiến độ"}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() =>
                        void deleteJob({
                          id: item.id,
                          storage_path: item.storage_path,
                        })
                      }
                      aria-label={`Xóa tệp ${item.file_name}`}
                      className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-rose-500/10 hover:text-rose-700 disabled:opacity-50"
                    >
                      <IconTrash className="size-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
