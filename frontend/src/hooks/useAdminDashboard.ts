"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import { sanitizePostgrestSearch } from "@/lib/sanitize";
import { createClient } from "@/lib/supabase/client";
import {
  AdminAnalyticsSchema,
  AdminCleanupSummarySchema,
  AdminDeleteQuizResponseSchema,
  AdminJobItemSchema,
  AdminJobsListSchema,
  AdminOverviewSchema,
  AdminQuizzesListSchema,
  AdminUnpublishQuizResponseSchema,
  AdminUpdateUserInputSchema,
  AdminUserItemSchema,
  AdminUsersListSchema,
  SystemCleanupReportSchema,
  type AdminAnalytics,
  type AdminCleanupSummary,
  type AdminDeleteQuizResponse,
  type AdminJobItem,
  type AdminJobsList,
  type AdminOverview,
  type AdminQuizzesList,
  type AdminUnpublishQuizResponse,
  type AdminUpdateUserInput,
  type AdminUserItem,
  type AdminUsersList,
  type SystemCleanupReport,
} from "@/types/admin.schema";
import type { UserRole } from "@/types/auth.schema";
import type { ExtractionStatus } from "@/types/quiz.schema";

export type AdminTab = "overview" | "users_quizzes" | "cleanup";
export type AdminJobStatusFilter = "all" | ExtractionStatus;
export type AdminUserRoleFilter = "all" | UserRole;

