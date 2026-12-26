import { describe, expect, it, vi } from "vitest";
import { fetchBlobWithSupabaseAuth, type SupabaseAuthLike } from "@/lib/api-client";
import {
  JoinQuizResponseSchema,
  MixQuizResponseSchema,
  UpdateQuizVisibilityResponseSchema,
} from "@/hooks/useQuizLibrary";
import { QuizVisibilitySchema } from "@/hooks/useQuizDetail";

function makeSupabaseMock(token = "token-1", refreshedToken = "token-2"): SupabaseAuthLike {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: token, user: { id: "user-1" } } },
        error: null,
      }),
      refreshSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: refreshedToken, user: { id: "user-1" } } },
        error: null,
      }),
    },
  };
}

describe("Wave 2/3 schemas — Share 3 modes, Join, Mixer", () => {
  it("validates all 3 visibility modes and share_code response", () => {
    expect(QuizVisibilitySchema.parse("private")).toBe("private");
    expect(QuizVisibilitySchema.parse("unlisted")).toBe("unlisted");
    expect(QuizVisibilitySchema.parse("public")).toBe("public");

    const parsed = UpdateQuizVisibilityResponseSchema.parse({
      id: "11111111-1111-4111-8111-111111111111",
      is_public: false,
      visibility: "unlisted",
      share_code: "SPQM7K",
      published_at: null,
      author_name: "Nguyễn Văn A",
    });
    expect(parsed.visibility).toBe("unlisted");
    expect(parsed.share_code).toBe("SPQM7K");
  });

  it("validates JoinQuizResponse and MixQuizResponse payloads", () => {
    const joined = JoinQuizResponseSchema.parse({
      quiz_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      title: "SPQM Chương 1",
      visibility: "unlisted",
    });
    expect(joined.quiz_id).toBe("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    expect(joined.visibility).toBe("unlisted");

    const mixed = MixQuizResponseSchema.parse({
      quiz_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      title: "Đề tổng hợp cuối kỳ",
      total_questions: 30,
    });
    expect(mixed.total_questions).toBe(30);
  });
});

describe("fetchBlobWithSupabaseAuth — Export binary download", () => {
  it("sends Bearer token with credentials omit and returns Blob", async () => {
    const supabase = makeSupabaseMock("valid-token");
    const fakeBlob = new Blob(["Question,Answer\nQ1,A1"], {
      type: "text/csv; charset=utf-8",
    });
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(fakeBlob, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="quiz.csv"',
        },
      }),
    );

    const result = await fetchBlobWithSupabaseAuth(
      supabase,
      "/api/quizzes/123/export?format=csv&include_answers=true",
      {},
      fetchMock,
    );

    expect(result.response.status).toBe(200);
    expect(result.blob).not.toBeNull();
    expect(result.errorPayload).toBeNull();

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe("omit");
    expect(new Headers(init.headers).get("Authorization")).toBe(
      "Bearer valid-token",
    );
  });

  it("retries once with refreshed token on 401", async () => {
    const supabase = makeSupabaseMock("expired-token", "fresh-token");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Expired" }), { status: 401 }))
      .mockResolvedValueOnce(
        new Response(new Blob(["%PDF-1.4"], { type: "application/pdf" }), {
          status: 200,
        }),
      );

    const result = await fetchBlobWithSupabaseAuth(
      supabase,
      "/api/quizzes/123/export?format=pdf&include_answers=true",
      {},
      fetchMock,
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.response.status).toBe(200);
    expect(result.blob).not.toBeNull();
  });
});
