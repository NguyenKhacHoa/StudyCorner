export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

const SUPABASE_SUBPATH_RE = /\/(?:rest|auth|storage|realtime|functions)\/v1\/?$/i;

export function normalizeSupabaseUrl(rawUrl: string): string {
  const cleaned = rawUrl.trim().replace(/^["']|["']$/g, "").trim();
  if (!cleaned) {
    return "";
  }
  return cleaned.replace(SUPABASE_SUBPATH_RE, "").replace(/\/+$/, "");
}

export function getSupabasePublicConfig(): SupabasePublicConfig {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const url = normalizeSupabaseUrl(rawUrl);
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

  if (!url || !anonKey) {
    throw new Error(
      "Thiếu biến môi trường NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  return { url, anonKey };
}
