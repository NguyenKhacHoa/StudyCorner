import { afterEach, describe, expect, it } from "vitest";
import { getApiBaseUrl } from "@/lib/extraction-utils";
import { normalizeSupabaseUrl } from "@/lib/supabase/config";

const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

afterEach(() => {
  process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
  process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
});

describe("normalizeSupabaseUrl", () => {
  it("strips accidental /rest/v1, /auth/v1, quotes, and trailing slashes", () => {
    expect(
      normalizeSupabaseUrl("https://proj.supabase.co/rest/v1/"),
    ).toBe("https://proj.supabase.co");
    expect(
      normalizeSupabaseUrl("https://proj.supabase.co/auth/v1"),
    ).toBe("https://proj.supabase.co");
    expect(
      normalizeSupabaseUrl(' "https://proj.supabase.co/storage/v1/" '),
    ).toBe("https://proj.supabase.co");
    expect(normalizeSupabaseUrl("https://proj.supabase.co/")).toBe(
      "https://proj.supabase.co",
    );
  });
});

describe("getApiBaseUrl conflict resolution", () => {
  it("prefers NEXT_PUBLIC_API_URL over NEXT_PUBLIC_API_BASE_URL and strips trailing slash", () => {
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:8000/";
    process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:9000/";
    expect(getApiBaseUrl()).toBe("http://localhost:8000");

    delete process.env.NEXT_PUBLIC_API_URL;
    expect(getApiBaseUrl()).toBe("http://localhost:9000");

    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    expect(getApiBaseUrl()).toBe("http://127.0.0.1:8000");
  });
});
