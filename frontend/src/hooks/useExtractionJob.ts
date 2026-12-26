"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import {
  DOCUMENTS_BUCKET,
  ExtractionJobHistoryRowSchema,
  buildDocumentStoragePath,
  getPollingIntervalMs,
  isTerminalExtractionStatus,
  parseApiErrorMessage,
  validateUploadFile,
  type ExtractionJobHistoryRow,
} from "@/lib/extraction-utils";
import { compressImageToWebp } from "@/lib/image-compress";
import { createClient } from "@/lib/supabase/client";
import {
  ExtractionJobStatusSchema,
  type ExtractionJobStatus,
  type QuestionType,
  type TheoryDifficulty,
  type TheoryQuestionCountMode,
} from "@/types/quiz.schema";

export type ExtractionJobMode = "extract_exam" | "generate_from_theory";

export interface UploadDocumentOptions {
  mode?: ExtractionJobMode;
  question_count_mode?: TheoryQuestionCountMode;
  question_count?: number | null;
  question_types?: QuestionType[];
  difficulty?: TheoryDifficulty;
  generate_cheat_sheet?: boolean;
  auto_solve_missing_answers?: boolean;
}

export const EXTRACTION_HISTORY_QUERY_KEY = ["studycorner", "extraction-jobs"] as const;

export function extractionJobQueryKey(jobId: string | null) {
  return ["studycorner", "extraction-job", jobId] as const;
}

