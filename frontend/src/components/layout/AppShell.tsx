"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  BrandLogoMark,
  IconBookOpen,
  IconHistory,
  IconLogOut,
  IconShield,
  IconUpload,
  IconUser,
} from "@/components/ui/Icons";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";

const AUTH_ROUTES = ["/login", "/register", "/forgot-password", "/reset-password"];

const NAV_ITEMS = [
  { href: "/quizzes", label: "Thư viện bộ đề", shortLabel: "Bộ đề", icon: IconBookOpen },
  { href: "/upload", label: "Tải tài liệu", shortLabel: "Tải lên", icon: IconUpload },
  { href: "/history", label: "Lịch sử & Câu sai", shortLabel: "Lịch sử", icon: IconHistory },
  { href: "/profile", label: "Hồ sơ & Hạn mức", shortLabel: "Hồ sơ", icon: IconUser },
] as const;

function getInitials(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name || email || "SC").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isAuthPage = AUTH_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  );

  if (isAuthPage) {
    return (
      <div className="min-h-screen bg-background flex flex-col justify-center px-4 py-10">
        {children}
      </div>
    );
  }

  return <AuthenticatedAppShell pathname={pathname} router={router}>{children}</AuthenticatedAppShell>;
}

function AuthenticatedAppShell({
  pathname,
  router,
  children,
}: {
  pathname: string;
  router: ReturnType<typeof useRouter>;
  children: ReactNode;
}) {
  const { profile, email, isAdmin, dailyQuota } = useProfile();
  const { signOut, isPending: isSigningOut } = useAuth();
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  async function handleSignOut() {
    setUserMenuOpen(false);
    const result = await signOut();
    if (result.ok) {
      router.push("/login");
      router.refresh();
    }
  }

  const displayName = profile?.display_name || email || "Người học";
  const initials = getInitials(profile?.display_name, email);

  return (
    <div className="min-h-screen bg-background flex flex-col lg:flex-row">
      {/* Desktop Sidebar (nền trắng --surface, không border-r vì vùng nội dung nền xám) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col bg-surface sticky top-0 h-screen">
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-border px-4">
          <Link href="/quizzes" className="flex items-center gap-2.5 outline-hidden">
            <BrandLogoMark className="size-8 shrink-0" />
            <span className="text-base font-semibold text-foreground">StudyCorner</span>
          </Link>
        </div>

        <nav
          aria-label="Điều hướng chính"
          className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-1"
        >
          {NAV_ITEMS.map((item) => {
            const isActive =
              pathname === item.href ||
              pathname.startsWith(`${item.href}/`) ||
              (item.href === "/quizzes" &&
                (pathname.startsWith("/study/") || pathname.startsWith("/editor/")));
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm outline-hidden transition-colors ${
                  isActive
                    ? "bg-primary-light font-medium text-primary"
                    : "text-foreground/70 hover:bg-item-hover hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}

          {isAdmin ? (
            <Link
              href="/admin"
              aria-current={pathname.startsWith("/admin") ? "page" : undefined}
              className={`mt-4 flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm outline-hidden transition-colors ${
                pathname.startsWith("/admin")
                  ? "bg-primary-light font-medium text-primary"
                  : "text-foreground/70 hover:bg-item-hover hover:text-foreground"
              }`}
            >
              <IconShield className="size-4 shrink-0" />
              <span className="truncate">Quản trị hệ thống</span>
            </Link>
          ) : null}
        </nav>

        {/* Quota tóm tắt + User Menu ghim đáy sidebar */}
        <div className="shrink-0 px-3 pb-3 pt-2 space-y-3">
          {dailyQuota ? (
            <Link
              href="/profile"
              className="block rounded-xl bg-background p-3 transition-colors hover:bg-background-hover"
            >
              {isAdmin || dailyQuota.isUnlimited ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">Hạn mức hôm nay</span>
                  </div>
                  <p className="text-xs font-medium text-primary">
                    Không giới hạn
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">Hạn mức hôm nay</span>
                    <span className="tabular-nums text-muted">
                      {dailyQuota.filesUsed}/{dailyQuota.filesLimit} tệp
                    </span>
                  </div>
                  <div className="mt-2 h-1 w-full rounded-full bg-foreground/10">
                    <div
                      className="h-1 rounded-full bg-primary transition-all"
                      style={{ width: `${Math.min(100, dailyQuota.filesPercent)}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs tabular-nums text-muted">
                    {dailyQuota.pagesUsed}/{dailyQuota.pagesLimit} trang đã bóc tách
                  </p>
                </>
              )}
            </Link>
          ) : null}

          <div className="relative">
            <button
              type="button"
              onClick={() => setUserMenuOpen((prev) => !prev)}
              aria-expanded={userMenuOpen}
              className="flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-left outline-hidden transition-colors hover:bg-item-hover"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-light text-xs font-semibold text-primary">
                {initials}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">
                  {displayName}
                </span>
                <span
                  className={`mt-0.5 inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    isAdmin
                      ? "bg-primary-light text-primary"
                      : "bg-zinc-100 text-zinc-600"
                  }`}
                >
                  {isAdmin ? "Admin" : "Học viên"}
                </span>
              </span>
            </button>

            {userMenuOpen ? (
              <div className="absolute bottom-12 left-0 right-0 z-30 rounded-2xl border border-border bg-surface-overlay p-1 shadow-popover">
                {email ? (
                  <p className="truncate px-3 py-2 text-xs text-muted border-b border-border">
                    {email}
                  </p>
                ) : null}
                <Link
                  href="/profile"
                  onClick={() => setUserMenuOpen(false)}
                  className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm text-foreground/80 transition-colors hover:bg-item-hover hover:text-foreground"
                >
                  <IconUser className="size-4" />
                  Hồ sơ & Hạn mức
                </Link>
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={() => void handleSignOut()}
                  className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm text-foreground/80 transition-colors hover:bg-rose-500/10 hover:text-rose-700"
                >
                  <IconLogOut className="size-4" />
                  {isSigningOut ? "Đang đăng xuất..." : "Đăng xuất"}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-surface px-4 lg:hidden">
        <Link href="/quizzes" className="flex items-center gap-2">
          <BrandLogoMark className="size-7 shrink-0" />
          <span className="text-base font-semibold text-foreground">StudyCorner</span>
        </Link>
        <div className="flex items-center gap-2">
          {isAdmin ? (
            <Link
              href="/admin"
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-light px-2.5 text-xs font-medium text-primary"
            >
              <IconShield className="size-3.5" />
              Admin
            </Link>
          ) : null}
          {dailyQuota ? (
            <Link
              href="/profile"
              className="inline-flex items-center gap-1.5 rounded-lg bg-background px-2.5 py-1 text-xs font-medium tabular-nums text-muted"
            >
              {isAdmin || dailyQuota.isUnlimited
                ? "Không giới hạn"
                : `${dailyQuota.filesUsed}/${dailyQuota.filesLimit} tệp hôm nay`}
            </Link>
          ) : (
            <Link
              href="/profile"
              className="flex size-8 items-center justify-center rounded-full bg-primary-light text-xs font-semibold text-primary"
              aria-label="Hồ sơ cá nhân"
            >
              {initials}
            </Link>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1 pb-20 lg:pb-0">
        {children}
      </div>

      {/* Mobile Bottom Tab Bar (4 mục chính theo shell.md) */}
      <nav
        aria-label="Điều hướng di động"
        className="fixed inset-x-0 bottom-0 z-20 grid h-16 grid-cols-4 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const isActive =
            pathname === item.href ||
            pathname.startsWith(`${item.href}/`) ||
            (item.href === "/quizzes" &&
              (pathname.startsWith("/study/") || pathname.startsWith("/editor/")));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-1 text-xs transition-colors ${
                isActive ? "font-medium text-primary" : "text-muted"
              }`}
            >
              <Icon className="size-5" />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
