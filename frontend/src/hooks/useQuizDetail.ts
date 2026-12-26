"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import {
  fetchBlobWithSupabaseAuth,
  fetchWithSupabaseAuth,
} from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import { DueFlashcardsResponseSchema } from "@/lib/flashcard-utils";
import { createClient } from "@/lib/supabase/client";
import {
  QuestionOptionSchema,
  QuestionTypeSchema,
  QuizModeSchema,
  SubQuestionSchema,
} from "@/types/quiz.schema";

export const QuizVisibilitySchema = z.enum(["private", "unlisted", "public"]);
export type QuizVisibility = z.infer<typeof QuizVisibilitySchema>;

export type ExportFormat = "docx" | "pdf" | "csv";

const QuizDetailRowSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid(),
  title: z.string(),
  subject_tag: z.string().nullable().optional().default(null),
  description: z.string().nullable().optional().default(null),
  mode_default: QuizModeSchema.optional().default("practice"),
  is_public: z.boolean().optional().default(false),
  visibility: QuizVisibilitySchema.optional(),
  share_code: z.string().nullable().optional().default(null),
  author_name: z.string().nullable().optional().default(null),
  cheat_sheet_md: z.string().nullable().optional().default(null),
  published_at: z.string().nullable().optional().default(null),
  created_at: z.string(),
  updated_at: z.string(),
});

const QuizDetailQuestionRowSchema = z.object({
  id: z.string().uuid(),
  order_index: z.number().int().min(1),
  question_type: QuestionTypeSchema,
  stem: z.string(),
  context_text: z.string().nullable().optional().default(null),
  sub_questions: z.array(SubQuestionSchema).optional().default([]),
  options: z.array(QuestionOptionSchema).optional().default([]),
  correct_answers: z.array(z.string()).optional().default([]),
  explanation: z.string().nullable().optional().default(null),
});

const QuizAttemptRowSchema = z.object({
  id: z.string().uuid(),
  mode: QuizModeSchema,
  status: z.enum(["in_progress", "submitted"]),
  total_questions: z.number().int().min(0),
  correct_count: z.number().int().min(0),
  score: z
    .union([z.number(), z.string()])
    .nullable()
    .transform((v) => {
      if (v === null || v === undefined) return null;
      const n = typeof v === "number" ? v : Number(v);
      return Number.isFinite(n) ? n : null;
    }),
  started_at: z.string(),
  submitted_at: z.string().nullable(),
});

export type QuizDetailQuestion = z.infer<typeof QuizDetailQuestionRowSchema>;
export type QuizDetailAttempt = z.infer<typeof QuizAttemptRowSchema>;

export interface QuizDetailData {
  id: string;
  owner_id: string;
  isOwner: boolean;
  title: string;
  subject_tag: string | null;
  description: string | null;
  mode_default: "practice" | "exam";
  is_public: boolean;
  visibility: QuizVisibility;
  share_code: string | null;
  author_name: string;
  cheat_sheet_md: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  questions: QuizDetailQuestion[];
  attempts: QuizDetailAttempt[];
  dueFlashcardsCount: number;
}

export function canShowQuizManagementActions(
  ownerId: string | null | undefined,
  currentUserId: string | null | undefined,
): boolean {
  return Boolean(ownerId && currentUserId && ownerId === currentUserId);
}

export type DetailQuestionTypeFilter =
  | "all"
  | "mcq"
  | "short_answer"
  | "long_answer";

export function isMcqDetailQuestion(
  questionType: QuizDetailQuestion["question_type"],
): boolean {
  return (
    questionType === "single_choice" ||
    questionType === "multiple_choice" ||
    questionType === "true_false"
  );
}

export function getAvailableDetailTypeFilters(
  questions: readonly QuizDetailQuestion[],
): DetailQuestionTypeFilter[] {
  const filters: DetailQuestionTypeFilter[] = [];
  if (questions.some((q) => isMcqDetailQuestion(q.question_type))) {
    filters.push("mcq");
  }
  if (questions.some((q) => q.question_type === "short_answer")) {
    filters.push("short_answer");
  }
  if (questions.some((q) => q.question_type === "long_answer")) {
    filters.push("long_answer");
  }
  return filters;
}

