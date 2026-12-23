import { describe, expect, it } from "vitest";
import { isAuthPath, isProtectedPath } from "@/lib/supabase/middleware";
import {
  ForgotPasswordFormSchema,
  LoginFormSchema,
  ProfileRowSchema,
  RegisterFormSchema,
  ResetPasswordFormSchema,
  UpdateProfileFormSchema,
  computeDailyQuota,
  decodeJwtAmrMethods,
  detectAuthProviders,
  isDuplicateEmailSignUpResult,
} from "./auth.schema";

describe("LoginFormSchema", () => {
  it("accepts valid email and password, normalizing email to lowercase", () => {
    const parsed = LoginFormSchema.parse({
      email: "  Student@Example.COM ",
      password: "Password123",
    });
    expect(parsed.email).toBe("student@example.com");
  });

  it("rejects invalid email and empty password", () => {
    expect(
      LoginFormSchema.safeParse({ email: "not-an-email", password: "abc" }).success,
    ).toBe(false);
    expect(
      LoginFormSchema.safeParse({ email: "a@b.com", password: "" }).success,
    ).toBe(false);
  });
});

describe("RegisterFormSchema", () => {
  it("accepts valid registration payload", () => {
    const parsed = RegisterFormSchema.parse({
      display_name: "  Nguyễn Văn An  ",
      email: "an@example.com",
      password: "Password123",
      confirm_password: "Password123",
    });
    expect(parsed.display_name).toBe("Nguyễn Văn An");
  });

  it("rejects short display_name", () => {
    const result = RegisterFormSchema.safeParse({
      display_name: "A",
      email: "an@example.com",
      password: "Password123",
      confirm_password: "Password123",
    });
    expect(result.success).toBe(false);
  });

  it("rejects weak password without digit or under 8 chars", () => {
    expect(
      RegisterFormSchema.safeParse({
        display_name: "An Nguyen",
        email: "an@example.com",
        password: "short1",
        confirm_password: "short1",
      }).success,
    ).toBe(false);

    expect(
      RegisterFormSchema.safeParse({
        display_name: "An Nguyen",
        email: "an@example.com",
        password: "onlyletters",
        confirm_password: "onlyletters",
      }).success,
    ).toBe(false);
  });

  it("rejects mismatched confirm_password", () => {
    const result = RegisterFormSchema.safeParse({
      display_name: "An Nguyen",
      email: "an@example.com",
      password: "Password123",
      confirm_password: "Password456",
    });
    expect(result.success).toBe(false);
  });
});

describe("ForgotPasswordFormSchema & ResetPasswordFormSchema", () => {
  it("validates forgot password email", () => {
    expect(
      ForgotPasswordFormSchema.safeParse({ email: "user@studycorner.vn" }).success,
    ).toBe(true);
    expect(
      ForgotPasswordFormSchema.safeParse({ email: "bad-email" }).success,
    ).toBe(false);
  });

  it("validates reset password matching and strength", () => {
    expect(
      ResetPasswordFormSchema.safeParse({
        password: "NewPassword1",
        confirm_password: "NewPassword1",
      }).success,
    ).toBe(true);

    expect(
      ResetPasswordFormSchema.safeParse({
        password: "NewPassword1",
        confirm_password: "Different1",
      }).success,
    ).toBe(false);
  });
});

describe("UpdateProfileFormSchema", () => {
  it("normalizes empty study_goal to null", () => {
    const parsed = UpdateProfileFormSchema.parse({
      display_name: "Trần Minh",
      study_goal: "   ",
    });
    expect(parsed.display_name).toBe("Trần Minh");
    expect(parsed.study_goal).toBeNull();
  });

  it("rejects study_goal longer than 300 characters", () => {
    const result = UpdateProfileFormSchema.safeParse({
      display_name: "Trần Minh",
      study_goal: "a".repeat(301),
    });
    expect(result.success).toBe(false);
  });

  it("rejects extra injected fields like daily_pages_limit", () => {
    const result = UpdateProfileFormSchema.safeParse({
      display_name: "Trần Minh",
      study_goal: "Ôn thi đại học",
      daily_pages_limit: 9999,
    });
    expect(result.success).toBe(false);
  });
});

describe("ProfileRowSchema & computeDailyQuota", () => {
  const sampleProfile = ProfileRowSchema.parse({
    id: "550e8400-e29b-41d4-a716-446655440000",
    display_name: "Lê Hoa",
    avatar_url: null,
    study_goal: "Đạt 9.0 Toán",
    daily_extraction_limit: 20,
    daily_extractions_used: 4,
    daily_pages_limit: 100,
    daily_pages_used: 35,
    quota_reset_date: "2026-12-22",
    created_at: "2026-12-22T01:00:00Z",
    updated_at: "2026-12-22T02:00:00Z",
  });

  it("computes same-day quota percentages accurately", () => {
    const quota = computeDailyQuota(sampleProfile, "2026-12-22");
    expect(quota.filesUsed).toBe(4);
    expect(quota.filesPercent).toBe(20);
    expect(quota.pagesUsed).toBe(35);
    expect(quota.pagesPercent).toBe(35);
    expect(quota.isUnlimited).toBe(false);
  });

  it("resets displayed usage to 0 when quota_reset_date is in the past", () => {
    const quota = computeDailyQuota(sampleProfile, "2026-12-23");
    expect(quota.filesUsed).toBe(0);
    expect(quota.filesPercent).toBe(0);
    expect(quota.pagesUsed).toBe(0);
    expect(quota.pagesPercent).toBe(0);
  });

  it("marks admin profile quota as unlimited", () => {
    const adminProfile = ProfileRowSchema.parse({
      ...sampleProfile,
      role: "admin",
    });
    const quota = computeDailyQuota(adminProfile, "2026-12-22");
    expect(quota.isUnlimited).toBe(true);
    expect(quota.filesPercent).toBe(0);
    expect(quota.pagesPercent).toBe(0);
  });
});

