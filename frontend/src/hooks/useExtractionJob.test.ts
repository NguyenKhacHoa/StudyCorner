import { describe, expect, it } from "vitest";
import {
  ExtractionJobHistoryRowSchema,
  MAX_UPLOAD_SIZE_BYTES,
  POLLING_INTERVAL_MS,
  buildDocumentStoragePath,
  formatFileSize,
  getPollingIntervalMs,
  isTerminalExtractionStatus,
  parseApiErrorMessage,
  sanitizeStorageFileName,
  splitMiddleTruncatedName,
  validateUploadFile,
} from "@/lib/extraction-utils";
import {
  buildWebpFileName,
  compressImageToWebp,
  computeScaledDimensions,
  isCompressibleImage,
} from "@/lib/image-compress";
import { ExtractionJobStatusSchema } from "@/types/quiz.schema";

describe("validateUploadFile", () => {
  it("accepts valid pdf, docx, and image files", () => {
    expect(
      validateUploadFile({
        name: "de-thi-toan.pdf",
        size: 1024 * 500,
        type: "application/pdf",
      }),
    ).toEqual({
      ok: true,
      sourceFileType: "pdf",
      mimeType: "application/pdf",
    });

    expect(
      validateUploadFile({
        name: "de-trac-nghiem.docx",
        size: 1024 * 200,
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    ).toEqual({
      ok: true,
      sourceFileType: "docx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    expect(
      validateUploadFile({
        name: "trang-1.webp",
        size: 1024 * 120,
        type: "image/webp",
      }),
    ).toEqual({
      ok: true,
      sourceFileType: "image",
      mimeType: "image/webp",
    });
  });

  it("rejects empty files, unsupported types, and files exceeding max size", () => {
    expect(
      validateUploadFile({ name: "empty.pdf", size: 0, type: "application/pdf" }).ok,
    ).toBe(false);

    expect(
      validateUploadFile({
        name: "archive.zip",
        size: 1024,
        type: "application/zip",
      }).ok,
    ).toBe(false);

    expect(
      validateUploadFile({
        name: "huge.pdf",
        size: MAX_UPLOAD_SIZE_BYTES + 1,
        type: "application/pdf",
      }).ok,
    ).toBe(false);
  });
});

describe("storage path & polling helpers", () => {
  it("sanitizes Vietnamese filenames and builds owner-scoped storage path", () => {
    expect(sanitizeStorageFileName("Đề thi Toán 12 (2026).pdf")).toBe(
      "De-thi-Toan-12-2026-.pdf",
    );
    expect(
      buildDocumentStoragePath("user-123", "job-456", "Đề kiểm tra.docx"),
    ).toBe("user-123/jobs/job-456/De-kiem-tra.docx");
  });

  it("polls while active and stops when review_ready, completed, or failed", () => {
    expect(isTerminalExtractionStatus("pending")).toBe(false);
    expect(isTerminalExtractionStatus("processing")).toBe(false);
    expect(isTerminalExtractionStatus("review_ready")).toBe(true);
    expect(isTerminalExtractionStatus("completed")).toBe(true);
    expect(isTerminalExtractionStatus("failed")).toBe(true);

    expect(getPollingIntervalMs({ status: "pending" })).toBe(POLLING_INTERVAL_MS);
    expect(getPollingIntervalMs({ status: "processing" })).toBe(POLLING_INTERVAL_MS);
    expect(getPollingIntervalMs({ status: "review_ready" })).toBe(false);
    expect(getPollingIntervalMs({ status: "failed" })).toBe(false);
  });

  it("extracts readable error messages from FastAPI and standard error envelopes", () => {
    expect(
      parseApiErrorMessage(
        { detail: { error: { code: "QUOTA_EXCEEDED", message: "Hết hạn mức ngày" } } },
        "Fallback",
      ),
    ).toBe("Hết hạn mức ngày");

    expect(
      parseApiErrorMessage(
        { error: { code: "INVALID_MIME", message: "Sai định dạng" } },
        "Fallback",
      ),
    ).toBe("Sai định dạng");

    expect(parseApiErrorMessage(null, "Fallback")).toBe("Fallback");
  });

  it("formats file sizes and middle-truncates long filenames", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1536)).toBe("1,5 KB");
    expect(formatFileSize(2 * 1024 * 1024)).toBe("2,0 MB");

    const parts = splitMiddleTruncatedName("de-thi-thu-tot-nghiep-thpt-toan-2026.pdf", 12);
    expect(parts.head + parts.tail).toBe("de-thi-thu-tot-nghiep-thpt-toan-2026.pdf");
    expect(parts.tail.endsWith(".pdf")).toBe(true);
  });
});

