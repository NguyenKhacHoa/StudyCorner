import { afterEach, describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import {
  DEFAULT_SITE_URL,
  SITE_DESCRIPTION,
  getGoogleSiteVerification,
  getSiteUrl,
} from "@/lib/seo";

describe("SEO configuration (seo.ts, robots.ts, sitemap.ts)", () => {
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const originalVerification = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;

  afterEach(() => {
    if (originalSiteUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }

    if (originalVerification === undefined) {
      delete process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
    } else {
      process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION = originalVerification;
    }
  });

  it("normalizes NEXT_PUBLIC_SITE_URL and falls back to default Vercel URL", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(getSiteUrl()).toBe(DEFAULT_SITE_URL);

    process.env.NEXT_PUBLIC_SITE_URL = "https://example.studycorner.app///";
    expect(getSiteUrl()).toBe("https://example.studycorner.app");

    process.env.NEXT_PUBLIC_SITE_URL = "not-a-valid-url";
    expect(getSiteUrl()).toBe(DEFAULT_SITE_URL);

    expect(SITE_DESCRIPTION.length).toBeGreaterThanOrEqual(140);
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(160);
  });

  it("returns Google site verification token only when configured", () => {
    delete process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
    expect(getGoogleSiteVerification()).toBeUndefined();

    process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION = "  google-token-123  ";
    expect(getGoogleSiteVerification()).toBe("google-token-123");
  });

  it("configures robots() with correct allow/disallow rules and sitemap URL", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://studycorner-zeta.vercel.app/";
    const result = robots();

    expect(result.sitemap).toBe(
      "https://studycorner-zeta.vercel.app/sitemap.xml",
    );
    expect(Array.isArray(result.rules)).toBe(false);

    const rule = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rule?.userAgent).toBe("*");
    expect(rule?.allow).toEqual(["/", "/login", "/register", "/quizzes"]);
    expect(rule?.disallow).toEqual(
      expect.arrayContaining([
        "/admin",
        "/profile",
        "/history",
        "/upload",
        "/editor",
        "/study",
        "/battle",
        "/flashcards",
        "/join",
        "/api",
      ]),
    );
  });

  it("configures sitemap() with valid HTTPS public URLs and expected priorities", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://studycorner-zeta.vercel.app/";
    const entries = sitemap();

    expect(entries.length).toBeGreaterThanOrEqual(3);
    for (const entry of entries) {
      expect(entry.url.startsWith("https://")).toBe(true);
    }

    const byUrl = new Map(entries.map((entry) => [entry.url, entry]));
    expect(byUrl.get("https://studycorner-zeta.vercel.app")?.priority).toBe(1.0);
    expect(
      byUrl.get("https://studycorner-zeta.vercel.app")?.changeFrequency,
    ).toBe("weekly");
    expect(
      byUrl.get("https://studycorner-zeta.vercel.app/quizzes")?.priority,
    ).toBe(0.8);
    expect(
      byUrl.get("https://studycorner-zeta.vercel.app/quizzes")?.changeFrequency,
    ).toBe("daily");
    expect(
      byUrl.get("https://studycorner-zeta.vercel.app/login")?.priority,
    ).toBe(0.5);
    expect(
      byUrl.get("https://studycorner-zeta.vercel.app/login")?.changeFrequency,
    ).toBe("monthly");
  });
});
