"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BrandLogoMark, GoogleLogoIcon } from "@/components/ui/Icons";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { useAuth } from "@/hooks/useAuth";

function LoginFormContent() {
  const { t } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { signIn, signInWithGoogle, isPending, error, clearError } = useAuth();
  const callbackError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    clearError();

    const result = await signIn({ email, password });
    if (!result.ok) {
      if (result.fieldErrors) {
        setFieldErrors(result.fieldErrors);
      }
      return;
    }

    const nextParam = searchParams.get("next");
    const destination =
      nextParam && nextParam.startsWith("/") ? nextParam : "/quizzes";
    router.push(destination);
    router.refresh();
  }

  return (
    <main className="mx-auto w-full max-w-md space-y-6">
      <div className="flex flex-col items-center text-center space-y-3">
        <BrandLogoMark className="size-10" />
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-foreground">
            {t("auth.loginTitle")}
          </h1>
          <p className="text-sm text-muted">
            {t("auth.loginSubtitle")}
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-border bg-surface p-6 space-y-5">
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            const nextParam = searchParams.get("next") ?? undefined;
            void signInWithGoogle(nextParam);
          }}
          className="flex h-11 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-border-strong bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-button-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          <GoogleLogoIcon className="size-4" />
          {t("auth.continueGoogle")}
        </button>

        <div className="relative flex items-center">
          <div className="flex-1 border-t border-border-strong" />
          <span className="px-3 text-xs text-muted">{t("auth.orLoginEmail")}</span>
          <div className="flex-1 border-t border-border-strong" />
        </div>

        {callbackError && !error ? (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
          >
            {t("auth.googleFailed")}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-sm font-medium text-foreground"
            >
              Email
            </label>
            <input
              id="login-email"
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
            <div className="flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-foreground"
              >
                {t("auth.password")}
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-primary hover:underline underline-offset-2"
              >
                {t("auth.forgotPasswordLink")}
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              name="password"
              autoComplete="current-password"
              required
              placeholder="••••••••"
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

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={isPending}
            className="h-11 w-full cursor-pointer rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? t("auth.loggingIn") : t("auth.loginButton")}
          </button>
        </form>
      </section>

      <p className="text-center text-sm text-muted">
        {t("auth.noAccount")}{" "}
        <Link
          href="/register"
          className="font-medium text-primary hover:underline underline-offset-2"
        >
          {t("auth.registerNow")}
        </Link>
      </p>
    </main>
  );
}

export default function LoginPage() {
  const { t } = useTranslation();
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center text-sm text-muted">
          {t("common.loading")}
        </main>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
