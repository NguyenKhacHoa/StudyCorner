"use client";

import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { IconSparkles, IconTrash } from "@/components/ui/Icons";
import { useMnemonics } from "@/hooks/useMnemonics";

export interface CommunityMnemonicsBoxProps {
  questionId: string;
  /** Chỉ cho phép đăng mẹo mới trên bộ đề public hoặc unlisted. */
  allowCommunityPost?: boolean;
}

export function CommunityMnemonicsBox({
  questionId,
  allowCommunityPost = true,
}: CommunityMnemonicsBoxProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const {
    items,
    isLoading,
    addMnemonic,
    isAdding,
    addError,
    toggleUpvote,
    isUpvoting,
    deleteMnemonic,
    isDeleting,
  } = useMnemonics(questionId, open);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft.trim()) return;
    try {
      await addMnemonic(draft);
      setDraft("");
    } catch {
      // Lỗi hiển thị qua addError
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
          open
            ? "border-blue-300 bg-blue-50 text-blue-700"
            : "border-border bg-surface text-muted hover:text-foreground"
        }`}
      >
        <IconSparkles className="size-3.5" />
        {t("mnemonics.toggleLabel")}
        {open && !isLoading ? ` (${items.length})` : ""}
      </button>

      {open ? (
        <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-3 space-y-3 dark:border-blue-900/60 dark:bg-blue-950/30">
          {isLoading ? (
            <p className="text-xs text-muted">{t("mnemonics.loading")}</p>
          ) : items.length === 0 ? (
            <p className="text-xs text-muted">{t("mnemonics.empty")}</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-2.5 rounded-lg border border-border bg-surface p-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="whitespace-pre-wrap leading-relaxed text-foreground">
                      {item.content}
                    </p>
                    <p className="text-[11px] text-muted">
                      {t("mnemonics.byAuthor", { author: item.author_name })}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={isUpvoting}
                      aria-pressed={item.has_upvoted}
                      onClick={() => {
                        void toggleUpvote(item.id).catch(() => {
                          // ignore transient error
                        });
                      }}
                      className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold tabular-nums transition-colors ${
                        item.has_upvoted
                          ? "border-blue-400 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                          : "border-border-strong bg-surface text-muted hover:text-foreground"
                      }`}
                    >
                      <span aria-hidden="true">👍</span>
                      {item.upvotes_count}
                    </button>
                    {item.is_owner ? (
                      <button
                        type="button"
                        disabled={isDeleting}
                        aria-label={t("mnemonics.deleteMine")}
                        onClick={() => {
                          void deleteMnemonic(item.id).catch(() => {
                            // ignore
                          });
                        }}
                        className="inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <IconTrash className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {allowCommunityPost ? (
            <form onSubmit={handleSubmit} className="space-y-2">
              {addError ? (
                <p role="alert" className="text-[11px] text-red-700 dark:text-red-300">
                  {addError.message}
                </p>
              ) : null}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={500}
                  placeholder={t("mnemonics.placeholder")}
                  className="h-8 flex-1 rounded-lg border border-border-strong bg-surface px-2.5 text-xs text-foreground placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
                />
                <button
                  type="submit"
                  disabled={isAdding || draft.trim().length < 3}
                  className="inline-flex h-8 shrink-0 cursor-pointer items-center rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {isAdding ? t("mnemonics.submitting") : t("mnemonics.submit")}
                </button>
              </div>
            </form>
          ) : (
            <p className="text-[11px] text-muted">
              {t("mnemonics.privateNotice")}
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
