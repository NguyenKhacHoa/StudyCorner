import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabasePublicConfig } from "@/lib/supabase/config";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/quizzes";
  const safeNext =
    next.startsWith("/") && !next.startsWith("//") ? next : "/quizzes";

  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") ?? "http";
  const hostHeader = request.headers.get("host");
  const resolvedOrigin = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : hostHeader && !hostHeader.startsWith("0.0.0.0")
      ? `${forwardedProto}://${hostHeader}`
      : origin;

  if (!code) {
    return NextResponse.redirect(
      `${resolvedOrigin}/login?error=auth_callback_failed`,
    );
  }

  const successResponse = NextResponse.redirect(`${resolvedOrigin}${safeNext}`);
  const { url, anonKey } = getSupabasePublicConfig();

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          successResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(
      `${resolvedOrigin}/login?error=${encodeURIComponent(error.message)}`,
    );
  }

  return successResponse;
}
