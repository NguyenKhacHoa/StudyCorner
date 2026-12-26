"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { setAppLanguage, type SupportedLanguage } from "@/lib/i18n";

export type ThemeChoice = "light" | "dark" | "system";

export function getNextThemeChoice(current: string | undefined): ThemeChoice {
  if (current === "light") return "dark";
  if (current === "dark") return "system";
  return "light";
}

function SunIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
    </svg>
  );
}

function MonitorIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8m-4-4v4" />
    </svg>
  );
}

/**
 * Hàng điều khiển siêu gọn đặt tại chân Sidebar (VI | EN + nút chuyển Theme).
 */
export function SidebarPreferencesBar() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const currentLang: SupportedLanguage = i18n.language === "en" ? "en" : "vi";
  const currentTheme: ThemeChoice =
    mounted && (theme === "light" || theme === "dark" || theme === "system")
      ? theme
      : "system";

  const themeLabel =
    currentTheme === "light"
      ? t("common.themeLight")
      : currentTheme === "dark"
        ? t("common.themeDark")
        : t("common.themeSystem");

  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/60 px-2 py-1.5">
      {/* Segmented pill VI | EN */}
      <div
        role="group"
        aria-label={t("common.languageLabel")}
        className="inline-flex rounded-lg bg-surface p-0.5 border border-border"
      >
        {(["vi", "en"] as const).map((lang) => {
          const active = currentLang === lang;
          return (
            <button
              key={lang}
              type="button"
              aria-pressed={active}
              onClick={() => setAppLanguage(lang)}
              className={`h-6 cursor-pointer rounded-md px-2 text-[11px] font-semibold uppercase transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "text-muted hover:text-foreground"
              }`}
            >
              {lang}
            </button>
          );
        })}
      </div>

      {/* Nút xoay vòng 3 chế độ Theme: Sáng -> Tối -> Hệ thống */}
      <button
        type="button"
        aria-label={`${t("common.themeLabel")}: ${themeLabel}`}
        title={`${t("common.themeLabel")}: ${themeLabel}`}
        onClick={() => setTheme(getNextThemeChoice(currentTheme))}
        className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-button-hover"
      >
        {currentTheme === "light" ? (
          <SunIcon />
        ) : currentTheme === "dark" ? (
          <MoonIcon />
        ) : (
          <MonitorIcon />
        )}
        <span className="truncate max-w-[78px]">{themeLabel}</span>
      </button>
    </div>
  );
}

/**
 * Card đầy đủ cho trang /profile (Giao diện & Ngôn ngữ).
 */
export function ProfilePreferencesCard() {
  const { t, i18n } = useTranslation();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const currentLang: SupportedLanguage = i18n.language === "en" ? "en" : "vi";
  const currentTheme: ThemeChoice =
    mounted && (theme === "light" || theme === "dark" || theme === "system")
      ? theme
      : "system";

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">
          {t("common.appearanceSectionTitle")}
        </h2>
        <p className="text-xs text-muted">
          {t("common.appearanceSectionDesc")}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">
            {t("common.themeLabel")}
          </p>
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-background/60 p-1">
            {(
              [
                { id: "light", label: t("common.themeLight"), icon: <SunIcon /> },
                { id: "dark", label: t("common.themeDark"), icon: <MoonIcon /> },
                { id: "system", label: t("common.themeSystem"), icon: <MonitorIcon /> },
              ] as const
            ).map((opt) => {
              const active = currentTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTheme(opt.id)}
                  className={`inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {opt.icon}
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">
            {t("common.languageLabel")}
          </p>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-background/60 p-1">
            {(
              [
                { id: "vi", label: t("common.langVi") },
                { id: "en", label: t("common.langEn") },
              ] as const
            ).map((opt) => {
              const active = currentLang === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAppLanguage(opt.id)}
                  className={`inline-flex h-9 cursor-pointer items-center justify-center rounded-lg px-3 text-xs font-medium transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
