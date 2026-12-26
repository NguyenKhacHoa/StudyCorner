"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { IconLogOut, IconRefresh, IconShield } from "@/components/ui/Icons";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { ProfilePreferencesCard } from "@/components/PreferencesControls";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";

export default function ProfilePage() {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    signOut,
    updatePassword,
    canChangePassword,
    authMethodLabel,
    isPending: isAuthPending,
  } = useAuth();
  const {
    profile,
    email,
    isAdmin,
    dailyQuota,
    isLoading,
    isError,
    error,
    refetch,
    updateProfile,
    isUpdating,
  } = useProfile();

  const [displayName, setDisplayName] = useState("");
  const [studyGoal, setStudyGoal] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<Record<string, string>>({});
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name ?? "");
      setStudyGoal(profile.study_goal ?? "");
    }
  }, [profile]);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setFormError(null);

    try {
      await updateProfile({
        display_name: displayName,
        study_goal: studyGoal,
      });
      setStatusMessage(t("profile.saveSuccess"));
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : t("profile.saveError"),
      );
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordFieldErrors({});
    setPasswordStatus(null);
    setPasswordError(null);

    const result = await updatePassword({
      password: newPassword,
      confirm_password: confirmNewPassword,
    });
    if (!result.ok) {
      if (result.fieldErrors) {
        setPasswordFieldErrors(result.fieldErrors);
      } else {
        setPasswordError(result.message);
      }
      return;
    }

    setNewPassword("");
    setConfirmNewPassword("");
    setPasswordStatus(result.message);
  }

  async function handleSignOut() {
    const result = await signOut();
    if (result.ok) {
      router.push("/login");
      router.refresh();
    }
  }

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <div className="space-y-2">
          <div className="h-6 w-40 animate-pulse rounded-lg bg-foreground/10" />
          <div className="h-4 w-64 animate-pulse rounded-lg bg-foreground/5" />
        </div>
        <div role="status" className="rounded-xl border border-border bg-surface p-6 space-y-4">
          <div className="h-5 w-36 animate-pulse rounded-lg bg-foreground/10" />
          <div className="h-10 w-full animate-pulse rounded-xl bg-foreground/5" />
          <div className="h-24 w-full animate-pulse rounded-xl bg-foreground/5" />
          <p className="sr-only">{t("profile.loadingSr")}</p>
        </div>
      </main>
    );
  }

  if (isError) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <h1 className="text-xl font-semibold text-foreground">{t("profile.title")}</h1>
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-5 space-y-3"
        >
          <p className="text-sm font-medium text-red-700">
            {t("profile.loadErrorTitle")}
          </p>
          <p className="text-sm text-red-700">
            {error?.message ?? t("profile.unknownError")}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconRefresh className="size-4" />
            {t("common.retry")}
          </button>
        </div>
      </main>
    );
  }

  if (!profile || !dailyQuota) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <h1 className="text-xl font-semibold text-foreground">{t("profile.title")}</h1>
        <div className="rounded-xl border border-border bg-surface p-8 text-center space-y-3">
          <p className="text-base font-medium text-foreground">
            {t("profile.emptyTitle")}
          </p>
          <p className="text-sm text-muted">
            {t("profile.emptyDesc")}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover"
          >
            <IconRefresh className="size-4" />
            {t("profile.reload")}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-foreground">{t("profile.title")}</h1>
            {isAdmin ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary-light px-2.5 py-0.5 text-xs font-semibold text-primary">
                <IconShield className="size-3.5" />
                {t("profile.roleAdmin")}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
                {t("nav.roleLearner")}
              </span>
            )}
            <span className="inline-flex items-center rounded-full border border-border-strong bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">
              {t("profile.authMethodBadge", { method: authMethodLabel })}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted">
            {email ? `${email} · ` : ""}{t("profile.subtitle")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={isAuthPending}
          className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg bg-rose-500/10 px-3.5 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-500/15 disabled:opacity-60"
        >
          <IconLogOut className="size-4" />
          {isAuthPending ? t("profile.processing") : t("nav.signOut")}
        </button>
      </header>

      <section
        aria-labelledby="daily-quota-heading"
        className="rounded-xl border border-border bg-surface p-5 space-y-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="daily-quota-heading" className="text-base font-semibold text-foreground">
            {t("profile.dailyQuotaHeading")}
          </h2>
          <span className="text-xs tabular-nums text-muted">
            {isAdmin || dailyQuota.isUnlimited
              ? t("profile.adminPrivilege")
              : t("profile.quotaCycle", { date: dailyQuota.quotaResetDate })}
          </span>
        </div>

        {isAdmin || dailyQuota.isUnlimited ? (
          <div className="rounded-xl bg-primary-light/60 p-4 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-primary">
                {t("nav.unlimitedAdmin")}
              </p>
              <p className="text-xs text-muted">
                {t("profile.adminUnlimitedDesc")}
              </p>
            </div>
            <span className="text-xs tabular-nums text-muted">
              {t("profile.adminUsedToday", {
                files: dailyQuota.filesUsed,
                pages: dailyQuota.pagesUsed,
              })}
            </span>
          </div>
        ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-background p-4 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-foreground">
                {t("profile.filesTodayLabel")}
              </span>
              <span className="text-xs font-medium tabular-nums text-muted">
                {dailyQuota.filesPercent}%
              </span>
            </div>
            <p className="text-2xl font-semibold tabular-nums text-foreground">
              {dailyQuota.filesUsed}{" "}
              <span className="text-sm font-normal text-muted">
                {t("profile.filesLimitUnit", { limit: dailyQuota.filesLimit })}
              </span>
            </p>
            <div
              role="progressbar"
              aria-valuenow={dailyQuota.filesUsed}
              aria-valuemin={0}
              aria-valuemax={Math.max(dailyQuota.filesLimit, 1)}
              className="h-1.5 w-full rounded-full bg-foreground/10"
            >
              <div
                className="h-1.5 rounded-full bg-primary transition-all"
                style={{ width: `${Math.min(100, dailyQuota.filesPercent)}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl bg-background p-4 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-medium text-foreground">
                {t("profile.pagesTodayLabel")}
              </span>
              <span className="text-xs font-medium tabular-nums text-muted">
                {dailyQuota.pagesPercent}%
              </span>
            </div>
            <p className="text-2xl font-semibold tabular-nums text-foreground">
              {dailyQuota.pagesUsed}{" "}
              <span className="text-sm font-normal text-muted">
                {t("profile.pagesLimitUnit", { limit: dailyQuota.pagesLimit })}
              </span>
            </p>
            <div
              role="progressbar"
              aria-valuenow={dailyQuota.pagesUsed}
              aria-valuemin={0}
              aria-valuemax={Math.max(dailyQuota.pagesLimit, 1)}
              className="h-1.5 w-full rounded-full bg-foreground/10"
            >
              <div
                className="h-1.5 rounded-full bg-primary transition-all"
                style={{ width: `${Math.min(100, dailyQuota.pagesPercent)}%` }}
              />
            </div>
          </div>
        </div>
        )}
      </section>

      <ProfilePreferencesCard />

      <section
        aria-labelledby="profile-form-heading"
        className="rounded-xl border border-border bg-surface p-5 space-y-5"
      >
        <h2 id="profile-form-heading" className="text-base font-semibold text-foreground">
          {t("profile.studyInfoHeading")}
        </h2>

        <form onSubmit={handleSave} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="profile-display-name"
              className="block text-sm font-medium text-foreground"
            >
              {t("profile.displayNameLabel")}
            </label>
            <input
              id="profile-display-name"
              name="display_name"
              type="text"
              required
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className="h-11 md:h-10 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-study-goal"
              className="block text-sm font-medium text-foreground"
            >
              {t("profile.studyGoalLabel")}
            </label>
            <textarea
              id="profile-study-goal"
              name="study_goal"
              rows={3}
              value={studyGoal}
              onChange={(event) => setStudyGoal(event.target.value)}
              placeholder={t("profile.studyGoalPlaceholder")}
              className="w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:border-focus focus:ring-2 focus:ring-focus"
            />
          </div>

          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {formError}
            </div>
          ) : null}

          {statusMessage ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700"
            >
              {statusMessage}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isUpdating}
            className="inline-flex h-11 md:h-10 cursor-pointer items-center justify-center rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isUpdating ? t("profile.saving") : t("profile.saveChanges")}
          </button>
        </form>
      </section>

      {!canChangePassword ? (
        <section
          aria-label={t("profile.googleSecurityAria")}
          className="rounded-xl border border-border bg-surface p-5"
        >
          <p className="text-sm text-muted">
            {t("profile.googleSecurityNotice")}
          </p>
        </section>
      ) : (
        <section
          aria-labelledby="change-password-heading"
          className="rounded-xl border border-border bg-surface p-5 space-y-5"
        >
          <div className="space-y-1">
            <h2 id="change-password-heading" className="text-base font-semibold text-foreground">
              {t("profile.changePasswordHeading")}
            </h2>
            <p className="text-xs text-muted">
              {t("profile.changePasswordDesc")}
            </p>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="profile-new-password"
              className="block text-sm font-medium text-foreground"
            >
              {t("profile.newPasswordLabel")}
            </label>
            <PasswordInput
              id="profile-new-password"
              name="password"
              autoComplete="new-password"
              required
              placeholder={t("profile.newPasswordPlaceholder")}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              hasError={Boolean(passwordFieldErrors.password)}
              className="md:h-10"
            />
            {passwordFieldErrors.password ? (
              <p role="alert" className="text-xs text-red-600">
                {passwordFieldErrors.password}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-confirm-password"
              className="block text-sm font-medium text-foreground"
            >
              {t("profile.confirmPasswordLabel")}
            </label>
            <PasswordInput
              id="profile-confirm-password"
              name="confirm_password"
              autoComplete="new-password"
              required
              placeholder={t("profile.confirmPasswordPlaceholder")}
              value={confirmNewPassword}
              onChange={(event) => setConfirmNewPassword(event.target.value)}
              hasError={Boolean(passwordFieldErrors.confirm_password)}
              className="md:h-10"
            />
            {passwordFieldErrors.confirm_password ? (
              <p role="alert" className="text-xs text-red-600">
                {passwordFieldErrors.confirm_password}
              </p>
            ) : null}
          </div>

          {passwordError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {passwordError}
            </div>
          ) : null}

          {passwordStatus ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700"
            >
              {passwordStatus}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isAuthPending}
            className="inline-flex h-11 md:h-10 cursor-pointer items-center justify-center rounded-xl border border-border-strong bg-surface px-5 text-sm font-medium text-foreground transition-colors hover:bg-button-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isAuthPending ? t("profile.updatingPassword") : t("profile.updatePasswordButton")}
          </button>
        </form>
        </section>
      )}
    </main>
  );
}
