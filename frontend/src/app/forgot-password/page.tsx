"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BrandLogoMark } from "@/components/ui/Icons";
import { useAuth } from "@/hooks/useAuth";

export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const { sendPasswordResetEmail, isPending, error, clearError } = useAuth();

  const [email, setEmail] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSuccessMessage(null);
    clearError();

    const result = await sendPasswordResetEmail({ email });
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
          <h1 className="text-xl font-semibold text-foreground">{t("auth.forgotTitle")}</h1>
          <p className="text-sm text-muted">{t("auth.forgotSubtitle")}</p>
        </div>
      </div>

      <section className="rounded-2xl border border-border bg-surface p-6 space-y-5">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="forgot-email"
              className="block text-sm font-medium text-foreground"
            >
              Email
            </label>
            <input
              id="forgot-email"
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
            {isPending ? t("auth.sendingReset") : t("auth.sendResetButton")}
          </button>
        </form>
      </section>

      <p className="text-center text-sm text-muted">
        <Link
          href="/login"
          className="font-medium text-primary hover:underline underline-offset-2"
        >
          {t("auth.backToLogin")}
        </Link>
      </p>
    </main>
  );
}