export function useAdminDashboard(enabled: boolean = true) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] =
    useState<AdminUserRoleFilter>("all");
  const [userPage, setUserPage] = useState(1);

  const [jobStatusFilter, setJobStatusFilter] =
    useState<AdminJobStatusFilter>("all");
  const [jobPage, setJobPage] = useState(1);

  const [quizSearch, setQuizSearch] = useState("");
  const [quizPage, setQuizPage] = useState(1);

  const overviewQuery = useQuery<AdminOverview, Error>({
    queryKey: ["studycorner", "admin", "overview"],
    enabled,
    queryFn: async () => {
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/admin/overview",
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tải thống kê tổng quan."),
        );
      }
      const parsed = AdminOverviewSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu thống kê tổng quan không khớp schema chuẩn.");
      }
      return parsed.data;
    },
  });

  const analyticsQuery = useQuery<AdminAnalytics, Error>({
    queryKey: ["studycorner", "admin", "analytics"],
    enabled: enabled && activeTab === "overview",
    queryFn: async () => {
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/admin/analytics",
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tải thống kê AI nâng cao."),
        );
      }
      const parsed = AdminAnalyticsSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu thống kê AI không khớp schema chuẩn.");
      }
      return parsed.data;
    },
  });

  const usersQuery = useQuery<AdminUsersList, Error>({
    queryKey: [
      "studycorner",
      "admin",
      "users",
      userPage,
      userSearch,
      userRoleFilter,
    ],
    enabled: enabled && activeTab === "users_quizzes",
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(userPage),
        page_size: "20",
      });
      const sanitizedSearch = sanitizePostgrestSearch(userSearch);
      if (sanitizedSearch) {
        params.set("search", sanitizedSearch);
      }
      if (userRoleFilter !== "all") {
        params.set("role", userRoleFilter);
      }
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/admin/users?${params.toString()}`,
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tải danh sách người dùng."),
        );
      }
      const parsed = AdminUsersListSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu danh sách người dùng không khớp schema chuẩn.");
      }
      return parsed.data;
    },
  });

  const jobsQuery = useQuery<AdminJobsList, Error>({
    queryKey: ["studycorner", "admin", "jobs", jobPage, jobStatusFilter],
    enabled: enabled && activeTab === "cleanup",
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(jobPage),
        page_size: "20",
      });
      if (jobStatusFilter !== "all") {
        params.set("status", jobStatusFilter);
      }
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/admin/jobs?${params.toString()}`,
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tải danh sách job bóc tách."),
        );
      }
      const parsed = AdminJobsListSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu danh sách job không khớp schema chuẩn.");
      }
      return parsed.data;
    },
  });

  const quizzesQuery = useQuery<AdminQuizzesList, Error>({
    queryKey: ["studycorner", "admin", "quizzes", quizPage, quizSearch],
    enabled: enabled && activeTab === "users_quizzes",
    queryFn: async () => {
      const params = new URLSearchParams({
        page: String(quizPage),
        page_size: "20",
      });
      const sanitizedSearch = sanitizePostgrestSearch(quizSearch);
      if (sanitizedSearch) {
        params.set("search", sanitizedSearch);
      }
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/admin/quizzes?${params.toString()}`,
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tải danh sách bộ đề."),
        );
      }
      const parsed = AdminQuizzesListSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu danh sách bộ đề không khớp schema chuẩn.");
      }
      return parsed.data;
    },
  });

  const updateUserMutation = useMutation<
    AdminUserItem,
    Error,
    { userId: string; patch: AdminUpdateUserInput }
  >({
    mutationFn: async ({ userId, patch }) => {
      const parsedPatch = AdminUpdateUserInputSchema.safeParse(patch);
      if (!parsedPatch.success) {
        throw new Error(
          parsedPatch.error.issues[0]?.message ?? "Dữ liệu cập nhật chưa hợp lệ.",
        );
      }

      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsedPatch.data),
        },
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể cập nhật tài khoản người dùng."),
        );
      }
      const parsed = AdminUserItemSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi cập nhật người dùng không khớp schema chuẩn.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["studycorner", "admin", "users"],
      });
    },
  });

  const retryJobMutation = useMutation<AdminJobItem, Error, string>({
    mutationFn: async (jobId) => {
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/admin/jobs/${encodeURIComponent(jobId)}/retry`,
        { method: "POST" },
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể chạy lại job này."),
        );
      }
      const parsed = AdminJobItemSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi chạy lại job không khớp schema chuẩn.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["studycorner", "admin", "jobs"] }),
        queryClient.invalidateQueries({
          queryKey: ["studycorner", "admin", "overview"],
        }),
      ]);
    },
  });

  const cleanupMutation = useMutation<
    AdminCleanupSummary,
    Error,
    { olderThanHours?: number; dryRun?: boolean } | undefined
  >({
    mutationFn: async (opts) => {
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/admin/jobs/cleanup",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            older_than_hours: opts?.olderThanHours ?? 24,
            dry_run: opts?.dryRun ?? false,
          }),
        },
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể thực thi dọn rác job quá hạn."),
        );
      }
      const parsed = AdminCleanupSummarySchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi dọn rác không khớp schema chuẩn.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["studycorner", "admin", "jobs"] }),
        queryClient.invalidateQueries({
          queryKey: ["studycorner", "admin", "overview"],
        }),
      ]);
    },
  });

  const deleteQuizMutation = useMutation<AdminDeleteQuizResponse, Error, string>({
    mutationFn: async (quizId) => {
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/admin/quizzes/${encodeURIComponent(quizId)}`,
        { method: "DELETE" },
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể xóa bộ đề này."),
        );
      }
      const parsed = AdminDeleteQuizResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi xóa bộ đề không khớp schema chuẩn.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["studycorner", "admin", "quizzes"],
        }),
        queryClient.invalidateQueries({
          queryKey: ["studycorner", "admin", "overview"],
        }),
      ]);
    },
  });

  const unpublishQuizMutation = useMutation<
    AdminUnpublishQuizResponse,
    Error,
    string
  >({
    mutationFn: async (quizId) => {
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/admin/quizzes/${encodeURIComponent(quizId)}/unpublish`,
        { method: "PATCH" },
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể gỡ công khai bộ đề này."),
        );
      }
      const parsed = AdminUnpublishQuizResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi gỡ công khai không khớp schema chuẩn.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["studycorner", "admin", "quizzes"],
      });
    },
  });

  const previewSystemCleanupMutation = useMutation<
    SystemCleanupReport,
    Error,
    { attemptsOlderThanDays?: number; jobsOlderThanDays?: number } | undefined
  >({
    mutationFn: async (opts) => {
      const params = new URLSearchParams({
        attempts_older_than_days: String(opts?.attemptsOlderThanDays ?? 30),
        jobs_older_than_days: String(opts?.jobsOlderThanDays ?? 14),
      });
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/admin/cleanup/preview?${params.toString()}`,
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể quét dữ liệu rác hệ thống."),
        );
      }
      const parsed = SystemCleanupReportSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi quét dữ liệu rác không khớp schema chuẩn.");
      }
      return parsed.data;
    },
  });

  const runSystemCleanupMutation = useMutation<
    SystemCleanupReport,
    Error,
    { attemptsOlderThanDays?: number; jobsOlderThanDays?: number } | undefined
  >({
    mutationFn: async (opts) => {
      const { response: resp, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/admin/cleanup/run",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            attempts_older_than_days: opts?.attemptsOlderThanDays ?? 30,
            jobs_older_than_days: opts?.jobsOlderThanDays ?? 14,
          }),
        },
      );
      if (!resp.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể thực thi dọn dẹp hệ thống."),
        );
      }
      const parsed = SystemCleanupReportSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi dọn dẹp hệ thống không khớp schema chuẩn.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["studycorner", "admin", "jobs"] }),
        queryClient.invalidateQueries({ queryKey: ["studycorner", "admin", "overview"] }),
        queryClient.invalidateQueries({ queryKey: ["studycorner", "admin", "analytics"] }),
      ]);
    },
  });

  return {
    activeTab,
    setActiveTab,

    overview: overviewQuery.data ?? null,
    isOverviewLoading: overviewQuery.isLoading,
    isOverviewError: overviewQuery.isError,
    overviewError: overviewQuery.error,
    refetchOverview: overviewQuery.refetch,

    analytics: analyticsQuery.data ?? null,
    isAnalyticsLoading: analyticsQuery.isLoading,
    isAnalyticsError: analyticsQuery.isError,
    analyticsError: analyticsQuery.error,
    refetchAnalytics: analyticsQuery.refetch,

    usersData: usersQuery.data ?? null,
    isUsersLoading: usersQuery.isLoading,
    isUsersError: usersQuery.isError,
    usersError: usersQuery.error,
    refetchUsers: usersQuery.refetch,
    userSearch,
    setUserSearch: (val: string) => {
      setUserSearch(val);
      setUserPage(1);
    },
    userRoleFilter,
    setUserRoleFilter: (val: AdminUserRoleFilter) => {
      setUserRoleFilter(val);
      setUserPage(1);
    },
    userPage,
    setUserPage,

    updateUser: updateUserMutation.mutateAsync,
    isUpdatingUser: updateUserMutation.isPending,
    updateUserError: updateUserMutation.error,

    jobsData: jobsQuery.data ?? null,
    isJobsLoading: jobsQuery.isLoading,
    isJobsError: jobsQuery.isError,
    jobsError: jobsQuery.error,
    refetchJobs: jobsQuery.refetch,
    jobStatusFilter,
    setJobStatusFilter: (val: AdminJobStatusFilter) => {
      setJobStatusFilter(val);
      setJobPage(1);
    },
    jobPage,
    setJobPage,

    retryJob: retryJobMutation.mutateAsync,
    isRetryingJob: retryJobMutation.isPending,
    retryJobError: retryJobMutation.error,

    triggerCleanup: cleanupMutation.mutateAsync,
    isCleaningUp: cleanupMutation.isPending,
    cleanupResult: cleanupMutation.data ?? null,
    cleanupError: cleanupMutation.error,

    quizzesData: quizzesQuery.data ?? null,
    isQuizzesLoading: quizzesQuery.isLoading,
    isQuizzesError: quizzesQuery.isError,
    quizzesError: quizzesQuery.error,
    refetchQuizzes: quizzesQuery.refetch,
    quizSearch,
    setQuizSearch: (val: string) => {
      setQuizSearch(val);
      setQuizPage(1);
    },
    quizPage,
    setQuizPage,

    deleteQuiz: deleteQuizMutation.mutateAsync,
    isDeletingQuiz: deleteQuizMutation.isPending,
    deleteQuizError: deleteQuizMutation.error,

    unpublishQuiz: unpublishQuizMutation.mutateAsync,
    isUnpublishingQuiz: unpublishQuizMutation.isPending,
    unpublishQuizError: unpublishQuizMutation.error,

    previewSystemCleanup: previewSystemCleanupMutation.mutateAsync,
    isPreviewingSystemCleanup: previewSystemCleanupMutation.isPending,
    systemCleanupPreview: previewSystemCleanupMutation.data ?? null,
    systemCleanupPreviewError: previewSystemCleanupMutation.error,

    runSystemCleanup: runSystemCleanupMutation.mutateAsync,
    isRunningSystemCleanup: runSystemCleanupMutation.isPending,
    systemCleanupResult: runSystemCleanupMutation.data ?? null,
    systemCleanupRunError: runSystemCleanupMutation.error,
  };
}