export function useExtractionJob() {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const [activeJobId, setActiveJobId] = useState<string | null>(null);

  async function getAccessToken(): Promise<{ token: string; userId: string }> {
    const {
      data: { session },
      error,
    } = await supabase.auth.getSession();

    if (error || !session?.access_token || !session.user) {
      throw new Error("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.");
    }

    return {
      token: session.access_token,
      userId: session.user.id,
    };
  }

  const historyQuery = useQuery<ExtractionJobHistoryRow[], Error>({
    queryKey: EXTRACTION_HISTORY_QUERY_KEY,
    queryFn: async () => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw new Error(userError.message);
      }
      if (!user) {
        return [];
      }

      const { data, error } = await supabase
        .from("extraction_jobs")
        .select(
          "id, file_name, storage_path, source_file_type, mime_type, file_size_bytes, status, total_pages, processed_pages, progress_percent, current_step, quiz_id, error_code, error_message, total_tokens, created_at, updated_at",
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(30);

      if (error) {
        throw new Error(error.message);
      }

      const rows: ExtractionJobHistoryRow[] = [];
      for (const item of data ?? []) {
        const parsed = ExtractionJobHistoryRowSchema.safeParse(item);
        if (parsed.success) {
          rows.push(parsed.data);
        }
      }
      return rows;
    },
  });

  const activeJobQuery = useQuery<ExtractionJobStatus | null, Error>({
    queryKey: extractionJobQueryKey(activeJobId),
    enabled: Boolean(activeJobId),
    refetchInterval: (query) => getPollingIntervalMs(query.state.data),
    queryFn: async () => {
      if (!activeJobId) {
        return null;
      }

      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/extraction/jobs/${encodeURIComponent(activeJobId)}`,
        { method: "GET" },
      );

      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể lấy tiến trình bóc tách tài liệu."),
        );
      }

      const parsed = ExtractionJobStatusSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu tiến trình từ máy chủ không khớp schema chuẩn.");
      }

      return parsed.data;
    },
  });

  useEffect(() => {
    const status = activeJobQuery.data?.status;
    if (status && isTerminalExtractionStatus(status)) {
      void queryClient.invalidateQueries({ queryKey: EXTRACTION_HISTORY_QUERY_KEY });
    }
  }, [activeJobQuery.data?.status, queryClient]);

  const uploadMutation = useMutation<
    ExtractionJobStatus,
    Error,
    { file: File; options?: UploadDocumentOptions }
  >({
    mutationFn: async ({ file: rawFile, options }) => {
      const precheck = validateUploadFile(rawFile);
      if (!precheck.ok) {
        throw new Error(precheck.message);
      }

      const preparedFile =
        precheck.sourceFileType === "image"
          ? await compressImageToWebp(rawFile)
          : rawFile;

      const validated = validateUploadFile(preparedFile);
      if (!validated.ok) {
        throw new Error(validated.message);
      }

      const { userId } = await getAccessToken();
      const jobId = crypto.randomUUID();
      const storagePath = buildDocumentStoragePath(userId, jobId, preparedFile.name);

      const { error: uploadError } = await supabase.storage
        .from(DOCUMENTS_BUCKET)
        .upload(storagePath, preparedFile, {
          contentType: validated.mimeType,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Không thể tải tệp lên kho lưu trữ: ${uploadError.message}`);
      }

      const { error: insertError } = await supabase.from("extraction_jobs").insert({
        id: jobId,
        user_id: userId,
        file_name: preparedFile.name,
        storage_path: storagePath,
        source_file_type: validated.sourceFileType,
        mime_type: validated.mimeType,
        file_size_bytes: preparedFile.size,
        status: "pending",
        total_pages: 1,
        processed_pages: 0,
        progress_percent: 0,
        current_step: "Đang chờ máy chủ tiếp nhận...",
      });

      if (insertError) {
        await supabase.storage.from(DOCUMENTS_BUCKET).remove([storagePath]);
        throw new Error(`Không thể khởi tạo tiến trình bóc tách: ${insertError.message}`);
      }

      const requestBody: Record<string, unknown> = {
        job_id: jobId,
        mode: options?.mode ?? "extract_exam",
      };
      if (options?.mode === "generate_from_theory") {
        const countMode = options.question_count_mode ?? "auto";
        requestBody.question_count_mode = countMode;
        if (countMode === "custom" && typeof options.question_count === "number") {
          requestBody.question_count = options.question_count;
        }
        requestBody.question_types =
          options.question_types && options.question_types.length > 0
            ? options.question_types
            : ["single_choice", "short_answer"];
        requestBody.difficulty = options.difficulty ?? "mixed";
        requestBody.generate_cheat_sheet = options.generate_cheat_sheet ?? true;
      } else {
        requestBody.auto_solve_missing_answers = Boolean(
          options?.auto_solve_missing_answers,
        );
      }

      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/extraction/jobs",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody),
        },
      );

      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể bắt đầu bóc tách tài liệu."),
        );
      }

      const parsed = ExtractionJobStatusSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi khởi tạo job từ máy chủ không khớp schema chuẩn.");
      }

      return parsed.data;
    },
    onSuccess: async (job) => {
      setActiveJobId(job.job_id);
      queryClient.setQueryData(extractionJobQueryKey(job.job_id), job);
      await queryClient.invalidateQueries({ queryKey: EXTRACTION_HISTORY_QUERY_KEY });
    },
  });

  const retryMutation = useMutation<ExtractionJobStatus, Error, string>({
    mutationFn: async (jobId) => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/extraction/jobs/${encodeURIComponent(jobId)}/retry`,
        { method: "POST" },
      );

      if (!response.ok) {
        throw new Error(parseApiErrorMessage(payload, "Không thể chạy lại tiến trình này."));
      }

      const parsed = ExtractionJobStatusSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi chạy lại job không khớp schema chuẩn.");
      }

      return parsed.data;
    },
    onSuccess: async (job) => {
      setActiveJobId(job.job_id);
      queryClient.setQueryData(extractionJobQueryKey(job.job_id), job);
      await queryClient.invalidateQueries({ queryKey: EXTRACTION_HISTORY_QUERY_KEY });
    },
  });

  const deleteMutation = useMutation<void, Error, Pick<ExtractionJobHistoryRow, "id" | "storage_path">>({
    mutationFn: async (target) => {
      const { userId } = await getAccessToken();

      await supabase.storage.from(DOCUMENTS_BUCKET).remove([target.storage_path]);

      const { error } = await supabase
        .from("extraction_jobs")
        .delete()
        .eq("id", target.id)
        .eq("user_id", userId);

      if (error) {
        throw new Error(`Không thể xóa lịch sử tài liệu: ${error.message}`);
      }
    },
    onSuccess: async (_data, target) => {
      if (activeJobId === target.id) {
        setActiveJobId(null);
      }
      await queryClient.invalidateQueries({ queryKey: EXTRACTION_HISTORY_QUERY_KEY });
    },
  });

  return {
    history: historyQuery.data ?? [],
    isHistoryLoading: historyQuery.isLoading,
    isHistoryError: historyQuery.isError,
    historyError: historyQuery.error,
    refetchHistory: historyQuery.refetch,

    activeJobId,
    selectJob: setActiveJobId,
    activeJob: activeJobQuery.data ?? null,
    isPollingActiveJob:
      Boolean(activeJobId) &&
      (activeJobQuery.isLoading ||
        (activeJobQuery.data != null &&
          !isTerminalExtractionStatus(activeJobQuery.data.status))),
    activeJobError: activeJobQuery.error,
    refetchActiveJob: activeJobQuery.refetch,

    uploadDocument: (file: File, options?: UploadDocumentOptions) =>
      uploadMutation.mutateAsync({ file, options }),
    isUploading: uploadMutation.isPending,
    uploadError: uploadMutation.error,
    resetUploadError: uploadMutation.reset,

    retryJob: retryMutation.mutateAsync,
    isRetrying: retryMutation.isPending,
    retryError: retryMutation.error,

    deleteJob: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
    deleteError: deleteMutation.error,
  };
}
