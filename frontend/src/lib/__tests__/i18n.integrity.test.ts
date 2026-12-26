import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import i18n from "@/lib/i18n";
import en from "@/locales/en.json";
import vi from "@/locales/vi.json";

const VIETNAMESE_DIACRITIC_RE =
  /[ÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚĂĐĨŨƠàáâãèéêìíòóôõùúăđĩũơƯĂẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼỀỀỂưăạảấầẩẫậắằẳẵặẹẻẽềềểỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦỨỪễệỉịọỏốồổỗộớờởỡợụủứừỬỮỰỲỴÝỶỸửữựỳỵỷỹ]/;

const INTERPOLATION_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

function flattenLocale(
  obj: Record<string, unknown>,
  prefix = "",
): Map<string, string> {
  const result = new Map<string, string>();
  for (const [k, v] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const [childKey, childVal] of flattenLocale(
        v as Record<string, unknown>,
        fullKey,
      )) {
        result.set(childKey, childVal);
      }
    } else {
      result.set(fullKey, typeof v === "string" ? v : String(v ?? ""));
    }
  }
  return result;
}

function extractPlaceholders(value: string): string[] {
  const names = new Set<string>();
  for (const match of value.matchAll(INTERPOLATION_RE)) {
    if (match[1]) names.add(match[1]);
  }
  return Array.from(names).sort();
}

function collectTsxFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(full));
    } else if (
      entry.isFile() &&
      entry.name.endsWith(".tsx") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      files.push(full);
    }
  }
  return files;
}

function stripCommentsPreserveLines(source: string): string {
  // Replace /* ... */ (including JSX {/* ... */}) with same number of newlines
  const noBlock = source.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, " "),
  );
  // Remove // line comments (only when not preceded by : like https://)
  return noBlock
    .split("\n")
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, "$1"))
    .join("\n");
}

describe("i18n Integrity & Anti-Hardcode Guardrail", () => {
  it("keeps vi.json and en.json 100% synced in keys, non-empty values, and interpolation variables", () => {
    const viMap = flattenLocale(vi);
    const enMap = flattenLocale(en);

    const viKeys = Array.from(viMap.keys()).sort();
    const enKeys = Array.from(enMap.keys()).sort();

    const missingInEn = viKeys.filter((k) => !enMap.has(k));
    const missingInVi = enKeys.filter((k) => !viMap.has(k));

    expect(missingInEn, `Keys missing in en.json: ${missingInEn.join(", ")}`).toEqual([]);
    expect(missingInVi, `Keys missing in vi.json: ${missingInVi.join(", ")}`).toEqual([]);

    const emptyValues: string[] = [];
    const interpolationMismatches: string[] = [];

    for (const key of viKeys) {
      const viVal = viMap.get(key) ?? "";
      const enVal = enMap.get(key) ?? "";
      if (!viVal.trim()) emptyValues.push(`vi:${key}`);
      if (!enVal.trim()) emptyValues.push(`en:${key}`);

      const viVars = extractPlaceholders(viVal);
      const enVars = extractPlaceholders(enVal);
      if (viVars.join(",") !== enVars.join(",")) {
        interpolationMismatches.push(
          `${key} (vi:[${viVars.join(",")}] vs en:[${enVars.join(",")}])`,
        );
      }
    }

    expect(emptyValues, `Empty locale values: ${emptyValues.join(", ")}`).toEqual([]);
    expect(
      interpolationMismatches,
      `Interpolation mismatches: ${interpolationMismatches.join("; ")}`,
    ).toEqual([]);
  });

  it("forbids hardcoded Vietnamese UI strings in all frontend/src/app and frontend/src/components .tsx files", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const targets = [
      ...collectTsxFiles(path.join(srcRoot, "app")),
      ...collectTsxFiles(path.join(srcRoot, "components")),
    ];

    const violations: string[] = [];
    for (const filePath of targets) {
      const raw = fs.readFileSync(filePath, "utf8");
      const cleaned = stripCommentsPreserveLines(raw);
      const lines = cleaned.split("\n");
      const rel = path.relative(srcRoot, filePath).replace(/\\/g, "/");

      lines.forEach((line, idx) => {
        if (VIETNAMESE_DIACRITIC_RE.test(line)) {
          violations.push(`${rel}:${idx + 1}: ${line.trim().slice(0, 100)}`);
        }
      });
    }

    expect(
      violations,
      `Found ${violations.length} hardcoded Vietnamese UI line(s):\n${violations.slice(0, 30).join("\n")}`,
    ).toEqual([]);
  });

  it("translates /quizzes/[id] key UI labels cleanly when switching to English", async () => {
    await i18n.changeLanguage("en");
    expect(i18n.t("quizDetail.chooseMode")).toBe("Choose study mode");
    expect(i18n.t("quizDetail.practiceTitle")).toBe("Practice");
    expect(i18n.t("quizDetail.examTitle")).toBe("Mock Exam");
    expect(i18n.t("quizDetail.flashcardTitle")).toBe("Flashcards");
    expect(i18n.t("quizDetail.share")).toBe("Share");
    expect(i18n.t("quizDetail.tabQuestions", { count: 12 })).toBe("Questions (12)");
    expect(i18n.t("quizDetail.tabCheatSheet")).toBe("Cheat Sheet");
    expect(i18n.t("quizDetail.showSampleAnswers")).toBe("Show sample answers");
    await i18n.changeLanguage("vi");
  });
});
