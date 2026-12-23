"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  IconRefresh,
  IconSearch,
  IconShield,
  IconTrash,
} from "@/components/ui/Icons";
import {
  useAdminDashboard,
  type AdminJobStatusFilter,
  type AdminTab,
  type AdminUserRoleFilter,
} from "@/hooks/useAdminDashboard";
import { useProfile } from "@/hooks/useProfile";
import {
  computeJobStatusPercentages,
  type AdminQuizItem,
} from "@/types/admin.schema";
import type { UserRole } from "@/types/auth.schema";

const JOB_STATUS_OPTIONS: Array<{ value: AdminJobStatusFilter; label: string }> = [
  { value: "all", label: "Tất cả trạng thái" },
  { value: "failed", label: "Thất bại (failed)" },
  { value: "processing", label: "Đang xử lý (processing)" },
  { value: "pending", label: "Đang chờ (pending)" },
  { value: "review_ready", label: "Sẵn sàng duyệt (review_ready)" },
  { value: "completed", label: "Đã xuất bản (completed)" },
];

export default function AdminDashboardPage() {
  const router = useRouter();
  const { isAdmin, isLoading: isLoadingProfile } = useProfile();
  const admin = useAdminDashboard(!isLoadingProfile && isAdmin);

  const [editingQuotas, setEditingQuotas] = useState<Record<string, string>>({});
  const [userActionNotice, setUserActionNotice] = useState<string | null>(null);
  const [jobActionNotice, setJobActionNotice] = useState<string | null>(null);
  const [quizToDelete, setQuizToDelete] = useState<AdminQuizItem | null>(null);

  useEffect(() => {
    if (!isLoadingProfile && !isAdmin) {
      router.replace("/quizzes");
    }
  }, [isLoadingProfile, isAdmin, router]);

  if (isLoadingProfile) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <div className="h-6 w-48 animate-pulse rounded-lg bg-foreground/10" />
        <div
          role="status"
          className="rounded-xl border border-border bg-surface p-6 text-sm text-muted"
        >
          Đang xác thực quyền quản trị...
        </div>
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="max-w-3xl p-4 sm:p-6">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
        >
          Bạn không có quyền truy cập trang quản trị. Đang chuyển hướng về thư viện bộ đề...
        </div>
      </main>
    );
  }

  async function handleSaveQuota(userId: string, fallbackQuota: number) {
    setUserActionNotice(null);
    const raw = editingQuotas[userId];
    const parsed = raw !== undefined ? Number.parseInt(raw, 10) : fallbackQuota;
    if (!Number.isFinite(parsed) || parsed < 0) {
      return;
    }
    try {
      await admin.updateUser({
        userId,
        patch: { daily_page_quota: parsed },
      });
      setUserActionNotice("Đã cập nhật hạn mức trang/ngày.");
    } catch {
      // Lỗi hiển thị qua admin.updateUserError
    }
  }

  async function handleResetDailyQuota(userId: string) {
    setUserActionNotice(null);
    try {
      await admin.updateUser({
        userId,
        patch: { reset_daily_usage: true },
      });
      setUserActionNotice("Đã đặt lại số trang và tệp đã dùng hôm nay về 0.");
    } catch {
      // Lỗi hiển thị qua admin.updateUserError
    }
  }

  async function handleRoleChange(userId: string, nextRole: UserRole) {
    setUserActionNotice(null);
    try {
      await admin.updateUser({
        userId,
        patch: { role: nextRole },
      });
      setUserActionNotice("Đã cập nhật phân quyền người dùng.");
    } catch {
      // Lỗi hiển thị qua admin.updateUserError
    }
  }

  async function handleRetryJob(jobId: string) {
    setJobActionNotice(null);
    try {
      await admin.retryJob(jobId);
      setJobActionNotice("Đã đưa job vào hàng đợi chạy lại.");
    } catch {
      // Lỗi hiển thị qua admin.retryJobError
    }
  }

  async function handleConfirmDeleteQuiz() {
    if (!quizToDelete) return;
    try {
      await admin.deleteQuiz(quizToDelete.id);
      setQuizToDelete(null);
    } catch {
      // Lỗi hiển thị qua admin.deleteQuizError
    }
  }

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: "overview", label: "Tổng quan" },
    { id: "users", label: "Người dùng & Hạn mức" },
    { id: "jobs", label: "Giám sát Job AI" },
    { id: "quizzes", label: "Quản lý Bộ đề" },
  ];

  const jobBreakdown = admin.overview
    ? computeJobStatusPercentages(admin.overview)
    : null;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <IconShield className="size-5 text-primary" />
            <h1 className="text-xl font-semibold text-foreground">
              Quản trị hệ thống
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted">
            Theo dõi thống kê Gemini, quản lý hạn mức người dùng, giám sát job AI và kiểm duyệt bộ đề.
          </p>
        </div>
      </header>

      {/* 4 Tabs */}
      <div
        role="tablist"
        aria-label="Khu vực quản trị"
        className="flex gap-1 border-b border-tab-rail overflow-x-auto scrollbar-clean"
      >
        {tabs.map((tab) => {
          const active = admin.activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => admin.setActiveTab(tab.id)}
              className={`h-10 shrink-0 cursor-pointer border-b-2 px-4 text-sm font-medium transition-colors ${
                active
                  ? "border-primary text-primary"
                  : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: TỔNG QUAN */}
      {admin.activeTab === "overview" ? (
        <section aria-label="Tổng quan hệ thống" className="space-y-4">
          {admin.isOverviewLoading ? (
            <div role="status" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="rounded-xl border border-border bg-surface p-5 space-y-2"
                >
                  <div className="h-4 w-24 animate-pulse rounded bg-foreground/10" />
                  <div className="h-7 w-16 animate-pulse rounded bg-foreground/10" />
                </div>
              ))}
              <p className="sr-only">Đang tải thống kê tổng quan...</p>
            </div>
          ) : admin.isOverviewError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm text-red-700">
                {admin.overviewError?.message ?? "Không thể tải dữ liệu tổng quan."}
              </p>
              <button
                type="button"
                onClick={() => void admin.refetchOverview()}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
              >
                <IconRefresh className="size-4" />
                Thử lại
              </button>
            </div>
          ) : !admin.overview ? (
            <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
              Chưa có dữ liệu thống kê.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs font-medium text-muted">Tổng người dùng</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {admin.overview.total_users.toLocaleString("vi-VN")}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs font-medium text-muted">Tổng bộ đề</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {admin.overview.total_quizzes.toLocaleString("vi-VN")}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    {admin.overview.total_attempts.toLocaleString("vi-VN")} lượt làm bài
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs font-medium text-muted">Job bóc tách AI</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {admin.overview.total_jobs.toLocaleString("vi-VN")}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    Sẵn sàng: {admin.overview.jobs_review_ready} · Lỗi: {admin.overview.jobs_failed}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs font-medium text-muted">Token Gemini tiêu thụ</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {admin.overview.total_tokens_used.toLocaleString("vi-VN")}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    {admin.overview.total_pages_processed.toLocaleString("vi-VN")} trang đã xử lý
                  </p>
                </div>
              </div>

              {jobBreakdown ? (
                <div className="rounded-xl border border-border bg-surface p-5 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-foreground">
                      Tỉ lệ trạng thái Job bóc tách AI
                    </h2>
                    <span className="text-xs tabular-nums text-muted">
                      Tổng {admin.overview.total_jobs} job
                    </span>
                  </div>

                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-foreground/10">
                    <div
                      className="bg-emerald-600 transition-all"
                      style={{ width: `${jobBreakdown.completedPct}%` }}
                      title={`Hoàn tất / Sẵn sàng duyệt: ${jobBreakdown.completedPct}%`}
                    />
                    <div
                      className="bg-amber-500 transition-all"
                      style={{ width: `${jobBreakdown.processingPct}%` }}
                      title={`Đang xử lý: ${jobBreakdown.processingPct}%`}
                    />
                    <div
                      className="bg-red-500 transition-all"
                      style={{ width: `${jobBreakdown.failedPct}%` }}
                      title={`Thất bại: ${jobBreakdown.failedPct}%`}
                    />
                  </div>

                  <div className="flex flex-wrap gap-4 text-xs tabular-nums text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-emerald-600" />
                      Hoàn tất / Review ready: {admin.overview.jobs_completed} ({jobBreakdown.completedPct}%)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-amber-500" />
                      Đang xử lý / Chờ: {admin.overview.jobs_processing} ({jobBreakdown.processingPct}%)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-red-500" />
                      Thất bại: {admin.overview.jobs_failed} ({jobBreakdown.failedPct}%)
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 2: NGƯỜI DÙNG & HẠN MỨC */}
      {admin.activeTab === "users" ? (
        <section aria-label="Người dùng và hạn mức" className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
            <div className="relative min-w-56 flex-1">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={admin.userSearch}
                onChange={(e) => admin.setUserSearch(e.target.value)}
                placeholder="Tìm theo tên hoặc email..."
                className="h-10 w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>

            <select
              aria-label="Lọc người dùng theo quyền"
              value={admin.userRoleFilter}
              onChange={(e) =>
                admin.setUserRoleFilter(e.target.value as AdminUserRoleFilter)
              }
              className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-sm text-foreground outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
            >
              <option value="all">Tất cả vai trò</option>
              <option value="user">Học viên (user)</option>
              <option value="admin">Quản trị viên (admin)</option>
            </select>

            <button
              type="button"
              onClick={() => void admin.refetchUsers()}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              <IconRefresh className="size-4" />
              Làm mới
            </button>
          </div>

          {userActionNotice ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700"
            >
              {userActionNotice}
            </div>
          ) : null}

          {admin.updateUserError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
            >
              {admin.updateUserError.message}
            </div>
          ) : null}

          {admin.isUsersLoading ? (
            <div
              role="status"
              className="rounded-xl border border-border bg-surface p-6 text-sm text-muted"
            >
              Đang tải danh sách người dùng...
            </div>
          ) : admin.isUsersError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm text-red-700">
                {admin.usersError?.message ?? "Không thể tải danh sách người dùng."}
              </p>
              <button
                type="button"
                onClick={() => void admin.refetchUsers()}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
              >
                <IconRefresh className="size-4" />
                Thử lại
              </button>
            </div>
          ) : !admin.usersData || admin.usersData.items.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
              Không tìm thấy người dùng nào.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs font-medium text-muted">
                  <tr>
                    <th className="px-4 py-3">Người dùng</th>
                    <th className="px-4 py-3">Vai trò</th>
                    <th className="px-4 py-3">Đã dùng hôm nay</th>
                    <th className="px-4 py-3 text-right">Hạn mức trang & Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {admin.usersData.items.map((u) => {
                    const quotaInput =
                      editingQuotas[u.id] ?? String(u.daily_pages_limit);
                    return (
                      <tr key={u.id} className="hover:bg-surface-hover">
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">
                            {u.display_name || "(Chưa đặt tên)"}
                          </p>
                          <p className="text-xs text-muted">{u.email ?? u.id}</p>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Quyền của ${u.display_name ?? u.id}`}
                            value={u.role}
                            disabled={admin.isUpdatingUser}
                            onChange={(e) =>
                              void handleRoleChange(u.id, e.target.value as UserRole)
                            }
                            className="h-8 rounded-lg border border-border-strong bg-surface px-2 text-xs font-medium text-foreground"
                          >
                            <option value="user">Học viên (user)</option>
                            <option value="admin">Admin</option>
                          </select>
                        </td>
                        <td className="px-4 py-3 tabular-nums text-xs text-foreground">
                          <p>
                            {u.daily_pages_used} / {u.daily_pages_limit} trang
                          </p>
                          <p className="text-muted">
                            {u.daily_extractions_used} / {u.daily_extraction_limit} tệp
                          </p>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={10000}
                              aria-label={`Hạn mức trang của ${u.display_name ?? u.id}`}
                              value={quotaInput}
                              onChange={(e) =>
                                setEditingQuotas((prev) => ({
                                  ...prev,
                                  [u.id]: e.target.value,
                                }))
                              }
                              className="h-8 w-20 rounded-lg border border-border-strong bg-surface px-2 text-xs tabular-nums text-foreground"
                            />
                            <button
                              type="button"
                              disabled={admin.isUpdatingUser}
                              onClick={() =>
                                void handleSaveQuota(u.id, u.daily_pages_limit)
                              }
                              className="h-8 cursor-pointer rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover disabled:opacity-50"
                            >
                              Lưu
                            </button>
                            <button
                              type="button"
                              disabled={admin.isUpdatingUser}
                              onClick={() => void handleResetDailyQuota(u.id)}
                              className="h-8 cursor-pointer rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-muted transition-colors hover:bg-button-hover hover:text-foreground disabled:opacity-50"
                            >
                              Reset hôm nay
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 3: GIÁM SÁT JOB AI */}
      {admin.activeTab === "jobs" ? (
        <section aria-label="Giám sát job AI" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
            <select
              aria-label="Lọc job theo trạng thái"
              value={admin.jobStatusFilter}
              onChange={(e) =>
                admin.setJobStatusFilter(e.target.value as AdminJobStatusFilter)
              }
              className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-sm text-foreground outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
            >
              {JOB_STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={admin.isCleaningUp}
                onClick={() =>
                  void admin.triggerCleanup({ olderThanHours: 24, dryRun: false })
                }
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-rose-500/10 px-3.5 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-500/15 disabled:opacity-60"
              >
                <IconTrash className="size-4" />
                {admin.isCleaningUp ? "Đang dọn rác..." : "Dọn rác >24h"}
              </button>
              <button
                type="button"
                onClick={() => void admin.refetchJobs()}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
              >
                <IconRefresh className="size-4" />
                Làm mới
              </button>
            </div>
          </div>

          {jobActionNotice ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700"
            >
              {jobActionNotice}
            </div>
          ) : null}

          {admin.retryJobError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
            >
              {admin.retryJobError.message}
            </div>
          ) : null}

          {admin.cleanupResult ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
            >
              Đã dọn dẹp {admin.cleanupResult.cleaned}/{admin.cleanupResult.scanned} job quá hạn
              (đã xóa {admin.cleanupResult.storage_deleted} tệp trong Storage).
            </div>
          ) : null}

          {admin.cleanupError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {admin.cleanupError.message}
            </div>
          ) : null}

          {admin.isJobsLoading ? (
            <div
              role="status"
              className="rounded-xl border border-border bg-surface p-6 text-sm text-muted"
            >
              Đang tải danh sách job bóc tách...
            </div>
          ) : admin.isJobsError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm text-red-700">
                {admin.jobsError?.message ?? "Không thể tải danh sách job."}
              </p>
              <button
                type="button"
                onClick={() => void admin.refetchJobs()}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
              >
                <IconRefresh className="size-4" />
                Thử lại
              </button>
            </div>
          ) : !admin.jobsData || admin.jobsData.items.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
              Không có job bóc tách nào khớp bộ lọc.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs font-medium text-muted">
                  <tr>
                    <th className="px-4 py-3">Tệp tài liệu</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3">Tiến độ & Token</th>
                    <th className="px-4 py-3">Chi tiết lỗi / Bước</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {admin.jobsData.items.map((job) => (
                    <tr key={job.id} className="hover:bg-surface-hover">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">{job.file_name}</p>
                        <p className="text-xs text-muted">{job.source_file_type}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            job.status === "failed"
                              ? "bg-red-50 text-red-700"
                              : job.status === "completed" ||
                                  job.status === "review_ready"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {job.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums">
                        <p className="text-foreground">
                          {job.processed_pages}/{job.total_pages} trang ({job.progress_percent}%)
                        </p>
                        <p className="text-muted">
                          {job.total_tokens.toLocaleString("vi-VN")} tokens
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs max-w-sm">
                        {job.error_message ? (
                          <p className="text-red-600 break-words">
                            {job.error_code ? `[${job.error_code}] ` : ""}
                            {job.error_message}
                          </p>
                        ) : (
                          <p className="text-muted">{job.current_step ?? "—"}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {job.status === "failed" ? (
                          <button
                            type="button"
                            disabled={admin.isRetryingJob}
                            onClick={() => void handleRetryJob(job.id)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover disabled:opacity-50"
                          >
                            <IconRefresh className="size-3.5" />
                            Thử lại
                          </button>
                        ) : (
                          <span className="text-xs text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 4: QUẢN LÝ BỘ ĐỀ */}
      {admin.activeTab === "quizzes" ? (
        <section aria-label="Quản lý bộ đề toàn hệ thống" className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
            <div className="relative min-w-56 flex-1">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={admin.quizSearch}
                onChange={(e) => admin.setQuizSearch(e.target.value)}
                placeholder="Tìm theo tên bộ đề hoặc tác giả..."
                className="h-10 w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>
            <button
              type="button"
              onClick={() => void admin.refetchQuizzes()}
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              <IconRefresh className="size-4" />
              Làm mới
            </button>
          </div>

          {admin.deleteQuizError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
            >
              {admin.deleteQuizError.message}
            </div>
          ) : null}

          {admin.isQuizzesLoading ? (
            <div
              role="status"
              className="rounded-xl border border-border bg-surface p-6 text-sm text-muted"
            >
              Đang tải danh sách bộ đề toàn hệ thống...
            </div>
          ) : admin.isQuizzesError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm text-red-700">
                {admin.quizzesError?.message ?? "Không thể tải danh sách bộ đề."}
              </p>
              <button
                type="button"
                onClick={() => void admin.refetchQuizzes()}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
              >
                <IconRefresh className="size-4" />
                Thử lại
              </button>
            </div>
          ) : !admin.quizzesData || admin.quizzesData.items.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
              Không tìm thấy bộ đề nào.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs font-medium text-muted">
                  <tr>
                    <th className="px-4 py-3">Bộ đề</th>
                    <th className="px-4 py-3">Tác giả</th>
                    <th className="px-4 py-3">Số câu</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {admin.quizzesData.items.map((quiz) => (
                    <tr key={quiz.id} className="hover:bg-surface-hover">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">{quiz.title}</p>
                        {quiz.subject_tag ? (
                          <p className="text-xs text-muted">{quiz.subject_tag}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium text-foreground">
                          {quiz.owner_name ?? "(Chưa đặt tên)"}
                        </p>
                        <p className="text-xs text-muted">
                          {quiz.owner_email ?? quiz.owner_id}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs tabular-nums text-foreground">
                        {quiz.question_count} câu
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            quiz.is_public
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {quiz.is_public ? "Công khai" : "Riêng tư"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            href={`/study/${quiz.id}`}
                            className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                          >
                            Xem
                          </Link>
                          {quiz.is_public ? (
                            <button
                              type="button"
                              disabled={admin.isUnpublishingQuiz}
                              onClick={() => {
                                void admin.unpublishQuiz(quiz.id).catch(() => {
                                  // Lỗi hiển thị qua unpublishQuizError
                                });
                              }}
                              className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-50"
                            >
                              Gỡ công khai
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setQuizToDelete(quiz)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/15"
                          >
                            <IconTrash className="size-3.5" />
                            Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* Modal xác nhận xóa bộ đề vi phạm */}
      {quizToDelete ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-quiz-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-modal space-y-4">
            <h2
              id="delete-quiz-dialog-title"
              className="text-base font-semibold text-foreground"
            >
              Xác nhận xóa bộ đề?
            </h2>
            <p className="text-sm text-muted">
              Bạn sắp xóa vĩnh viễn bộ đề{" "}
              <strong className="font-medium text-foreground">
                {quizToDelete.title}
              </strong>{" "}
              cùng toàn bộ câu hỏi bên trong. Thao tác này không thể hoàn tác.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={admin.isDeletingQuiz}
                onClick={() => setQuizToDelete(null)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={admin.isDeletingQuiz}
                onClick={() => void handleConfirmDeleteQuiz()}
                className="h-9 cursor-pointer rounded-lg bg-rose-600 px-4 text-sm font-medium text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
              >
                {admin.isDeletingQuiz ? "Đang xóa..." : "Xóa vĩnh viễn"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
