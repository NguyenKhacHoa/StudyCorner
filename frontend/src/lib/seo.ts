export const DEFAULT_SITE_URL = "https://studycorner-zeta.vercel.app";

export const SITE_NAME = "StudyCorner";
export const SITE_TITLE_DEFAULT =
  "StudyCorner — Smart Exam Practice & AI Flashcards";
export const SITE_TITLE_TEMPLATE = "%s | StudyCorner";
export const SITE_DESCRIPTION =
  "Smart exam practice platform with AI document extraction, SM-2 spaced repetition flashcards, hybrid essay grading, and real-time group quiz battles.";

export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) {
    return DEFAULT_SITE_URL;
  }

  const normalized = raw.replace(/\/+$/, "");
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return DEFAULT_SITE_URL;
    }
    return normalized;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function getGoogleSiteVerification(): string | undefined {
  const token = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();
  return token || undefined;
}
