"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  IconBookOpen,
  IconMoreHorizontal,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconSparkles,
  IconTrash,
  IconUser,
} from "@/components/ui/Icons";
import { joinBattleRoomApi } from "@/hooks/useBattleRoom";
import { useDueFlashcardCount } from "@/hooks/useFlashcards";
import { createClient } from "@/lib/supabase/client";
import {
  canManageCommunityQuiz,
  useQuizLibrary,
  type QuizLibrarySort,
} from "@/hooks/useQuizLibrary";

const SORT_OPTIONS = [
  { value: "newest", labelKey: "library.sortNewest" },
  { value: "question_count", labelKey: "library.sortMostQuestions" },
] as const satisfies readonly { value: QuizLibrarySort; labelKey: string }[];

export default function QuizzesLibraryPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    activeTab,
    setActiveTab,
    currentUserId,
    quizzes,
    totalCount,
    availableSubjects,
    searchQuery,
    setSearchQuery,
    selectedSubject,
    setSelectedSubject,
    sortBy,
    setSortBy,
    isLoading,
    isError,
    error,
    refetch,
    communityQuizzes,
    communityTotal,
    communitySearch,
    setCommunitySearch,
    isCommunityLoading,
    isCommunityError,
    communityError,
    refetchCommunity,
    toggleVisibility,
    isTogglingVisibility,
    visibilityError,
    deleteQuiz,
    isDeleting,
    deleteError,
    joinByCode,
    isJoiningByCode,
    joinByCodeError,
    mixQuizzes,
    isMixing,
    mixError,
  } = useQuizLibrary();
  const { dueCount } = useDueFlashcardCount();

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [joinModalOpen, setJoinModalOpen] = useState<boolean>(false);
  const [joinMode, setJoinMode] = useState<"quiz" | "battle">("quiz");
  const [joinCodeInput, setJoinCodeInput] = useState<string>("");
  const [battleJoinError, setBattleJoinError] = useState<string | null>(null);
  const [isJoiningBattle, setIsJoiningBattle] = useState<boolean>(false);
  const supabase = useMemo(() => createClient(), []);
  const [mixModalOpen, setMixModalOpen] = useState<boolean>(false);
  const [mixTitle, setMixTitle] = useState<string>("");
  const [mixCounts, setMixCounts] = useState<Record<string, number>>({});
  const [mixValidationError, setMixValidationError] = useState<string | null>(
    null,
  );

  const mixableQuizzes = quizzes.filter((q) => q.question_count > 0);
  const selectedMixSources = Object.entries(mixCounts)
    .filter(([, count]) => count > 0)
    .map(([quiz_id, count]) => ({ quiz_id, count }));
  const totalMixedQuestions = selectedMixSources.reduce(
    (sum, s) => sum + s.count,
    0,
  );

  function toggleMixSource(quizId: string, maxCount: number) {
    setMixValidationError(null);
    setMixCounts((prev) => {
      const next = { ...prev };
      if (next[quizId] && next[quizId] > 0) {
        delete next[quizId];
      } else {
        next[quizId] = Math.min(10, maxCount);
      }
      return next;
    });
  }

  function updateMixSourceCount(quizId: string, value: number, maxCount: number) {
    setMixValidationError(null);
    const clamped = Math.max(1, Math.min(maxCount, Number.isFinite(value) ? value : 1));
    setMixCounts((prev) => ({ ...prev, [quizId]: clamped }));
  }

  async function handleConfirmJoin() {
    if (joinMode === "battle") {
      setIsJoiningBattle(true);
      setBattleJoinError(null);
      try {
        const joined = await joinBattleRoomApi(supabase, joinCodeInput);
        setJoinModalOpen(false);
        setJoinCodeInput("");
        router.push(`/battle/${joined.room_code}`);
      } catch (err) {
        setBattleJoinError(
          err instanceof Error ? err.message : t("library.joinBattleError"),
        );
      } finally {
        setIsJoiningBattle(false);
      }
      return;
    }

    try {
      const res = await joinByCode(joinCodeInput);
      setJoinModalOpen(false);
      setJoinCodeInput("");
      router.push(`/quizzes/${res.quiz_id}`);
    } catch {
      // Lỗi hiển thị qua joinByCodeError
    }
  }

  async function handleConfirmMix() {
    const trimmedTitle = mixTitle.trim();
    if (!trimmedTitle) {
      setMixValidationError(t("library.mixTitleRequired"));
      return;
    }
    if (selectedMixSources.length === 0) {
      setMixValidationError(t("library.mixSourceRequired"));
      return;
    }
    setMixValidationError(null);
    try {
      const res = await mixQuizzes({
        title: trimmedTitle,
        sources: selectedMixSources,
      });
      setMixModalOpen(false);
      setMixTitle("");
      setMixCounts({});
      router.push(`/quizzes/${res.quiz_id}`);
    } catch {
      // Lỗi hiển thị qua mixError
    }
  }

  function handleCardClick(quizId: string) {
    setOpenMenuId(null);
    router.push(`/quizzes/${quizId}`);
  }

  function handleMenuButtonClick(e: MouseEvent<HTMLButtonElement>, quizId: string) {
    e.stopPropagation();
    setOpenMenuId((prev) => (prev === quizId ? null : quizId));
  }

  return (
    <main
      className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-5"
      onClick={() => {
        if (openMenuId) setOpenMenuId(null);
      }}
    >
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-foreground">{t("library.title")}</h1>
          <p className="mt-0.5 text-sm tabular-nums text-muted">
            {activeTab === "mine"
              ? t("library.mineCount", { count: totalCount })
              : t("library.communityCount", { count: communityTotal })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setJoinCodeInput("");
              setJoinModalOpen(true);
            }}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            {t("library.joinByCode")}
          </button>
          <button
            type="button"
            onClick={() => {
              setMixValidationError(null);
              setMixModalOpen(true);
            }}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconSparkles className="size-4 text-primary" />
            {t("library.mixExams")}
          </button>
          <Link
            href="/upload"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            <IconPlus className="size-4" />
            {t("nav.createQuiz")}
          </Link>
        </div>
      </header>

      {/* Banner Cần ôn hôm nay (Spaced Repetition) */}
      {dueCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-light/50 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm">
            <span className="inline-flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <IconSparkles className="size-4" />
            </span>
            <div>
              <p className="font-semibold text-foreground">
                {t("library.dueFlashcardsTitle", { count: dueCount })}
              </p>
              <p className="text-xs text-muted">
                {t("library.dueFlashcardsDesc")}
              </p>
            </div>
          </div>
          <Link
            href="/flashcards/due"
            className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            {t("library.reviewNow")}
          </Link>
        </div>
      ) : null}

      {/* 2 Tab chính: Bộ đề của tôi | Thư viện cộng đồng */}
      <div
        role="tablist"
        aria-label={t("library.tabsAria")}
        className="inline-flex rounded-xl border border-border bg-surface p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "mine"}
          onClick={() => {
            setOpenMenuId(null);
            setActiveTab("mine");
          }}
          className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
            activeTab === "mine"
              ? "bg-primary text-primary-foreground"
              : "text-muted hover:text-foreground"
          }`}
        >
          {t("library.tabMine", { count: totalCount })}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "community"}
          onClick={() => {
            setOpenMenuId(null);
            setActiveTab("community");
          }}
          className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
            activeTab === "community"
              ? "bg-primary text-primary-foreground"
              : "text-muted hover:text-foreground"
          }`}
        >
          {t("library.tabCommunity")}
        </button>
      </div>

      {activeTab === "mine" ? (
        <div role="tabpanel" aria-label={t("library.tabMineLabel")} className="space-y-5">
          {/* Thanh tìm kiếm + sắp xếp + chip lọc môn học */}
          <section aria-label={t("library.searchFilterAria")} className="space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 sm:max-w-md">
                <label htmlFor="quiz-search" className="sr-only">
                  {t("library.searchLabel")}
                </label>
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input
                  id="quiz-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("library.searchPlaceholder")}
                  className="h-9 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                />
              </div>

              <div
                role="group"
                aria-label={t("library.sortAria")}
                className="inline-flex self-start rounded-lg border border-border bg-surface p-0.5 sm:self-auto"
              >
                {SORT_OPTIONS.map((opt) => {
                  const active = sortBy === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSortBy(opt.value)}
                      className={`h-8 cursor-pointer rounded-md px-3 text-xs font-medium transition-colors ${
                        active
                          ? "bg-tab-selected text-foreground"
                          : "text-muted hover:text-foreground"
                      }`}
                    >
                      {t(opt.labelKey)}
                    </button>
                  );
                })}
              </div>
            </div>

            {availableSubjects.length > 0 ? (
              <div
                role="group"
                aria-label={t("library.subjectFilterAria")}
                className="flex flex-wrap items-center gap-1.5"
              >
                <button
                  type="button"
                  aria-pressed={selectedSubject === "all"}
                  onClick={() => setSelectedSubject("all")}
                  className={`h-7 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors ${
                    selectedSubject === "all"
                      ? "bg-primary text-primary-foreground"
                      : "border border-border bg-surface text-muted hover:text-foreground"
                  }`}
                >
                  {t("common.all")}
                </button>
                {availableSubjects.map((subj) => {
                  const active = selectedSubject === subj;
                  return (
                    <button
                      key={subj}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedSubject(subj)}
                      className={`h-7 cursor-pointer rounded-full px-3 text-xs font-medium transition-colors ${
                        active
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-surface text-muted hover:text-foreground"
                      }`}
                    >
                      {subj}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>

          {visibilityError ? (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
            >
              {visibilityError.message}
            </div>
          ) : null}

          {deleteError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {deleteError.message}
            </div>
          ) : null}

          {isLoading ? (
            <div role="status" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-xl border border-border bg-surface p-5 space-y-3"
                >
                  <div className="h-4 w-20 animate-pulse rounded bg-foreground/10" />
                  <div className="h-5 w-3/4 animate-pulse rounded bg-foreground/10" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-foreground/5" />
                </div>
              ))}
              <p className="sr-only">{t("library.loadingAria")}</p>
            </div>
          ) : isError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm font-medium text-red-700">
                {t("library.loadErrorTitle")}
              </p>
              <p className="text-sm text-red-700">
                {error?.message ?? t("library.unknownError")}
              </p>
              <button
                type="button"
                onClick={() => void refetch()}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
              >
                <IconRefresh className="size-4" />
                {t("common.retry")}
              </button>
            </div>
          ) : quizzes.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-10 text-center space-y-3">
              <span className="mx-auto inline-flex size-10 items-center justify-center rounded-xl bg-background text-muted">
                <IconBookOpen className="size-5" />
              </span>
              {totalCount === 0 ? (
                <>
                  <p className="text-base font-medium text-foreground">
                    {t("library.emptyTitle")}
                  </p>
                  <p className="mx-auto max-w-md text-sm text-muted">
                    {t("library.emptyDesc")}
                  </p>
                  <div className="pt-1">
                    <Link
                      href="/upload"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
                    >
                      <IconPlus className="size-4" />
                      {t("library.createFirstQuiz")}
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-base font-medium text-foreground">
                    {t("library.emptyFilterTitle")}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedSubject("all");
                    }}
                    className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
                  >
                    {t("library.clearFilter")}
                  </button>
                </>
              )}
            </div>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {quizzes.map((quiz) => {
                const isMenuOpen = openMenuId === quiz.id;
                return (
                  <li
                    key={quiz.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleCardClick(quiz.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleCardClick(quiz.id);
                      }
                    }}
                    className="group relative flex cursor-pointer flex-col justify-between rounded-xl border border-border bg-surface p-5 space-y-3 transition-all hover:border-blue-300 hover:shadow-xs"
                  >
                    {/* Hàng trên: Badge môn học + trạng thái + nút ••• */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5 text-xs">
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
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {quiz.is_public ? t("common.public") : t("common.private")}
                        </span>
                      </div>

                      <div className="relative shrink-0">
                        <button
                          type="button"
                          aria-label={t("library.quizOptionsAria", { title: quiz.title })}
                          aria-expanded={isMenuOpen}
                          onClick={(e) => handleMenuButtonClick(e, quiz.id)}
                          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-item-hover hover:text-foreground"
                        >
                          <IconMoreHorizontal className="size-4" />
                        </button>

                        {isMenuOpen ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-9 z-30 w-48 rounded-xl border border-border bg-surface p-1 shadow-lg"
                          >
                            <Link
                              href={`/editor/${quiz.id}`}
                              onClick={() => setOpenMenuId(null)}
                              className="flex h-9 items-center rounded-lg px-3 text-xs font-medium text-foreground hover:bg-item-hover"
                            >
                              {t("library.editQuestions")}
                            </Link>
                            <button
                              type="button"
                              disabled={isTogglingVisibility}
                              onClick={() => {
                                setOpenMenuId(null);
                                void toggleVisibility({
                                  quizId: quiz.id,
                                  isPublic: !quiz.is_public,
                                }).catch(() => {
                                  // Lỗi hiển thị qua visibilityError
                                });
                              }}
                              className="flex h-9 w-full cursor-pointer items-center rounded-lg px-3 text-left text-xs font-medium text-foreground hover:bg-item-hover disabled:opacity-50"
                            >
                              {quiz.is_public ? t("library.makePrivate") : t("library.makePublic")}
                            </button>
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => {
                                setOpenMenuId(null);
                                void deleteQuiz(quiz.id);
                              }}
                              className="flex h-9 w-full cursor-pointer items-center gap-2 rounded-lg px-3 text-left text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                            >
                              <IconTrash className="size-3.5" />
                              {t("library.deleteQuiz")}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Tên bộ đề */}
                    <h2 className="text-base font-semibold leading-snug text-foreground line-clamp-2 group-hover:text-blue-600 transition-colors">
                      {quiz.title}
                    </h2>

                    {/* Metadata */}
                    <p className="text-xs tabular-nums text-muted">
                      {t("common.questionsCount", { count: quiz.question_count })}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        /* TAB 2: THƯ VIỆN CỘNG ĐỒNG */
        <div
          role="tabpanel"
          aria-label={t("library.tabCommunity")}
          className="space-y-5"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-md">
              <label htmlFor="community-quiz-search" className="sr-only">
                {t("library.communitySearchLabel")}
              </label>
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                id="community-quiz-search"
                type="search"
                value={communitySearch}
                onChange={(e) => setCommunitySearch(e.target.value)}
                placeholder={t("library.communitySearchPlaceholder")}
                className="h-9 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>
            <button
              type="button"
              onClick={() => void refetchCommunity()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 self-start rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover sm:self-auto"
            >
              <IconRefresh className="size-3.5" />
              {t("common.refresh")}
            </button>
          </div>

          {isCommunityLoading ? (
            <div role="status" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="rounded-xl border border-border bg-surface p-5 space-y-3"
                >
                  <div className="h-4 w-24 animate-pulse rounded bg-foreground/10" />
                  <div className="h-5 w-3/4 animate-pulse rounded bg-foreground/10" />
                  <div className="h-4 w-1/2 animate-pulse rounded bg-foreground/5" />
                </div>
              ))}
              <p className="sr-only">{t("library.communityLoadingAria")}</p>
            </div>
          ) : isCommunityError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm font-medium text-red-700">
                {t("library.communityLoadErrorTitle")}
              </p>
              <p className="text-sm text-red-700">
                {communityError?.message ?? t("library.unknownError")}
              </p>
              <button
                type="button"
                onClick={() => void refetchCommunity()}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
              >
                <IconRefresh className="size-4" />
                {t("common.retry")}
              </button>
            </div>
          ) : communityQuizzes.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-10 text-center space-y-2">
              <p className="text-base font-medium text-foreground">
                {t("library.communityEmptyTitle")}
              </p>
              <p className="text-sm text-muted">
                {t("library.communityEmptyDesc")}
              </p>
            </div>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {communityQuizzes.map((quiz) => {
                const isOwner = canManageCommunityQuiz(
                  quiz.owner_id,
                  currentUserId,
                );
                const isMenuOpen = openMenuId === `c-${quiz.id}`;
                return (
                  <li
                    key={quiz.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleCardClick(quiz.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleCardClick(quiz.id);
                      }
                    }}
                    className="group relative flex cursor-pointer flex-col justify-between rounded-xl border border-border bg-surface p-5 space-y-3 transition-all hover:border-blue-300 hover:shadow-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5 text-xs">
                        {quiz.subject_tag ? (
                          <span className="truncate rounded-full bg-primary-light px-2.5 py-0.5 font-medium text-primary">
                            {quiz.subject_tag}
                          </span>
                        ) : (
                          <span className="rounded-full bg-background px-2.5 py-0.5 text-muted">
                            {t("library.communityTag")}
                          </span>
                        )}
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          {t("common.public")}
                        </span>
                      </div>

                      <div className="relative shrink-0">
                        <button
                          type="button"
                          aria-label={t("library.communityOptionsAria", { title: quiz.title })}
                          aria-expanded={isMenuOpen}
                          onClick={(e) => handleMenuButtonClick(e, `c-${quiz.id}`)}
                          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-item-hover hover:text-foreground"
                        >
                          <IconMoreHorizontal className="size-4" />
                        </button>

                        {isMenuOpen ? (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-9 z-30 w-44 rounded-xl border border-border bg-surface p-1 shadow-lg"
                          >
                            <Link
                              href={`/study/${quiz.id}?mode=practice`}
                              onClick={() => setOpenMenuId(null)}
                              className="flex h-9 items-center rounded-lg px-3 text-xs font-medium text-foreground hover:bg-item-hover"
                            >
                              {t("library.practiceNow")}
                            </Link>
                            <Link
                              href={`/study/${quiz.id}/flashcards`}
                              onClick={() => setOpenMenuId(null)}
                              className="flex h-9 items-center rounded-lg px-3 text-xs font-medium text-foreground hover:bg-item-hover"
                            >
                              {t("library.studyFlashcards")}
                            </Link>
                            {isOwner ? (
                              <Link
                                href={`/editor/${quiz.id}`}
                                onClick={() => setOpenMenuId(null)}
                                className="flex h-9 items-center rounded-lg px-3 text-xs font-medium text-foreground hover:bg-item-hover"
                              >
                                {t("library.editQuestions")}
                              </Link>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <h2 className="text-base font-semibold leading-snug text-foreground line-clamp-2 group-hover:text-blue-600 transition-colors">
                      {quiz.title}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                      <span className="tabular-nums">
                        {t("common.questionsCount", { count: quiz.question_count })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <IconUser className="size-3.5 shrink-0" />
                        <span className="truncate">{quiz.author_name}</span>
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Modal Nhập mã bộ đề */}
      {joinModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4"
          onClick={() => setJoinModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="join-modal-title"
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h2 id="join-modal-title" className="text-base font-semibold text-foreground">
                {t("library.joinModalTitle")}
              </h2>
              <p className="text-xs text-muted">
                {t("library.joinModalDesc")}
              </p>
            </div>

            <div className="grid grid-cols-2 rounded-xl border border-border bg-background/60 p-1">
              <button
                type="button"
                onClick={() => {
                  setJoinMode("quiz");
                  setBattleJoinError(null);
                }}
                className={`h-8 cursor-pointer rounded-lg text-xs font-semibold transition-colors ${
                  joinMode === "quiz"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {t("library.joinTabQuiz")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setJoinMode("battle");
                  setBattleJoinError(null);
                }}
                className={`h-8 cursor-pointer rounded-lg text-xs font-semibold transition-colors ${
                  joinMode === "battle"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted hover:text-foreground"
                }`}
              >
                {t("library.joinTabBattle")}
              </button>
            </div>

            {(joinMode === "quiz" ? joinByCodeError?.message : battleJoinError) ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {joinMode === "quiz" ? joinByCodeError?.message : battleJoinError}
              </div>
            ) : null}

            <input
              type="text"
              aria-label={t("library.joinInputAria")}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder={t("library.joinInputPlaceholder")}
              maxLength={12}
              autoFocus
              className="h-11 w-full rounded-xl border border-border-strong bg-background px-4 text-center font-mono text-lg font-bold uppercase tracking-[0.2em] text-foreground placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
            />

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isJoiningByCode}
                onClick={() => setJoinModalOpen(false)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={
                  isJoiningByCode ||
                  isJoiningBattle ||
                  joinCodeInput.trim().length < 4
                }
                onClick={() => void handleConfirmJoin()}
                className="h-9 cursor-pointer rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {isJoiningByCode || isJoiningBattle
                  ? t("library.joining")
                  : joinMode === "battle"
                    ? t("library.enterBattle")
                    : t("library.joinConfirm")}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal Trộn đề thi (Exam Mixer) */}
      {mixModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4"
          onClick={() => setMixModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mix-modal-title"
            className="w-full max-w-lg rounded-2xl border border-border bg-surface p-6 shadow-lg space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h2 id="mix-modal-title" className="text-base font-semibold text-foreground">
                {t("library.mixModalTitle")}
              </h2>
              <p className="text-xs text-muted">
                {t("library.mixModalDesc")}
              </p>
            </div>

            {mixValidationError || mixError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                {mixValidationError ?? mixError?.message}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="mix-quiz-title"
                className="block text-xs font-medium text-foreground"
              >
                {t("library.mixTitleLabel")}
              </label>
              <input
                id="mix-quiz-title"
                type="text"
                value={mixTitle}
                onChange={(e) => setMixTitle(e.target.value)}
                placeholder={t("library.mixTitlePlaceholder")}
                className="h-9 w-full rounded-lg border border-border-strong bg-background px-3 text-sm text-foreground placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-foreground">{t("library.mixSourcesLabel")}</span>
                <span className="tabular-nums text-muted">
                  {t("library.mixTotalPrefix")}{" "}
                  <strong className="text-foreground">{totalMixedQuestions}</strong>{" "}
                  {t("library.questionUnitShort")}
                </span>
              </div>

              {mixableQuizzes.length === 0 ? (
                <p className="rounded-xl border border-border bg-background/50 p-4 text-center text-xs text-muted">
                  {t("library.mixNoSources")}
                </p>
              ) : (
                <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                  {mixableQuizzes.map((q) => {
                    const count = mixCounts[q.id] ?? 0;
                    const checked = count > 0;
                    return (
                      <div
                        key={q.id}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition-colors ${
                          checked
                            ? "border-primary bg-primary-light/40"
                            : "border-border bg-background/40"
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMixSource(q.id, q.question_count)}
                            className="size-4 shrink-0 accent-primary"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-xs font-semibold text-foreground">
                              {q.title}
                            </span>
                            <span className="block text-[11px] tabular-nums text-muted">
                              {t("library.mixMaxCount", { count: q.question_count })}
                            </span>
                          </span>
                        </label>
                        {checked ? (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              max={q.question_count}
                              aria-label={t("library.mixCountAria", { title: q.title })}
                              value={count}
                              onChange={(e) =>
                                updateMixSourceCount(
                                  q.id,
                                  Number(e.target.value),
                                  q.question_count,
                                )
                              }
                              className="h-8 w-16 rounded-lg border border-border-strong bg-surface px-2 text-center text-xs font-semibold tabular-nums text-foreground"
                            />
                            <span className="text-[11px] text-muted">
                              {t("library.questionUnitShort")}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isMixing}
                onClick={() => setMixModalOpen(false)}
                className="h-9 cursor-pointer rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground hover:bg-button-hover"
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={isMixing || selectedMixSources.length === 0}
                onClick={() => void handleConfirmMix()}
                className="h-9 cursor-pointer rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {isMixing
                  ? t("library.mixing")
                  : t("library.mixSubmit", { count: totalMixedQuestions })}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
