import { z } from "zod";
import { fetchWithSupabaseAuth, type SupabaseAuthLike } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";

const DB_NAME = "studycorner_offline_v1";
const DB_VERSION = 1;
const STORE_BUNDLES = "quiz_bundles";
const STORE_QUEUE = "sync_queue";

export const SYNC_QUEUE_EVENT_NAME = "studycorner:sync-queue-updated";

export const OfflineQuizBundleSchema = z.object({
  bundle_version: z.string(),
  quiz: z.object({
    id: z.string().uuid(),
    owner_id: z.string().uuid(),
    title: z.string(),
    subject_tag: z.string().nullable().optional().default(null),
    description: z.string().nullable().optional().default(null),
    mode_default: z.string().optional().default("practice"),
    visibility: z.string().optional().default("private"),
    author_name: z.string().nullable().optional().default(null),
    cheat_sheet_md: z.string().nullable().optional().default(null),
    updated_at: z.string(),
  }),
  questions: z.array(
    z.object({
      id: z.string().uuid(),
      order_index: z.number().int(),
      question_type: z.string(),
      stem: z.string(),
      context_text: z.string().nullable().optional().default(null),
      sub_questions: z.array(z.record(z.string(), z.unknown())).optional().default([]),
      options: z.array(z.record(z.string(), z.unknown())).optional().default([]),
      correct_answers: z.array(z.string()).optional().default([]),
      explanation: z.string().nullable().optional().default(null),
      ai_explanation: z.string().nullable().optional().default(null),
    }),
  ),
  flashcard_reviews: z.array(
    z.object({
      question_id: z.string().uuid(),
      ease_factor: z.number(),
      interval_days: z.number().int(),
      repetitions: z.number().int(),
      next_review_at: z.string().nullable().optional().default(null),
      last_reviewed_at: z.string().nullable().optional().default(null),
    }),
  ),
  annotations: z.array(
    z.object({
      question_id: z.string().uuid(),
      is_bookmarked: z.boolean(),
      note: z.string().nullable().optional().default(null),
      updated_at: z.string().nullable().optional().default(null),
    }),
  ),
});

export type OfflineQuizBundle = z.infer<typeof OfflineQuizBundleSchema>;

export interface StoredQuizBundle extends OfflineQuizBundle {
  quiz_id: string;
  saved_at: string;
}

export type OfflineSyncEvent =
  | {
      client_event_id: string;
      type: "flashcard_review";
      question_id: string;
      quiz_id: string;
      rating: "again" | "hard" | "good" | "easy";
      reviewed_at: string;
    }
  | {
      client_event_id: string;
      type: "focus_session";
      quiz_id: string | null;
      duration_minutes: number;
      mode: "pomodoro" | "custom";
      completed_at: string;
    }
  | {
      client_event_id: string;
      type: "annotation";
      question_id: string;
      quiz_id: string | null;
      is_bookmarked?: boolean;
      note?: string | null;
      updated_at: string;
    };

export const BatchSyncResponseSchema = z.object({
  synced_count: z.number().int().min(0),
  skipped_duplicates: z.number().int().min(0),
  processed_event_ids: z.array(z.string()),
  errors: z.array(z.string()),
  server_time: z.string(),
});
export type BatchSyncResponse = z.infer<typeof BatchSyncResponseSchema>;

// Fallback in-memory storage cho môi trường SSR / Vitest khi không có indexedDB
const memoryBundles = new Map<string, StoredQuizBundle>();
const memoryQueue = new Map<string, OfflineSyncEvent>();

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function notifyQueueChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(SYNC_QUEUE_EVENT_NAME));
  }
}

export function generateClientEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_BUNDLES)) {
        db.createObjectStore(STORE_BUNDLES, { keyPath: "quiz_id" });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "client_event_id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

export async function saveQuizBundle(bundle: OfflineQuizBundle): Promise<StoredQuizBundle> {
  const record: StoredQuizBundle = {
    ...bundle,
    quiz_id: bundle.quiz.id,
    saved_at: new Date().toISOString(),
  };
  if (!hasIndexedDb()) {
    memoryBundles.set(record.quiz_id, record);
    return record;
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BUNDLES, "readwrite");
    tx.objectStore(STORE_BUNDLES).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save quiz bundle"));
  });
}

export async function getQuizBundle(quizId: string): Promise<StoredQuizBundle | null> {
  if (!hasIndexedDb()) {
    return memoryBundles.get(quizId) ?? null;
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BUNDLES, "readonly");
    const req = tx.objectStore(STORE_BUNDLES).get(quizId);
    req.onsuccess = () => resolve((req.result as StoredQuizBundle | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Failed to read quiz bundle"));
  });
}

