"use client";

import type { User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  DUPLICATE_EMAIL_OAUTH_MESSAGE,
  ForgotPasswordFormSchema,
  LoginFormSchema,
  RegisterFormSchema,
  ResetPasswordFormSchema,
  detectAuthProviders,
  isDuplicateEmailSignUpResult,
  type ForgotPasswordFormInput,
  type LoginFormInput,
  type RegisterFormInput,
  type ResetPasswordFormInput,
} from "@/types/auth.schema";

export interface AuthActionResult {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string>;
}

function collectZodErrors(
  issues: Array<{ path: (string | number)[]; message: string }>,
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    if (!map[key]) {
      map[key] = issue.message;
    }
  }
  return map;
}

export function useAuth() {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoadingUser, setIsLoadingUser] = useState<boolean>(true);
  const [isPending, setIsPending] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadUser() {
      try {
        const [{ data, error: authError }, { data: sessionData }] =
          await Promise.all([
            supabase.auth.getUser(),
            supabase.auth.getSession(),
          ]);
        if (!active) return;
        if (authError) {
          setUser(null);
          setAccessToken(null);
        } else {
          setUser(data.user ?? null);
          setAccessToken(sessionData.session?.access_token ?? null);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Không thể kiểm tra phiên đăng nhập.");
      } finally {
        if (active) {
          setIsLoadingUser(false);
        }
      }
    }

    void loadUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      setAccessToken(session?.access_token ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const signUp = useCallback(
    async (input: RegisterFormInput): Promise<AuthActionResult> => {
      setError(null);
      const parsed = RegisterFormSchema.safeParse(input);
      if (!parsed.success) {
        const fieldErrors = collectZodErrors(parsed.error.issues);
        const firstMessage =
          parsed.error.issues[0]?.message ?? "Thông tin đăng ký chưa hợp lệ.";
        setError(firstMessage);
        return { ok: false, message: firstMessage, fieldErrors };
      }

      setIsPending(true);
      try {
        const redirectTo =
          typeof window !== "undefined"
            ? `${window.location.origin}/auth/callback?next=/profile`
            : undefined;

        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email: parsed.data.email,
          password: parsed.data.password,
          options: {
            emailRedirectTo: redirectTo,
            data: {
              display_name: parsed.data.display_name,
            },
          },
        });

        if (isDuplicateEmailSignUpResult(signUpData?.user, signUpError?.message)) {
          setError(DUPLICATE_EMAIL_OAUTH_MESSAGE);
          return { ok: false, message: DUPLICATE_EMAIL_OAUTH_MESSAGE };
        }

        if (signUpError) {
          setError(signUpError.message);
          return { ok: false, message: signUpError.message };
        }

        return {
          ok: true,
          message: "Đăng ký thành công. Vui lòng kiểm tra email để xác thực tài khoản.",
        };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Đăng ký thất bại, vui lòng thử lại.";
        setError(message);
        return { ok: false, message };
      } finally {
        setIsPending(false);
      }
    },
    [supabase],
  );

  const signIn = useCallback(
    async (input: LoginFormInput): Promise<AuthActionResult> => {
      setError(null);
      const parsed = LoginFormSchema.safeParse(input);
      if (!parsed.success) {
        const fieldErrors = collectZodErrors(parsed.error.issues);
        const firstMessage =
          parsed.error.issues[0]?.message ?? "Thông tin đăng nhập chưa hợp lệ.";
        setError(firstMessage);
        return { ok: false, message: firstMessage, fieldErrors };
      }

      setIsPending(true);
      try {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: parsed.data.email,
          password: parsed.data.password,
        });

        if (signInError) {
          setError(signInError.message);
          return { ok: false, message: signInError.message };
        }

        await queryClient.invalidateQueries();
        return { ok: true, message: "Đăng nhập thành công." };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Đăng nhập thất bại, vui lòng thử lại.";
        setError(message);
        return { ok: false, message };
      } finally {
        setIsPending(false);
      }
    },
    [queryClient, supabase],
  );

  const signInWithGoogle = useCallback(
    async (nextPath?: string): Promise<AuthActionResult> => {
      setError(null);
      setIsPending(true);
      try {
        const origin =
          typeof window !== "undefined" ? window.location.origin : "";
        const safeNext =
          nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
            ? `?next=${encodeURIComponent(nextPath)}`
            : "";
        const redirectTo = `${origin}/auth/callback${safeNext}`;

        const { error: oauthError } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo,
          },
        });

        if (oauthError) {
          setError(oauthError.message);
          return { ok: false, message: oauthError.message };
        }

        return { ok: true, message: "Đang chuyển hướng tới Google..." };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Không thể đăng nhập bằng Google, vui lòng thử lại.";
        setError(message);
        return { ok: false, message };
      } finally {
        setIsPending(false);
      }
    },
    [supabase],
  );

  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    setError(null);
    setIsPending(true);
    try {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        setError(signOutError.message);
        return { ok: false, message: signOutError.message };
      }

      queryClient.clear();
      setUser(null);
      setAccessToken(null);
      return { ok: true, message: "Đã đăng xuất." };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Đăng xuất thất bại, vui lòng thử lại.";
      setError(message);
      return { ok: false, message };
    } finally {
      setIsPending(false);
    }
  }, [queryClient, supabase]);

  const sendPasswordResetEmail = useCallback(
    async (input: ForgotPasswordFormInput): Promise<AuthActionResult> => {
      setError(null);
      const parsed = ForgotPasswordFormSchema.safeParse(input);
      if (!parsed.success) {
        const fieldErrors = collectZodErrors(parsed.error.issues);
        const firstMessage =
          parsed.error.issues[0]?.message ?? "Email chưa hợp lệ.";
        setError(firstMessage);
        return { ok: false, message: firstMessage, fieldErrors };
      }

      setIsPending(true);
      try {
        const redirectTo =
          typeof window !== "undefined"
            ? `${window.location.origin}/auth/callback?next=/reset-password`
            : undefined;

        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          parsed.data.email,
          { redirectTo },
        );

        if (resetError) {
          setError(resetError.message);
          return { ok: false, message: resetError.message };
        }

        return {
          ok: true,
          message: "Đã gửi liên kết đặt lại mật khẩu tới email của bạn.",
        };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Không thể gửi email đặt lại mật khẩu.";
        setError(message);
        return { ok: false, message };
      } finally {
        setIsPending(false);
      }
    },
    [supabase],
  );

  const providerInfo = useMemo(
    () =>
      detectAuthProviders(
        user?.identities,
        user?.app_metadata as
          | { provider?: string | null; providers?: string[] | null }
          | undefined,
        accessToken,
      ),
    [user?.identities, user?.app_metadata, accessToken],
  );

  const updatePassword = useCallback(
    async (input: ResetPasswordFormInput): Promise<AuthActionResult> => {
      setError(null);
      if (!providerInfo.canChangePassword) {
        const msg =
          "Phiên hiện tại đang đăng nhập qua Google. Mật khẩu và bảo mật được quản lý bởi tài khoản Google của bạn.";
        setError(msg);
        return { ok: false, message: msg };
      }

      const parsed = ResetPasswordFormSchema.safeParse(input);
      if (!parsed.success) {
        const fieldErrors = collectZodErrors(parsed.error.issues);
        const firstMessage =
          parsed.error.issues[0]?.message ?? "Mật khẩu mới chưa hợp lệ.";
        setError(firstMessage);
        return { ok: false, message: firstMessage, fieldErrors };
      }

      setIsPending(true);
      try {
        const { error: updateError } = await supabase.auth.updateUser({
          password: parsed.data.password,
        });

        if (updateError) {
          setError(updateError.message);
          return { ok: false, message: updateError.message };
        }

        return { ok: true, message: "Đổi mật khẩu thành công." };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Không thể đổi mật khẩu, vui lòng thử lại.";
        setError(message);
        return { ok: false, message };
      } finally {
        setIsPending(false);
      }
    },
    [providerInfo.canChangePassword, supabase],
  );

  return {
    user,
    authProvider: providerInfo.authProvider,
    isOAuthOnly: providerInfo.isOAuthOnly,
    isOAuthSession: providerInfo.isOAuthSession,
    canChangePassword: providerInfo.canChangePassword,
    authMethodLabel: providerInfo.authMethodLabel,
    isLoadingUser,
    isPending,
    error,
    clearError,
    signUp,
    signIn,
    signInWithGoogle,
    signOut,
    sendPasswordResetEmail,
    updatePassword,
    changePassword: updatePassword,
  };
}
