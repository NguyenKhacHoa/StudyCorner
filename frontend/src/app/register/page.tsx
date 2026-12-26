"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BrandLogoMark, GoogleLogoIcon } from "@/components/ui/Icons";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { useAuth } from "@/hooks/useAuth";

export default function RegisterPage() {
  const { t } = useTranslation();
  const { signUp, signInWithGoogle, isPending, error, clearError } = useAuth();

  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSuccessMessage(null);
    clearError();

    const result = await signUp({
      display_name: displayName,
      email,
      password,
      confirm_password: confirmPassword,
    });

    if (!result.ok) {
      if (result.fieldErrors) {
        setFieldErrors(result.fieldErrors);
      }
      return;
    }

    setSuccessMessage(result.message);
  }

  return (
    <main className="mx-auto w-full max-w-md space-y-6">
      <div className="flex flex-col items-center text-center space-y-3">
        <BrandLogoMark className="size-10" />
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-foreground">
            {t("auth.registerTitle")}
          </h1>
          <p className="text-sm text-muted">
            {t("auth.registerSubtitle")}
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-border bg-surface p-6 space-y-5">
        <button
          type="button"
          disabled={isPending}
          onClick={() => void signInWithGoogle()}
          className="flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          <GoogleLogoIcon className="size-4" />
          {t("auth.continueGoogle")}
        </button>

        <div className="relative flex items-center">
          <div className="flex-1 border-t border-border-strong" />
          <span className="px-3 text-xs text-muted">{t("auth.orRegisterEmail")}</span>
          <div className="flex-1 border-t border-border-strong" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="register-name"
              className="block text-sm font-medium text-foreground"
            >
              {t("auth.displayName")}
            </label>
            <input
              id="register-name"
              name="display_name"
              type="text"
              autoComplete="name"
              required
              placeholder={t("auth.displayNamePlaceholder")}
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              className={`h-11 w-full rounded-xl border bg-surface px-3.5 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:ring-2 ${
                fieldErrors.display_name
                  ? "border-red-500 focus:border-red-500 focus:ring-red-500/10"
                  : "border-border-strong focus:border-focus focus:ring-focus"
              }`}
            />
            {fieldErrors.display_name ? (
              <p role="alert" className="text-xs text-red-600">
                {fieldErrors.display_name}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="register-email"
              className="block text-sm font-medium text-foreground"
            >
              Email
            </label>
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder="ban@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={`h-11 w-full rounded-xl border bg-surface px-3.5 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:ring-2 ${
                fieldErrors.email
                  ? "border-red-500 focus:border-red-500 focus:ring-red-500/10"
                  : "border-border-strong focus:border-focus focus:ring-focus"
              }`}
            />
            {fieldErrors.email ? (
              <p role="alert" className="text-xs text-red-600">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="register-password"
              className="block text-sm font-medium text-foreground"
            >
              {t("auth.password")}
            </label>
            <PasswordInput
              id="register-password"
              name="password"
              autoComplete="new-password"
              required
              placeholder={t("auth.passwordRequirement")}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              hasError={Boolean(fieldErrors.password)}
            />
            {fieldErrors.password ? (
              <p role="alert" className="text-xs text-red-600">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="register-confirm-password"
              className="block text-sm font-medium text-foreground"
            >
              {t("auth.confirmPassword")}
            </label>
            <PasswordInput
              id="register-confirm-password"
              name="confirm_password"
              autoComplete="new-password"
              required
              placeholder={t("auth.confirmPasswordPlaceholder")}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              hasError={Boolean(fieldErrors.confirm_password)}
            />
            {fieldErrors.confirm_password ? (
              <p role="alert" className="text-xs text-red-600">
                {fieldErrors.confirm_password}
              </p>
            ) : null}
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          ) : null}

          {successMessage ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700"
            >
              {successMessage}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isPending}
            className="h-11 w-full cursor-pointer rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? t("auth.registering") : t("auth.registerButton")}
          </button>
        </form>
      </section>

      <p className="text-center text-sm text-muted">
        {t("auth.hasAccount")}{" "}
        <Link
          href="/login"
          className="font-medium text-primary hover:underline underline-offset-2"
        >
          {t("auth.loginButton")}
        </Link>
      </p>
    </main>
  );
}
