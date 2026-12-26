"use client";

import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconMessageSquare, IconStar } from "@/components/ui/Icons";

interface QuestionAnnotationControlsProps {
  questionId: string;
  isBookmarked: boolean;
  note: string | null | undefined;
  isSaving?: boolean;
  onToggleBookmark: (questionId: string) => Promise<unknown> | void;
  onSaveNote: (questionId: string, note: string) => Promise<unknown> | void;
}

export function QuestionAnnotationControls({
  questionId,
  isBookmarked,
  note,
  isSaving = false,
  onToggleBookmark,
  onSaveNote,
}: QuestionAnnotationControlsProps) {
  const { t } = useTranslation();
  const [noteOpen, setNoteOpen] = useState(false);
  const [draftNote, setDraftNote] = useState(note ?? "");
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setDraftNote(note ?? "");
  }, [note, questionId]);

  async function handleSave() {
    await onSaveNote(questionId, draftNote);
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 1800);
  }

  const hasNote = Boolean(note && note.trim().length > 0);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={isSaving}
          aria-pressed={isBookmarked}
          onClick={() => void onToggleBookmark(questionId)}
          className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors disabled:opacity-50 ${
            isBookmarked
              ? "border-amber-300 bg-amber-50 text-amber-700"
              : "border-border-strong bg-surface text-muted hover:text-foreground hover:bg-button-hover"
          }`}
        >
          <IconStar filled={isBookmarked} className="size-3.5" />
          {isBookmarked ? t("annotations.bookmarked") : t("annotations.bookmark")}
        </button>

        <button
          type="button"
          aria-expanded={noteOpen}
          onClick={() => setNoteOpen((prev) => !prev)}
          className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
            hasNote || noteOpen
              ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
              : "border-border-strong bg-surface text-muted hover:text-foreground hover:bg-button-hover"
          }`}
        >
          <IconMessageSquare className="size-3.5" />
          {hasNote ? t("annotations.noteHasContent") : t("annotations.personalNote")}
        </button>
      </div>

      {noteOpen ? (
        <div className="rounded-xl border border-border bg-background/70 p-3 space-y-2">
          <textarea
            rows={2}
            maxLength={2000}
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            placeholder={t("annotations.notePlaceholder")}
            className="w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-xs leading-relaxed text-foreground placeholder:text-muted outline-hidden focus:border-focus focus:ring-2 focus:ring-focus"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] tabular-nums text-muted">
              {t("annotations.charCount", { count: draftNote.length })}
              {savedFeedback ? ` · ${t("annotations.saved")}` : ""}
            </span>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSave()}
              className="inline-flex h-7 cursor-pointer items-center rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {t("annotations.saveNote")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
