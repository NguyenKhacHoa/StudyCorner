"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CommunityMnemonicsBox } from "@/components/CommunityMnemonicsBox";
import { MathContent } from "@/components/MathContent";
import { QuestionAnnotationControls } from "@/components/QuestionAnnotationControls";
import {
  IconBookOpen,
  IconClock,
  IconCopy,
  IconHistory,
  IconMoreHorizontal,
  IconRefresh,
  IconSearch,
  IconShare,
  IconSparkles,
  IconStar,
  IconTrash,
  IconUser,
} from "@/components/ui/Icons";
import { useAnnotations } from "@/hooks/useAnnotations";
import {
  createBattleRoomApi,
  getRecommendedBattleTimeSec,
  LIVE_BATTLE_QUESTION_TYPES,
  type LiveBattleQuestionType,
} from "@/hooks/useBattleRoom";
import {
  deleteQuizBundle,
  downloadOfflineQuizBundle,
  getQuizBundle,
} from "@/lib/offlineDb";
import { createClient } from "@/lib/supabase/client";
import {
  filterQuizDetailQuestions,
  getAvailableDetailTypeFilters,
  useQuizDetail,
  type DetailQuestionTypeFilter,
  type ExportFormat,
  type QuizVisibility,
} from "@/hooks/useQuizDetail";

type DetailTab = "questions" | "cheatsheet" | "history";

const DETAIL_FILTER_LABEL_KEYS = {
  all: "common.all",
  mcq: "quizDetail.filterMcq",
  short_answer: "questionTypes.short_answer",
  long_answer: "quizDetail.filterLongAnswer",
} as const satisfies Record<DetailQuestionTypeFilter, string>;

const VISIBILITY_OPTIONS = [
  {
    value: "private",
    labelKey: "common.private",
    descriptionKey: "quizDetail.visibilityPrivateDesc",
  },
  {
    value: "unlisted",
    labelKey: "quizDetail.visibilityUnlistedLabel",
    descriptionKey: "quizDetail.visibilityUnlistedDesc",
  },
  {
    value: "public",
    labelKey: "quizDetail.visibilityPublicLabel",
    descriptionKey: "quizDetail.visibilityPublicDesc",
  },
] as const satisfies readonly {
  value: QuizVisibility;
  labelKey: string;
  descriptionKey: string;
}[];

const EXPORT_FORMAT_OPTIONS = [
  {
    value: "docx",
    labelKey: "quizDetail.exportDocxLabel",
    descriptionKey: "quizDetail.exportDocxDesc",
  },
  {
    value: "pdf",
    labelKey: "quizDetail.exportPdfLabel",
    descriptionKey: "quizDetail.exportPdfDesc",
  },
  {
    value: "csv",
    labelKey: "quizDetail.exportCsvLabel",
    descriptionKey: "quizDetail.exportCsvDesc",
  },
] as const satisfies readonly {
  value: ExportFormat;
  labelKey: string;
  descriptionKey: string;
}[];

