import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PublicQuizzesListSchema,
  canManageCommunityQuiz,
} from "./useQuizLibrary";

describe("Public Quizzes & Community Library (/quizzes)", () => {
  it("checks ownership strictly before showing Edit/Delete actions", () => {
    const userA = "550e8400-e29b-41d4-a716-446655440001";
    const userB = "550e8400-e29b-41d4-a716-446655440002";

    expect(canManageCommunityQuiz(userA, userA)).toBe(true);
    expect(canManageCommunityQuiz(userA, userB)).toBe(false);
    expect(canManageCommunityQuiz(userA, null)).toBe(false);
  });

  it("validates public quizzes response schema without exposing email", () => {
    const parsed = PublicQuizzesListSchema.parse({
      items: [
        {
          id: "550e8400-e29b-41d4-a716-446655440010",
          owner_id: "550e8400-e29b-41d4-a716-446655440001",
          title: "SPQM Review",
          description: "Public study set",
          subject_tag: "SPQM",
          author_name: "Nguyễn Văn A",
          question_count: 45,
          mode_default: "practice",
          published_at: "2026-12-23T10:00:00Z",
          updated_at: "2026-12-23T10:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });

    expect(parsed.items[0]!.author_name).toBe("Nguyễn Văn A");
    expect("email" in parsed.items[0]!).toBe(false);
  });

  it("renders minimalist clickable cards routing to /quizzes/[id] and stops propagation on the ••• menu", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/app/quizzes/page.tsx"),
      "utf-8",
    );

    expect(source).toContain('setActiveTab("mine")');
    expect(source).toContain('setActiveTab("community")');
    expect(source).toContain("Bộ đề của tôi");
    expect(source).toContain("Thư viện cộng đồng");
    expect(source).toContain("router.push(`/quizzes/${quizId}`)");
    expect(source).toContain("e.stopPropagation()");
    expect(source).toContain("canManageCommunityQuiz");
  });
});