describe("Google OAuth provider detection & duplicate email guard", () => {
  function makeFakeJwt(payload: Record<string, unknown>): string {
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `${header}.${body}.signature`;
  }

  it("marks Google-only or Google-session account as !canChangePassword", () => {
    const googleOnly = detectAuthProviders([{ provider: "google" }]);
    expect(googleOnly.isOAuthOnly).toBe(true);
    expect(googleOnly.isOAuthSession).toBe(true);
    expect(googleOnly.canChangePassword).toBe(false);
    expect(googleOnly.authProvider).toBe("google");
    expect(googleOnly.authMethodLabel).toBe("Google OAuth");

    const googleFromMeta = detectAuthProviders([], {
      provider: "google",
      providers: ["google"],
    });
    expect(googleFromMeta.isOAuthOnly).toBe(true);
    expect(googleFromMeta.isOAuthSession).toBe(true);
    expect(googleFromMeta.canChangePassword).toBe(false);
    expect(googleFromMeta.authMethodLabel).toBe("Google OAuth");

    const emailOnly = detectAuthProviders([{ provider: "email" }], {
      provider: "email",
      providers: ["email"],
    });
    expect(emailOnly.isOAuthOnly).toBe(false);
    expect(emailOnly.isOAuthSession).toBe(false);
    expect(emailOnly.canChangePassword).toBe(true);
    expect(emailOnly.authProvider).toBe("email");
    expect(emailOnly.authMethodLabel).toBe("Email & Mật khẩu");

    const googleSessionWithLinkedEmail = detectAuthProviders(
      [{ provider: "google" }, { provider: "email" }],
      { provider: "google", providers: ["email", "google"] },
    );
    expect(googleSessionWithLinkedEmail.canChangePassword).toBe(false);
    expect(googleSessionWithLinkedEmail.authMethodLabel).toBe("Google OAuth");
  });

  it("detects auto-linked email+google account logged in via Google OAuth using JWT amr", () => {
    const oauthJwt = makeFakeJwt({
      sub: "550e8400-e29b-41d4-a716-446655440000",
      amr: [{ method: "oauth", timestamp: 1700000000 }],
    });
    expect(decodeJwtAmrMethods(oauthJwt)).toEqual(["oauth"]);

    // Tài khoản từng tạo bằng email rồi link Google -> app_metadata.provider vẫn là 'email',
    // nhưng JWT amr của phiên hiện tại là 'oauth' -> BẮT BUỘC ẩn đổi mật khẩu!
    const linkedOAuthSession = detectAuthProviders(
      [{ provider: "email" }, { provider: "google" }],
      { provider: "email", providers: ["email", "google"] },
      oauthJwt,
    );
    expect(linkedOAuthSession.isOAuthSession).toBe(true);
    expect(linkedOAuthSession.canChangePassword).toBe(false);
    expect(linkedOAuthSession.authProvider).toBe("google");
    expect(linkedOAuthSession.authMethodLabel).toBe("Google OAuth");

    // Ngược lại, nếu đăng nhập bằng mật khẩu (amr = password) -> được phép đổi mật khẩu
    const passwordJwt = makeFakeJwt({
      sub: "550e8400-e29b-41d4-a716-446655440000",
      amr: [{ method: "password", timestamp: 1700000000 }],
    });
    const linkedPasswordSession = detectAuthProviders(
      [{ provider: "email" }, { provider: "google" }],
      { provider: "email", providers: ["email", "google"] },
      passwordJwt,
    );
    expect(linkedPasswordSession.isOAuthSession).toBe(false);
    expect(linkedPasswordSession.canChangePassword).toBe(true);
    expect(linkedPasswordSession.authMethodLabel).toBe("Email & Mật khẩu");
  });

  it("detects duplicate email signup when Supabase returns empty identities or duplicate error", () => {
    expect(isDuplicateEmailSignUpResult({ identities: [] }, null)).toBe(true);
    expect(
      isDuplicateEmailSignUpResult(null, "User already registered"),
    ).toBe(true);
    expect(
      isDuplicateEmailSignUpResult({ identities: [{ provider: "email" }] }, null),
    ).toBe(false);
  });
});

describe("Middleware route guards", () => {
  it("protects required app routes", () => {
    expect(isProtectedPath("/dashboard")).toBe(true);
    expect(isProtectedPath("/upload")).toBe(true);
    expect(isProtectedPath("/quizzes/123/play")).toBe(true);
    expect(isProtectedPath("/editor/123")).toBe(true);
    expect(isProtectedPath("/study/abc")).toBe(true);
    expect(isProtectedPath("/profile")).toBe(true);
    expect(isProtectedPath("/login")).toBe(false);
    expect(isProtectedPath("/")).toBe(false);
  });

  it("identifies auth routes", () => {
    expect(isAuthPath("/login")).toBe(true);
    expect(isAuthPath("/register")).toBe(true);
    expect(isAuthPath("/forgot-password")).toBe(false);
  });
});
