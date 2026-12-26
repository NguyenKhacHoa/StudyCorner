"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  flushOfflineSyncQueue,
  listSyncEvents,
  SYNC_QUEUE_EVENT_NAME,
} from "@/lib/offlineDb";
import { createClient } from "@/lib/supabase/client";

export function OfflineSyncBanner() {
  const { t } = useTranslation();
  const supabase = useMemo(() => createClient(), []);
  const [isOffline, setIsOffline] = useState<boolean>(false);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [syncToast, setSyncToast] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function refreshCount() {
      const items = await listSyncEvents().catch(() => []);
      if (mounted) setPendingCount(items.length);
    }

    async function tryFlush() {
      const items = await listSyncEvents().catch(() => []);
      if (items.length === 0) return;
      try {
        const res = await flushOfflineSyncQueue(supabase);
        if (!mounted) return;
        setPendingCount(res.remainingCount);
        if (res.syncedCount > 0) {
          setSyncToast(t("offline.syncedToast", { count: res.syncedCount }));
          window.setTimeout(() => {
            if (mounted) setSyncToast(null);
          }, 4000);
        }
      } catch {
        // Giữ nguyên hàng đợi để thử lại lần sau khi mạng ổn định
      }
    }

    const initialOffline =
      typeof navigator !== "undefined" && navigator.onLine === false;
    setIsOffline(initialOffline);
    void refreshCount();
    if (!initialOffline) {
      void tryFlush();
    }

    const handleOffline = () => {
      setIsOffline(true);
      void refreshCount();
    };
    const handleOnline = () => {
      setIsOffline(false);
      void tryFlush();
    };
    const handleQueueUpdate = () => {
      void refreshCount();
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    window.addEventListener(SYNC_QUEUE_EVENT_NAME, handleQueueUpdate);

    return () => {
      mounted = false;
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener(SYNC_QUEUE_EVENT_NAME, handleQueueUpdate);
    };
  }, [supabase]);

  if (!isOffline && !syncToast) {
    return null;
  }

  return (
    <div className="w-full space-y-1">
      {isOffline ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900"
        >
          <span>{t("offline.banner")}</span>
          {pendingCount > 0 ? (
            <span className="rounded-full bg-amber-200/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums dark:bg-amber-900/60 dark:text-amber-200">
              {t("offline.pendingCount", { count: pendingCount })}
            </span>
          ) : null}
        </div>
      ) : null}

      {syncToast ? (
        <div
          role="status"
          className="flex items-center justify-center border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800"
        >
          {syncToast}
        </div>
      ) : null}
    </div>
  );
}