export async function deleteQuizBundle(quizId: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryBundles.delete(quizId);
    return;
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BUNDLES, "readwrite");
    tx.objectStore(STORE_BUNDLES).delete(quizId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to delete quiz bundle"));
  });
}

export async function enqueueSyncEvent(event: OfflineSyncEvent): Promise<void> {
  if (!hasIndexedDb()) {
    memoryQueue.set(event.client_event_id, event);
    notifyQueueChanged();
    return;
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).put(event);
    tx.oncomplete = () => {
      notifyQueueChanged();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error("Failed to enqueue sync event"));
  });
}

export async function listSyncEvents(): Promise<OfflineSyncEvent[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryQueue.values());
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readonly");
    const req = tx.objectStore(STORE_QUEUE).getAll();
    req.onsuccess = () => resolve((req.result as OfflineSyncEvent[] | undefined) ?? []);
    req.onerror = () => reject(req.error ?? new Error("Failed to list sync queue"));
  });
}

export async function removeSyncEvents(eventIds: readonly string[]): Promise<void> {
  if (eventIds.length === 0) return;
  if (!hasIndexedDb()) {
    for (const id of eventIds) {
      memoryQueue.delete(id);
    }
    notifyQueueChanged();
    return;
  }
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    const store = tx.objectStore(STORE_QUEUE);
    for (const id of eventIds) {
      store.delete(id);
    }
    tx.oncomplete = () => {
      notifyQueueChanged();
      resolve();
    };
    tx.onerror = () => reject(tx.error ?? new Error("Failed to remove sync events"));
  });
}

export async function clearOfflineStorageForTests(): Promise<void> {
  memoryBundles.clear();
  memoryQueue.clear();
}

export async function downloadOfflineQuizBundle(
  supabase: SupabaseAuthLike,
  quizId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<StoredQuizBundle> {
  const { response, payload } = await fetchWithSupabaseAuth(
    supabase,
    `/api/quizzes/${encodeURIComponent(quizId)}/offline-bundle`,
    {},
    fetchImpl,
  );
  if (!response.ok) {
    throw new Error(
      parseApiErrorMessage(payload, "Không thể tải gói dữ liệu học Offline."),
    );
  }
  const parsed = OfflineQuizBundleSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Dữ liệu gói Offline không khớp schema chuẩn.");
  }
  return saveQuizBundle(parsed.data);
}

export async function flushOfflineSyncQueue(
  supabase: SupabaseAuthLike,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  syncedCount: number;
  skippedDuplicates: number;
  remainingCount: number;
}> {
  const events = await listSyncEvents();
  if (events.length === 0) {
    return { syncedCount: 0, skippedDuplicates: 0, remainingCount: 0 };
  }

  const flashcard_reviews = events
    .filter((e) => e.type === "flashcard_review")
    .map((e) => ({
      client_event_id: e.client_event_id,
      question_id: e.question_id,
      quiz_id: e.quiz_id,
      rating: e.rating,
      reviewed_at: e.reviewed_at,
    }));

  const focus_sessions = events
    .filter((e) => e.type === "focus_session")
    .map((e) => ({
      client_event_id: e.client_event_id,
      quiz_id: e.quiz_id,
      duration_minutes: e.duration_minutes,
      mode: e.mode,
      completed_at: e.completed_at,
    }));

  const annotations = events
    .filter((e) => e.type === "annotation")
    .map((e) => ({
      client_event_id: e.client_event_id,
      question_id: e.question_id,
      quiz_id: e.quiz_id,
      is_bookmarked: e.is_bookmarked,
      note: e.note,
      updated_at: e.updated_at,
    }));

  const { response, payload } = await fetchWithSupabaseAuth(
    supabase,
    "/api/sync/batch",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        flashcard_reviews,
        focus_sessions,
        annotations,
      }),
    },
    fetchImpl,
  );

  if (!response.ok) {
    throw new Error(
      parseApiErrorMessage(payload, "Không thể đồng bộ dữ liệu offline."),
    );
  }

  const parsed = BatchSyncResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Phản hồi đồng bộ batch không hợp lệ.");
  }

  await removeSyncEvents(parsed.data.processed_event_ids);
  const remaining = await listSyncEvents();
  return {
    syncedCount: parsed.data.synced_count,
    skippedDuplicates: parsed.data.skipped_duplicates,
    remainingCount: remaining.length,
  };
}
