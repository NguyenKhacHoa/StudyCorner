import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  formatPomodoroClock,
  POMODORO_PRESETS,
} from "@/components/PomodoroWidget";
import type { SupabaseAuthLike } from "@/lib/api-client";
import {
  clearOfflineStorageForTests,
  enqueueSyncEvent,
  flushOfflineSyncQueue,
  listSyncEvents,
} from "@/lib/offlineDb";

function makeSupabaseMock(): SupabaseAuthLike {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: "token-1", user: { id: "user-1" } } },
        error: null,
      }),
      refreshSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: "token-2", user: { id: "user-1" } } },
        error: null,
      }),
    },
  };
}

describe("Pomodoro presets and clock formatting", () => {
  it("provides 25/5, 50/10, 15/3 presets and formats MM:SS cleanly", () => {
    expect(POMODORO_PRESETS.map((p) => p.label)).toEqual([
      "25 / 5",
      "50 / 10",
      "15 / 3",
    ]);
    expect(formatPomodoroClock(25 * 60)).toBe("25:00");
    expect(formatPomodoroClock(50 * 60)).toBe("50:00");
    expect(formatPomodoroClock(65)).toBe("01:05");
    expect(formatPomodoroClock(0)).toBe("00:00");
  });
});

describe("Offline Sync Queue — Enqueue offline & Flush online", () => {
  beforeEach(async () => {
    await clearOfflineStorageForTests();
  });

  it("queues flashcard review & focus session while offline and clears them on sync", async () => {
    await enqueueSyncEvent({
      client_event_id: "evt-fc-1",
      type: "flashcard_review",
      question_id: "11111111-1111-4111-8111-111111111111",
      quiz_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      rating: "good",
      reviewed_at: "2026-12-26T17:00:00Z",
    });
    await enqueueSyncEvent({
      client_event_id: "evt-pomo-1",
      type: "focus_session",
      quiz_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      duration_minutes: 25,
      mode: "pomodoro",
      completed_at: "2026-12-26T17:25:00Z",
    });

    const queued = await listSyncEvents();
    expect(queued).toHaveLength(2);

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          synced_count: 2,
          skipped_duplicates: 0,
          processed_event_ids: ["evt-fc-1", "evt-pomo-1"],
          errors: [],
          server_time: "2026-12-26T17:30:00Z",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const result = await flushOfflineSyncQueue(makeSupabaseMock(), fetchMock);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.syncedCount).toBe(2);
    expect(result.remainingCount).toBe(0);
    expect(await listSyncEvents()).toHaveLength(0);
  });
});
