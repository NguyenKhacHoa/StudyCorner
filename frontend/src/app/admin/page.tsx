"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  IconRefresh,
  IconSearch,
  IconShield,
  IconSparkles,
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
  computeFreeTierUsagePercent,
  computeJobStatusPercentages,
  type AdminQuizItem,
} from "@/types/admin.schema";
import type { UserRole } from "@/types/auth.schema";

const JOB_STATUS_OPTIONS = [
  { value: "all", labelKey: "admin.jobStatusAll" },
  { value: "failed", labelKey: "admin.jobStatusFailed" },
  { value: "processing", labelKey: "admin.jobStatusProcessing" },
  { value: "pending", labelKey: "admin.jobStatusPending" },
  { value: "review_ready", labelKey: "admin.jobStatusReviewReady" },
  { value: "completed", labelKey: "admin.jobStatusCompleted" },
] as const satisfies ReadonlyArray<{ value: AdminJobStatusFilter; labelKey: string }>;

const AI_ACTION_LABEL_KEYS = {
  extract_exam: "admin.aiActionExtractExam",
  generate_theory: "admin.aiActionGenerateTheory",
  grade_batch: "admin.aiActionGradeBatch",
  explain: "admin.aiActionExplain",
  cheat_sheet: "admin.aiActionCheatSheet",
} as const;

type AiActionKey = keyof typeof AI_ACTION_LABEL_KEYS;

function isAiActionKey(key: string): key is AiActionKey {
  return key in AI_ACTION_LABEL_KEYS;
}

type UsersQuizzesSubTab = "users" | "quizzes";

