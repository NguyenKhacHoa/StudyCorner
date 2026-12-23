import { describe, expect, it, vi } from "vitest";
import {
  fetchWithSupabaseAuth,
  type SupabaseAuthLike,
} from "@/lib/api-client";
import { getApiBaseUrl } from "@/lib/extraction-utils";

function makeSupabaseStub(opts: {
  initialToken: string | null;
  refreshedToken: string | null;
}): {
  supabase: SupabaseAuthLike;
  refreshMock: ReturnType<typeof vi.fn>;
} {
  const getSessionMock = vi.fn().mockResolvedValue({
    data: {
      session: opts.initialToken
        ? { access_token: opts.initialToken, user: { id: "user-1" } }
        : null,
    },
    error: null,
  });

  const refreshMock = vi.fn().mockResolvedValue({
    data: {
      session: opts.refreshedToken
        ? { access_token: opts.refreshedToken, user: { id: "user-1" } }
        : null,
    },
    error: null,
  });

  return {
    supabase: {
      auth: {
        getSession: getSessionMock,
        refreshSession: refreshMock,
      },
    },
    refreshMock,
  };
}

describe("fetchWithSupabaseAuth", () => {
  it("sends current session Bearer token without refreshing when request succeeds", async () => {
    const { supabase, refreshMock } = makeSupabaseStub({
      initialToken: "tok-valid",
      refreshedToken: "tok-new",
    });

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const { response, payload } = await fetchWithSupabaseAuth(
      supabase,
      "/api/admin/overview",
      {},
      fetchMock,
    );

    expect(response.status).toBe(200);
    expect(payload).toEqual({ ok: true });
    expect(refreshMock).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[1]?.credentials).toBe("omit");
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer tok-valid");
  });

  it("uses same-origin relative path in browser for local API URLs to avoid IPv6/CORS failures", () => {
    const prevUrl = process.env.NEXT_PUBLIC_API_URL;
    const prevBase = process.env.NEXT_PUBLIC_API_BASE_URL;
    const originalWindow = globalThis.window;

    try {
      // Simulate browser environment
      Object.defineProperty(globalThis, "window", {
        value: {},
        configurable: true,
        writable: true,
      });

      process.env.NEXT_PUBLIC_API_URL = "";
      process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:8000";
      expect(getApiBaseUrl()).toBe("");

      process.env.NEXT_PUBLIC_API_BASE_URL = "http://127.0.0.1:8000";
      expect(getApiBaseUrl()).toBe("");

      process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.studycorner.app/";
      expect(getApiBaseUrl()).toBe("https://api.studycorner.app");
    } finally {
      process.env.NEXT_PUBLIC_API_URL = prevUrl;
      process.env.NEXT_PUBLIC_API_BASE_URL = prevBase;
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    }
  });

  it("refreshes session once and retries when backend responds 401", async () => {
    const { supabase, refreshMock } = makeSupabaseStub({
      initialToken: "tok-expired",
      refreshedToken: "tok-fresh",
    });

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "Expired" } }), {
          status: 401,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ total_users: 5 }), { status: 200 }),
      );

    const { response, payload } = await fetchWithSupabaseAuth(
      supabase,
      "/api/admin/overview",
      {},
      fetchMock,
    );

    expect(response.status).toBe(200);
    expect(payload).toEqual({ total_users: 5 });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const retryHeaders = new Headers(fetchMock.mock.calls[1]?.[1]?.headers);
    expect(retryHeaders.get("Authorization")).toBe("Bearer tok-fresh");
  });

  it("refreshes before request if initial session is missing", async () => {
    const { supabase, refreshMock } = makeSupabaseStub({
      initialToken: null,
      refreshedToken: "tok-recovered",
    });

    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const { response } = await fetchWithSupabaseAuth(
      supabase,
      "/api/extraction/jobs/123",
      {},
      fetchMock,
    );

    expect(response.status).toBe(200);
    expect(refreshMock).toHaveBeenCalledTimes(1);
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer tok-recovered");
  });

  it("throws clear error when both getSession and refreshSession fail", async () => {
    const { supabase } = makeSupabaseStub({
      initialToken: null,
      refreshedToken: null,
    });

    const fetchMock = vi.fn<typeof fetch>();
    await expect(
      fetchWithSupabaseAuth(supabase, "/api/admin/overview", {}, fetchMock),
    ).rejects.toThrow("Phiên đăng nhập không hợp lệ");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