function formatDate(iso: string | null, locale: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export default function QuizDetailHubPage() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language === "en" ? "en-US" : "vi-VN";
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const quizId = typeof params?.id === "string" ? params.id : "";

  const {
    quiz,
    isLoading,
    isError,
    error,
    isNotFound,
    refetch,
    updateVisibility,
    isTogglingVisibility,
    visibilityError,
    regenerateShareCode,
    isRegeneratingShareCode,
    regenerateShareCodeError,
    exportQuiz,
    isExporting,
    exportError,
    generateCheatSheet,
    isGeneratingCheatSheet,
    cheatSheetError,
    deleteQuiz,
    isDeleting,
    deleteError,
  } = useQuizDetail(quizId);

  const annotations = useAnnotations(quizId);

  const [activeTab, setActiveTab] = useState<DetailTab>("questions");
  const [showSampleAnswers, setShowSampleAnswers] = useState<boolean>(false);
  const [questionSearch, setQuestionSearch] = useState<string>("");
  const [questionTypeFilter, setQuestionTypeFilter] =
    useState<DetailQuestionTypeFilter>("all");
  const [bookmarkedOnlyFilter, setBookmarkedOnlyFilter] =
    useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("docx");
  const [exportIncludeAnswers, setExportIncludeAnswers] =
    useState<boolean>(true);
  const [deleteModalOpen, setDeleteModalOpen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [battleModalOpen, setBattleModalOpen] = useState<boolean>(false);
  const [battleQuestionCount, setBattleQuestionCount] = useState<number>(10);
  const [battleTimeSec, setBattleTimeSec] = useState<number>(20);
  const [selectedBattleTypes, setSelectedBattleTypes] = useState<
    LiveBattleQuestionType[]
  >([]);
  const [isCreatingBattle, setIsCreatingBattle] = useState<boolean>(false);
  const [battleError, setBattleError] = useState<string | null>(null);
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);
  const [isSavingOffline, setIsSavingOffline] = useState<boolean>(false);
  const [offlineError, setOfflineError] = useState<string | null>(null);
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    if (!quizId) return;
    let active = true;
    void getQuizBundle(quizId)
      .then((bundle) => {
        if (active) setOfflineSavedAt(bundle?.saved_at ?? null);
      })
      .catch(() => {
        if (active) setOfflineSavedAt(null);
      });
    return () => {
      active = false;
    };
  }, [quizId]);

  async function handleSaveOffline() {
    if (!quizId) return;
    setIsSavingOffline(true);
    setOfflineError(null);
    try {
      const saved = await downloadOfflineQuizBundle(supabase, quizId);
      setOfflineSavedAt(saved.saved_at);
    } catch (err) {
      setOfflineError(
        err instanceof Error ? err.message : t("quizDetail.saveOfflineError"),
      );
    } finally {
      setIsSavingOffline(false);
    }
  }

  async function handleRemoveOffline() {
    if (!quizId) return;
    await deleteQuizBundle(quizId).catch(() => undefined);
    setOfflineSavedAt(null);
  }

  const battleCountsByType = useMemo(() => {
    const counts: Record<LiveBattleQuestionType, number> = {
      single_choice: 0,
      multiple_choice: 0,
      true_false: 0,
      short_answer: 0,
    };
    if (!quiz) return counts;
    for (const q of quiz.questions) {
      const hasAnswer = q.correct_answers.some((a) => a.trim().length > 0);
      if (!hasAnswer) continue;
      if (q.question_type === "short_answer") {
        counts.short_answer += 1;
      } else if (
        (q.question_type === "single_choice" ||
          q.question_type === "multiple_choice" ||
          q.question_type === "true_false") &&
        q.options.length >= 2
      ) {
        counts[q.question_type] += 1;
      }
    }
    return counts;
  }, [quiz]);

  const availableBattleTypes = useMemo(
    () => LIVE_BATTLE_QUESTION_TYPES.filter((t) => battleCountsByType[t] > 0),
    [battleCountsByType],
  );

  const liveBattleQuestionCount = useMemo(
    () =>
      availableBattleTypes.reduce((sum, t) => sum + battleCountsByType[t], 0),
    [availableBattleTypes, battleCountsByType],
  );

  const selectedBattlePoolCount = useMemo(
    () =>
      selectedBattleTypes.reduce((sum, t) => sum + battleCountsByType[t], 0),
    [selectedBattleTypes, battleCountsByType],
  );

  function toggleBattleType(t: LiveBattleQuestionType) {
    setBattleError(null);
    setSelectedBattleTypes((prev) => {
      const next = prev.includes(t)
        ? prev.filter((item) => item !== t)
        : [...prev, t];
      const nextPool = next.reduce((s, k) => s + battleCountsByType[k], 0);
      if (nextPool > 0 && battleQuestionCount > nextPool) {
        setBattleQuestionCount(nextPool);
      }
      setBattleTimeSec(getRecommendedBattleTimeSec(next));
      return next;
    });
  }

  async function handleCreateBattle() {
    if (!quiz) return;
    if (selectedBattleTypes.length === 0 || selectedBattlePoolCount === 0) {
      setBattleError(t("quizDetail.battleSelectTypeError"));
      return;
    }
    setIsCreatingBattle(true);
    setBattleError(null);
    try {
      const created = await createBattleRoomApi(supabase, {
        quiz_id: quiz.id,
        question_count: Math.min(
          battleQuestionCount,
          Math.max(1, selectedBattlePoolCount),
        ),
        time_per_question_sec: battleTimeSec,
        question_types: selectedBattleTypes,
      });
      setBattleModalOpen(false);
      router.push(`/battle/${created.room_code}`);
    } catch (err) {
      setBattleError(
        err instanceof Error ? err.message : t("quizDetail.battleCreateError"),
      );
    } finally {
      setIsCreatingBattle(false);
    }
  }

  const availableTypeFilters = useMemo(
    () => (quiz ? getAvailableDetailTypeFilters(quiz.questions) : []),
    [quiz],
  );

  const filteredQuestions = useMemo(
    () =>
      quiz
        ? filterQuizDetailQuestions(quiz.questions, {
            search: questionSearch,
            typeFilter: questionTypeFilter,
            bookmarkedOnly: bookmarkedOnlyFilter,
            bookmarkedIds: annotations.bookmarkedIds,
          })
        : [],
    [
      quiz,
      questionSearch,
      questionTypeFilter,
      bookmarkedOnlyFilter,
      annotations.bookmarkedIds,
    ],
  );

  const isFilteringQuestions =
    questionSearch.trim().length > 0 ||
    questionTypeFilter !== "all" ||
    bookmarkedOnlyFilter;

  async function handleCopyShareLink() {
    if (typeof window === "undefined" || !quiz) return;
    const url = quiz.share_code
      ? `${window.location.origin}/join?code=${encodeURIComponent(quiz.share_code)}`
      : `${window.location.origin}/quizzes/${quizId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleCopyShareCode() {
    if (!quiz?.share_code) return;
    try {
      await navigator.clipboard.writeText(quiz.share_code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleConfirmExport() {
    try {
      await exportQuiz({
        format: exportFormat,
        includeAnswers: exportIncludeAnswers,
      });
      setExportModalOpen(false);
    } catch {
      // Lỗi hiển thị qua exportError
    }
  }

  async function handleConfirmDelete() {
    try {
      await deleteQuiz();
      setDeleteModalOpen(false);
      router.push("/quizzes");
    } catch {
      // Lỗi hiển thị qua deleteError
    }
  }

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 space-y-5">
        <div className="h-4 w-48 animate-pulse rounded bg-foreground/10" />
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-8">
          <div className="space-y-4">
            <div className="h-44 animate-pulse rounded-2xl border border-border bg-surface" />
            <div className="h-56 animate-pulse rounded-2xl border border-border bg-surface" />
          </div>
          <div className="h-96 animate-pulse rounded-2xl border border-border bg-surface" />
        </div>
      </main>
    );
  }

  if (isError) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 space-y-5">
        <Link href="/quizzes" className="text-xs font-medium text-muted hover:text-foreground">
          ← {t("quizDetail.breadcrumbLibrary")}
        </Link>
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3">
          <p className="text-sm font-medium text-red-700">{t("quizDetail.loadErrorTitle")}</p>
          <p className="text-sm text-red-700">{error?.message ?? t("quizDetail.unknownError")}</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
          >
            <IconRefresh className="size-4" />
            {t("common.retry")}
          </button>
        </div>
      </main>
    );
  }

  if (isNotFound || !quiz) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 space-y-5">
        <Link href="/quizzes" className="text-xs font-medium text-muted hover:text-foreground">
          ← {t("quizDetail.breadcrumbLibrary")}
        </Link>
        <div className="rounded-xl border border-border bg-surface p-10 text-center space-y-3">
          <p className="text-base font-medium text-foreground">{t("quizDetail.notFoundTitle")}</p>
          <p className="text-sm text-muted">
            {t("quizDetail.notFoundDesc")}
          </p>
          <Link
            href="/quizzes"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            {t("quizDetail.backToLibrary")}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main
      className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 space-y-4"
      onClick={() => {
        if (menuOpen) setMenuOpen(false);
      }}
    >
      {/* Breadcrumb gọn phía trên lưới 2 cột */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted">
        <Link href="/quizzes" className="hover:text-foreground transition-colors">
          {t("quizDetail.breadcrumbLibrary")}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="truncate font-medium text-foreground">{quiz.title}</span>
      </nav>

      {/* Lưới 2 cột thoáng mắt — cuộn tự nhiên theo cửa sổ trình duyệt, không nested scroll */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-8">
        {/* CỘT TRÁI: Bảng điều khiển sticky trượt theo trang */}
        <aside className="space-y-4 lg:sticky lg:top-6">
          {/* Card Thông tin bộ đề */}
          <section className="rounded-2xl border border-border bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {quiz.subject_tag ? (
                <span className="rounded-full bg-primary-light px-2.5 py-0.5 font-medium text-primary">
                  {quiz.subject_tag}
                </span>
              ) : null}
              <span
                className={`rounded-full px-2.5 py-0.5 font-medium ${
                  quiz.visibility === "public"
                    ? "bg-emerald-50 text-emerald-700"
                    : quiz.visibility === "unlisted"
                      ? "bg-blue-50 text-blue-700"
                      : "bg-zinc-100 text-zinc-600"
                }`}
              >
                {quiz.visibility === "public"
                  ? t("common.public")
                  : quiz.visibility === "unlisted"
                    ? t("common.unlisted")
                    : t("common.private")}
              </span>
              {offlineSavedAt ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700">
                  {t("quizDetail.offlineReadyBadge")}
                </span>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl font-bold leading-snug text-foreground">
                {quiz.title}
              </h1>
              <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
                <span className="tabular-nums font-medium text-foreground/80">
                  {t("common.questionsCount", { count: quiz.questions.length })}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <IconUser className="size-3.5 shrink-0" />
                  <span className="truncate">{quiz.author_name}</span>
                </span>
              </p>
              {quiz.description ? (
                <p className="pt-1 text-xs leading-relaxed text-muted">
                  {quiz.description}
                </p>
              ) : null}
            </div>

            {/* Hàng thao tác quản lý & xuất dữ liệu */}
            {quiz.isOwner ? (
              <div className="flex items-center gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:bg-button-hover"
                >
                  <IconShare className="size-3.5" />
                  {t("quizDetail.share")}
                </button>

                <div className="relative shrink-0">
                  <button
                    type="button"
                    aria-label={t("quizDetail.manageMenuAria")}
                    aria-expanded={menuOpen}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuOpen((prev) => !prev);
                    }}
                    className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-surface text-foreground transition-colors hover:bg-button-hover"
                  >
                    <IconMoreHorizontal className="size-4" />
                  </button>

                  {menuOpen ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute right-0 top-10 z-30 w-48 rounded-xl border border-border bg-surface p-1 shadow-lg"
                    >
                      <Link
                        href={`/editor/${quiz.id}`}
                        onClick={() => setMenuOpen(false)}
                        className="flex h-9 items-center rounded-lg px-3 text-xs font-medium text-foreground hover:bg-item-hover"
                      >
                        {t("quizDetail.editQuestions")}
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setExportModalOpen(true);
                        }}
                        className="flex h-9 w-full cursor-pointer items-center rounded-lg px-3 text-left text-xs font-medium text-foreground hover:bg-item-hover"
                      >
                        {t("quizDetail.exportWithFormats")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setDeleteModalOpen(true);
                        }}
                        className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-xs font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <IconTrash className="size-3.5" />
                        {t("quizDetail.deleteQuiz")}
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 border-t border-border pt-3">
                <button
                  type="button"
                  onClick={() => setExportModalOpen(true)}
                  className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-semibold text-foreground transition-colors hover:bg-button-hover"
                >
                  {t("quizDetail.export")}
                </button>
              </div>
            )}
          </section>

          {/* Khối Chọn chế độ học: 3 list-card xếp dọc gọn gàng */}
          <section aria-label={t("quizDetail.chooseMode")} className="space-y-3">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">
              {t("quizDetail.chooseMode")}
            </h2>

            <Link
              href={`/study/${quiz.id}?mode=practice`}
              className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 transition hover:border-blue-400 hover:shadow-sm"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <IconBookOpen className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{t("quizDetail.practiceTitle")}</p>
                  <p className="truncate text-xs text-muted">
                    {t("quizDetail.practiceDesc")}
                  </p>
                </div>
              </div>
              <span
                aria-hidden="true"
                className="shrink-0 text-sm font-medium text-blue-600 transition-transform group-hover:translate-x-0.5"
              >
                →
              </span>
            </Link>

            <Link
              href={`/study/${quiz.id}?mode=exam`}
              className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 transition hover:border-blue-400 hover:shadow-sm"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                  <IconClock className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{t("quizDetail.examTitle")}</p>
                  <p className="truncate text-xs text-muted">
                    {t("quizDetail.examDesc")}
                  </p>
                </div>
              </div>
              <span
                aria-hidden="true"
                className="shrink-0 text-sm font-medium text-amber-700 transition-transform group-hover:translate-x-0.5"
              >
                →
              </span>
            </Link>

            <Link
              href={`/study/${quiz.id}/flashcards`}
              className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4 transition hover:border-blue-400 hover:shadow-sm"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <IconSparkles className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{t("quizDetail.flashcardTitle")}</p>
                  <p className="truncate text-xs text-muted">
                    {t("quizDetail.flashcardDesc")}
                  </p>
                </div>
              </div>
              {quiz.dueFlashcardsCount > 0 ? (
                <span className="shrink-0 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-rose-700">
                  {t("quizDetail.dueCardsBadge", { count: quiz.dueFlashcardsCount })}
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="shrink-0 text-sm font-medium text-emerald-700 transition-transform group-hover:translate-x-0.5"
                >
                  →
                </span>
              )}
            </Link>

            {annotations.bookmarkedCount > 0 ? (
              <Link
                href={`/study/${quiz.id}?mode=practice&bookmarked=1`}
                className="group flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 transition hover:border-amber-400"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <IconStar filled className="size-4 shrink-0 text-amber-600" />
                  <span className="truncate text-xs font-semibold text-amber-900">
                    {t("quizDetail.bookmarkedOnlyCta", { count: annotations.bookmarkedCount })}
                  </span>
                </div>
                <span className="text-xs font-medium text-amber-800">→</span>
              </Link>
            ) : null}

            {liveBattleQuestionCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setBattleError(null);
                  setSelectedBattleTypes(availableBattleTypes);
                  setBattleQuestionCount(Math.min(10, liveBattleQuestionCount));
                  setBattleTimeSec(
                    getRecommendedBattleTimeSec(availableBattleTypes),
                  );
                  setBattleModalOpen(true);
                }}
                className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50/60 p-3.5 text-left transition hover:border-violet-400 dark:border-violet-900/60 dark:bg-violet-950/35"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <IconSparkles className="size-4 shrink-0 text-violet-600 dark:text-violet-400" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-violet-900 dark:text-violet-200">
                      {t("quizDetail.battleTitle")}
                    </p>
                    <p className="truncate text-[11px] text-violet-700/80 dark:text-violet-300/80">
                      {t("quizDetail.battleDesc", { count: liveBattleQuestionCount })}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-violet-700 dark:text-violet-300">→</span>
              </button>
            ) : null}

            {/* Nút Lưu học Offline / Cập nhật / Xóa bản lưu */}
            <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
              {offlineError ? (
                <p role="alert" className="text-[11px] text-red-700">
                  {offlineError}
                </p>
              ) : null}
              {offlineSavedAt ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-700">
                    {t("quizDetail.offlineSavedLabel")}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isSavingOffline}
                      onClick={() => void handleSaveOffline()}
                      className="h-7 cursor-pointer rounded-lg border border-border-strong bg-surface px-2.5 text-[11px] font-medium text-foreground hover:bg-button-hover disabled:opacity-50"
                    >
                      {isSavingOffline ? t("quizDetail.updatingOffline") : t("quizDetail.updateOffline")}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveOffline()}
                      className="h-7 cursor-pointer rounded-lg px-2 text-[11px] font-medium text-rose-700 hover:bg-rose-50"
                    >
                      {t("common.delete")}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isSavingOffline}
                  onClick={() => void handleSaveOffline()}
                  className="inline-flex h-8 w-full cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-button-hover disabled:opacity-50"
                >
                  {isSavingOffline ? t("quizDetail.savingOffline") : t("quizDetail.saveOffline")}
                </button>
              )}
            </div>
          </section>
        </aside>

        {/* CỘT PHẢI: Không gian đọc danh sách câu hỏi & lịch sử */}
        <section className="min-w-0 space-y-4">
          {/* Thanh điều khiển trên cùng */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label={t("quizDetail.contentTabsAria")}
              className="inline-flex rounded-xl border border-border bg-surface p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "questions"}
                onClick={() => setActiveTab("questions")}
                className={`h-9 cursor-pointer rounded-lg px-3.5 text-sm font-medium transition-colors ${
                  activeTab === "questions"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {t("quizDetail.tabQuestions", { count: quiz.questions.length })}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "cheatsheet"}
                onClick={() => setActiveTab("cheatsheet")}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium transition-colors ${
                  activeTab === "cheatsheet"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <IconSparkles className="size-3.5" />
                {t("quizDetail.tabCheatSheet")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "history"}
                onClick={() => setActiveTab("history")}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium transition-colors ${
                  activeTab === "history"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                <IconHistory className="size-4" />
                {t("quizDetail.tabHistory", { count: quiz.attempts.length })}
              </button>
            </div>

            {activeTab === "questions" ? (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={showSampleAnswers}
                  onChange={(e) => setShowSampleAnswers(e.target.checked)}
                  className="size-3.5 accent-primary"
                />
                {t("quizDetail.showSampleAnswers")}
              </label>
            ) : null}
          </div>

          {activeTab === "questions" ? (
            <div
              role="tabpanel"
              aria-label={t("quizDetail.questionsPanelAria")}
              className="space-y-3"
            >
              {/* Ô tìm kiếm & lọc nhanh loại câu hỏi */}
              {quiz.questions.length > 0 ? (
                <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative flex-1">
                    <label htmlFor="detail-question-search" className="sr-only">
                      {t("quizDetail.searchQuestionsPlaceholder")}
                    </label>
                    <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                    <input
                      id="detail-question-search"
                      type="search"
                      value={questionSearch}
                      onChange={(e) => setQuestionSearch(e.target.value)}
                      placeholder={t("quizDetail.searchQuestionsPlaceholder")}
                      className="h-9 w-full rounded-lg border border-border-strong bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                    />
                  </div>

                  <div
                    role="group"
                    aria-label={t("quizDetail.filterTypeAria")}
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {availableTypeFilters.length > 1
                      ? (["all", ...availableTypeFilters] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            aria-pressed={questionTypeFilter === f}
                            onClick={() => setQuestionTypeFilter(f)}
                            className={`h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                              questionTypeFilter === f
                                ? "border-primary bg-primary-light text-primary"
                                : "border-border-strong bg-surface text-muted hover:text-foreground"
                            }`}
                          >
                            {t(DETAIL_FILTER_LABEL_KEYS[f])}
                          </button>
                        ))
                      : null}
                    <button
                      type="button"
                      aria-pressed={bookmarkedOnlyFilter}
                      onClick={() => setBookmarkedOnlyFilter((prev) => !prev)}
                      className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                        bookmarkedOnlyFilter
                          ? "border-amber-400 bg-amber-50 text-amber-800"
                          : "border-border-strong bg-surface text-muted hover:text-foreground"
                      }`}
                    >
                      <IconStar filled={bookmarkedOnlyFilter} className="size-3.5" />
                      {t("quizDetail.bookmarkedFilter", { count: annotations.bookmarkedCount })}
                    </button>
                  </div>
                </div>
              ) : null}

              {isFilteringQuestions ? (
                <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
                  <span className="tabular-nums">
                    {t("quizDetail.showingPrefix")}{" "}
                    <strong className="text-foreground">{filteredQuestions.length}</strong>{" "}
                    {t("quizDetail.showingSuffix", { total: quiz.questions.length })}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuestionSearch("");
                      setQuestionTypeFilter("all");
                      setBookmarkedOnlyFilter(false);
                    }}
                    className="cursor-pointer font-medium text-primary hover:underline"
                  >
                    {t("quizDetail.clearFilter")}
                  </button>
                </div>
              ) : null}

              {/* Danh sách thẻ câu hỏi */}
              <div className="rounded-xl border border-border bg-surface divide-y divide-border">
                {quiz.questions.length === 0 ? (
                  <div className="p-8 text-center text-sm text-muted">
                    {t("quizDetail.emptyQuestions")}
                  </div>
                ) : filteredQuestions.length === 0 ? (
                  <div className="p-8 text-center space-y-2.5">
                    <p className="text-sm font-medium text-foreground">
                      {t("quizDetail.noMatchingQuestions")}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setQuestionSearch("");
                        setQuestionTypeFilter("all");
                        setBookmarkedOnlyFilter(false);
                      }}
                      className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground hover:bg-button-hover"
                    >
                      {t("quizDetail.clearFilter")}
                    </button>
                  </div>
                ) : (
                  filteredQuestions.map((q) => (
                    <div key={q.id} className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold tabular-nums text-primary">
                          {t("quizDetail.questionNumber", { index: q.order_index })}
                        </span>
                        <span className="rounded-md bg-background px-2 py-0.5 font-medium text-muted">
                          {t(`questionTypes.${q.question_type}`)}
                        </span>
                      </div>

                      {q.question_type === "long_answer" &&
                      q.context_text?.trim() ? (
                        <div className="rounded-lg bg-background/70 p-2.5 text-xs text-muted">
                          <MathContent content={q.context_text} className="text-xs" />
                        </div>
                      ) : null}

                      <MathContent
                        content={q.stem}
                        className="text-sm leading-relaxed text-foreground"
                      />

                      <div className="flex flex-wrap items-start gap-2">
                        <QuestionAnnotationControls
                          questionId={q.id}
                          isBookmarked={Boolean(
                            annotations.annotationsMap[q.id]?.is_bookmarked,
                          )}
                          note={annotations.annotationsMap[q.id]?.note}
                          isSaving={annotations.isSaving}
                          onToggleBookmark={annotations.toggleBookmark}
                          onSaveNote={annotations.saveNote}
                        />
                        {quiz.visibility !== "private" ? (
                          <CommunityMnemonicsBox
                            questionId={q.id}
                            allowCommunityPost
                          />
                        ) : null}
                      </div>

                      {showSampleAnswers ? (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 space-y-1">
                          <p className="font-semibold">{t("quizDetail.sampleAnswerHeading")}</p>
                          {q.question_type === "long_answer" &&
                          q.sub_questions.length > 0 ? (
                            <ul className="space-y-1">
                              {q.sub_questions.map((sq) => (
                                <li key={sq.label}>
                                  <strong>{sq.label})</strong>{" "}
                                  {sq.answer || t("quizDetail.noSubAnswer")}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p>
                              {q.correct_answers.length > 0
                                ? q.correct_answers
                                    .map((ans) => {
                                      const opt = q.options.find(
                                        (o) => o.id === ans,
                                      );
                                      return opt
                                        ? `${opt.label}. ${opt.content}`
                                        : ans;
                                    })
                                    .join(" · ")
                                : t("quizDetail.noAnswer")}
                            </p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : activeTab === "cheatsheet" ? (
            <div
              role="tabpanel"
              aria-label={t("quizDetail.cheatSheetPanelAria")}
              className="rounded-xl border border-border bg-surface p-5 sm:p-6 space-y-4"
            >
              {cheatSheetError ? (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700"
                >
                  {cheatSheetError.message}
                </div>
              ) : null}

              {quiz.cheat_sheet_md?.trim() ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                    <p className="text-sm font-semibold text-foreground">
                      {t("quizDetail.cheatSheetHeading")}
                    </p>
                    {quiz.isOwner ? (
                      <button
                        type="button"
                        disabled={isGeneratingCheatSheet}
                        onClick={() => {
                          void generateCheatSheet().catch(() => {
                            // Lỗi hiển thị qua cheatSheetError
                          });
                        }}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground hover:bg-button-hover disabled:opacity-50"
                      >
                        <IconRefresh className="size-3.5" />
                        {isGeneratingCheatSheet
                          ? t("quizDetail.regeneratingCheatSheet")
                          : t("quizDetail.regenerateCheatSheet")}
                      </button>
                    ) : null}
                  </div>
                  <MathContent
                    content={quiz.cheat_sheet_md}
                    className="text-sm leading-relaxed text-foreground"
                  />
                </>
              ) : (
                <div className="py-8 text-center space-y-3">
                  <span className="mx-auto inline-flex size-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <IconSparkles className="size-5" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      {t("quizDetail.cheatSheetEmptyTitle")}
                    </p>
                    <p className="text-xs text-muted">
                      {quiz.isOwner
                        ? t("quizDetail.cheatSheetEmptyOwnerDesc")
                        : t("quizDetail.cheatSheetEmptyViewerDesc")}
                    </p>
                  </div>
                  {quiz.isOwner ? (
                    <button
                      type="button"
                      disabled={isGeneratingCheatSheet}
                      onClick={() => {
                        void generateCheatSheet().catch(() => {
                          // Lỗi hiển thị qua cheatSheetError
                        });
                      }}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                    >
                      <IconSparkles className="size-4" />
                      {isGeneratingCheatSheet
                        ? t("quizDetail.generatingCheatSheet")
                        : t("quizDetail.generateCheatSheet")}
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          ) : (
            <div
              role="tabpanel"
              aria-label={t("quizDetail.historyPanelAria")}
              className="rounded-xl border border-border bg-surface overflow-hidden"
            >
              {quiz.attempts.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    {t("quizDetail.historyEmptyTitle")}
                  </p>
                  <p className="text-xs text-muted">
                    {t("quizDetail.historyEmptyDesc")}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[540px] text-left text-sm">
                    <thead className="border-b border-border bg-background/60 text-xs font-medium text-muted">
                      <tr>
                        <th className="px-4 py-3">{t("quizDetail.colMode")}</th>
                        <th className="px-4 py-3">{t("quizDetail.colScore")}</th>
                        <th className="px-4 py-3">{t("quizDetail.colCorrect")}</th>
                        <th className="px-4 py-3">{t("quizDetail.colDate")}</th>
                        <th className="px-4 py-3 text-right">{t("quizDetail.colAction")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {quiz.attempts.map((a) => (
                        <tr key={a.id} className="hover:bg-background/40">
                          <td className="px-4 py-3 text-xs font-medium text-foreground">
                            {a.mode === "exam"
                              ? t("quizDetail.examTitle")
                              : t("quizDetail.practiceTitle")}
                          </td>
                          <td className="px-4 py-3 font-semibold tabular-nums text-foreground">
                            {a.score !== null ? `${a.score}/100` : "—"}
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums text-muted">
                            {t("quizDetail.correctFraction", {
                              correct: a.correct_count,
                              total: a.total_questions,
                            })}
                          </td>
                          <td className="px-4 py-3 text-xs tabular-nums text-muted">
                            {formatDate(a.submitted_at ?? a.started_at, dateLocale)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Link
                              href={`/study/${quiz.id}?mode=${a.mode}`}
                              className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground hover:bg-button-hover"
                            >
                              {t("quizDetail.retake")}
                            </Link>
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
      </div>

      {/* Modal Chia sẻ 3 chế độ + mã mời 6 ký tự */}
      {shareModalOpen && quiz.isOwner ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4"
          onClick={() => setShareModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-modal-title"
            className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h2 id="share-modal-title" className="text-base font-semibold text-foreground">
                {t("quizDetail.shareModalTitle")}
              </h2>
              <p className="text-xs text-muted">
                {t("quizDetail.shareModalDesc")}
              </p>
            </div>

            {visibilityError || regenerateShareCodeError ? (
              <div
                role="alert"
                className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
              >
                {visibilityError?.message ?? regenerateShareCodeError?.message}
              </div>
            ) : null}

            <div role="radiogroup" aria-label={t("quizDetail.visibilityAria")} className="space-y-2">
              {VISIBILITY_OPTIONS.map((opt) => {
                const selected = quiz.visibility === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={isTogglingVisibility}
                    onClick={() => {
                      if (opt.value === quiz.visibility) return;
                      void updateVisibility(opt.value).catch(() => {
                        // Lỗi hiển thị qua visibilityError
                      });
                    }}
                    className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-colors disabled:opacity-60 ${
                      selected
                        ? "border-primary bg-primary-light/50"
                        : "border-border bg-background/40 hover:border-border-strong"
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full border ${
                        selected ? "border-primary" : "border-border-strong"
                      }`}
                    >
                      {selected ? (
                        <span className="size-2 rounded-full bg-primary" />
                      ) : null}
                    </span>
                    <span className="space-y-0.5">
                      <span className="block text-sm font-semibold text-foreground">
                        {t(opt.labelKey)}
                      </span>
                      <span className="block text-xs text-muted">
                        {t(opt.descriptionKey)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {quiz.visibility !== "private" && quiz.share_code ? (
              <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-muted">{t("quizDetail.shareCodeLabel")}</p>
                    <p className="mt-0.5 font-mono text-2xl font-bold tracking-[0.2em] text-foreground">
                      {quiz.share_code}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyShareCode()}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary-hover"
                    >
                      <IconCopy className="size-3.5" />
                      {copiedCode ? t("quizDetail.copiedCode") : t("quizDetail.copyCode")}
                    </button>
                    <button
                      type="button"
                      disabled={isRegeneratingShareCode}
                      onClick={() => {
                        void regenerateShareCode().catch(() => {
                          // Lỗi hiển thị qua regenerateShareCodeError
                        });
                      }}
                      className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs font-medium text-foreground hover:bg-button-hover disabled:opacity-50"
                    >
                      <IconRefresh className="size-3.5" />
                      {isRegeneratingShareCode
                        ? t("quizDetail.regeneratingCode")
                        : t("quizDetail.regenerateCode")}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-border pt-3">
                  <p className="text-xs font-medium text-muted">{t("quizDetail.shareLinkLabel")}</p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={
                        typeof window !== "undefined"
                          ? `${window.location.origin}/join?code=${quiz.share_code}`
                          : `/join?code=${quiz.share_code}`
                      }
                      className="h-9 flex-1 rounded-lg border border-border-strong bg-surface px-3 text-xs text-muted"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground hover:bg-button-hover"
                    >
                      <IconCopy className="size-3.5" />
                      {copiedLink ? t("quizDetail.copiedLink") : t("quizDetail.copyLink")}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover"
              >
                {t("common.close")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal Xuất bộ đề */}
      {exportModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4"
          onClick={() => setExportModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-modal-title"
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h2 id="export-modal-title" className="text-base font-semibold text-foreground">
                {t("quizDetail.export")}
              </h2>
              <p className="text-xs text-muted">
                {t("quizDetail.exportModalDesc")}
              </p>
            </div>

            {exportError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {exportError.message}
              </div>
            ) : null}

            <div role="radiogroup" aria-label={t("quizDetail.exportFormatAria")} className="space-y-2">
              {EXPORT_FORMAT_OPTIONS.map((opt) => {
                const selected = exportFormat === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setExportFormat(opt.value)}
                    className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                      selected
                        ? "border-primary bg-primary-light/50"
                        : "border-border bg-background/40 hover:border-border-strong"
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full border ${
                        selected ? "border-primary" : "border-border-strong"
                      }`}
                    >
                      {selected ? (
                        <span className="size-2 rounded-full bg-primary" />
                      ) : null}
                    </span>
                    <span className="space-y-0.5">
                      <span className="block text-sm font-semibold text-foreground">
                        {t(opt.labelKey)}
                      </span>
                      <span className="block text-xs text-muted">
                        {t(opt.descriptionKey)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-background/50 px-3.5 py-2.5 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={exportIncludeAnswers}
                onChange={(e) => setExportIncludeAnswers(e.target.checked)}
                className="size-4 accent-primary"
              />
              {t("quizDetail.exportIncludeAnswers")}
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isExporting}
                onClick={() => setExportModalOpen(false)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => void handleConfirmExport()}
                className="h-9 cursor-pointer rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {isExporting ? t("quizDetail.exporting") : t("quizDetail.download")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal tạo phòng Đấu trường nhóm */}
      {battleModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4"
          onClick={() => setBattleModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="battle-modal-title"
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h2 id="battle-modal-title" className="text-base font-semibold text-foreground">
                {t("quizDetail.battleModalTitle")}
              </h2>
              <p className="text-xs text-muted">
                {t("quizDetail.battleModalDesc")}
              </p>
            </div>

            {battleError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {battleError}
              </div>
            ) : null}

            <div className="space-y-2">
              <p className="text-xs font-medium text-foreground">
                {t("quizDetail.battleQuestionTypes")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {availableBattleTypes.map((typeKey) => {
                  const active = selectedBattleTypes.includes(typeKey);
                  return (
                    <button
                      key={typeKey}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleBattleType(typeKey)}
                      className={`h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                        active
                          ? "border-primary bg-primary-light text-primary"
                          : "border-border-strong bg-background text-muted hover:text-foreground"
                      }`}
                    >
                      {t(`questionTypes.${typeKey}`)} ({battleCountsByType[typeKey]})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="battle-q-count"
                  className="block text-xs font-medium text-foreground"
                >
                  {t("quizDetail.battleQuestionCountLabel", { max: selectedBattlePoolCount })}
                </label>
                <input
                  id="battle-q-count"
                  type="number"
                  min={1}
                  max={Math.max(1, Math.min(50, selectedBattlePoolCount))}
                  value={battleQuestionCount}
                  onChange={(e) =>
                    setBattleQuestionCount(
                      Math.max(
                        1,
                        Math.min(
                          Math.max(1, selectedBattlePoolCount),
                          Number(e.target.value) || 1,
                        ),
                      ),
                    )
                  }
                  className="h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-sm tabular-nums text-foreground"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="battle-time-sec"
                  className="block text-xs font-medium text-foreground"
                >
                  {t("quizDetail.battleTimeLabel")}
                </label>
                <input
                  id="battle-time-sec"
                  type="number"
                  min={10}
                  max={60}
                  value={battleTimeSec}
                  onChange={(e) =>
                    setBattleTimeSec(
                      Math.max(10, Math.min(60, Number(e.target.value) || 20)),
                    )
                  }
                  className="h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-sm tabular-nums text-foreground"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isCreatingBattle}
                onClick={() => setBattleModalOpen(false)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={isCreatingBattle}
                onClick={() => void handleCreateBattle()}
                className="h-9 cursor-pointer rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {isCreatingBattle ? t("quizDetail.creatingBattle") : t("quizDetail.openRoomNow")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal xác nhận xóa bộ đề */}
      {deleteModalOpen && quiz.isOwner ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4"
          onClick={() => setDeleteModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-quiz-title"
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="delete-quiz-title" className="text-base font-semibold text-foreground">
              {t("quizDetail.deleteModalTitle")}
            </h2>
            <p className="text-sm text-muted">
              {t("quizDetail.deleteModalPrefix")}{" "}
              <strong className="text-foreground">{quiz.title}</strong>{" "}
              {t("quizDetail.deleteModalSuffix")}
            </p>
            {deleteError ? (
              <p role="alert" className="text-xs text-red-700">
                {deleteError.message}
              </p>
            ) : null}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteModalOpen(false)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="h-9 cursor-pointer rounded-lg bg-rose-600 px-4 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {isDeleting ? t("quizDetail.deleting") : t("quizDetail.deletePermanently")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
