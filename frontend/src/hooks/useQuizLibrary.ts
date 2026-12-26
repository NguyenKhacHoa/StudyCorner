"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { z } from "zod";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import { sanitizePostgrestSearch } from "@/lib/sanitize";
import { createClient } from "@/lib/supabase/client";
import { QuizModeSchema } from "@/types/quiz.schema";

export const QUIZ_LIBRARY_QUERY_KEY = ["studycorner", "quizzes"] as const;
export const COMMUNITY_QUIZZES_QUERY_KEY = [
  "studycorner",
  "community-quizzes",
] as const;

const RawQuizRowSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid().optional(),
  title: z.string(),
  subject_tag: z.string().nullable().optional().default(null),
  description: z.string().nullable().optional().default(null),
  default_time_limit: z.number().int().positive().nullable().optional().default(null),
  mode_default: QuizModeSchema,
  is_public: z.boolean().optional().default(false),
  published_at: z.string().nullable().optional().default(null),
  author_name: z.string().nullable().optional().default(null),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
  questions: z.array(z.object({ id: z.string().uuid() })).optional().default([]),
});

export const PublicQuizItemSchema = z.object({
  id: z.string().uuid(),
  owner_id: z.string().uuid(),
  title: z.string(),
  description: z.string().nullable().optional().default(null),
  subject_tag: z.string().nullable().optional().default(null),
  author_name: z.string(),
  question_count: z.number().int().min(0),
  mode_default: QuizModeSchema,
  published_at: z.string().nullable().optional().default(null),
  updated_at: z.string(),
});
export type PublicQuizItem = z.infer<typeof PublicQuizItemSchema>;