export function filterQuizDetailQuestions(
  questions: readonly QuizDetailQuestion[],
  options: {
    search?: string;
    typeFilter?: DetailQuestionTypeFilter;
    bookmarkedOnly?: boolean;
    bookmarkedIds?: readonly string[];
  },
): QuizDetailQuestion[] {
  const keyword = (options.search ?? "").trim().toLowerCase();
  const typeFilter = options.typeFilter ?? "all";
  const bookmarkSet = options.bookmarkedOnly
    ? new Set(options.bookmarkedIds ?? [])
    : null;

  return questions.filter((q) => {
    if (bookmarkSet && !bookmarkSet.has(q.id)) {
      return false;
    }
    if (typeFilter === "mcq" && !isMcqDetailQuestion(q.question_type)) {
      return false;
    }
    if (
      typeFilter === "short_answer" &&
      q.question_type !== "short_answer"
    ) {
      return false;
    }
    if (typeFilter === "long_answer" && q.question_type !== "long_answer") {
      return false;
    }
    if (keyword) {
      const subText = q.sub_questions.map((sq) => sq.prompt).join(" ");
      const haystack = `${q.stem} ${q.context_text ?? ""} ${subText}`.toLowerCase();
      if (!haystack.includes(keyword)) {
        return false;
      }
    }
    return true;
  });
}

