"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { OfflineSyncBanner } from "@/components/OfflineSyncBanner";
import { SidebarPreferencesBar } from "@/components/PreferencesControls";
import {
  BrandLogoMark,
  IconBookOpen,
  IconHistory,
  IconHome,
  IconLogOut,
  IconPlus,
  IconShield,
  IconUser,
} from "@/components/ui/Icons";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";

const AUTH_ROUTES = ["/login", "/register", "/forgot-password", "/reset-password"];

const PRIMARY_NAV_ITEMS = [
  { href: "/", labelKey: "nav.home", shortLabelKey: "nav.homeShort", icon: IconHome },
  { href: "/quizzes", labelKey: "nav.library", shortLabelKey: "nav.libraryShort", icon: IconBookOpen },
  { href: "/history", labelKey: "nav.history", shortLabelKey: "nav.historyShort", icon: IconHistory },
] as const;

const MOBILE_NAV_ITEMS = [
  ...PRIMARY_NAV_ITEMS,
  { href: "/profile", labelKey: "nav.profile", shortLabelKey: "nav.profileShort", icon: IconUser },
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

  return (
    <AuthenticatedAppShell pathname={pathname} router={router}>
      {children}
    </AuthenticatedAppShell>
  );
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
  const { t } = useTranslation();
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

  const displayName = profile?.display_name || email || t("nav.roleLearner");
  const initials = getInitials(profile?.display_name, email);

  function isNavActive(href: string): boolean {
    if (href === "/") {
      return pathname === "/" || pathname.startsWith("/flashcards/");
    }
    if (href === "/quizzes") {
      return (
        pathname === "/quizzes" ||
        pathname.startsWith("/quizzes/") ||
        pathname.startsWith("/study/") ||
        pathname.startsWith("/editor/")
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="min-h-screen bg-background flex flex-col lg:flex-row">
      {/* Desktop Sidebar gọn: 1 CTA chính + 3 mục chính + nhóm dưới tách đường kẻ */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col bg-surface sticky top-0 h-screen">
        <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-border px-4">
          <Link href="/" className="flex items-center gap-2.5 outline-hidden">
            <BrandLogoMark className="size-8 shrink-0" />
            <span className="text-base font-semibold text-foreground">StudyCorner</span>
          </Link>
        </div>

        {/* Nút CTA chính trên cùng: + Tạo bộ đề */}
        <div className="px-3 pt-4 pb-2">
          <Link
            href="/upload"
            className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            <IconPlus className="size-4 shrink-0" />
            <span>{t("nav.createQuiz")}</span>
          </Link>
        </div>

        {/* 3 mục điều hướng chính */}
        <nav
          aria-label={t("nav.mainNavAria")}
          className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-1"
        >
          {PRIMARY_NAV_ITEMS.map((item) => {
            const isActive = isNavActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm outline-hidden transition-colors ${
                  isActive
                    ? "bg-primary-light font-medium text-primary"
                    : "text-foreground/75 hover:bg-item-hover hover:text-foreground"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate">{t(item.labelKey)}</span>
              </Link>
            );
          })}
        </nav>

        {/* Nhóm dưới cùng (tách bằng đường kẻ mảnh): Hồ sơ, Admin, Hạn mức, Giao diện/Ngôn ngữ, User */}
        <div className="shrink-0 border-t border-border px-3 py-3 space-y-2.5">
          <div className="flex flex-col gap-1">
            <Link
              href="/profile"
              aria-current={pathname.startsWith("/profile") ? "page" : undefined}
              className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-sm outline-hidden transition-colors ${
                pathname.startsWith("/profile")
                  ? "bg-primary-light font-medium text-primary"
                  : "text-foreground/75 hover:bg-item-hover hover:text-foreground"
              }`}
            >
              <IconUser className="size-4 shrink-0" />
              <span className="truncate">{t("nav.profile")}</span>
            </Link>

            {isAdmin ? (
              <Link
                href="/admin"
                aria-current={pathname.startsWith("/admin") ? "page" : undefined}
                className={`flex h-9 w-full items-center gap-2.5 rounded-xl px-3 text-sm outline-hidden transition-colors ${
                  pathname.startsWith("/admin")
                    ? "bg-primary-light font-medium text-primary"
                    : "text-foreground/75 hover:bg-item-hover hover:text-foreground"
                }`}
              >
                <IconShield className="size-4 shrink-0" />
                <span className="truncate">{t("nav.admin")}</span>
              </Link>
            ) : null}
          </div>

          {dailyQuota ? (
            <Link
              href="/profile"
              className="block rounded-xl bg-background p-3 transition-colors hover:bg-background-hover"
            >
              {isAdmin || dailyQuota.isUnlimited ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{t("nav.dailyQuota")}</span>
                  </div>
                  <p className="text-xs font-medium text-primary">
                    {t("nav.unlimitedAdmin")}
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{t("nav.dailyQuota")}</span>
                    <span className="tabular-nums text-muted">
                      {dailyQuota.filesUsed}/{dailyQuota.filesLimit}
                    </span>
                  </div>
                  <div className="mt-2 h-1 w-full rounded-full bg-foreground/10">
                    <div
                      className="h-1 rounded-full bg-primary transition-all"
                      style={{ width: `${Math.min(100, dailyQuota.filesPercent)}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs tabular-nums text-muted">
                    {dailyQuota.pagesUsed}/{dailyQuota.pagesLimit} pages
                  </p>
                </>
              )}
            </Link>
          ) : null}

          <SidebarPreferencesBar />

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
                      : "bg-zinc-100 text-zinc-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {isAdmin ? t("nav.roleAdmin") : t("nav.roleLearner")}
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
                  {t("nav.profile")}
                </Link>
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={() => void handleSignOut()}
                  className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-sm text-foreground/80 transition-colors hover:bg-rose-500/10 hover:text-rose-700"
                >
                  <IconLogOut className="size-4" />
                  {isSigningOut ? t("nav.signingOut") : t("nav.signOut")}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-surface px-4 lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <BrandLogoMark className="size-7 shrink-0" />
          <span className="text-base font-semibold text-foreground">StudyCorner</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/upload"
            className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-xs font-semibold text-white"
          >
            <IconPlus className="size-3.5" />
            {t("nav.createQuiz")}
          </Link>
          {isAdmin ? (
            <Link
              href="/admin"
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-primary-light px-2.5 text-xs font-medium text-primary"
            >
              <IconShield className="size-3.5" />
              Admin
            </Link>
          ) : null}
        </div>
      </header>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1 pb-20 lg:pb-0">
        <OfflineSyncBanner />
        {children}
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label={t("nav.mobileNavAria")}
        className="fixed inset-x-0 bottom-0 z-20 grid h-16 grid-cols-4 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {MOBILE_NAV_ITEMS.map((item) => {
          const isActive = isNavActive(item.href);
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
              <span>{t(item.shortLabelKey)}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