describe("extraction schemas (pending & review_ready)", () => {
  const now = "2026-12-22T12:00:00Z";

  it("validates pending and review_ready ExtractionJobStatus payloads", () => {
    const pending = ExtractionJobStatusSchema.parse({
      job_id: "550e8400-e29b-41d4-a716-446655440000",
      status: "pending",
      file_name: "de-toan.pdf",
      source_file_type: "pdf",
      total_pages: 1,
      processed_pages: 0,
      progress_percent: 0,
      current_step: "Đang xếp hàng xử lý...",
      created_at: now,
      updated_at: now,
    });
    expect(pending.status).toBe("pending");

    const ready = ExtractionJobStatusSchema.parse({
      job_id: "550e8400-e29b-41d4-a716-446655440000",
      status: "review_ready",
      file_name: "de-toan.pdf",
      source_file_type: "pdf",
      total_pages: 5,
      processed_pages: 5,
      progress_percent: 100,
      current_step: "Hoàn tất bóc tách",
      created_at: now,
      updated_at: now,
    });
    expect(ready.status).toBe("review_ready");
  });

  it("validates ExtractionJobHistoryRowSchema from Supabase", () => {
    const row = ExtractionJobHistoryRowSchema.parse({
      id: "550e8400-e29b-41d4-a716-446655440000",
      file_name: "de-toan.pdf",
      storage_path: "user-1/jobs/550e8400-e29b-41d4-a716-446655440000/de-toan.pdf",
      source_file_type: "pdf",
      mime_type: "application/pdf",
      file_size_bytes: 204800,
      status: "review_ready",
      total_pages: 5,
      processed_pages: 5,
      progress_percent: 100,
      current_step: "Sẵn sàng duyệt",
      quiz_id: null,
      error_code: null,
      error_message: null,
      total_tokens: 1500,
      created_at: now,
      updated_at: now,
    });
    expect(row.total_tokens).toBe(1500);
  });
});

describe("image-compress helpers", () => {
  it("identifies compressible images and rewrites extensions to .webp", () => {
    expect(isCompressibleImage({ name: "photo.jpg", type: "image/jpeg" })).toBe(true);
    expect(isCompressibleImage({ name: "scan.png", type: "image/png" })).toBe(true);
    expect(isCompressibleImage({ name: "exam.pdf", type: "application/pdf" })).toBe(false);

    expect(buildWebpFileName("scan.jpg")).toBe("scan.webp");
    expect(buildWebpFileName("scan.PNG")).toBe("scan.webp");
    expect(buildWebpFileName("already.webp")).toBe("already.webp");
  });

  it("scales dimensions proportionally within maxDimension", () => {
    expect(computeScaledDimensions(4000, 2000, 2048)).toEqual({
      width: 2048,
      height: 1024,
    });
    expect(computeScaledDimensions(800, 600, 2048)).toEqual({
      width: 800,
      height: 600,
    });
  });

  it("returns non-image files untouched from compressImageToWebp", async () => {
    const pdfFile = new File(["%PDF-1.4"], "exam.pdf", { type: "application/pdf" });
    const result = await compressImageToWebp(pdfFile);
    expect(result).toBe(pdfFile);
  });
});


describe("Upload Theory Generation — SUPPORTED_QUESTION_TYPES, Auto/Custom & Bloom", () => {
  it("exports all supported schema question types and distinct Bloom descriptions", async () => {
    const {
      ALL_QUESTION_TYPES,
      SUPPORTED_QUESTION_TYPES,
      THEORY_BLOOM_DIFFICULTIES,
      getBloomDifficultyDescription,
    } = await import("@/types/quiz.schema");

    expect(SUPPORTED_QUESTION_TYPES.map((t) => t.value)).toEqual(
      ALL_QUESTION_TYPES,
    );
    for (const item of SUPPORTED_QUESTION_TYPES) {
      expect(item.label.length).toBeGreaterThan(2);
      expect(item.shortDescription.length).toBeGreaterThan(5);
    }

    expect(THEORY_BLOOM_DIFFICULTIES.map((d) => d.value)).toEqual([
      "mixed",
      "easy",
      "medium",
      "hard",
    ]);
    expect(getBloomDifficultyDescription("mixed")).toContain("30%");
    expect(getBloomDifficultyDescription("easy")).toContain("khái niệm");
    expect(getBloomDifficultyDescription("medium")).toContain("So sánh");
    expect(getBloomDifficultyDescription("hard")).toContain("case study");
  });

  it("renders 2-column /upload layout with Auto/Custom count, SUPPORTED_QUESTION_TYPES, and Bloom descriptions", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const source = readFileSync(
      resolve(process.cwd(), "src/app/upload/page.tsx"),
      "utf-8",
    );

    expect(source).toContain("lg:grid-cols-[minmax(0,1fr)_380px]");
    expect(source).toContain('t("upload.countAuto")');
    expect(source).toContain('t("upload.countCustom")');
    expect(source).toContain("SUPPORTED_QUESTION_TYPES");
    expect(source).toContain("THEORY_BLOOM_DIFFICULTIES");
    expect(source).toContain('t("upload.extractExamMode")');
    expect(source).toContain('t("upload.generateTheoryMode")');
    expect(source).toContain('t("upload.autoSolveLabel")');
    expect(source).toContain("auto_solve_missing_answers");
  });
});