export function useQuizDetail(quizId: string) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const detailQuery = useQuery<QuizDetailData | null, Error>({
    queryKey: ["studycorner", "quiz-detail", quizId],
    enabled: Boolean(quizId),
    queryFn: async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const { data: quizRaw, error: quizErr } = await supabase
        .from("quizzes")
        .select(
          "id, owner_id, title, subject_tag, description, mode_default, is_public, visibility, share_code, author_name, cheat_sheet_md, published_at, created_at, updated_at",
        )
        .eq("id", quizId)
        .maybeSingle();

      if (quizErr) {
        throw new Error(quizErr.message);
      }
      if (!quizRaw) {
        return null;
      }

      const parsedQuiz = QuizDetailRowSchema.safeParse(quizRaw);
      if (!parsedQuiz.success) {
        throw new Error("Dữ liệu bộ đề không khớp schema chuẩn.");
      }

      const [questionsRes, attemptsRes, dueRes] = await Promise.all([
        supabase
          .from("questions")
          .select(
            "id, order_index, question_type, stem, context_text, sub_questions, options, correct_answers, explanation",
          )
          .eq("quiz_id", quizId)
          .order("order_index", { ascending: true }),
        user
          ? supabase
              .from("attempts")
              .select(
                "id, mode, status, total_questions, correct_count, score, started_at, submitted_at",
              )
              .eq("quiz_id", quizId)
              .eq("user_id", user.id)
              .eq("status", "submitted")
              .order("submitted_at", { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [], error: null }),
        fetchWithSupabaseAuth(
          supabase,
          `/api/flashcards/due?quiz_id=${encodeURIComponent(quizId)}&limit=1`,
        ).catch(() => null),
      ]);

      if (questionsRes.error) {
        throw new Error(questionsRes.error.message);
      }

      const questions: QuizDetailQuestion[] = [];
      for (const raw of questionsRes.data ?? []) {
        const parsed = QuizDetailQuestionRowSchema.safeParse(raw);
        if (parsed.success) {
          questions.push(parsed.data);
        }
      }

      const attempts: QuizDetailAttempt[] = [];
      for (const raw of attemptsRes.data ?? []) {
        const parsed = QuizAttemptRowSchema.safeParse(raw);
        if (parsed.success) {
          attempts.push(parsed.data);
        }
      }

      let dueFlashcardsCount = 0;
      if (dueRes && dueRes.response.ok) {
        const parsedDue = DueFlashcardsResponseSchema.safeParse(dueRes.payload);
        if (parsedDue.success) {
          dueFlashcardsCount = parsedDue.data.total_due;
        }
      }

      const q = parsedQuiz.data;
      const isOwner = canShowQuizManagementActions(q.owner_id, user?.id);
      const resolvedVisibility: QuizVisibility =
        q.visibility ?? (q.is_public ? "public" : "private");

      return {
        id: q.id,
        owner_id: q.owner_id,
        isOwner,
        title: q.title,
        subject_tag: q.subject_tag,
        description: q.description,
        mode_default: q.mode_default,
        is_public: resolvedVisibility === "public",
        visibility: resolvedVisibility,
        share_code: q.share_code ?? null,
        author_name: q.author_name?.trim() || (isOwner ? "Bạn" : "Thành viên StudyCorner"),
        cheat_sheet_md: q.cheat_sheet_md,
        published_at: q.published_at,
        created_at: q.created_at,
        updated_at: q.updated_at,
        questions,
        attempts,
        dueFlashcardsCount,
      };
    },
  });

  const updateVisibilityMutation = useMutation<
    { visibility: QuizVisibility; share_code: string | null },
    Error,
    QuizVisibility
  >({
    mutationFn: async (nextVisibility) => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/quizzes/${encodeURIComponent(quizId)}/visibility`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visibility: nextVisibility }),
        },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(
            payload,
            "Không thể cập nhật chế độ chia sẻ bộ đề.",
          ),
        );
      }
      const data = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};
      const parsedVis = QuizVisibilitySchema.safeParse(data.visibility);
      return {
        visibility: parsedVis.success ? parsedVis.data : nextVisibility,
        share_code: typeof data.share_code === "string" ? data.share_code : null,
      };
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["studycorner", "quiz-detail", quizId],
        }),
        queryClient.invalidateQueries({ queryKey: ["studycorner", "quizzes"] }),
        queryClient.invalidateQueries({
          queryKey: ["studycorner", "community-quizzes"],
        }),
      ]);
    },
  });

  const regenerateShareCodeMutation = useMutation<string, Error, void>({
    mutationFn: async () => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/quizzes/${encodeURIComponent(quizId)}/share-code/regenerate`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tạo lại mã chia sẻ."),
        );
      }
      const code =
        payload && typeof payload === "object"
          ? (payload as { share_code?: unknown }).share_code
          : null;
      if (typeof code !== "string" || !code.trim()) {
        throw new Error("Phản hồi mã chia sẻ mới không hợp lệ.");
      }
      return code;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["studycorner", "quiz-detail", quizId],
      });
    },
  });

  const exportQuizMutation = useMutation<
    void,
    Error,
    { format: ExportFormat; includeAnswers: boolean }
  >({
    mutationFn: async ({ format, includeAnswers }) => {
      const params = new URLSearchParams({
        format,
        include_answers: includeAnswers ? "true" : "false",
      });
      const { response, blob, errorPayload } = await fetchBlobWithSupabaseAuth(
        supabase,
        `/api/quizzes/${encodeURIComponent(quizId)}/export?${params.toString()}`,
      );
      if (!response.ok || !blob) {
        throw new Error(
          parseApiErrorMessage(errorPayload, "Không thể xuất bộ đề."),
        );
      }

      const disposition = response.headers.get("content-disposition") ?? "";
      const filenameMatch = disposition.match(/filename="?([^"]+)"?/i);
      const filename = filenameMatch?.[1] ?? `studycorner-quiz.${format}`;

      if (typeof window !== "undefined") {
        const objectUrl = window.URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.URL.revokeObjectURL(objectUrl);
      }
    },
  });

  const toggleVisibility = async (nextPublic: boolean): Promise<boolean> => {
    await updateVisibilityMutation.mutateAsync(
      nextPublic ? "public" : "private",
    );
    return nextPublic;
  };

  const generateCheatSheetMutation = useMutation<string, Error, void>({
    mutationFn: async () => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/quizzes/${encodeURIComponent(quizId)}/cheat-sheet`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tạo bảng tóm tắt bằng AI."),
        );
      }
      const md =
        payload && typeof payload === "object"
          ? (payload as { cheat_sheet_md?: unknown }).cheat_sheet_md
          : null;
      if (typeof md !== "string" || !md.trim()) {
        throw new Error("Phản hồi Cheat Sheet không hợp lệ.");
      }
      return md;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["studycorner", "quiz-detail", quizId],
      });
    },
  });

  const deleteMutation = useMutation<void, Error, void>({
    mutationFn: async () => {
      const {
        data: { user },
        error: userErr,
      } = await supabase.auth.getUser();
      if (userErr || !user) {
        throw new Error("Phiên đăng nhập không hợp lệ.");
      }
      const { error } = await supabase
        .from("quizzes")
        .delete()
        .eq("id", quizId)
        .eq("owner_id", user.id);
      if (error) {
        throw new Error(`Không thể xóa bộ đề: ${error.message}`);
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["studycorner", "quizzes"] }),
        queryClient.invalidateQueries({
          queryKey: ["studycorner", "community-quizzes"],
        }),
      ]);
    },
  });

  return {
    quiz: detailQuery.data ?? null,
    isLoading: detailQuery.isLoading,
    isError: detailQuery.isError,
    error: detailQuery.error,
    isNotFound:
      !detailQuery.isLoading && !detailQuery.isError && detailQuery.data === null,
    refetch: detailQuery.refetch,

    toggleVisibility,
    updateVisibility: updateVisibilityMutation.mutateAsync,
    isTogglingVisibility: updateVisibilityMutation.isPending,
    visibilityError: updateVisibilityMutation.error,

    regenerateShareCode: regenerateShareCodeMutation.mutateAsync,
    isRegeneratingShareCode: regenerateShareCodeMutation.isPending,
    regenerateShareCodeError: regenerateShareCodeMutation.error,

    exportQuiz: exportQuizMutation.mutateAsync,
    isExporting: exportQuizMutation.isPending,
    exportError: exportQuizMutation.error,

    generateCheatSheet: generateCheatSheetMutation.mutateAsync,
    isGeneratingCheatSheet: generateCheatSheetMutation.isPending,
    cheatSheetError: generateCheatSheetMutation.error,

    deleteQuiz: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
    deleteError: deleteMutation.error,
  };
}
