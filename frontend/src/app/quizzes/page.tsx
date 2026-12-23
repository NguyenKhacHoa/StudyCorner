"use client";

import Link from "next/link";
import {
  IconBookOpen,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconUser,
} from "@/components/ui/Icons";
import {
  canManageCommunityQuiz,
  useQuizLibrary,
  type QuizLibrarySort,
} from "@/hooks/useQuizLibrary";

const SORT_OPTIONS: { value: QuizLibrarySort; label: string }[] = [
  { value: "newest", label: "Mới nhất" },
  { value: "question_count", label: "Nhiều câu nhất" },
];

export default function QuizzesLibraryPage() {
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
  } = useQuizLibrary();

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold text-foreground">
            Thư viện bộ đề
          </h1>
          <p className="mt-0.5 text-sm tabular-nums text-muted">
            {activeTab === "mine"
              ? `${totalCount} bộ đề của bạn`
              : `${communityTotal} bộ đề công khai từ cộng đồng`}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link
            href="/history"
            className="inline-flex h-9 items-center rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            Lịch sử & Câu sai
          </Link>
          <Link
            href="/upload"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            <IconPlus className="size-4" />
            Tải tài liệu mới
          </Link>
        </div>
      </header>

      {/* 2 Tab chính: Bộ đề của tôi | Thư viện cộng đồng */}
      <div
        role="tablist"
        aria-label="Phân loại thư viện bộ đề"
        className="inline-flex rounded-xl border border-border bg-surface p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "mine"}
          onClick={() => setActiveTab("mine")}
          className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
            activeTab === "mine"
              ? "bg-primary text-primary-foreground"
              : "text-muted hover:text-foreground"
          }`}
        >
          Bộ đề của tôi ({totalCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "community"}
          onClick={() => setActiveTab("community")}
          className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors ${
            activeTab === "community"
              ? "bg-primary text-primary-foreground"
              : "text-muted hover:text-foreground"
          }`}
        >
          Thư viện cộng đồng
        </button>
      </div>

      {activeTab === "mine" ? (
        <div role="tabpanel" aria-label="Bộ đề của tôi" className="space-y-5">
          {/* Thanh tìm kiếm + sắp xếp + chip lọc môn học */}
          <section aria-label="Tìm kiếm và lọc bộ đề" className="space-y-3">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 sm:max-w-md">
                <label htmlFor="quiz-search" className="sr-only">
                  Tìm theo tên bộ đề
                </label>
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                <input
                  id="quiz-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo tên bộ đề..."
                  className="h-9 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
                />
              </div>

              <div
                role="group"
                aria-label="Sắp xếp bộ đề"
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
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {availableSubjects.length > 0 ? (
              <div
                role="group"
                aria-label="Lọc theo môn học"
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
                  Tất cả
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
            <div role="status" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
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
              <p className="sr-only">Đang tải thư viện bộ đề...</p>
            </div>
          ) : isError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm font-medium text-red-700">
                Không thể tải danh sách bộ đề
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
          ) : quizzes.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-10 text-center space-y-3">
              <span className="mx-auto inline-flex size-10 items-center justify-center rounded-xl bg-background text-muted">
                <IconBookOpen className="size-5" />
              </span>
              {totalCount === 0 ? (
                <>
                  <p className="text-base font-medium text-foreground">
                    Bạn chưa có bộ đề nào
                  </p>
                  <p className="mx-auto max-w-md text-sm text-muted">
                    Tải lên tệp PDF, Word (.docx) hoặc ảnh đề thi để AI tự động bóc
                    tách thành bộ câu hỏi ôn tập.
                  </p>
                  <div className="pt-1">
                    <Link
                      href="/upload"
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                    >
                      <IconPlus className="size-4" />
                      Tải tài liệu đầu tiên
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-base font-medium text-foreground">
                    Không tìm thấy bộ đề phù hợp
                  </p>
                  <p className="text-sm text-muted">
                    Thử đổi từ khóa tìm kiếm hoặc bỏ bộ lọc môn học.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedSubject("all");
                    }}
                    className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
                  >
                    Xóa bộ lọc
                  </button>
                </>
              )}
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {quizzes.map((quiz) => (
                <li
                  key={quiz.id}
                  className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5 space-y-4 transition-colors hover:border-border-strong"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {quiz.subject_tag ? (
                          <span className="truncate rounded-full bg-primary-light px-2.5 py-0.5 font-medium text-primary">
                            {quiz.subject_tag}
                          </span>
                        ) : (
                          <span className="text-muted">Chưa phân môn</span>
                        )}
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            quiz.is_public
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-zinc-100 text-zinc-600"
                          }`}
                        >
                          {quiz.is_public ? "Công khai" : "Riêng tư"}
                        </span>
                      </div>
                      <span className="shrink-0 tabular-nums text-muted">
                        {quiz.question_count} câu
                      </span>
                    </div>

                    <h2 className="text-base font-semibold leading-snug text-foreground line-clamp-2">
                      {quiz.title}
                    </h2>

                    {quiz.description ? (
                      <p className="text-sm text-muted line-clamp-2">
                        {quiz.description}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2 border-t border-border pt-3">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/study/${quiz.id}`}
                        className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                      >
                        Làm bài
                      </Link>
                      <Link
                        href={`/editor/${quiz.id}`}
                        className="inline-flex h-9 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                      >
                        Sửa
                      </Link>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void deleteQuiz(quiz.id)}
                        aria-label={`Xóa bộ đề ${quiz.title}`}
                        className="inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-rose-500/10 hover:text-rose-700 disabled:opacity-50"
                      >
                        <IconTrash className="size-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isTogglingVisibility}
                      onClick={() => {
                        void toggleVisibility({
                          quizId: quiz.id,
                          isPublic: !quiz.is_public,
                        }).catch(() => {
                          // Lỗi đã hiển thị qua visibilityError
                        });
                      }}
                      className={`h-8 w-full cursor-pointer rounded-lg border text-xs font-medium transition-colors disabled:opacity-50 ${
                        quiz.is_public
                          ? "border-emerald-200 bg-emerald-50/60 text-emerald-800 hover:bg-emerald-50"
                          : "border-border-strong bg-background/60 text-muted hover:text-foreground hover:bg-button-hover"
                      }`}
                    >
                      {quiz.is_public ? "Chuyển về Riêng tư" : "Công khai lên cộng đồng"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        /* TAB 2: THƯ VIỆN CỘNG ĐỒNG */
        <div
          role="tabpanel"
          aria-label="Thư viện cộng đồng"
          className="space-y-5"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:max-w-md">
              <label htmlFor="community-quiz-search" className="sr-only">
                Tìm kiếm bộ đề cộng đồng
              </label>
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                id="community-quiz-search"
                type="search"
                value={communitySearch}
                onChange={(e) => setCommunitySearch(e.target.value)}
                placeholder="Tìm theo tên bộ đề, môn học hoặc tác giả..."
                className="h-9 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
              />
            </div>
            <button
              type="button"
              onClick={() => void refetchCommunity()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 self-start rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-button-hover sm:self-auto"
            >
              <IconRefresh className="size-3.5" />
              Làm mới
            </button>
          </div>

          {isCommunityLoading ? (
            <div role="status" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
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
              <p className="sr-only">Đang tải Thư viện cộng đồng...</p>
            </div>
          ) : isCommunityError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <p className="text-sm font-medium text-red-700">
                Không thể tải Thư viện cộng đồng
              </p>
              <p className="text-sm text-red-700">
                {communityError?.message ?? "Lỗi không xác định."}
              </p>
              <button
                type="button"
                onClick={() => void refetchCommunity()}
                className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
              >
                <IconRefresh className="size-4" />
                Thử lại
              </button>
            </div>
          ) : communityQuizzes.length === 0 ? (
            <div className="rounded-xl border border-border bg-surface p-10 text-center space-y-2">
              <p className="text-base font-medium text-foreground">
                Chưa có bộ đề công khai nào
              </p>
              <p className="text-sm text-muted">
                Hãy là người đầu tiên chia sẻ bộ đề của bạn lên Thư viện cộng đồng.
              </p>
            </div>
          ) : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {communityQuizzes.map((quiz) => {
                const isOwner = canManageCommunityQuiz(
                  quiz.owner_id,
                  currentUserId,
                );
                return (
                  <li
                    key={quiz.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-surface p-5 space-y-4 transition-colors hover:border-border-strong"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        {quiz.subject_tag ? (
                          <span className="truncate rounded-full bg-primary-light px-2.5 py-0.5 font-medium text-primary">
                            {quiz.subject_tag}
                          </span>
                        ) : (
                          <span className="text-muted">Cộng đồng</span>
                        )}
                        <span className="shrink-0 tabular-nums text-muted">
                          {quiz.question_count} câu
                        </span>
                      </div>

                      <h2 className="text-base font-semibold leading-snug text-foreground line-clamp-2">
                        {quiz.title}
                      </h2>

                      {quiz.description ? (
                        <p className="text-sm text-muted line-clamp-2">
                          {quiz.description}
                        </p>
                      ) : null}

                      <p className="flex items-center gap-1.5 text-xs text-muted">
                        <IconUser className="size-3.5 shrink-0" />
                        <span className="truncate">{quiz.author_name}</span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 border-t border-border pt-3">
                      <Link
                        href={`/study/${quiz.id}`}
                        className="inline-flex h-9 flex-1 items-center justify-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
                      >
                        Làm bài ngay
                      </Link>
                      {isOwner ? (
                        <Link
                          href={`/editor/${quiz.id}`}
                          className="inline-flex h-9 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
                        >
                          Sửa
                        </Link>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </main>
  );
}
