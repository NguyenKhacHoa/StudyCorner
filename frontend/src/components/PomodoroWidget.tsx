"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { enqueueSyncEvent, generateClientEventId } from "@/lib/offlineDb";
import { createClient } from "@/lib/supabase/client";

export interface PomodoroPreset {
  id: "25_5" | "50_10" | "15_3";
  label: string;
  focusMinutes: number;
  breakMinutes: number;
}

export const POMODORO_PRESETS: readonly PomodoroPreset[] = [
  { id: "25_5", label: "25 / 5", focusMinutes: 25, breakMinutes: 5 },
  { id: "50_10", label: "50 / 10", focusMinutes: 50, breakMinutes: 10 },
  { id: "15_3", label: "15 / 3", focusMinutes: 15, breakMinutes: 3 },
];

export type PomodoroPhase = "focus" | "break";

export function formatPomodoroClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export interface PomodoroWidgetProps {
  quizId?: string | null;
  onSessionCompleted?: (durationMinutes: number) => void;
}

export function PomodoroWidget({
  quizId = null,
  onSessionCompleted,
}: PomodoroWidgetProps) {
  const { t } = useTranslation();
  const supabase = useMemo(() => createClient(), []);
  const [preset, setPreset] = useState<PomodoroPreset>(POMODORO_PRESETS[0]!);
  const [phase, setPhase] = useState<PomodoroPhase>("focus");
  const [secondsLeft, setSecondsLeft] = useState<number>(
    POMODORO_PRESETS[0]!.focusMinutes * 60,
  );
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [open, setOpen] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const completingRef = useRef<boolean>(false);

  async function recordFocusCompletion(durationMinutes: number) {
    const clientEventId = generateClientEventId();
    const completedAt = new Date().toISOString();
    onSessionCompleted?.(durationMinutes);

    const isOffline =
      typeof navigator !== "undefined" && navigator.onLine === false;

    if (isOffline) {
      await enqueueSyncEvent({
        client_event_id: clientEventId,
        type: "focus_session",
        quiz_id: quizId,
        duration_minutes: durationMinutes,
        mode: "pomodoro",
        completed_at: completedAt,
      });
      setNotice(t("pomodoro.savedOffline", { minutes: durationMinutes }));
      return;
    }

    try {
      const { response } = await fetchWithSupabaseAuth(
        supabase,
        "/api/focus/sessions",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            duration_minutes: durationMinutes,
            quiz_id: quizId,
            mode: "pomodoro",
            client_event_id: clientEventId,
            completed_at: completedAt,
          }),
        },
      );
      if (!response.ok) {
        throw new Error("API error");
      }
      setNotice(t("pomodoro.recorded", { minutes: durationMinutes }));
    } catch {
      await enqueueSyncEvent({
        client_event_id: clientEventId,
        type: "focus_session",
        quiz_id: quizId,
        duration_minutes: durationMinutes,
        mode: "pomodoro",
        completed_at: completedAt,
      });
      setNotice(t("pomodoro.queuedForSync", { minutes: durationMinutes }));
    }
  }

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  useEffect(() => {
    if (secondsLeft !== 0 || !isRunning || completingRef.current) return;
    completingRef.current = true;
    setIsRunning(false);

    if (phase === "focus") {
      void recordFocusCompletion(preset.focusMinutes).finally(() => {
        setPhase("break");
        setSecondsLeft(preset.breakMinutes * 60);
        completingRef.current = false;
      });
    } else {
      setNotice(t("pomodoro.breakOver"));
      setPhase("focus");
      setSecondsLeft(preset.focusMinutes * 60);
      completingRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, isRunning, phase, preset]);

  function handleSelectPreset(next: PomodoroPreset) {
    setPreset(next);
    setPhase("focus");
    setIsRunning(false);
    setSecondsLeft(next.focusMinutes * 60);
    setNotice(null);
  }

  function handleReset() {
    setIsRunning(false);
    setSecondsLeft(
      (phase === "focus" ? preset.focusMinutes : preset.breakMinutes) * 60,
    );
    setNotice(null);
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={t("pomodoro.ariaTrigger")}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold tabular-nums transition-colors ${
          isRunning
            ? phase === "focus"
              ? "border-rose-300 bg-rose-50 text-rose-700"
              : "border-emerald-300 bg-emerald-50 text-emerald-700"
            : "border-border-strong bg-surface text-foreground hover:bg-button-hover"
        }`}
      >
        <span aria-hidden="true">{phase === "focus" ? "🍅" : "☕"}</span>
        <span>{formatPomodoroClock(secondsLeft)}</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={t("pomodoro.ariaDialog")}
          className="absolute right-0 top-10 z-40 w-64 rounded-2xl border border-border bg-surface p-4 shadow-lg space-y-3"
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground">
              {phase === "focus" ? t("pomodoro.focusPhase") : t("pomodoro.breakPhase")}
            </span>
            <span className="rounded-full bg-background px-2 py-0.5 text-[11px] text-muted">
              {t("pomodoro.presetUnit", { label: preset.label })}
            </span>
          </div>

          <p className="text-center font-mono text-3xl font-bold tabular-nums text-foreground">
            {formatPomodoroClock(secondsLeft)}
          </p>

          <div className="grid grid-cols-3 gap-1.5">
            {POMODORO_PRESETS.map((p) => {
              const active = p.id === preset.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPreset(p)}
                  className={`h-7 cursor-pointer rounded-lg border text-[11px] font-medium transition-colors ${
                    active
                      ? "border-primary bg-primary-light text-primary"
                      : "border-border bg-background text-muted hover:text-foreground"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setIsRunning((prev) => !prev);
              }}
              className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {isRunning ? t("pomodoro.pause") : t("pomodoro.start")}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-8 cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-surface px-3 text-xs font-medium text-foreground hover:bg-button-hover"
            >
              {t("pomodoro.reset")}
            </button>
          </div>

          {notice ? (
            <p
              role="status"
              className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800"
            >
              {notice}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
