"use client";

import { useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/quiz-player-utils";

export interface UseQuizTimerOptions {
  /** Tổng thời gian (giây). Null nếu không giới hạn thời gian. */
  durationSeconds: number | null;
  /** Thời điểm bắt đầu ISO (dùng để đồng bộ lại chính xác khi reload trang). */
  startedAtIso: string | null;
  /** Bật đếm ngược hay không (ví dụ: đang làm Exam Mode và chưa nộp bài). */
  enabled: boolean;
  /** Callback tự động nộp bài khi hết giờ. */
  onExpire: () => void;
}

export function computeRemainingSeconds(
  durationSeconds: number | null,
  startedAtIso: string | null,
  nowMs: number = Date.now(),
): number | null {
  if (durationSeconds === null || durationSeconds <= 0) {
    return null;
  }
  if (!startedAtIso) {
    return durationSeconds;
  }
  const startedMs = Date.parse(startedAtIso);
  if (Number.isNaN(startedMs)) {
    return durationSeconds;
  }
  const elapsedSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  return Math.max(0, durationSeconds - elapsedSeconds);
}

export function useQuizTimer({
  durationSeconds,
  startedAtIso,
  enabled,
  onExpire,
}: UseQuizTimerOptions) {
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(() =>
    computeRemainingSeconds(durationSeconds, startedAtIso),
  );
  const expiredFiredRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    expiredFiredRef.current = false;
    setRemainingSeconds(computeRemainingSeconds(durationSeconds, startedAtIso));
  }, [durationSeconds, startedAtIso, enabled]);

  useEffect(() => {
    if (!enabled || durationSeconds === null || durationSeconds <= 0) {
      return;
    }

    const tick = () => {
      const next = computeRemainingSeconds(durationSeconds, startedAtIso);
      setRemainingSeconds(next);
      if (next !== null && next <= 0 && !expiredFiredRef.current) {
        expiredFiredRef.current = true;
        onExpireRef.current();
      }
    };

    tick();
    const timerId = window.setInterval(tick, 1000);
    return () => window.clearInterval(timerId);
  }, [enabled, durationSeconds, startedAtIso]);

  return {
    remainingSeconds,
    formattedTime:
      remainingSeconds !== null ? formatDuration(remainingSeconds) : null,
    isExpired: remainingSeconds !== null && remainingSeconds <= 0,
    isLowTime: remainingSeconds !== null && remainingSeconds > 0 && remainingSeconds <= 60,
  };
}
