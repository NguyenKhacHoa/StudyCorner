import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { normalizeSupabaseUrl } from "./config";

export const PROTECTED_ROUTE_PREFIXES = [
  "/dashboard",
  "/upload",
  "/quizzes",
  "/editor",
  "/study",
  "/history",
  "/profile",
  "/admin",
] as const;

export const ADMIN_ROUTE_PREFIXES = ["/admin"] as const;

export const AUTH_ROUTE_PREFIXES = ["/login", "/register"] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function isAdminPath(pathname: string): boolean {
  return ADMIN_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function resolveRouteAccess(
  pathname: string,
  hasUser: boolean,
  role: string | null,
): "allow" | "redirect_login" | "redirect_quizzes" {
  if (!hasUser && isProtectedPath(pathname)) {
    return "redirect_login";
  }
  if (hasUser && isAdminPath(pathname) && role !== "admin") {
    return "redirect_quizzes";
  }
  return "allow";
}

export function isAuthPath(pathname: string): boolean {
  return AUTH_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

  if (!url || !anonKey) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  if (!user && isProtectedPath(pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (user && isAdminPath(pathname)) {
    const { data: profileRow } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const decision = resolveRouteAccess(
      pathname,
      true,
      typeof profileRow?.role === "string" ? profileRow.role : null,
    );
    if (decision === "redirect_quizzes") {
      const quizzesUrl = request.nextUrl.clone();
      quizzesUrl.pathname = "/quizzes";
      quizzesUrl.search = "";
      return NextResponse.redirect(quizzesUrl);
    }
  }

  if (user && isAuthPath(pathname)) {
    const dashboardUrl = request.nextUrl.clone();
    dashboardUrl.pathname = "/quizzes";
    dashboardUrl.search = "";
    return NextResponse.redirect(dashboardUrl);
  }

  return supabaseResponse;
}
