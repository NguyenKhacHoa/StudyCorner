"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { BrandLogoMark } from "@/components/ui/Icons";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { useAuth } from "@/hooks/useAuth";

export default function ResetPasswordPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const { updatePassword, isPending, error, clearError } = useAuth();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setSuccessMessage(null);
    clearError();

    const result = await updatePassword({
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
    router.push("/login");
  }

  return (
    <main className="mx-auto w-full max-w-md space-y-6">
      <div className="flex flex-col items-center text-center space-y-3">
        <BrandLogoMark className="size-10" />
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-foreground">
            {t("auth.resetTitle")}
          </h1>
          <p className="text-sm text-muted">
            {t("auth.resetSubtitle")}
          </p>
        </div>
      </div>

      <section className="rounded-2xl border border-border bg-surface p-6 space-y-5">
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <label
              htmlFor="reset-password"
              className="block text-sm font-medium text-foreground"
            >
              {t("auth.newPassword")}
            </label>
            <PasswordInput
              id="reset-password"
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
              htmlFor="reset-confirm-password"
              className="block text-sm font-medium text-foreground"
            >
              {t("auth.confirmNewPassword")}
            </label>
            <PasswordInput
              id="reset-confirm-password"
              name="confirm_password"
              autoComplete="new-password"
              required
              placeholder={t("auth.confirmNewPasswordPlaceholder")}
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
            {isPending ? t("auth.updatingPassword") : t("auth.changePasswordButton")}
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
