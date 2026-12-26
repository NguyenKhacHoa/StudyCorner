import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl();

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/login", "/register", "/quizzes"],
      disallow: [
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
      ],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
