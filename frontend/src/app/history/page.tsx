"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MathContent } from "@/components/MathContent";
import {
  IconAlertTriangle,
  IconChevronDown,
  IconChevronRight,
  IconHistory,
  IconRefresh,
  IconSearch,
  IconTrash,
} from "@/components/ui/Icons";
import {
  computeStudyHistoryStats,
  groupWeakQuestionsByQuiz,
  useStudyAnalytics,
  type WeakWrongCountFilter,
} from "@/hooks/useStudyAnalytics";
import { formatDuration } from "@/lib/quiz-player-utils";
import { QUESTION_TYPE_LABELS } from "@/types/quiz.schema";

type HistoryTab = "attempts" | "weak";

const ITEMS_PER_GROUP_PAGE = 10;

function formatAttemptDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function computeAttemptDurationLabel(
  startedAt: string,
  submittedAt: string | null,
): string {
  if (!submittedAt) {
    return "Đang làm";
  }
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(submittedAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return "—";
  }
  const seconds = Math.max(1, Math.round((endMs - startMs) / 1000));
  return formatDuration(seconds);
}

export default function StudyHistoryPage() {
  const {
    attempts,
    weakQuestions,
    buildRetryWrongUrl,
    deleteAttempt,
    isDeletingAttempt,
    deleteAttemptError,
    isLoading,
    isError,
    error,
    refetch,
  } = useStudyAnalytics();

  const [activeTab, setActiveTab] = useState<HistoryTab>("attempts");
  const [weakSearch, setWeakSearch] = useState("");
  const [weakFilter, setWeakFilter] = useState<WeakWrongCountFilter>("all");
  const [expandedQuizIds, setExpandedQuizIds] = useState<Record<string, boolean>>(
    {},
  );
  const [visibleLimits, setVisibleLimits] = useState<Record<string, number>>({});

  const stats = useMemo(
    () => computeStudyHistoryStats(attempts, weakQuestions),
    [attempts, weakQuestions],
  );

  const weakGroups = useMemo(
    () =>
      groupWeakQuestionsByQuiz(weakQuestions, {
        search: weakSearch,
        minWrongFilter: weakFilter,
      }),
    [weakQuestions, weakSearch, weakFilter],
  );

  // Mặc định mở nhóm bộ đề đầu tiên, các nhóm khác thu gọn
  useEffect(() => {
    if (weakGroups.length === 0) {
      return;
    }
    setExpandedQuizIds((prev) => {
      if (Object.keys(prev).length > 0) {
        return prev;
      }
      return { [weakGroups[0]!.quiz_id]: true };
    });
  }, [weakGroups]);

  function toggleQuizGroup(quizId: string) {
    setExpandedQuizIds((prev) => ({
      ...prev,
      [quizId]: !prev[quizId],
    }));
  }

  function showMoreInGroup(quizId: string) {
    setVisibleLimits((prev) => ({
      ...prev,
      [quizId]: (prev[quizId] ?? ITEMS_PER_GROUP_PAGE) + ITEMS_PER_GROUP_PAGE,
    }));
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-foreground">
            Lịch sử làm bài & Câu hay sai
          </h1>
          <p className="mt-1 max-w-[55ch] text-sm text-pretty text-muted">
            Theo dõi điểm số qua từng lượt làm bài và ôn tập nhanh các câu bạn hay trả lời sai theo từng bộ đề.
          </p>
        </div>
        <Link
          href="/quizzes"
          className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
        >
          Về thư viện bộ đề
        </Link>
      </header>

      {isLoading ? (
        <div role="status" className="space-y-4">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-xl border border-border bg-surface"
              />
            ))}
          </div>
          <div className="rounded-xl border border-border bg-surface p-5 space-y-3">
            <div className="h-5 w-44 animate-pulse rounded bg-foreground/10" />
            <div className="h-16 w-full animate-pulse rounded-xl bg-foreground/5" />
          </div>
          <p className="sr-only">Đang tải lịch sử làm bài và thống kê câu hay sai...</p>
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
        >
          <p className="text-sm font-medium text-red-700">
            Không thể tải dữ liệu thống kê
          </p>
          <p className="text-sm text-red-700">
            {error?.message ?? "Lỗi không xác định."}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconRefresh className="size-4" />
            Thử lại
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Thanh thống kê nhanh trên cùng (4 thẻ) */}
          <section
            aria-label="Thống kê nhanh"
            className="grid grid-cols-2 gap-4 lg:grid-cols-4"
          >
            <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
              <p className="text-xs font-medium text-muted">Tổng lượt đã làm</p>
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {stats.totalAttempts}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
              <p className="text-xs font-medium text-muted">Điểm trung bình</p>
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                {stats.averageScore !== null ? `${stats.averageScore}` : "—"}
                {stats.averageScore !== null ? (
                  <span className="ml-1 text-xs font-normal text-muted">/ 100</span>
                ) : null}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
              <p className="text-xs font-medium text-muted">Tổng số câu hay sai</p>
              <p className="text-2xl font-semibold tabular-nums text-amber-700">
                {stats.totalWeakQuestions}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
              <p className="text-xs font-medium text-muted">Tỷ lệ hoàn thành</p>
              <p className="text-2xl font-semibold tabular-nums text-emerald-700">
                {stats.completionRate}%
              </p>
            </div>
          </section>

          {/* Thanh chuyển 2 Tab rõ ràng */}
          <div
            role="tablist"
            aria-label="Chế độ xem lịch sử"
            className="inline-flex rounded-xl border border-border bg-surface p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "attempts"}
              onClick={() => setActiveTab("attempts")}
              className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
                activeTab === "attempts"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <IconHistory className="size-4" />
              Lịch sử các lần làm bài ({attempts.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "weak"}
              onClick={() => setActiveTab("weak")}
              className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
                activeTab === "weak"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted hover:text-foreground"
              }`}
            >
              <IconAlertTriangle className="size-4" />
              Câu hay sai ({weakQuestions.length})
            </button>
          </div>

          {/* TAB 1: Lịch sử các lần làm bài */}
          {activeTab === "attempts" ? (
            <section
              role="tabpanel"
              aria-label="Lịch sử các lần làm bài"
              className="rounded-xl border border-border bg-surface overflow-hidden"
            >
              {deleteAttemptError ? (
                <div
                  role="alert"
                  className="m-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  {deleteAttemptError.message}
                </div>
              ) : null}

              {attempts.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="text-sm font-medium text-foreground">
                    Bạn chưa thực hiện lượt làm bài nào
                  </p>
                  <Link
                    href="/quizzes"
                    className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                  >
                    Chọn bộ đề để bắt đầu
                  </Link>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead className="border-b border-border bg-background/60 text-xs font-medium text-muted">
                      <tr>
                        <th className="px-4 py-3">Bộ đề</th>
                        <th className="px-4 py-3">Chế độ</th>
                        <th className="px-4 py-3">Kết quả</th>
                        <th className="px-4 py-3">Thời gian</th>
                        <th className="px-4 py-3">Ngày làm</th>
                        <th className="px-4 py-3 text-right">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {attempts.map((attempt) => {
                        const score = attempt.score ?? 0;
                        const scoreBadge =
                          attempt.status !== "submitted"
                            ? "bg-zinc-100 text-zinc-700"
                            : score >= 80
                              ? "bg-emerald-50 text-emerald-700"
                              : score >= 50
                                ? "bg-amber-50 text-amber-700"
                                : "bg-red-50 text-red-700";

                        return (
                          <tr
                            key={attempt.id}
                            className="transition-colors hover:bg-background/40"
                          >
                            <td className="px-4 py-3.5 font-medium text-foreground">
                              <div className="max-w-xs truncate" title={attempt.quiz_title}>
                                {attempt.quiz_title}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-xs text-muted">
                              <span className="rounded-md bg-background px-2 py-0.5 font-medium text-foreground">
                                {attempt.mode === "exam" ? "Thi thử" : "Luyện tập"}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 tabular-nums">
                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${scoreBadge}`}
                                >
                                  {attempt.status === "submitted"
                                    ? `${score}/100`
                                    : "Đang làm dở"}
                                </span>
                                <span className="text-xs text-muted">
                                  {attempt.status === "submitted"
                                    ? `${attempt.correct_count}/${attempt.total_questions} câu`
                                    : `${attempt.answered_count}/${attempt.total_questions} câu`}
                                </span>
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-xs tabular-nums text-muted">
                              {computeAttemptDurationLabel(
                                attempt.started_at,
                                attempt.submitted_at,
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-xs tabular-nums text-muted">
                              {formatAttemptDate(
                                attempt.submitted_at ?? attempt.started_at,
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex items-center justify-end gap-2">
                                {attempt.status === "in_progress" ? (
                                  <>
                                    <Link
                                      href={`/study/${attempt.quiz_id}`}
                                      className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                                    >
                                      Tiếp tục làm
                                    </Link>
                                    <button
                                      type="button"
                                      disabled={isDeletingAttempt}
                                      onClick={() => {
                                        void deleteAttempt(attempt.id).catch(() => {
                                          // Lỗi đã hiển thị qua deleteAttemptError
                                        });
                                      }}
                                      aria-label={`Xóa lượt làm dở ${attempt.quiz_title}`}
                                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-rose-700 transition-colors hover:border-red-200 hover:bg-red-50 disabled:opacity-50"
                                    >
                                      <IconTrash className="size-3.5" />
                                      Xóa
                                    </button>
                                  </>
                                ) : (
                                  <Link
                                    href={`/study/${attempt.quiz_id}`}
                                    className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                                  >
                                    Làm lại
                                  </Link>
                                )}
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
          ) : (
            /* TAB 2: Câu hay sai gom nhóm theo bộ đề (Collapsible Accordion) */
            <section
              role="tabpanel"
              aria-label="Câu hay sai"
              className="space-y-4"
            >
              {/* Thanh tìm kiếm & lọc mức độ hay sai */}
              {weakQuestions.length > 0 ? (
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative flex-1 max-w-md">
                    <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                    <input
                      type="search"
                      value={weakSearch}
                      onChange={(e) => setWeakSearch(e.target.value)}
                      placeholder="Tìm theo tên bộ đề hoặc nội dung câu hỏi..."
                      className="h-9 w-full rounded-lg border border-border-strong bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "all", label: "Tất cả" },
                        { id: "2+", label: "Sai ≥ 2 lần" },
                        { id: "3+", label: "Sai ≥ 3 lần" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setWeakFilter(opt.id)}
                        className={`inline-flex h-8 cursor-pointer items-center rounded-lg border px-3 text-xs font-medium transition-colors ${
                          weakFilter === opt.id
                            ? "border-primary bg-primary-light text-primary"
                            : "border-border-strong bg-surface text-muted hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {weakQuestions.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-10 text-center space-y-1.5">
                  <p className="text-sm font-medium text-foreground">
                    Chưa có câu hỏi nào bị trả lời sai
                  </p>
                  <p className="text-sm text-muted">
                    Hoàn thành một bài luyện tập hoặc thi thử để hệ thống tổng hợp các câu cần ôn lại.
                  </p>
                </div>
              ) : weakGroups.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Không tìm thấy câu hay sai nào khớp bộ lọc
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setWeakSearch("");
                      setWeakFilter("all");
                    }}
                    className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground hover:bg-button-hover"
                  >
                    Xóa bộ lọc
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {weakGroups.map((group) => {
                    const isExpanded = Boolean(expandedQuizIds[group.quiz_id]);
                    const limit =
                      visibleLimits[group.quiz_id] ?? ITEMS_PER_GROUP_PAGE;
                    const visibleItems = group.items.slice(0, limit);
                    const remainingCount = Math.max(
                      0,
                      group.items.length - visibleItems.length,
                    );

                    return (
                      <div
                        key={group.quiz_id}
                        className="rounded-xl border border-border bg-surface overflow-hidden"
                      >
                        {/* Tiêu đề nhóm Accordion */}
                        <div className="flex flex-wrap items-center justify-between gap-3 bg-background/50 px-4 py-3.5">
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => toggleQuizGroup(group.quiz_id)}
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                          >
                            {isExpanded ? (
                              <IconChevronDown className="size-4 shrink-0 text-muted" />
                            ) : (
                              <IconChevronRight className="size-4 shrink-0 text-muted" />
                            )}
                            <span className="truncate text-sm font-semibold text-foreground">
                              {group.quiz_title}
                            </span>
                            <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium tabular-nums text-amber-800">
                              {group.items.length} câu sai
                            </span>
                          </button>

                          <Link
                            href={buildRetryWrongUrl(
                              group.quiz_id,
                              group.questionIds,
                            )}
                            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                          >
                            <IconRefresh className="size-3.5" />
                            Ôn {group.items.length} câu sai
                          </Link>
                        </div>

                        {/* Danh sách câu sai bên trong nhóm (KHÔNG lặp tên bộ đề) */}
                        {isExpanded ? (
                          <div className="border-t border-border px-4">
                            <ul className="divide-y divide-border">
                              {visibleItems.map((item) => (
                                <li
                                  key={item.question_id}
                                  className="flex items-center justify-between gap-4 py-3"
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <MathContent
                                      content={item.stem}
                                      className="text-sm text-foreground line-clamp-2"
                                    />
                                    <span className="inline-flex items-center rounded-md bg-background px-2 py-0.5 text-[11px] font-medium text-muted">
                                      {QUESTION_TYPE_LABELS[item.question_type]}
                                    </span>
                                  </div>

                                  <div className="flex shrink-0 items-center gap-2.5">
                                    <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium tabular-nums text-red-700">
                                      Sai {item.wrong_count} lần
                                    </span>
                                    <Link
                                      href={buildRetryWrongUrl(item.quiz_id, [
                                        item.question_id,
                                      ])}
                                      className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                                    >
                                      Ôn lại
                                    </Link>
                                  </div>
                                </li>
                              ))}
                            </ul>

                            {remainingCount > 0 ? (
                              <div className="border-t border-border py-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => showMoreInGroup(group.quiz_id)}
                                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                                >
                                  Xem thêm (còn {remainingCount} câu)
                                </button>
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </main>
  );
}
