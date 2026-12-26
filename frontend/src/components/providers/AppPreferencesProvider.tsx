"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import { useEffect, type ReactNode } from "react";
import { I18nextProvider } from "react-i18next";
import i18n, { readStoredLanguage, setAppLanguage } from "@/lib/i18n";

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}

export function I18nProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const stored = readStoredLanguage();
    if (i18n.language !== stored) {
      setAppLanguage(stored);
    } else {
      document.documentElement.lang = stored;
    }
  }, []);

  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
