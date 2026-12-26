"use client";

import Link from "next/link";
import { useTranslation } from "react-i18next";
import {
  IconAlertTriangle,
  IconPlus,
  IconRefresh,
  IconSparkles,
  IconStar,
} from "@/components/ui/Icons";
import { useQuizLibrary } from "@/hooks/useQuizLibrary";
import {
  getSubjectHealthTone,
  hasScoreTrendData,
  useUserAnalyticsOverview,
  type DailyScorePoint,
} from "@/hooks/useUserAnalyticsOverview";

function ScoreTrendChart({
  points,
  ariaLabel,
  emptyTitle,
  emptyDesc,
  attemptsLabel,
}: {
  points: readonly DailyScorePoint[];
  ariaLabel: string;
  emptyTitle: string;
  emptyDesc: string;
  attemptsLabel: (count: number) => string;
}) {
  const hasData = hasScoreTrendData(points);
  if (!hasData) {
    return (
      <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/40 p-6 text-center space-y-2">
        <p className="text-sm font-medium text-foreground">{emptyTitle}</p>
        <p className="max-w-xs text-xs text-muted">{emptyDesc}</p>
      </div>
    );
  }

  const width = 560;
  const height = 200;
  const padX = 28;
  const padY = 20;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2 - 20;
  const stepX = points.length > 1 ? chartW / (points.length - 1) : chartW;

  const plotted = points
    .map((p, idx) => {
      if (p.avg_score === null) return null;
      const x = padX + idx * stepX;
      const clamped = Math.max(0, Math.min(100, p.avg_score));
      const y = padY + chartH - (clamped / 100) * chartH;
      return { x, y, point: p };
    })
    .filter((v): v is { x: number; y: number; point: DailyScorePoint } => v !== null);

  const polylinePoints = plotted.map((p) => `${p.x},${p.y}`).join(" ");

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
        className="h-52 w-full min-w-[380px]"
      >
        {[0, 50, 100].map((tick) => {
          const y = padY + chartH - (tick / 100) * chartH;
          return (
            <g key={tick}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="currentColor"
                strokeOpacity={0.12}
                strokeDasharray="3 3"
              />
              <text
                x={4}
                y={y + 4}
                fontSize="10"
                fill="currentColor"
                opacity={0.5}
              >
                {tick}
              </text>
            </g>
          );
        })}

        {plotted.length >= 2 ? (
          <polyline
            fill="none"
            stroke="#2563eb"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={polylinePoints}
          />
        ) : null}

        {plotted.map(({ x, y, point }) => (
          <g key={point.date}>
            <circle cx={x} cy={y} r="4.5" fill="#2563eb" />
            <circle cx={x} cy={y} r="2" fill="#ffffff" />
            <title>{`${point.label}: ${point.avg_score}/100 (${attemptsLabel(point.attempts_count)})`}</title>
          </g>
        ))}

        {points.map((p, idx) => {
          if (idx % 2 !== 0 && idx !== points.length - 1) return null;
          const x = padX + idx * stepX;
          return (
            <text
              key={p.date}
              x={x}
              y={height - 4}
              textAnchor="middle"
              fontSize="10"
              fill="currentColor"
              opacity={0.55}
            >
              {p.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export default function HomePage() {
  const { t } = useTranslation();
  const { quizzes, isLoading: isLoadingQuizzes } = useQuizLibrary();
  const {
    data: analytics,
    isLoading: isLoadingAnalytics,
    isError: isAnalyticsError,
    error: analyticsError,
    refetch: refetchAnalytics,
  } = useUserAnalyticsOverview();

  const recentQuizzes = quizzes.slice(0, 6);
  const dueCount = analytics?.due_flashcards_count ?? 0;
  const streakDays = analytics?.streak_days ?? 0;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-7 sm:px-6 space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {t("dashboard.title")}
            </h1>
            {!isLoadingAnalytics ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-0.5 text-xs font-semibold tabular-nums text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                {t("dashboard.streakBadge", { count: streakDays })}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-muted">{t("dashboard.subtitle")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/upload"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            <IconPlus className="size-4" />
            {t("dashboard.createNewQuiz")}
          </Link>
          <Link
            href="/history"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconAlertTriangle className="size-4 text-amber-600 dark:text-amber-400" />
            {t("dashboard.reviewWeakQuestions")}
          </Link>
        </div>
      </header>

      {/* 1. Banner ưu tiên: Cần ôn hôm nay + Streak */}
      {dueCount > 0 ? (
        <section
          aria-label={t("dashboard.dueFlashcardsTitle", { count: dueCount })}
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-blue-200 bg-blue-50/70 p-5 dark:border-blue-900/60 dark:bg-blue-950/35"
        >
          <div className="flex items-center gap-3.5">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <IconSparkles className="size-5" />
            </span>
            <div>
              <p className="text-base font-semibold text-foreground">
                {t("dashboard.dueFlashcardsTitle", { count: dueCount })}
              </p>
              <p className="text-xs text-muted">
                {t("dashboard.dueFlashcardsDesc", { streak: streakDays })}
              </p>
            </div>
          </div>
          <Link
            href="/flashcards/due"
            className="inline-flex h-10 items-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            {t("dashboard.reviewNow")}
          </Link>
        </section>
      ) : null}

      {isAnalyticsError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>
            {analyticsError?.message ?? t("dashboard.loadError")}
          </span>
          <button
            type="button"
            onClick={() => void refetchAnalytics()}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300"
          >
            <IconRefresh className="size-3.5" />
            {t("common.retry")}
          </button>
        </div>
      ) : null}

      {/* 2. Quick KPI cards */}
      <section
        aria-label={t("dashboard.quickStatsAria")}
        className="grid grid-cols-2 gap-4 lg:grid-cols-5"
      >
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="text-xs font-medium text-muted">{t("dashboard.kpiStreak")}</p>
          <p className="text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {isLoadingAnalytics ? "—" : t("dashboard.kpiStreakUnit", { count: streakDays })}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="text-xs font-medium text-muted">{t("dashboard.kpiFocus")}</p>
          <p className="text-2xl font-semibold tabular-nums text-rose-700 dark:text-rose-400">
            {isLoadingAnalytics
              ? "—"
              : t("dashboard.kpiFocusUnit", { count: analytics?.focus_minutes_today ?? 0 })}
          </p>
          <p className="text-[11px] tabular-nums text-muted">
            {t("dashboard.kpiFocus7d", { count: analytics?.focus_minutes_7d ?? 0 })}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="text-xs font-medium text-muted">{t("dashboard.kpiAvgScore")}</p>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {isLoadingAnalytics
              ? "—"
              : analytics?.avg_score !== null && analytics?.avg_score !== undefined
                ? `${analytics.avg_score}/100`
                : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="text-xs font-medium text-muted">{t("dashboard.kpiTotalAttempts")}</p>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {isLoadingAnalytics ? "—" : (analytics?.total_attempts ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="flex items-center gap-1 text-xs font-medium text-muted">
            <IconStar filled className="size-3.5 text-amber-500" />
            {t("dashboard.kpiBookmarked")}
          </p>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {isLoadingAnalytics ? "—" : (analytics?.bookmarked_count ?? 0)}
          </p>
        </div>
      </section>

      {/* 3. Khu vực Biểu đồ tiến độ (2 cột ngang) */}
      <section
        aria-label={t("dashboard.scoreTrendTitle")}
        className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      >
        {/* Trái: Biểu đồ điểm 14 ngày gần nhất */}
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {t("dashboard.scoreTrendTitle")}
              </h2>
              <p className="text-xs text-muted">{t("dashboard.scoreTrendDesc")}</p>
            </div>
          </div>

          {isLoadingAnalytics ? (
            <div className="h-52 animate-pulse rounded-xl bg-foreground/5" />
          ) : (
            <ScoreTrendChart
              points={analytics?.score_trend ?? []}
              ariaLabel={t("dashboard.scoreTrendTitle")}
              emptyTitle={t("dashboard.scoreTrendEmptyTitle")}
              emptyDesc={t("dashboard.scoreTrendEmptyDesc")}
              attemptsLabel={(c) => t("dashboard.attemptsUnit", { count: c })}
            />
          )}
        </div>

        {/* Phải: Tỷ lệ làm đúng theo môn học (môn yếu nhất lên đầu) */}
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-3 lg:col-span-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              {t("dashboard.subjectTitle")}
            </h2>
            <p className="text-xs text-muted">{t("dashboard.subjectDesc")}</p>
          </div>

          {isLoadingAnalytics ? (
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-10 animate-pulse rounded-lg bg-foreground/5"
                />
              ))}
            </div>
          ) : !analytics || analytics.subject_breakdown.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background/40 p-5 text-center space-y-1.5">
              <p className="text-sm font-medium text-foreground">
                {t("dashboard.subjectEmptyTitle")}
              </p>
              <p className="text-xs text-muted">
                {t("dashboard.subjectEmptyDesc")}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {analytics.subject_breakdown.slice(0, 6).map((item) => {
                const tone = getSubjectHealthTone(item.accuracy_percent);
                const barClass =
                  tone === "danger"
                    ? "bg-rose-500"
                    : tone === "warning"
                      ? "bg-amber-500"
                      : "bg-emerald-500";
                const textClass =
                  tone === "danger"
                    ? "text-rose-700"
                    : tone === "warning"
                      ? "text-amber-700"
                      : "text-emerald-700";

                return (
                  <li key={item.subject} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-foreground">
                        {item.subject}
                      </span>
                      <span className={`shrink-0 font-semibold tabular-nums ${textClass}`}>
                        {item.accuracy_percent}%{" "}
                        <span className="font-normal text-muted">
                          ({t("dashboard.attemptsUnit", { count: item.attempts_count })})
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-foreground/10">
                      <div
                        className={`h-full rounded-full transition-all ${barClass}`}
                        style={{ width: `${Math.max(4, item.accuracy_percent)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* 4. Bộ đề gần đây */}
      <section aria-labelledby="recent-quizzes-heading" className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="recent-quizzes-heading"
            className="text-base font-semibold text-foreground"
          >
            {t("dashboard.recentQuizzes")}
          </h2>
          <Link
            href="/quizzes"
            className="text-xs font-medium text-primary hover:underline"
          >
            {t("dashboard.viewAll")}
          </Link>
        </div>

        {isLoadingQuizzes ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-28 animate-pulse rounded-xl border border-border bg-surface"
              />
            ))}
          </div>
        ) : recentQuizzes.length === 0 ? (
          <div className="rounded-xl border border-border bg-surface p-10 text-center space-y-3">
            <p className="text-sm font-medium text-foreground">
              {t("dashboard.emptyQuizzesTitle")}
            </p>
            <p className="text-xs text-muted">
              {t("dashboard.emptyQuizzesDesc")}
            </p>
            <Link
              href="/upload"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <IconPlus className="size-4" />
              {t("dashboard.createFirstQuiz")}
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recentQuizzes.map((quiz) => (
              <Link
                key={quiz.id}
                href={`/quizzes/${quiz.id}`}
                className="group flex flex-col justify-between rounded-xl border border-border bg-surface p-5 space-y-3 transition-all hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-xs"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  {quiz.subject_tag ? (
                    <span className="truncate rounded-full bg-primary-light px-2.5 py-0.5 font-medium text-primary">
                      {quiz.subject_tag}
                    </span>
                  ) : (
                    <span className="rounded-full bg-background px-2.5 py-0.5 text-muted">
                      {t("library.noSubject")}
                    </span>
                  )}
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      quiz.is_public
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "bg-zinc-100 text-zinc-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {quiz.is_public ? t("common.public") : t("common.private")}
                  </span>
                </div>

                <h3 className="text-base font-semibold leading-snug text-foreground line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                  {quiz.title}
                </h3>

                <p className="text-xs tabular-nums text-muted">
                  {t("common.questionsCount", { count: quiz.question_count })}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
