"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { MathContent } from "@/components/MathContent";
import {
  IconClock,
  IconCopy,
  IconRefresh,
  IconSparkles,
  IconUser,
} from "@/components/ui/Icons";
import {
  canShowBattleHostControls,
  isMultiSelectBattleQuestion,
  isShortAnswerBattleQuestion,
  useBattleRoom,
} from "@/hooks/useBattleRoom";

const OPTION_ACCENTS = [
  "border-blue-200 hover:border-blue-400 hover:bg-blue-50/50 dark:border-blue-900/60 dark:hover:border-blue-500 dark:hover:bg-blue-950/30",
  "border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50/50 dark:border-emerald-900/60 dark:hover:border-emerald-500 dark:hover:bg-emerald-950/30",
  "border-amber-200 hover:border-amber-400 hover:bg-amber-50/50 dark:border-amber-900/60 dark:hover:border-amber-500 dark:hover:bg-amber-950/30",
  "border-violet-200 hover:border-violet-400 hover:bg-violet-50/50 dark:border-violet-900/60 dark:hover:border-violet-500 dark:hover:bg-violet-950/30",
];

export default function BattleRoomPage() {
  const { t } = useTranslation();
  const params = useParams<{ roomCode: string }>();
  const roomCode = typeof params?.roomCode === "string" ? params.roomCode.toUpperCase() : "";

  const {
    room,
    isLoading,
    isError,
    error,
    refetch,
    startBattle,
    isStarting,
    startError,
    nextQuestion,
    isAdvancing,
    nextError,
    submitAnswer,
    isSubmittingAnswer,
    lastAnswerResult,
    answerError,
    resetAnswerResult,
  } = useBattleRoom(roomCode);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [selectedMulti, setSelectedMulti] = useState<string[]>([]);
  const [shortAnswerText, setShortAnswerText] = useState<string>("");
  const [submittedLocal, setSubmittedLocal] = useState<boolean>(false);
  const [remainingMs, setRemainingMs] = useState<number>(0);

  const currentQuestionId = room?.current_question?.id ?? null;

  // Reset local inputs when moving to a new question
  useEffect(() => {
    setSelectedOption(null);
    setSelectedMulti([]);
    setShortAnswerText("");
    setSubmittedLocal(false);
    resetAnswerResult();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQuestionId]);

  // Smooth countdown timer from server's question_started_at
  useEffect(() => {
    if (!room || room.status !== "in_progress" || !room.question_started_at) {
      setRemainingMs(0);
      return;
    }
    const startedMs = new Date(room.question_started_at).getTime();
    const limitMs = room.time_per_question_sec * 1000;
    const tick = () => {
      const elapsed = Math.max(0, Date.now() - startedMs);
      setRemainingMs(Math.max(0, limitMs - elapsed));
    };
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [room?.status, room?.question_started_at, room?.time_per_question_sec]);

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleCopyLink() {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/battle/${encodeURIComponent(roomCode)}`,
      );
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handlePickSingle(optionId: string) {
    if (!room?.current_question || submittedLocal || room.has_answered_current) {
      return;
    }
    setSelectedOption(optionId);
    setSubmittedLocal(true);
    try {
      await submitAnswer({
        questionId: room.current_question.id,
        selectedAnswer: optionId,
      });
    } catch {
      // Lỗi hiển thị qua answerError
    }
  }

  function handleToggleMulti(optionId: string) {
    if (submittedLocal || room?.has_answered_current) return;
    setSelectedMulti((prev) =>
      prev.includes(optionId)
        ? prev.filter((id) => id !== optionId)
        : [...prev, optionId],
    );
  }

  async function handleSubmitMulti() {
    if (
      !room?.current_question ||
      submittedLocal ||
      room.has_answered_current ||
      selectedMulti.length === 0
    ) {
      return;
    }
    setSubmittedLocal(true);
    try {
      await submitAnswer({
        questionId: room.current_question.id,
        selectedAnswer: selectedMulti,
      });
    } catch {
      // Lỗi hiển thị qua answerError
    }
  }

  async function handleSubmitShortAnswer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = shortAnswerText.trim();
    if (
      !room?.current_question ||
      submittedLocal ||
      room.has_answered_current ||
      !trimmed
    ) {
      return;
    }
    setSubmittedLocal(true);
    try {
      await submitAnswer({
        questionId: room.current_question.id,
        selectedAnswer: trimmed,
      });
    } catch {
      // Lỗi hiển thị qua answerError
    }
  }

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-5xl px-4 py-8 space-y-5">
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-surface" />
        <div className="h-80 animate-pulse rounded-2xl border border-border bg-surface" />
      </main>
    );
  }

  if (isError || !room) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-10 space-y-4">
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-6 space-y-3 dark:border-red-900/60 dark:bg-red-950/40"
        >
          <p className="text-base font-semibold text-red-700 dark:text-red-300">
            {t("battle.cannotJoinTitle")}
          </p>
          <p className="text-sm text-red-700 dark:text-red-300">
            {error?.message ?? t("battle.roomNotFound")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground"
            >
              <IconRefresh className="size-4" />
              {t("common.retry")}
            </button>
            <Link
              href="/quizzes"
              className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              {t("nav.library")}
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const isHost = canShowBattleHostControls(room);
  const timeLimitMs = room.time_per_question_sec * 1000;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct = timeLimitMs > 0 ? Math.round((remainingMs / timeLimitMs) * 100) : 0;
  const isLocked =
    submittedLocal ||
    room.has_answered_current ||
    isSubmittingAnswer ||
    remainingMs === 0;
  const isLastQuestion = room.current_question_index + 1 >= room.total_questions;

  const isMulti = room.current_question
    ? isMultiSelectBattleQuestion(room.current_question.question_type)
    : false;
  const isShort = room.current_question
    ? isShortAnswerBattleQuestion(room.current_question.question_type)
    : false;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 space-y-6">
      {/* Header phòng đấu */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              <IconSparkles className="size-3.5" />
              {t("battle.badge")}
            </span>
            <span className="font-mono text-xs font-bold tracking-wider text-muted">
              {room.room_code}
            </span>
          </div>
          <h1 className="mt-1 truncate text-lg font-semibold text-foreground">
            {room.quiz_title}
          </h1>
        </div>

        <Link
          href={`/quizzes/${room.quiz_id}`}
          className="inline-flex h-9 items-center rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-medium text-foreground hover:bg-button-hover"
        >
          {t("battle.backToQuiz")}
        </Link>
      </header>

      {/* TRẠNG THÁI 1: SẢNH CHỜ (WAITING) */}
      {room.status === "waiting" ? (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-border bg-surface p-6 text-center space-y-5 lg:col-span-5">
            <div className="space-y-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                {t("battle.roomCodeLabel")}
              </p>
              <p className="font-mono text-4xl font-extrabold tracking-[0.25em] text-blue-600 dark:text-blue-400">
                {room.room_code}
              </p>
              <p className="text-xs text-muted">
                {t("common.questionsCount", { count: room.total_questions })} · {room.time_per_question_sec}s
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <IconCopy className="size-3.5" />
                {copiedCode ? t("battle.copiedCode") : t("battle.copyCode")}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-medium text-foreground hover:bg-button-hover"
              >
                <IconCopy className="size-3.5" />
                {copiedLink ? t("battle.copiedLink") : t("battle.copyLink")}
              </button>
            </div>

            {startError ? (
              <p role="alert" className="text-xs text-red-700 dark:text-red-300">
                {startError.message}
              </p>
            ) : null}

            <div className="border-t border-border pt-4">
              {isHost ? (
                <button
                  type="button"
                  disabled={isStarting}
                  onClick={() => {
                    void startBattle().catch(() => {
                      // Lỗi hiển thị qua startError
                    });
                  }}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 disabled:opacity-60"
                >
                  {isStarting ? t("battle.startingMatch") : t("battle.startMatch")}
                </button>
              ) : (
                <p className="rounded-xl bg-background/70 px-4 py-3 text-xs font-medium text-muted">
                  {t("battle.waitingHost")}
                </p>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-6 space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                {t("battle.playersTitle", { count: room.participants.length })}
              </h2>
              <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                <span className="size-2 animate-pulse rounded-full bg-emerald-500" />
                Realtime
              </span>
            </div>

            <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {room.participants.map((p) => (
                <li
                  key={p.user_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/50 px-3.5 py-2.5 text-sm"
                >
                  <span className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
                    <IconUser className="size-4 shrink-0 text-muted" />
                    <span className="truncate">{p.display_name}</span>
                  </span>
                  {p.is_host ? (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      {t("battle.hostBadge")}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* TRẠNG THÁI 2: ĐANG THI (IN_PROGRESS) */}
      {room.status === "in_progress" && room.current_question ? (
        <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <div className="rounded-2xl border border-border bg-surface p-6 space-y-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                {room.current_question_index + 1} / {room.total_questions}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                  remainingSec <= 5
                    ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                    : "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                }`}
              >
                <IconClock className="size-3.5" />
                {remainingSec}s
              </span>
            </div>

            {/* Thanh đếm ngược mượt */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-foreground/10">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  remainingSec <= 5 ? "bg-rose-500" : "bg-blue-600"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <MathContent
              content={room.current_question.stem}
              className="text-base font-medium leading-relaxed text-foreground"
            />

            {answerError ? (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {answerError.message}
              </div>
            ) : null}

            {/* UI theo loại câu hỏi */}
            {isShort ? (
              <form onSubmit={handleSubmitShortAnswer} className="space-y-3">
                <input
                  type="text"
                  autoFocus
                  disabled={isLocked}
                  value={shortAnswerText}
                  onChange={(e) => setShortAnswerText(e.target.value)}
                  placeholder={t("battle.shortAnswerPlaceholder")}
                  className="h-12 w-full rounded-xl border-2 border-border-strong bg-background px-4 text-base text-foreground placeholder:text-muted outline-hidden focus:border-primary focus:ring-2 focus:ring-focus disabled:opacity-60"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isLocked || !shortAnswerText.trim()}
                    className="inline-flex h-10 cursor-pointer items-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSubmittingAnswer
                      ? t("battle.submittingAnswer")
                      : t("battle.submitAnswer")}
                  </button>
                </div>
              </form>
            ) : isMulti ? (
              <div className="space-y-3">
                <p className="text-xs font-medium text-muted">
                  {t("battle.multiSelectHint")}
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {room.current_question.options.map((opt, idx) => {
                    const checked = selectedMulti.includes(opt.id);
                    const isRevealedCorrect =
                      lastAnswerResult?.correct_answers.includes(opt.id) ?? false;
                    const isRevealedWrong =
                      checked && lastAnswerResult && !isRevealedCorrect;

                    let cardStyle =
                      OPTION_ACCENTS[idx % OPTION_ACCENTS.length] + " bg-surface";
                    if (isRevealedCorrect) {
                      cardStyle =
                        "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40";
                    } else if (isRevealedWrong) {
                      cardStyle =
                        "border-rose-500 bg-rose-50 dark:bg-rose-950/40";
                    } else if (checked) {
                      cardStyle =
                        "border-blue-500 bg-blue-50 dark:bg-blue-950/40";
                    }

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="checkbox"
                        aria-checked={checked}
                        disabled={isLocked}
                        onClick={() => handleToggleMulti(opt.id)}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 text-left transition-all disabled:cursor-not-allowed ${cardStyle}`}
                      >
                        <span
                          className={`inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                            checked
                              ? "bg-blue-600 text-white"
                              : "bg-foreground/10 text-foreground"
                          }`}
                        >
                          {opt.label}
                        </span>
                        <MathContent
                          content={opt.content}
                          className="min-w-0 flex-1 text-sm text-foreground"
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isLocked || selectedMulti.length === 0}
                    onClick={() => void handleSubmitMulti()}
                    className="inline-flex h-10 cursor-pointer items-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isSubmittingAnswer
                      ? t("battle.submittingAnswer")
                      : t("battle.submitAnswer")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {room.current_question.options.map((opt, idx) => {
                  const picked = selectedOption === opt.id;
                  const isRevealedCorrect =
                    lastAnswerResult?.correct_answers.includes(opt.id) ?? false;
                  const isRevealedWrong =
                    picked && lastAnswerResult && !lastAnswerResult.is_correct;

                  let cardStyle =
                    OPTION_ACCENTS[idx % OPTION_ACCENTS.length] + " bg-surface";
                  if (isRevealedCorrect) {
                    cardStyle =
                      "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40";
                  } else if (isRevealedWrong) {
                    cardStyle =
                      "border-rose-500 bg-rose-50 dark:bg-rose-950/40";
                  } else if (picked) {
                    cardStyle =
                      "border-blue-500 bg-blue-50 dark:bg-blue-950/40";
                  }

                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isLocked}
                      onClick={() => void handlePickSingle(opt.id)}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border-2 p-4 text-left transition-all disabled:cursor-not-allowed ${cardStyle}`}
                    >
                      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-foreground/10 text-xs font-bold text-foreground">
                        {opt.label}
                      </span>
                      <MathContent
                        content={opt.content}
                        className="min-w-0 flex-1 text-sm text-foreground"
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {lastAnswerResult ? (
              <div
                role="status"
                className={`rounded-xl border px-4 py-3 text-sm font-medium ${
                  lastAnswerResult.is_correct
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300"
                }`}
              >
                {lastAnswerResult.is_correct
                  ? t("battle.correctFeedback", {
                      points: lastAnswerResult.points_earned,
                    })
                  : t("battle.wrongFeedback", {
                      answers: lastAnswerResult.correct_answers.join(", "),
                    })}
              </div>
            ) : room.has_answered_current ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300">
                {t("battle.alreadyAnswered")}
              </div>
            ) : null}

            {/* Nút điều khiển của Host */}
            {isHost ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <span className="text-xs tabular-nums text-muted">
                  {t("battle.answeredProgress", {
                    answered: room.answered_count_current,
                    total: room.participants.length,
                  })}
                </span>
                {nextError ? (
                  <span className="text-xs text-red-700 dark:text-red-300">
                    {nextError.message}
                  </span>
                ) : null}
                <button
                  type="button"
                  disabled={isAdvancing}
                  onClick={() => {
                    void nextQuestion().catch(() => {
                      // Lỗi hiển thị qua nextError
                    });
                  }}
                  className="inline-flex h-10 cursor-pointer items-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {isAdvancing
                    ? "..."
                    : isLastQuestion
                      ? t("battle.finishMatch")
                      : t("battle.nextQuestion")}
                </button>
              </div>
            ) : null}
          </div>

          {/* Bảng xếp hạng mini */}
          <aside className="rounded-2xl border border-border bg-surface p-5 space-y-3 lg:col-span-4">
            <h2 className="text-sm font-semibold text-foreground">
              {t("battle.leaderboardTitle")}
            </h2>
            <ol className="space-y-2">
              {room.participants.map((p, idx) => (
                <li
                  key={p.user_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/50 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-light font-bold tabular-nums text-primary">
                      {idx + 1}
                    </span>
                    <span className="truncate font-medium text-foreground">
                      {p.display_name}
                    </span>
                  </div>
                  <span className="shrink-0 font-bold tabular-nums text-foreground">
                    {p.score.toLocaleString("vi-VN")} {t("battle.pointsUnit")}
                  </span>
                </li>
              ))}
            </ol>
          </aside>
        </section>
      ) : null}

      {/* TRẠNG THÁI 3: BẢNG VÀNG (FINISHED) */}
      {room.status === "finished" ? (
        <section className="rounded-2xl border border-border bg-surface p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-1">
            <h2 className="text-2xl font-bold text-foreground">
              {t("battle.podiumTitle")}
            </h2>
            <p className="text-sm text-muted">{t("battle.podiumSubtitle")}</p>
          </div>

          {room.participants.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {room.participants.slice(0, 3).map((p, idx) => {
                const medalStyles = [
                  "border-amber-300 bg-amber-50/80 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200",
                  "border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200",
                  "border-orange-200 bg-orange-50/70 text-orange-900 dark:border-orange-800/60 dark:bg-orange-950/40 dark:text-orange-200",
                ];
                return (
                  <div
                    key={p.user_id}
                    className={`rounded-2xl border-2 p-5 text-center space-y-1.5 ${medalStyles[idx]}`}
                  >
                    <p className="text-xs font-bold uppercase tracking-wide">
                      #{idx + 1}
                    </p>
                    <p className="truncate text-base font-bold">{p.display_name}</p>
                    <p className="text-2xl font-extrabold tabular-nums">
                      {p.score.toLocaleString("vi-VN")} {t("battle.pointsUnit")}
                    </p>
                    <p className="text-xs opacity-80 tabular-nums">
                      {p.correct_count}/{room.total_questions}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-background/60 text-xs font-medium text-muted">
                <tr>
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Player</th>
                  <th className="px-4 py-3">Correct</th>
                  <th className="px-4 py-3 text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {room.participants.map((p, idx) => (
                  <tr key={p.user_id}>
                    <td className="px-4 py-3 font-semibold tabular-nums">#{idx + 1}</td>
                    <td className="px-4 py-3 font-medium text-foreground">
                      {p.display_name}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-muted">
                      {p.correct_count}/{room.total_questions}
                    </td>
                    <td className="px-4 py-3 text-right font-bold tabular-nums text-foreground">
                      {p.score.toLocaleString("vi-VN")} {t("battle.pointsUnit")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex justify-center gap-3">
            <Link
              href={`/quizzes/${room.quiz_id}`}
              className="inline-flex h-10 items-center rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              {t("battle.backToQuiz")}
            </Link>
            <Link
              href="/quizzes"
              className="inline-flex h-10 items-center rounded-xl border border-border-strong bg-surface px-5 text-sm font-medium text-foreground hover:bg-button-hover"
            >
              {t("nav.library")}
            </Link>
          </div>
        </section>
      ) : null}
    </main>
  );
}