export default function AdminDashboardPage() {
  const { t, i18n } = useTranslation();
  const numberLocale = i18n.language === "en" ? "en-US" : "vi-VN";
  const router = useRouter();
  const { isAdmin, isLoading: isLoadingProfile } = useProfile();
  const admin = useAdminDashboard(!isLoadingProfile && isAdmin);

  const [subTab, setSubTab] = useState<UsersQuizzesSubTab>("users");
  const [editingQuotas, setEditingQuotas] = useState<Record<string, string>>({});
  const [userActionNotice, setUserActionNotice] = useState<string | null>(null);
  const [jobActionNotice, setJobActionNotice] = useState<string | null>(null);
  const [quizToDelete, setQuizToDelete] = useState<AdminQuizItem | null>(null);
  const [confirmCleanupOpen, setConfirmCleanupOpen] = useState<boolean>(false);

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
          {t("admin.verifyingAdmin")}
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
          {t("admin.noAdminAccess")}
        </div>
      </main>
    );
  }

  async function handleSaveQuota(userId: string, fallbackQuota: number) {
    setUserActionNotice(null);
    const raw = editingQuotas[userId];
    const parsed = raw !== undefined ? Number.parseInt(raw, 10) : fallbackQuota;
    if (!Number.isFinite(parsed) || parsed < 0) return;
    try {
      await admin.updateUser({ userId, patch: { daily_page_quota: parsed } });
      setUserActionNotice(t("admin.quotaUpdatedNotice"));
    } catch {
      // Lỗi hiển thị qua admin.updateUserError
    }
  }

  async function handleResetDailyQuota(userId: string) {
    setUserActionNotice(null);
    try {
      await admin.updateUser({ userId, patch: { reset_daily_usage: true } });
      setUserActionNotice(t("admin.quotaResetNotice"));
    } catch {
      // Lỗi hiển thị qua admin.updateUserError
    }
  }

  async function handleRoleChange(userId: string, nextRole: UserRole) {
    setUserActionNotice(null);
    try {
      await admin.updateUser({ userId, patch: { role: nextRole } });
      setUserActionNotice(t("admin.roleUpdatedNotice"));
    } catch {
      // Lỗi hiển thị qua admin.updateUserError
    }
  }

  async function handleRetryJob(jobId: string) {
    setJobActionNotice(null);
    try {
      await admin.retryJob(jobId);
      setJobActionNotice(t("admin.jobRetriedNotice"));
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

  async function handleConfirmSystemCleanup() {
    try {
      await admin.runSystemCleanup({
        attemptsOlderThanDays: 30,
        jobsOlderThanDays: 14,
      });
      setConfirmCleanupOpen(false);
    } catch {
      // Lỗi hiển thị qua admin.systemCleanupRunError
    }
  }

  const tabs: Array<{ id: AdminTab; label: string }> = [
    { id: "overview", label: t("admin.tabOverview") },
    { id: "users_quizzes", label: t("admin.tabUsersQuizzes") },
    { id: "cleanup", label: t("admin.tabCleanup") },
  ];

  const jobBreakdown = admin.overview
    ? computeJobStatusPercentages(admin.overview)
    : null;

  const freeTierPct = admin.analytics
    ? computeFreeTierUsagePercent(
        admin.analytics.ai_calls_today,
        admin.analytics.free_tier_daily_limit,
      )
    : 0;

  const maxDailyAiCalls = Math.max(
    1,
    ...(admin.analytics?.ai_daily_trend.map((d) => d.total_calls) ?? [1]),
  );

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <IconShield className="size-5 text-primary" />
            <h1 className="text-xl font-semibold text-foreground">
              {t("admin.title")}
            </h1>
          </div>
          <p className="mt-1 text-sm text-muted">
            {t("admin.subtitle")}
          </p>
        </div>
      </header>

      {/* 3 Tabs rõ ràng */}
      <div
        role="tablist"
        aria-label={t("admin.adminAreaAria")}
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

      {/* TAB 1: TỔNG QUAN & HẠN MỨC AI */}
      {admin.activeTab === "overview" ? (
        <section aria-label={t("admin.overviewSectionAria")} className="space-y-5">
          {admin.isOverviewLoading || admin.isAnalyticsLoading ? (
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
              <p className="sr-only">{t("admin.loadingOverviewSr")}</p>
            </div>
          ) : admin.isOverviewError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm text-red-700">
                {admin.overviewError?.message ?? t("admin.overviewLoadError")}
              </p>
              <button
                type="button"
                onClick={() => {
                  void admin.refetchOverview();
                  void admin.refetchAnalytics();
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
              >
                <IconRefresh className="size-4" />
                {t("common.retry")}
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {/* 4 KPI cards */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs font-medium text-muted">{t("admin.kpiActiveUsers7d")}</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {(admin.analytics?.active_users_7d ?? 0).toLocaleString(numberLocale)}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    {t("admin.totalAccounts", {
                      count: (admin.overview?.total_users ?? 0).toLocaleString(numberLocale),
                    })}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs font-medium text-muted">{t("admin.kpiGeminiCallsToday")}</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {(admin.analytics?.ai_calls_today ?? 0).toLocaleString(numberLocale)}
                    <span className="text-xs font-normal text-muted">
                      {" "}
                      / {(admin.analytics?.free_tier_daily_limit ?? 1500).toLocaleString(numberLocale)}
                    </span>
                  </p>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
                    <div
                      className={`h-full rounded-full transition-all ${
                        freeTierPct >= 80
                          ? "bg-rose-500"
                          : freeTierPct >= 50
                            ? "bg-amber-500"
                            : "bg-blue-600"
                      }`}
                      style={{ width: `${Math.max(freeTierPct, 2)}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs font-medium text-muted">{t("admin.kpiRateLimited")}</p>
                  <p
                    className={`mt-2 text-2xl font-semibold tabular-nums ${
                      (admin.analytics?.rate_limited_today ?? 0) > 0
                        ? "text-rose-600"
                        : "text-emerald-600"
                    }`}
                  >
                    {(admin.analytics?.rate_limited_today ?? 0).toLocaleString(numberLocale)}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    {t("admin.rateLimited7d", {
                      count: admin.analytics?.rate_limited_7d ?? 0,
                    })}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-surface p-5">
                  <p className="text-xs font-medium text-muted">{t("admin.kpiQuizDistribution")}</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {(admin.overview?.total_quizzes ?? 0).toLocaleString(numberLocale)}
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted">
                    {t("admin.visibilitySummary", {
                      public: admin.analytics?.quizzes_by_visibility.public ?? 0,
                      unlisted: admin.analytics?.quizzes_by_visibility.unlisted ?? 0,
                      private: admin.analytics?.quizzes_by_visibility.private ?? 0,
                    })}
                  </p>
                </div>
              </div>

              {/* Biểu đồ lượt gọi Gemini 7 ngày + phân bổ theo action */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="rounded-2xl border border-border bg-surface p-5 space-y-4 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-foreground">
                        {t("admin.gemini7dChartTitle")}
                      </h2>
                      <p className="text-xs text-muted">
                        {t("admin.gemini7dTotal", {
                          count: (admin.analytics?.ai_calls_7d ?? 0).toLocaleString(numberLocale),
                        })}
                      </p>
                    </div>
                    <IconSparkles className="size-4 text-primary" />
                  </div>

                  <div className="flex h-44 items-end justify-between gap-2 pt-4">
                    {(admin.analytics?.ai_daily_trend ?? []).map((pt) => {
                      const heightPct = Math.round((pt.total_calls / maxDailyAiCalls) * 100);
                      return (
                        <div
                          key={pt.date}
                          className="flex flex-1 flex-col items-center gap-1.5"
                        >
                          <span className="text-[11px] font-medium tabular-nums text-muted">
                            {pt.total_calls}
                          </span>
                          <div className="flex h-28 w-full max-w-10 items-end justify-center rounded-t-lg bg-background/70">
                            <div
                              className={`w-full rounded-t-lg transition-all ${
                                pt.rate_limited > 0 ? "bg-amber-500" : "bg-blue-600"
                              }`}
                              style={{ height: `${Math.max(pt.total_calls > 0 ? 8 : 2, heightPct)}%` }}
                              title={t("admin.chartBarTitle", {
                                label: pt.label,
                                calls: pt.total_calls,
                                rateLimited: pt.rate_limited,
                              })}
                            />
                          </div>
                          <span className="text-[11px] tabular-nums text-muted">
                            {pt.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Top tài khoản dùng AI hôm nay */}
                <div className="rounded-2xl border border-border bg-surface p-5 space-y-3 lg:col-span-5">
                  <h2 className="text-sm font-semibold text-foreground">
                    {t("admin.topAiUsersTitle")}
                  </h2>
                  {!admin.analytics || admin.analytics.top_ai_users_today.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border bg-background/40 p-6 text-center text-xs text-muted">
                      {t("admin.noAiCallsToday")}
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {admin.analytics.top_ai_users_today.map((u) => (
                        <li
                          key={u.user_id}
                          className="flex items-center justify-between gap-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">
                              {u.display_name || u.email || u.user_id}
                            </p>
                            {u.email ? (
                              <p className="truncate text-[11px] text-muted">{u.email}</p>
                            ) : null}
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className="font-semibold text-foreground">
                              {t("admin.callsUnit", { count: u.calls_today })}
                            </p>
                            <p className="text-[11px] text-muted">
                              {t("admin.tokensShort", {
                                count: u.total_tokens_today.toLocaleString(numberLocale),
                              })}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {admin.analytics &&
                  Object.keys(admin.analytics.ai_calls_by_action).length > 0 ? (
                    <div className="border-t border-border pt-3 space-y-1.5">
                      <p className="text-xs font-medium text-muted">
                        {t("admin.actionBreakdownTitle")}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(admin.analytics.ai_calls_by_action).map(
                          ([act, cnt]) => (
                            <span
                              key={act}
                              className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] tabular-nums text-foreground"
                            >
                              {isAiActionKey(act) ? t(AI_ACTION_LABEL_KEYS[act]) : act}: <strong>{cnt}</strong>
                            </span>
                          ),
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              {jobBreakdown && admin.overview ? (
                <div className="rounded-xl border border-border bg-surface p-5 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-sm font-semibold text-foreground">
                      {t("admin.jobStatusBreakdownTitle", {
                        jobs: admin.overview.total_jobs,
                        tokens: admin.overview.total_tokens_used.toLocaleString(numberLocale),
                      })}
                    </h2>
                  </div>
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-foreground/10">
                    <div
                      className="bg-emerald-600 transition-all"
                      style={{ width: `${jobBreakdown.completedPct}%` }}
                    />
                    <div
                      className="bg-amber-500 transition-all"
                      style={{ width: `${jobBreakdown.processingPct}%` }}
                    />
                    <div
                      className="bg-red-500 transition-all"
                      style={{ width: `${jobBreakdown.failedPct}%` }}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 2: NGƯỜI DÙNG & BỘ ĐỀ */}
      {admin.activeTab === "users_quizzes" ? (
        <section aria-label={t("admin.usersQuizzesSectionAria")} className="space-y-4">
          <div className="inline-flex rounded-xl border border-border bg-surface p-1">
            <button
              type="button"
              onClick={() => setSubTab("users")}
              className={`h-8 cursor-pointer rounded-lg px-3.5 text-xs font-medium transition-colors ${
                subTab === "users"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {t("admin.subTabUsers")}
            </button>
            <button
              type="button"
              onClick={() => setSubTab("quizzes")}
              className={`h-8 cursor-pointer rounded-lg px-3.5 text-xs font-medium transition-colors ${
                subTab === "quizzes"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {t("admin.subTabQuizzes")}
            </button>
          </div>

          {subTab === "users" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
                <div className="relative min-w-56 flex-1">
                  <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                  <input
                    type="search"
                    value={admin.userSearch}
                    onChange={(e) => admin.setUserSearch(e.target.value)}
                    placeholder={t("admin.searchUsersPlaceholder")}
                    className="h-10 w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
                  />
                </div>
                <select
                  aria-label={t("admin.filterRoleAria")}
                  value={admin.userRoleFilter}
                  onChange={(e) =>
                    admin.setUserRoleFilter(e.target.value as AdminUserRoleFilter)
                  }
                  className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-sm text-foreground"
                >
                  <option value="all">{t("admin.roleAll")}</option>
                  <option value="user">{t("admin.roleUser")}</option>
                  <option value="admin">{t("admin.roleAdminOption")}</option>
                </select>
                <button
                  type="button"
                  onClick={() => void admin.refetchUsers()}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground hover:bg-button-hover"
                >
                  <IconRefresh className="size-4" />
                  {t("common.refresh")}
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
                  {t("admin.loadingUsers")}
                </div>
              ) : !admin.usersData || admin.usersData.items.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
                  {t("admin.noUsersFound")}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border bg-surface">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border text-xs font-medium text-muted">
                      <tr>
                        <th className="px-4 py-3">{t("admin.colUser")}</th>
                        <th className="px-4 py-3">{t("admin.colRole")}</th>
                        <th className="px-4 py-3">{t("admin.colUsedToday")}</th>
                        <th className="px-4 py-3 text-right">{t("admin.colQuotaActions")}</th>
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
                                {u.display_name || t("admin.unnamedUser")}
                              </p>
                              <p className="text-xs text-muted">{u.email ?? u.id}</p>
                            </td>
                            <td className="px-4 py-3">
                              <select
                                aria-label={t("admin.userRoleAria", { name: u.display_name ?? u.id })}
                                value={u.role}
                                disabled={admin.isUpdatingUser}
                                onChange={(e) =>
                                  void handleRoleChange(u.id, e.target.value as UserRole)
                                }
                                className="h-8 rounded-lg border border-border-strong bg-surface px-2 text-xs font-medium text-foreground"
                              >
                                <option value="user">{t("admin.roleUser")}</option>
                                <option value="admin">{t("admin.roleAdminShort")}</option>
                              </select>
                            </td>
                            <td className="px-4 py-3 tabular-nums text-xs text-foreground">
                              <p>
                                {t("admin.pagesUsedOfLimit", {
                                  used: u.daily_pages_used,
                                  limit: u.daily_pages_limit,
                                })}
                              </p>
                              <p className="text-muted">
                                {t("admin.filesUsedOfLimit", {
                                  used: u.daily_extractions_used,
                                  limit: u.daily_extraction_limit,
                                })}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  max={10000}
                                  aria-label={t("admin.pageQuotaAria", { name: u.display_name ?? u.id })}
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
                                  className="h-8 cursor-pointer rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground hover:bg-button-hover disabled:opacity-50"
                                >
                                  {t("common.save")}
                                </button>
                                <button
                                  type="button"
                                  disabled={admin.isUpdatingUser}
                                  onClick={() => void handleResetDailyQuota(u.id)}
                                  className="h-8 cursor-pointer rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-muted hover:bg-button-hover hover:text-foreground disabled:opacity-50"
                                >
                                  {t("admin.resetToday")}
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
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
                <div className="relative min-w-56 flex-1">
                  <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                  <input
                    type="search"
                    value={admin.quizSearch}
                    onChange={(e) => admin.setQuizSearch(e.target.value)}
                    placeholder={t("admin.searchQuizzesPlaceholder")}
                    className="h-10 w-full rounded-xl border border-border-strong bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void admin.refetchQuizzes()}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground hover:bg-button-hover"
                >
                  <IconRefresh className="size-4" />
                  {t("common.refresh")}
                </button>
              </div>

              {admin.isQuizzesLoading ? (
                <div
                  role="status"
                  className="rounded-xl border border-border bg-surface p-6 text-sm text-muted"
                >
                  {t("admin.loadingQuizzes")}
                </div>
              ) : !admin.quizzesData || admin.quizzesData.items.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
                  {t("admin.noQuizzesFound")}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border bg-surface">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-border text-xs font-medium text-muted">
                      <tr>
                        <th className="px-4 py-3">{t("admin.colQuiz")}</th>
                        <th className="px-4 py-3">{t("admin.colAuthor")}</th>
                        <th className="px-4 py-3">{t("admin.colQuestionCount")}</th>
                        <th className="px-4 py-3">{t("admin.colStatus")}</th>
                        <th className="px-4 py-3 text-right">{t("admin.colActions")}</th>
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
                              {quiz.owner_name ?? t("admin.unnamedUser")}
                            </p>
                            <p className="text-xs text-muted">
                              {quiz.owner_email ?? quiz.owner_id}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums text-foreground">
                            {t("admin.questionsShort", { count: quiz.question_count })}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                quiz.is_public
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-zinc-100 text-zinc-600"
                              }`}
                            >
                              {quiz.is_public ? t("common.public") : t("common.private")}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Link
                                href={`/quizzes/${quiz.id}`}
                                className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground hover:bg-button-hover"
                              >
                                {t("admin.viewQuiz")}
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
                                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  {t("admin.unpublishQuiz")}
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => setQuizToDelete(quiz)}
                                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-500/15"
                              >
                                <IconTrash className="size-3.5" />
                                {t("common.delete")}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 3: DỌN DẸP HỆ THỐNG & GIÁM SÁT JOB */}
      {admin.activeTab === "cleanup" ? (
        <section aria-label={t("admin.cleanupSectionAria")} className="space-y-5">
          {/* Card Quét & Dọn dẹp dữ liệu rác an toàn */}
          <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-foreground">
                  {t("admin.cleanupCardTitle")}
                </h2>
                <p className="text-xs text-muted">
                  {t("admin.cleanupCardDesc")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={admin.isPreviewingSystemCleanup}
                  onClick={() => {
                    void admin
                      .previewSystemCleanup({
                        attemptsOlderThanDays: 30,
                        jobsOlderThanDays: 14,
                      })
                      .catch(() => {
                        // Lỗi hiển thị qua systemCleanupPreviewError
                      });
                  }}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover disabled:opacity-60"
                >
                  <IconSearch className="size-4" />
                  {admin.isPreviewingSystemCleanup
                    ? t("admin.scanningTrash")
                    : t("admin.scanTrash")}
                </button>
                <button
                  type="button"
                  disabled={
                    admin.isRunningSystemCleanup ||
                    !admin.systemCleanupPreview ||
                    (admin.systemCleanupPreview.stale_attempts_found === 0 &&
                      admin.systemCleanupPreview.stale_jobs_found === 0)
                  }
                  onClick={() => setConfirmCleanupOpen(true)}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <IconTrash className="size-4" />
                  {t("admin.cleanupNow")}
                </button>
              </div>
            </div>

            {admin.systemCleanupPreviewError || admin.systemCleanupRunError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700"
              >
                {admin.systemCleanupPreviewError?.message ??
                  admin.systemCleanupRunError?.message}
              </div>
            ) : null}

            {admin.systemCleanupPreview ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-background/60 p-4">
                  <p className="text-xs text-muted">{t("admin.staleAttemptsLabel")}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {admin.systemCleanupPreview.stale_attempts_found}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background/60 p-4">
                  <p className="text-xs text-muted">{t("admin.staleJobsLabel")}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {admin.systemCleanupPreview.stale_jobs_found}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background/60 p-4">
                  <p className="text-xs text-muted">{t("admin.storageFilesLabel")}</p>
                  <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                    {admin.systemCleanupPreview.storage_files_found}
                  </p>
                </div>
              </div>
            ) : null}

            {admin.systemCleanupResult ? (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800"
              >
                {t("admin.cleanupResultPrefix")}{" "}
                <strong>{admin.systemCleanupResult.deleted_attempts}</strong>{" "}
                {t("admin.cleanupResultAttempts")}{" "}
                <strong>{admin.systemCleanupResult.deleted_jobs}</strong>{" "}
                {t("admin.cleanupResultJobs")}{" "}
                <strong>{admin.systemCleanupResult.deleted_storage_files}</strong>{" "}
                {t("admin.cleanupResultFiles")}
              </div>
            ) : null}
          </div>

          {/* Bảng Giám sát Job AI */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
              <div className="flex items-center gap-3">
                <h2 className="text-sm font-semibold text-foreground">
                  {t("admin.jobMonitorTitle")}
                </h2>
                <select
                  aria-label={t("admin.filterJobsAria")}
                  value={admin.jobStatusFilter}
                  onChange={(e) =>
                    admin.setJobStatusFilter(e.target.value as AdminJobStatusFilter)
                  }
                  className="h-9 rounded-lg border border-border-strong bg-surface px-3 text-xs text-foreground"
                >
                  {JOB_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {t(opt.labelKey)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void admin.refetchJobs()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground hover:bg-button-hover"
              >
                <IconRefresh className="size-3.5" />
                {t("common.refresh")}
              </button>
            </div>

            {jobActionNotice ? (
              <div
                role="status"
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700"
              >
                {jobActionNotice}
              </div>
            ) : null}

            {admin.isJobsLoading ? (
              <div
                role="status"
                className="rounded-xl border border-border bg-surface p-6 text-sm text-muted"
              >
                {t("admin.loadingJobs")}
              </div>
            ) : !admin.jobsData || admin.jobsData.items.length === 0 ? (
              <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-muted">
                {t("admin.noJobsFound")}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border bg-surface">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs font-medium text-muted">
                    <tr>
                      <th className="px-4 py-3">{t("admin.colDocument")}</th>
                      <th className="px-4 py-3">{t("admin.colStatus")}</th>
                      <th className="px-4 py-3">{t("admin.colProgressTokens")}</th>
                      <th className="px-4 py-3">{t("admin.colErrorStep")}</th>
                      <th className="px-4 py-3 text-right">{t("admin.colActions")}</th>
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
                            {t("admin.pagesProgress", {
                              processed: job.processed_pages,
                              total: job.total_pages,
                              percent: job.progress_percent,
                            })}
                          </p>
                          <p className="text-muted">
                            {t("admin.tokensCount", {
                              count: job.total_tokens.toLocaleString(numberLocale),
                            })}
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
                              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground hover:bg-button-hover disabled:opacity-50"
                            >
                              <IconRefresh className="size-3.5" />
                              {t("common.retry")}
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
          </div>
        </section>
      ) : null}

      {/* Modal xác nhận Dọn dẹp hệ thống */}
      {confirmCleanupOpen && admin.systemCleanupPreview ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-cleanup-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onClick={() => setConfirmCleanupOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-modal space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="confirm-cleanup-title"
              className="text-base font-semibold text-foreground"
            >
              {t("admin.confirmCleanupTitle")}
            </h2>
            <p className="text-sm text-muted">
              {t("admin.confirmCleanupPrefix")}{" "}
              <strong className="text-foreground">
                {admin.systemCleanupPreview.stale_attempts_found}
              </strong>{" "}
              {t("admin.confirmCleanupAttempts")}{" "}
              <strong className="text-foreground">
                {admin.systemCleanupPreview.stale_jobs_found}
              </strong>{" "}
              {t("admin.confirmCleanupJobs")}{" "}
              <strong className="text-foreground">
                {admin.systemCleanupPreview.storage_files_found}
              </strong>{" "}
              {t("admin.confirmCleanupFiles")}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={admin.isRunningSystemCleanup}
                onClick={() => setConfirmCleanupOpen(false)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={admin.isRunningSystemCleanup}
                onClick={() => void handleConfirmSystemCleanup()}
                className="h-9 cursor-pointer rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {admin.isRunningSystemCleanup
                  ? t("admin.cleaningUp")
                  : t("admin.confirmCleanupBtn")}
              </button>
            </div>
          </div>
        </div>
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
              {t("admin.confirmDeleteQuizTitle")}
            </h2>
            <p className="text-sm text-muted">
              {t("admin.confirmDeleteQuizPrefix")}{" "}
              <strong className="font-medium text-foreground">
                {quizToDelete.title}
              </strong>{" "}
              {t("admin.confirmDeleteQuizSuffix")}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={admin.isDeletingQuiz}
                onClick={() => setQuizToDelete(null)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={admin.isDeletingQuiz}
                onClick={() => void handleConfirmDeleteQuiz()}
                className="h-9 cursor-pointer rounded-lg bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {admin.isDeletingQuiz
                  ? t("admin.deleting")
                  : t("admin.deletePermanently")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
