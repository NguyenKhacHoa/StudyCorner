"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { CommunityMnemonicsBox } from "@/components/CommunityMnemonicsBox";
import { MathContent } from "@/components/MathContent";
import { PomodoroWidget } from "@/components/PomodoroWidget";
import { QuestionAnnotationControls } from "@/components/QuestionAnnotationControls";
import {
  IconCheckCircle,
  IconRefresh,
  IconSparkles,
} from "@/components/ui/Icons";
import { useAnnotations } from "@/hooks/useAnnotations";
import { useFlashcards } from "@/hooks/useFlashcards";
import {
  resolveFlashcardShortcut,
  type FlashcardRating,
} from "@/lib/flashcard-utils";
import { formatDisplayOptions } from "@/lib/quiz-player-utils";

const RATING_BUTTONS = [
  {
    rating: "again",
    shortcut: "1",
    labelKey: "flashcards.again",
    sublabelKey: "flashcards.againSub",
    className:
      "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100",
  },
  {
    rating: "hard",
    shortcut: "2",
    labelKey: "flashcards.hard",
    sublabelKey: "flashcards.hardSub",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100",
  },
  {
    rating: "good",
    shortcut: "3",
    labelKey: "flashcards.good",
    sublabelKey: "flashcards.goodSub",
    className:
      "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100",
  },
  {
    rating: "easy",
    shortcut: "4",
    labelKey: "flashcards.easy",
    sublabelKey: "flashcards.easySub",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100",
  },
] as const satisfies readonly {
  rating: FlashcardRating;
  shortcut: string;
  labelKey: "flashcards.again" | "flashcards.hard" | "flashcards.good" | "flashcards.easy";
  sublabelKey: "flashcards.againSub" | "flashcards.hardSub" | "flashcards.goodSub" | "flashcards.easySub";
  className: string;
}[];