export const PublicQuizzesListSchema = z.object({
  items: z.array(PublicQuizItemSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  page_size: z.number().int().min(1),
});
export type PublicQuizzesList = z.infer<typeof PublicQuizzesListSchema>;

export const UpdateQuizVisibilityResponseSchema = z.object({
  id: z.string().uuid(),
  is_public: z.boolean(),
  visibility: z.enum(["private", "unlisted", "public"]).optional(),
  share_code: z.string().nullable().optional().default(null),
  published_at: z.string().nullable().optional().default(null),
  author_name: z.string().nullable().optional().default(null),
});
export type UpdateQuizVisibilityResponse = z.infer<
  typeof UpdateQuizVisibilityResponseSchema
>;

export const JoinQuizResponseSchema = z.object({
  quiz_id: z.string().uuid(),
  title: z.string(),
  visibility: z.enum(["private", "unlisted", "public"]),
  already_had_access: z.boolean().optional().default(false),
});
export type JoinQuizResponse = z.infer<typeof JoinQuizResponseSchema>;

export const MixQuizResponseSchema = z.object({
  quiz_id: z.string().uuid(),
  title: z.string(),
  total_questions: z.number().int().min(1),
});
export type MixQuizResponse = z.infer<typeof MixQuizResponseSchema>;

export interface MixQuizSourceInput {
  quiz_id: string;
  count: number;
}

export interface MixQuizRequestInput {
  title: string;
  sources: MixQuizSourceInput[];
  question_types?: string[];
  save_as_quiz?: boolean;
}

export interface QuizLibraryItem {
  id: string;
  owner_id: string | null;
  title: string;
  subject_tag: string | null;
  description: string | null;
  default_time_limit: number | null;
  mode_default: "practice" | "exam";
  is_public: boolean;
  published_at: string | null;
  author_name: string | null;
  question_count: number;
  created_at: string;
  updated_at: string;
}

export type QuizLibrarySort = "newest" | "question_count";
export type QuizLibraryTab = "mine" | "community";

export function canManageCommunityQuiz(
  ownerId: string | null | undefined,
  currentUserId: string | null | undefined,
): boolean {
  return Boolean(ownerId && currentUserId && ownerId === currentUserId);
}

export function useQuizLibrary() {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<QuizLibraryTab>("mine");
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [sortBy, setSortBy] = useState<QuizLibrarySort>("newest");

  const [communitySearch, setCommunitySearch] = useState("");

  const libraryQuery = useQuery<QuizLibraryItem[], Error>({
    queryKey: QUIZ_LIBRARY_QUERY_KEY,
    queryFn: async () => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw new Error(userError.message);
      }
      if (!user) {
        setCurrentUserId(null);
        return [];
      }
      setCurrentUserId(user.id);

      const { data, error } = await supabase
        .from("quizzes")
        .select(
          "id, owner_id, title, subject_tag, description, default_time_limit, mode_default, is_public, published_at, author_name, created_at, updated_at, questions(id)",
        )
        .eq("owner_id", user.id)
        .order("updated_at", { ascending: false });

      if (error) {
        throw new Error(error.message);
      }

      const items: QuizLibraryItem[] = [];
      for (const raw of data ?? []) {
        const parsed = RawQuizRowSchema.safeParse(raw);
        if (parsed.success) {
          items.push({
            id: parsed.data.id,
            owner_id: parsed.data.owner_id ?? user.id,
            title: parsed.data.title,
            subject_tag: parsed.data.subject_tag,
            description: parsed.data.description,
            default_time_limit: parsed.data.default_time_limit,
            mode_default: parsed.data.mode_default,
            is_public: parsed.data.is_public,
            published_at: parsed.data.published_at,
            author_name: parsed.data.author_name,
            question_count: parsed.data.questions.length,
            created_at: parsed.data.created_at,
            updated_at: parsed.data.updated_at,
          });
        }
      }
      return items;
    },
  });

  const communityQuery = useQuery<PublicQuizzesList, Error>({
    queryKey: [...COMMUNITY_QUIZZES_QUERY_KEY, communitySearch],
    enabled: activeTab === "community",
    queryFn: async () => {
      const params = new URLSearchParams({
        page: "1",
        page_size: "40",
      });
      const safeSearch = sanitizePostgrestSearch(communitySearch);
      if (safeSearch) {
        params.set("search", safeSearch);
      }

      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/quizzes/public?${params.toString()}`,
      );

      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(
            payload,
            "Không thể tải Thư viện cộng đồng.",
          ),
        );
      }

      const parsed = PublicQuizzesListSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu Thư viện cộng đồng không khớp schema chuẩn.");
      }

      return parsed.data;
    },
  });

  const toggleVisibilityMutation = useMutation<
    UpdateQuizVisibilityResponse,
    Error,
    { quizId: string; isPublic: boolean }
  >({
    mutationFn: async ({ quizId, isPublic }) => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/quizzes/${encodeURIComponent(quizId)}/visibility`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_public: isPublic }),
        },
      );

      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(
            payload,
            "Không thể thay đổi trạng thái công khai của bộ đề.",
          ),
        );
      }

      const parsed = UpdateQuizVisibilityResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi cập nhật trạng thái công khai không hợp lệ.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: QUIZ_LIBRARY_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: COMMUNITY_QUIZZES_QUERY_KEY }),
      ]);
    },
  });

  const deleteMutation = useMutation<void, Error, string>({
    mutationFn: async (quizId) => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.");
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
        queryClient.invalidateQueries({ queryKey: QUIZ_LIBRARY_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: COMMUNITY_QUIZZES_QUERY_KEY }),
      ]);
    },
  });

  const joinByCodeMutation = useMutation<JoinQuizResponse, Error, string>({
    mutationFn: async (rawCode) => {
      const normalized = rawCode.trim().toUpperCase();
      if (normalized.length < 4) {
        throw new Error("Vui lòng nhập mã bộ đề hợp lệ (tối thiểu 4 ký tự).");
      }
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/quizzes/join",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ share_code: normalized }),
        },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không tìm thấy bộ đề với mã này."),
        );
      }
      const parsed = JoinQuizResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi tham gia bộ đề không hợp lệ.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: QUIZ_LIBRARY_QUERY_KEY });
    },
  });

  const mixQuizzesMutation = useMutation<
    MixQuizResponse,
    Error,
    MixQuizRequestInput
  >({
    mutationFn: async (input) => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/quizzes/mix",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: input.title.trim(),
            sources: input.sources,
            question_types:
              input.question_types && input.question_types.length > 0
                ? input.question_types
                : undefined,
            save_as_quiz: input.save_as_quiz ?? true,
          }),
        },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể trộn đề thi từ các bộ đề đã chọn."),
        );
      }
      const parsed = MixQuizResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi trộn đề thi không hợp lệ.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: QUIZ_LIBRARY_QUERY_KEY });
    },
  });

  const allQuizzes = libraryQuery.data ?? [];

  const availableSubjects = useMemo(() => {
    const set = new Set<string>();
    for (const q of allQuizzes) {
      if (q.subject_tag?.trim()) {
        set.add(q.subject_tag.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [allQuizzes]);

  const filteredQuizzes = useMemo(() => {
    const keyword = sanitizePostgrestSearch(searchQuery).toLowerCase();
    const filtered = allQuizzes.filter((q) => {
      const titleLower = q.title.toLowerCase();
      const descLower = q.description?.toLowerCase() ?? "";
      const matchSearch =
        !keyword ||
        titleLower.includes(keyword) ||
        sanitizePostgrestSearch(titleLower, 500).includes(keyword) ||
        descLower.includes(keyword) ||
        sanitizePostgrestSearch(descLower, 500).includes(keyword);
      const matchSubject =
        selectedSubject === "all" || (q.subject_tag ?? "") === selectedSubject;
      return matchSearch && matchSubject;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "question_count") {
        if (b.question_count !== a.question_count) {
          return b.question_count - a.question_count;
        }
      }
      return b.updated_at.localeCompare(a.updated_at);
    });
  }, [allQuizzes, searchQuery, selectedSubject, sortBy]);

  return {
    activeTab,
    setActiveTab,
    currentUserId,

    quizzes: filteredQuizzes,
    totalCount: allQuizzes.length,
    availableSubjects,
    searchQuery,
    setSearchQuery,
    selectedSubject,
    setSelectedSubject,
    sortBy,
    setSortBy,
    isLoading: libraryQuery.isLoading,
    isError: libraryQuery.isError,
    error: libraryQuery.error,
    refetch: libraryQuery.refetch,

    communityQuizzes: communityQuery.data?.items ?? [],
    communityTotal: communityQuery.data?.total ?? 0,
    communitySearch,
    setCommunitySearch,
    isCommunityLoading: communityQuery.isLoading,
    isCommunityError: communityQuery.isError,
    communityError: communityQuery.error,
    refetchCommunity: communityQuery.refetch,

    toggleVisibility: toggleVisibilityMutation.mutateAsync,
    isTogglingVisibility: toggleVisibilityMutation.isPending,
    visibilityError: toggleVisibilityMutation.error,

    deleteQuiz: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
    deleteError: deleteMutation.error,

    joinByCode: joinByCodeMutation.mutateAsync,
    isJoiningByCode: joinByCodeMutation.isPending,
    joinByCodeError: joinByCodeMutation.error,

    mixQuizzes: mixQuizzesMutation.mutateAsync,
    isMixing: mixQuizzesMutation.isPending,
    mixError: mixQuizzesMutation.error,
  };
}
