import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "@/locales/en.json";
import vi from "@/locales/vi.json";

export const LANGUAGE_STORAGE_KEY = "studycorner_lang";
export type SupportedLanguage = "vi" | "en";

export const resources = {
  vi: { translation: vi },
  en: { translation: en },
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: "vi",
    fallbackLng: "vi",
    interpolation: {
      escapeValue: false,
    },
  });
}

export function setAppLanguage(lang: SupportedLanguage): void {
  void i18n.changeLanguage(lang);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
    } catch {
      // ignore storage quota/privacy errors
    }
    document.documentElement.lang = lang;
  }
}

export function readStoredLanguage(): SupportedLanguage {
  if (typeof window === "undefined") return "vi";
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return raw === "en" ? "en" : "vi";
  } catch {
    return "vi";
  }
}

export default i18n;