export function FlashcardPlayer({ quizId }: { quizId?: string }) {
  const { t } = useTranslation();
  const fc = useFlashcards(quizId);
  const activeQuizId = fc.currentCard?.quiz_id ?? quizId ?? null;
  const annotations = useAnnotations(activeQuizId);

  useEffect(() => {
    if (!fc.currentCard || fc.isCompleted) {
      return;
    }
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const isTypingInInput = Boolean(
        tag === "input" || tag === "textarea" || target?.isContentEditable,
      );

      const action = resolveFlashcardShortcut(e, {
        isFlipped: fc.isFlipped,
        isSubmitting: fc.isSubmittingReview,
        isTypingInInput,
      });

      if (action.type === "none") {
        return;
      }
      e.preventDefault();
      if (action.type === "flip") {
        fc.flipCard();
      } else if (action.type === "rate") {
        fc.rateCurrentCard(action.rating);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [fc]);

  if (fc.isLoading) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 space-y-5">
        <div className="h-6 w-52 animate-pulse rounded-lg bg-foreground/10" />
        <div
          role="status"
          className="h-80 animate-pulse rounded-2xl border border-border bg-surface"
        >
          <span className="sr-only">{t("flashcards.loadingCards")}</span>
        </div>
      </main>
    );
  }

  if (fc.isError) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 space-y-5">
        <h1 className="text-xl font-semibold text-foreground">
          {t("flashcards.reviewHeading")}
        </h1>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
        >
          <p className="text-sm font-medium text-red-700">
            {t("flashcards.loadErrorTitle")}
          </p>
          <p className="text-sm text-red-700">
            {fc.error?.message ?? t("flashcards.unknownError")}
          </p>
          <button
            type="button"
            onClick={() => void fc.refetch()}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
          >
            <IconRefresh className="size-4" />
            {t("common.retry")}
          </button>
        </div>
      </main>
    );
  }

  if (fc.queue.length === 0 || fc.isCompleted) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 space-y-6">
        <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-4">
          <span className="mx-auto inline-flex size-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <IconCheckCircle className="size-6" />
          </span>
          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-foreground">
              {fc.isCompleted
                ? t("flashcards.completedTitle")
                : t("flashcards.emptyTitle")}
            </h1>
            <p className="text-sm text-muted">
              {fc.isCompleted
                ? t("flashcards.completedDesc", { count: fc.reviewedCount })
                : t("flashcards.emptyDesc")}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            {quizId ? (
              <Link
                href={`/study/${quizId}`}
                className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                {t("flashcards.takeQuizCta")}
              </Link>
            ) : null}
            <Link
              href="/quizzes"
              className="inline-flex h-10 items-center rounded-xl border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
            >
              {t("flashcards.backToLibrary")}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const card = fc.currentCard!;
  const isMcq =
    card.question_type !== "short_answer" &&
    card.question_type !== "long_answer" &&
    card.options.length > 0;
  const displayOptions = isMcq ? formatDisplayOptions(card.options) : [];
  const progressPct = Math.round(
    (Math.min(fc.currentIndex, fc.queue.length) * 100) /
      Math.max(fc.queue.length, 1),
  );

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:py-8 space-y-5">
      {/* Header tiến độ */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-sm font-semibold text-foreground sm:text-base">
              {t("flashcards.headerTitle", { title: card.quiz_title })}
            </h1>
            <span className="inline-flex rounded-full bg-primary-light px-2.5 py-0.5 text-[11px] font-medium text-primary">
              {card.is_new
                ? t("flashcards.newCardBadge")
                : t("flashcards.reviewCountBadge", { count: card.repetitions })}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium tabular-nums text-muted">
              {t("flashcards.cardProgress", {
                current: fc.currentIndex + 1,
                total: fc.queue.length,
              })}
            </span>
            <div className="h-1.5 max-w-xs flex-1 overflow-hidden rounded-full bg-foreground/10">
              <div
                className="h-1.5 rounded-full bg-primary transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <PomodoroWidget quizId={quizId ?? card.quiz_id} />
          {isMcq ? (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-background px-2.5 py-1.5 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={fc.showMcqOptions}
                onChange={(e) => fc.setShowMcqOptions(e.target.checked)}
                className="size-3.5 accent-primary"
              />
              {t("flashcards.showMcqOptions")}
            </label>
          ) : null}
          <Link
            href={quizId ? `/quizzes/${quizId}` : "/quizzes"}
            className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            ← {t("common.back")}
          </Link>
        </div>
      </header>

      {fc.reviewError ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {fc.reviewError.message}
        </div>
      ) : null}

      {/* Thẻ Flashcard lật mượt */}
      <section
        aria-label={t("flashcards.cardAria")}
        className="rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-xs transition-all"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border pb-3 text-xs text-muted">
          <span className="font-medium text-foreground">
            {fc.isFlipped ? t("flashcards.backLabel") : t("flashcards.frontLabel")}
          </span>
          <span className="rounded-md bg-background px-2 py-0.5 font-medium">
            {t(`questionTypes.${card.question_type}`)}
          </span>
        </div>

        <div className="flex flex-wrap items-start gap-2 pt-3">
          <QuestionAnnotationControls
            questionId={card.question_id}
            isBookmarked={Boolean(
              annotations.annotationsMap[card.question_id]?.is_bookmarked,
            )}
            note={annotations.annotationsMap[card.question_id]?.note}
            isSaving={annotations.isSaving}
            onToggleBookmark={annotations.toggleBookmark}
            onSaveNote={annotations.saveNote}
          />
          {fc.isFlipped ? (
            <CommunityMnemonicsBox questionId={card.question_id} />
          ) : null}
        </div>

        {/* MẶT TRƯỚC */}
        <div
          role="button"
          tabIndex={0}
          onClick={fc.flipCard}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              fc.flipCard();
            }
          }}
          className="min-h-[220px] cursor-pointer py-6 space-y-4 outline-hidden"
        >
          {card.question_type === "long_answer" && card.context_text?.trim() ? (
            <div className="rounded-xl border border-primary/20 bg-primary-light/30 p-3.5 text-sm">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-primary">
                {t("flashcards.contextLabel")}
              </p>
              <MathContent content={card.context_text} className="text-sm text-foreground" />
            </div>
          ) : null}

          <MathContent
            content={card.stem}
            className="text-lg font-medium leading-relaxed text-foreground"
          />

          {card.image_url ? (
            <img
              src={card.image_url}
              alt={t("flashcards.cardImageAlt")}
              className="max-h-60 rounded-xl border border-border object-contain"
            />
          ) : null}

          {isMcq && fc.showMcqOptions ? (
            <ul className="space-y-2 pt-2">
              {displayOptions.map((opt) => (
                <li
                  key={opt.id}
                  className="flex items-start gap-2 rounded-xl border border-border bg-background/60 px-3.5 py-2.5 text-sm text-foreground"
                >
                  <span className="font-semibold">{opt.display_label}.</span>
                  <MathContent content={opt.content} className="min-w-0 flex-1" />
                </li>
              ))}
            </ul>
          ) : null}

          {card.question_type === "long_answer" && card.sub_questions.length > 0 ? (
            <ul className="space-y-2 pt-1 text-sm text-foreground">
              {card.sub_questions.map((sq) => (
                <li key={sq.label} className="rounded-lg bg-background/60 px-3 py-2">
                  <span className="mr-1.5 font-semibold text-primary">{sq.label})</span>
                  <MathContent content={sq.prompt} className="inline text-sm" />
                </li>
              ))}
            </ul>
          ) : null}

          {!fc.isFlipped ? (
            <p className="pt-4 text-center text-xs text-muted">
              {t("flashcards.flipHintPrefix")}{" "}
              <kbd className="rounded border border-border-strong bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                Space
              </kbd>{" "}
              {t("flashcards.flipHintSuffix")}
            </p>
          ) : null}
        </div>

        {/* MẶT SAU */}
        {fc.isFlipped ? (
          <div className="border-t border-border pt-5 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                {t("flashcards.correctAnswerLabel")}
              </p>
              {card.question_type === "long_answer" &&
              card.sub_questions.length > 0 ? (
                <ul className="space-y-2 text-sm text-emerald-950">
                  {card.sub_questions.map((sq) => (
                    <li key={`ans-${sq.label}`}>
                      <span className="font-semibold">{sq.label}) </span>
                      <MathContent
                        content={sq.answer || t("flashcards.noSampleAnswer")}
                        className="inline text-sm"
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-sm font-medium text-emerald-950 space-y-1">
                  {card.correct_answers.length > 0 ? (
                    card.correct_answers.map((ans, idx) => {
                      const matched = displayOptions.find((o) => o.id === ans);
                      const text = matched
                        ? `${matched.display_label}. ${matched.content}`
                        : ans;
                      return (
                        <MathContent
                          key={`${ans}-${idx}`}
                          content={text}
                          className="text-sm"
                        />
                      );
                    })
                  ) : (
                    <span>{t("flashcards.noAnswer")}</span>
                  )}
                </div>
              )}
            </div>

            {card.explanation ? (
              <div className="rounded-xl border border-primary/20 bg-primary-light/40 p-4 space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                  <IconSparkles className="size-3.5" />
                  {t("flashcards.shortExplanation")}
                </p>
                <MathContent
                  content={card.explanation}
                  className="text-sm text-foreground"
                />
              </div>
            ) : null}

            {/* 4 nút đánh giá mức nhớ SM-2 */}
            <div className="space-y-2 pt-2">
              <p className="text-center text-xs font-medium text-muted">
                {t("flashcards.ratePrompt")}
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {RATING_BUTTONS.map((btn) => {
                  const preview = card.preview_intervals[btn.rating] ?? "";
                  return (
                    <button
                      key={btn.rating}
                      type="button"
                      disabled={fc.isSubmittingReview}
                      onClick={() => fc.rateCurrentCard(btn.rating)}
                      className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border px-3 py-3 text-center transition-colors disabled:opacity-50 ${btn.className}`}
                    >
                      <span className="text-sm font-semibold">
                        {btn.shortcut}. {t(btn.labelKey)}
                      </span>
                      <span className="text-[11px] opacity-80">
                        {preview || t(btn.sublabelKey)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="border-t border-border pt-4 text-center">
            <button
              type="button"
              onClick={fc.flipCard}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-xl bg-blue-600 px-6 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              {t("flashcards.flipButton")}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
