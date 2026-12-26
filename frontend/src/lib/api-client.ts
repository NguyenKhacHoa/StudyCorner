import { getApiBaseUrl } from "@/lib/extraction-utils";

export interface SupabaseAuthLike {
  auth: {
    getSession: () => Promise<{
      data: { session: { access_token: string; user: { id: string } } | null };
      error: { message: string } | null;
    }>;
    refreshSession: () => Promise<{
      data: { session: { access_token: string; user: { id: string } } | null };
      error: { message: string } | null;
    }>;
  };
}

export interface AuthFetchResult {
  response: Response;
  payload: unknown;
}

const SESSION_EXPIRED_MESSAGE =
  "Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.";

async function resolveAccessToken(
  supabase: SupabaseAuthLike,
): Promise<string> {
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (!error && session?.access_token) {
    return session.access_token;
  }

  const {
    data: { session: refreshed },
    error: refreshError,
  } = await supabase.auth.refreshSession();

  if (!refreshError && refreshed?.access_token) {
    return refreshed.access_token;
  }

  throw new Error(SESSION_EXPIRED_MESSAGE);
}

/**
 * Gọi FastAPI Backend kèm Supabase Bearer token mới nhất.
 * - Nếu chưa có access_token -> thử refreshSession() 1 lần.
 * - Nếu Backend trả 401 -> tự động refreshSession() và retry đúng 1 lần trước khi trả lỗi.
 */
export async function fetchWithSupabaseAuth(
  supabase: SupabaseAuthLike,
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<AuthFetchResult> {
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  const token = await resolveAccessToken(supabase);

  const sendRequest = (bearerToken: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${bearerToken}`);
    // Backend FastAPI xác thực qua Bearer token, KHÔNG gửi cookie localhost để tránh lỗi HTTP 431.
    return fetchImpl(url, { ...init, credentials: "omit", headers });
  };

  let response = await sendRequest(token);

  if (response.status === 401) {
    const {
      data: { session: refreshed },
      error: refreshError,
    } = await supabase.auth.refreshSession();

    if (!refreshError && refreshed?.access_token) {
      response = await sendRequest(refreshed.access_token);
    }
  }

  const payload: unknown = await response.json().catch(() => null);
  return { response, payload };
}

export interface AuthBlobFetchResult {
  response: Response;
  blob: Blob | null;
  errorPayload: unknown;
}

/**
 * Tải file nhị phân (.docx, .pdf, .csv) từ FastAPI Backend kèm Supabase Bearer token.
 * Tự động refresh token và retry 1 lần khi gặp 401.
 */
export async function fetchBlobWithSupabaseAuth(
  supabase: SupabaseAuthLike,
  path: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = fetch,
): Promise<AuthBlobFetchResult> {
  const url = `${getApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
  const token = await resolveAccessToken(supabase);

  const sendRequest = (bearerToken: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${bearerToken}`);
    return fetchImpl(url, { ...init, credentials: "omit", headers });
  };

  let response = await sendRequest(token);

  if (response.status === 401) {
    const {
      data: { session: refreshed },
      error: refreshError,
    } = await supabase.auth.refreshSession();

    if (!refreshError && refreshed?.access_token) {
      response = await sendRequest(refreshed.access_token);
    }
  }

  if (!response.ok) {
    const errorPayload: unknown = await response.json().catch(() => null);
    return { response, blob: null, errorPayload };
  }

  const blob = await response.blob();
  return { response, blob, errorPayload: null };
}
