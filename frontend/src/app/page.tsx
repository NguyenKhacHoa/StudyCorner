"use client";

import Link from "next/link";
import {
  IconAlertTriangle,
  IconBookOpen,
  IconHistory,
  IconUpload,
} from "@/components/ui/Icons";
import { useQuizLibrary } from "@/hooks/useQuizLibrary";
import {
  computeStudyHistoryStats,
  useStudyAnalytics,
} from "@/hooks/useStudyAnalytics";

export default function HomePage() {
  const { quizzes, totalCount, isLoading: isLoadingQuizzes } = useQuizLibrary();
  const {
    attempts,
    weakQuestions,
    isLoading: isLoadingAnalytics,
  } = useStudyAnalytics();

  const stats = computeStudyHistoryStats(attempts, weakQuestions);
  const recentQuizzes = quizzes.slice(0, 4);
  const latestAttempt = attempts[0] ?? null;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 space-y-8">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Chào mừng đến với StudyCorner
        </h1>
        <p className="max-w-[60ch] text-sm text-pretty text-muted">
          Tải lên đề thi Word, PDF hoặc hình ảnh để AI tự động bóc tách thành bộ câu hỏi tương tác, luyện tập và ôn lại các câu hay sai.
        </p>
      </header>

      {/* 3 thẻ chức năng trải đều chiều rộng container */}
      <section
        aria-label="Lối tắt chức năng chính"
        className="grid grid-cols-1 gap-6 md:grid-cols-3"
      >
        <Link
          href="/upload"
          className="group rounded-xl border border-border bg-surface p-6 space-y-2.5 transition-colors hover:border-border-strong hover:bg-surface/80"
        >
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary-light text-primary">
            <IconUpload className="size-5" />
          </span>
          <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
            Tải tài liệu lên
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            Bóc tách câu hỏi từ PDF, Word (.docx) hoặc ảnh chụp đề thi.
          </p>
        </Link>

        <Link
          href="/quizzes"
          className="group rounded-xl border border-border bg-surface p-6 space-y-2.5 transition-colors hover:border-border-strong hover:bg-surface/80"
        >
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary-light text-primary">
            <IconBookOpen className="size-5" />
          </span>
          <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
            Thư viện bộ đề
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            Quản lý, chỉnh sửa và bắt đầu luyện tập hoặc thi thử bộ đề.
          </p>
        </Link>

        <Link
          href="/history"
          className="group rounded-xl border border-border bg-surface p-6 space-y-2.5 transition-colors hover:border-border-strong hover:bg-surface/80"
        >
          <span className="inline-flex size-10 items-center justify-center rounded-xl bg-primary-light text-primary">
            <IconHistory className="size-5" />
          </span>
          <h2 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors">
            Lịch sử & Câu sai
          </h2>
          <p className="text-sm leading-relaxed text-muted">
            Xem lại điểm số các lượt thi và ôn tập nhanh các câu hay sai.
          </p>
        </Link>
      </section>

      {/* Thống kê học tập nhanh */}
      <section
        aria-labelledby="quick-stats-heading"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        <h2 id="quick-stats-heading" className="sr-only">
          Thống kê học tập nhanh
        </h2>
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="text-xs font-medium text-muted">Tổng số bộ đề</p>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {isLoadingQuizzes ? "—" : totalCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="text-xs font-medium text-muted">Lượt đã làm</p>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {isLoadingAnalytics ? "—" : stats.totalAttempts}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="text-xs font-medium text-muted">Điểm trung bình</p>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {isLoadingAnalytics
              ? "—"
              : stats.averageScore !== null
                ? `${stats.averageScore}`
                : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4 space-y-1">
          <p className="text-xs font-medium text-muted">Câu cần ôn lại</p>
          <p className="text-2xl font-semibold tabular-nums text-amber-700">
            {isLoadingAnalytics ? "—" : stats.totalWeakQuestions}
          </p>
        </div>
      </section>

      {/* Bộ đề gần đây & Tiếp tục ôn tập */}
      <section
        aria-labelledby="recent-quizzes-heading"
        className="rounded-xl border border-border bg-surface p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="recent-quizzes-heading"
              className="text-base font-semibold text-foreground"
            >
              Bộ đề gần đây & Tiếp tục ôn tập
            </h2>
            {latestAttempt ? (
              <p className="mt-0.5 text-xs text-muted">
                Lượt làm gần nhất:{" "}
                <span className="font-medium text-foreground">
                  {latestAttempt.quiz_title}
                </span>{" "}
                ·{" "}
                {latestAttempt.status === "submitted"
                  ? `${latestAttempt.score ?? 0}/100 điểm`
                  : `Đang làm dở (${latestAttempt.answered_count}/${latestAttempt.total_questions} câu)`}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {stats.totalWeakQuestions > 0 ? (
              <Link
                href="/history"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100"
              >
                <IconAlertTriangle className="size-3.5" />
                Ôn {stats.totalWeakQuestions} câu hay sai
              </Link>
            ) : null}
            <Link
              href="/quizzes"
              className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              Xem tất cả
            </Link>
          </div>
        </div>

        {isLoadingQuizzes ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-20 animate-pulse rounded-xl bg-foreground/5"
              />
            ))}
          </div>
        ) : recentQuizzes.length === 0 ? (
          <div className="rounded-xl bg-background/60 p-8 text-center space-y-3">
            <p className="text-sm font-medium text-foreground">
              Bạn chưa có bộ đề nào trong thư viện
            </p>
            <p className="text-xs text-muted">
              Tải lên file Word, PDF hoặc ảnh đề thi để AI bóc tách tự động chỉ trong vài giây.
            </p>
            <Link
              href="/upload"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              <IconUpload className="size-4" />
              Tải tài liệu đầu tiên
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {recentQuizzes.map((quiz) => (
              <div
                key={quiz.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/50 p-4"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {quiz.title}
                  </p>
                  <p className="text-xs tabular-nums text-muted">
                    {quiz.question_count} câu hỏi
                    {quiz.subject_tag ? ` · ${quiz.subject_tag}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Link
                    href={`/study/${quiz.id}`}
                    className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                  >
                    Làm bài
                  </Link>
                  <Link
                    href={`/editor/${quiz.id}`}
                    className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                  >
                    Sửa
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
