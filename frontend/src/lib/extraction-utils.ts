import { z } from "zod";
import {
  ExtractionStatusSchema,
  SourceFileTypeSchema,
  type ExtractionJobStatus,
  type ExtractionStatus,
  type SourceFileType,
} from "@/types/quiz.schema";

export const MAX_UPLOAD_SIZE_MB = 20;
export const MAX_UPLOAD_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024;
export const DOCUMENTS_BUCKET = "study-documents";
export const POLLING_INTERVAL_MS = 2000;

export const ExtractionJobHistoryRowSchema = z
  .object({
    id: z.string().uuid(),
    file_name: z.string().trim().min(1),
    storage_path: z.string().trim().min(1),
    source_file_type: SourceFileTypeSchema,
    mime_type: z.string().trim().min(1),
    file_size_bytes: z.number().int().min(1),
    status: ExtractionStatusSchema,
    total_pages: z.number().int().min(1),
    processed_pages: z.number().int().min(0),
    progress_percent: z.number().int().min(0).max(100),
    current_step: z.string().nullable().optional().default(null),
    quiz_id: z.string().uuid().nullable().optional().default(null),
    error_code: z.string().nullable().optional().default(null),
    error_message: z.string().nullable().optional().default(null),
    total_tokens: z.number().int().min(0).default(0),
    created_at: z.string().datetime({ offset: true }),
    updated_at: z.string().datetime({ offset: true }),
  })
  .strict();

export type ExtractionJobHistoryRow = z.infer<typeof ExtractionJobHistoryRowSchema>;

const ApiErrorBodySchema = z.object({
  code: z.string().optional(),
  message: z.string().min(1),
});

const ApiErrorEnvelopeSchema = z.union([
  z.object({ error: ApiErrorBodySchema }),
  z.object({ detail: z.object({ error: ApiErrorBodySchema }) }),
  z.object({ detail: z.string().min(1) }),
  z.object({
    detail: z.array(z.object({ msg: z.string().min(1) }).passthrough()).min(1),
  }),
]);

export type UploadFileValidationResult =
  | { ok: true; sourceFileType: SourceFileType; mimeType: string }
  | { ok: false; message: string };

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function validateUploadFile(
  file: Pick<File, "name" | "size" | "type">,
  maxBytes: number = MAX_UPLOAD_SIZE_BYTES,
): UploadFileValidationResult {
  if (file.size <= 0) {
    return { ok: false, message: "Tệp tải lên bị rỗng." };
  }
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      message: `Tệp vượt quá giới hạn tối đa ${limitMb} MB (hiện tại ${formatFileSize(file.size)}).`,
    };
  }

  const lowerName = file.name.toLowerCase();
  const mime = file.type.toLowerCase().trim();

  if (mime === "application/pdf" || lowerName.endsWith(".pdf")) {
    return { ok: true, sourceFileType: "pdf", mimeType: "application/pdf" };
  }
  if (mime === DOCX_MIME || lowerName.endsWith(".docx")) {
    return { ok: true, sourceFileType: "docx", mimeType: DOCX_MIME };
  }
  if (
    mime === "image/png" ||
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/webp" ||
    /\.(png|jpe?g|webp)$/i.test(lowerName)
  ) {
    const normalizedMime =
      mime === "image/jpg"
        ? "image/jpeg"
        : mime || (lowerName.endsWith(".png") ? "image/png" : lowerName.endsWith(".webp") ? "image/webp" : "image/jpeg");
    return { ok: true, sourceFileType: "image", mimeType: normalizedMime };
  }

  return {
    ok: false,
    message: "Định dạng không hỗ trợ. Chỉ chấp nhận tệp .pdf, .docx, .png, .jpg hoặc .webp.",
  };
}

export function sanitizeStorageFileName(fileName: string): string {
  const normalized = fileName
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return normalized || "document";
}

export function buildDocumentStoragePath(
  userId: string,
  jobId: string,
  fileName: string,
): string {
  return `${userId}/jobs/${jobId}/${sanitizeStorageFileName(fileName)}`;
}

export function isTerminalExtractionStatus(status: ExtractionStatus): boolean {
  return status === "review_ready" || status === "completed" || status === "failed";
}

export function getPollingIntervalMs(
  job: Pick<ExtractionJobStatus, "status"> | null | undefined,
): number | false {
  if (!job) {
    return POLLING_INTERVAL_MS;
  }
  return isTerminalExtractionStatus(job.status) ? false : POLLING_INTERVAL_MS;
}

export function parseApiErrorMessage(payload: unknown, fallback: string): string {
  const parsed = ApiErrorEnvelopeSchema.safeParse(payload);
  if (!parsed.success) {
    return fallback;
  }
  if ("error" in parsed.data) {
    return parsed.data.error.message;
  }
  if (typeof parsed.data.detail === "string") {
    return parsed.data.detail;
  }
  if (Array.isArray(parsed.data.detail)) {
    return parsed.data.detail[0]?.msg ?? fallback;
  }
  return parsed.data.detail.error.message;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export function splitMiddleTruncatedName(
  fileName: string,
  keepTailChars: number = 12,
): { head: string; tail: string } {
  if (fileName.length <= keepTailChars + 6) {
    return { head: fileName, tail: "" };
  }
  return {
    head: fileName.slice(0, fileName.length - keepTailChars),
    tail: fileName.slice(fileName.length - keepTailChars),
  };
}

export function getApiBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_API_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim();

  // Trên trình duyệt ở môi trường local, ưu tiên gọi same-origin ("") qua Next.js rewrite
  // (/api/* -> http://127.0.0.1:8000/api/*) để tránh lỗi IPv6 localhost (::1) và CORS trên Windows.
  if (typeof window !== "undefined") {
    if (
      !configured ||
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/i.test(configured)
    ) {
      return "";
    }
  }

  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return "http://127.0.0.1:8000";
}
