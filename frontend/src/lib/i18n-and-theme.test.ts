import { describe, expect, it, vi } from "vitest";
import { getNextThemeChoice } from "@/components/PreferencesControls";
import i18n, {
  LANGUAGE_STORAGE_KEY,
  setAppLanguage,
} from "@/lib/i18n";
import en from "@/locales/en.json";
import viLocale from "@/locales/vi.json";

function collectDeepKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectDeepKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe("i18next Locale Parity (vi.json vs en.json)", () => {
  it("has 100% matching nested keys between vi.json and en.json", () => {
    const viKeys = collectDeepKeys(viLocale);
    const enKeys = collectDeepKeys(en);
    expect(viKeys).toEqual(enKeys);
    expect(viKeys.length).toBeGreaterThan(50);
  });

  it("switches language vi <-> en, updates Sidebar/Dashboard labels, and persists to localStorage", async () => {
    const storageMap = new Map<string, string>();
    const originalWindow = globalThis.window;
    const mockLocalStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
    };
    const mockDocument = { documentElement: { lang: "vi" } };

    vi.stubGlobal("window", { localStorage: mockLocalStorage });
    vi.stubGlobal("document", mockDocument);

    try {
      setAppLanguage("en");
      await i18n.changeLanguage("en");
      expect(i18n.t("nav.home")).toBe("Home");
      expect(i18n.t("nav.library")).toBe("Quiz Library");
      expect(i18n.t("dashboard.title")).toBe("Learning Dashboard");
      expect(storageMap.get(LANGUAGE_STORAGE_KEY)).toBe("en");
      expect(mockDocument.documentElement.lang).toBe("en");

      setAppLanguage("vi");
      await i18n.changeLanguage("vi");
      expect(i18n.t("nav.home")).toBe("Trang chủ");
      expect(i18n.t("nav.library")).toBe("Thư viện bộ đề");
      expect(i18n.t("dashboard.title")).toBe("Bảng điều khiển học tập");
      expect(storageMap.get(LANGUAGE_STORAGE_KEY)).toBe("vi");
      expect(mockDocument.documentElement.lang).toBe("vi");
    } finally {
      vi.unstubAllGlobals();
      if (originalWindow !== undefined) {
        vi.stubGlobal("window", originalWindow);
      }
    }
  });
});

describe("Theme Mode Cycler (light / dark / system)", () => {
  it("cycles cleanly through light -> dark -> system -> light and calls setter", () => {
    const setTheme = vi.fn();
    const t1 = getNextThemeChoice("light");
    setTheme(t1);
    expect(t1).toBe("dark");

    const t2 = getNextThemeChoice(t1);
    setTheme(t2);
    expect(t2).toBe("system");

    const t3 = getNextThemeChoice(t2);
    setTheme(t3);
    expect(t3).toBe("light");

    expect(setTheme).toHaveBeenCalledTimes(3);
    expect(setTheme).toHaveBeenNthCalledWith(1, "dark");
    expect(setTheme).toHaveBeenNthCalledWith(2, "system");
    expect(setTheme).toHaveBeenNthCalledWith(3, "light");
  });
});
