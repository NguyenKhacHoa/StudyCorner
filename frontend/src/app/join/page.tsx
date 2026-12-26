"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { IconBookOpen, IconSparkles } from "@/components/ui/Icons";
import { joinBattleRoomApi } from "@/hooks/useBattleRoom";
import { JoinQuizResponseSchema } from "@/hooks/useQuizLibrary";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import { createClient } from "@/lib/supabase/client";

type JoinMode = "quiz" | "battle";

function JoinQuizContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);

  const initialCode = (searchParams.get("code") ?? "").trim().toUpperCase();
  const initialMode: JoinMode =
    searchParams.get("type") === "battle" ? "battle" : "quiz";

  const [mode, setMode] = useState<JoinMode>(initialMode);
  const [code, setCode] = useState<string>(initialCode);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const autoTriedRef = useRef<string | null>(null);

  async function submitCode(rawCode: string, targetMode: JoinMode) {
    const normalized = rawCode.trim().toUpperCase();
    if (normalized.length < 4) {
      setErrorMessage(t("join.invalidCodeLength"));
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      if (targetMode === "battle") {
        const joined = await joinBattleRoomApi(supabase, normalized);
        router.replace(`/battle/${joined.room_code}`);
        return;
      }

      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        "/api/quizzes/join",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ share_code: normalized }),
        },
      );

      if (!response.ok) {
        setErrorMessage(
          parseApiErrorMessage(payload, t("join.quizNotFound")),
        );
        return;
      }

      const parsed = JoinQuizResponseSchema.safeParse(payload);
      if (!parsed.success) {
        setErrorMessage(t("join.invalidResponse"));
        return;
      }

      router.replace(`/quizzes/${parsed.data.quiz_id}`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : t("errors.networkFailed"),
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  useEffect(() => {
    if (initialCode && autoTriedRef.current !== `${initialMode}:${initialCode}`) {
      autoTriedRef.current = `${initialMode}:${initialCode}`;
      void submitCode(initialCode, initialMode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode, initialMode]);

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitCode(code, mode);
  }

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-xs space-y-5">
        <div className="space-y-1.5 text-center">
          <span className="mx-auto inline-flex size-11 items-center justify-center rounded-2xl bg-primary-light text-primary">
            <IconSparkles className="size-5" />
          </span>
          <h1 className="text-lg font-semibold text-foreground">
            {mode === "battle" ? t("join.battleTitle") : t("join.quizTitle")}
          </h1>
          <p className="text-xs text-muted">
            {mode === "battle"
              ? t("join.battleSubtitle")
              : t("join.quizSubtitle")}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t("join.modeTablist")}
          className="grid grid-cols-2 rounded-xl border border-border bg-background/60 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "quiz"}
            onClick={() => {
              setMode("quiz");
              setErrorMessage(null);
            }}
            className={`h-8 cursor-pointer rounded-lg text-xs font-semibold transition-colors ${
              mode === "quiz"
                ? "bg-primary text-primary-foreground"
                : "text-muted hover:text-foreground"
            }`}
          >
            {t("join.tabQuizCode")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "battle"}
            onClick={() => {
              setMode("battle");
              setErrorMessage(null);
            }}
            className={`h-8 cursor-pointer rounded-lg text-xs font-semibold transition-colors ${
              mode === "battle"
                ? "bg-primary text-primary-foreground"
                : "text-muted hover:text-foreground"
            }`}
          >
            {t("join.tabBattleCode")}
          </button>
        </div>

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            {errorMessage}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="join-share-code"
              className="block text-xs font-medium text-foreground"
            >
              {mode === "battle" ? t("join.tabBattleCode") : t("join.tabQuizCode")}
            </label>
            <input
              id="join-share-code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder={t("join.codePlaceholder")}
              maxLength={12}
              autoFocus
              className="h-11 w-full rounded-xl border border-border-strong bg-background px-4 text-center font-mono text-lg font-bold uppercase tracking-[0.2em] text-foreground placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting || code.trim().length < 4}
            className="inline-flex h-10 w-full cursor-pointer items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting
              ? t("join.checkingCode")
              : mode === "battle"
                ? t("join.enterBattle")
                : t("join.openQuiz")}
          </button>
        </form>

        <div className="border-t border-border pt-3 text-center">
          <Link
            href="/quizzes"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-foreground"
          >
            <IconBookOpen className="size-3.5" />
            {t("join.backToLibrary")}
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function JoinQuizPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-[70vh] w-full max-w-md items-center justify-center px-4">
          <div className="h-64 w-full animate-pulse rounded-2xl border border-border bg-surface" />
        </main>
      }
    >
      <JoinQuizContent />
    </Suspense>
  );
}
