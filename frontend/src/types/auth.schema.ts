import { z } from "zod";

const EmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Email không đúng định dạng.");

const StrongPasswordSchema = z
  .string()
  .min(8, "Mật khẩu phải có ít nhất 8 ký tự.")
  .max(128, "Mật khẩu không được vượt quá 128 ký tự.")
  .refine(
    (value) => /[A-Za-z]/.test(value) && /\d/.test(value),
    "Mật khẩu phải gồm cả chữ cái và chữ số.",
  );

export const LoginFormSchema = z
  .object({
    email: EmailSchema,
    password: z.string().min(1, "Vui lòng nhập mật khẩu."),
  })
  .strict();
export type LoginFormInput = z.infer<typeof LoginFormSchema>;

export const RegisterFormSchema = z
  .object({
    display_name: z
      .string()
      .trim()
      .min(2, "Tên hiển thị phải có ít nhất 2 ký tự.")
      .max(80, "Tên hiển thị không được vượt quá 80 ký tự."),
    email: EmailSchema,
    password: StrongPasswordSchema,
    confirm_password: z.string().min(1, "Vui lòng xác nhận mật khẩu."),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.password !== data.confirm_password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirm_password"],
        message: "Mật khẩu xác nhận không khớp.",
      });
    }
  });
export type RegisterFormInput = z.infer<typeof RegisterFormSchema>;

export const ForgotPasswordFormSchema = z
  .object({
    email: EmailSchema,
  })
  .strict();
export type ForgotPasswordFormInput = z.infer<typeof ForgotPasswordFormSchema>;

export const ResetPasswordFormSchema = z
  .object({
    password: StrongPasswordSchema,
    confirm_password: z.string().min(1, "Vui lòng xác nhận mật khẩu mới."),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.password !== data.confirm_password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirm_password"],
        message: "Mật khẩu xác nhận không khớp.",
      });
    }
  });
export type ResetPasswordFormInput = z.infer<typeof ResetPasswordFormSchema>;

export const UpdateProfileFormSchema = z
  .object({
    display_name: z
      .string()
      .trim()
      .min(2, "Tên hiển thị phải có ít nhất 2 ký tự.")
      .max(80, "Tên hiển thị không được vượt quá 80 ký tự."),
    study_goal: z
      .string()
      .trim()
      .max(300, "Mục tiêu học tập không được vượt quá 300 ký tự.")
      .transform((value) => (value.length === 0 ? null : value))
      .nullable()
      .optional()
      .default(null),
  })
  .strict();
export type UpdateProfileFormInput = z.input<typeof UpdateProfileFormSchema>;
export type UpdateProfileFormOutput = z.output<typeof UpdateProfileFormSchema>;

export const UserRoleSchema = z.enum(["user", "admin"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const ProfileRowSchema = z
  .object({
    id: z.string().uuid(),
    display_name: z.string().nullable(),
    avatar_url: z.string().nullable(),
    study_goal: z.string().nullable().optional().default(null),
    role: UserRoleSchema.optional().default("user"),
    daily_extraction_limit: z.number().int().min(0),
    daily_extractions_used: z.number().int().min(0),
    daily_pages_limit: z.number().int().min(0),
    daily_pages_used: z.number().int().min(0),
    quota_reset_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    created_at: z.string(),
    updated_at: z.string(),
  })
  .strict();
export type ProfileRow = z.infer<typeof ProfileRowSchema>;

export interface DailyQuotaSummary {
  filesUsed: number;
  filesLimit: number;
  filesPercent: number;
  pagesUsed: number;
  pagesLimit: number;
  pagesPercent: number;
  quotaResetDate: string;
  isUnlimited: boolean;
}

function clampPercent(used: number, limit: number): number {
  if (limit <= 0) {
    return 100;
  }
  const raw = Math.round((used / limit) * 100);
  return Math.max(0, Math.min(100, raw));
}

export function computeDailyQuota(
  profile: ProfileRow,
  todayIsoDate?: string,
): DailyQuotaSummary {
  const isUnlimited = profile.role === "admin";
  const today = todayIsoDate ?? new Date().toISOString().slice(0, 10);
  const isSameDay = profile.quota_reset_date >= today;

  const filesUsed = isSameDay ? profile.daily_extractions_used : 0;
  const pagesUsed = isSameDay ? profile.daily_pages_used : 0;

  return {
    filesUsed,
    filesLimit: profile.daily_extraction_limit,
    filesPercent: isUnlimited
      ? 0
      : clampPercent(filesUsed, profile.daily_extraction_limit),
    pagesUsed,
    pagesLimit: profile.daily_pages_limit,
    pagesPercent: isUnlimited
      ? 0
      : clampPercent(pagesUsed, profile.daily_pages_limit),
    quotaResetDate: profile.quota_reset_date,
    isUnlimited,
  };
}

export interface AuthProviderInfo {
  authProvider: "google" | "email";
  hasGoogle: boolean;
  hasEmail: boolean;
  isOAuthOnly: boolean;
  isOAuthSession: boolean;
  canChangePassword: boolean;
  authMethodLabel: string;
}

export interface SupabaseAppMetadataLike {
  provider?: string | null;
  providers?: ReadonlyArray<string | null> | null;
}

function decodeBase64UrlToUtf8(segment: string): string | null {
  try {
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const padLength = (4 - (base64.length % 4)) % 4;
    const padded = base64 + "=".repeat(padLength);
    if (typeof atob === "function") {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    if (typeof Buffer !== "undefined") {
      return Buffer.from(padded, "base64").toString("utf-8");
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Giải mã payload JWT `access_token` để đọc danh sách `amr` (Authentication Methods References),
 * ví dụ `[{ method: "oauth" }]` hoặc `[{ method: "password" }]`.
 */
export function decodeJwtAmrMethods(
  accessToken: string | null | undefined,
): string[] {
  if (!accessToken || typeof accessToken !== "string") {
    return [];
  }
  const parts = accessToken.split(".");
  if (parts.length < 2 || !parts[1]) {
    return [];
  }
  const decoded = decodeBase64UrlToUtf8(parts[1]);
  if (!decoded) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(decoded);
    if (!parsed || typeof parsed !== "object") {
      return [];
    }
    const rawAmr = (parsed as { amr?: unknown }).amr;
    if (!Array.isArray(rawAmr)) {
      return [];
    }
    const methods: string[] = [];
    for (const entry of rawAmr) {
      if (typeof entry === "string" && entry.trim()) {
        methods.push(entry.trim().toLowerCase());
      } else if (
        entry &&
        typeof entry === "object" &&
        typeof (entry as { method?: unknown }).method === "string"
      ) {
        const m = (entry as { method: string }).method.trim().toLowerCase();
        if (m) {
          methods.push(m);
        }
      }
    }
    return methods;
  } catch {
    return [];
  }
}

export function detectAuthProviders(
  identities: ReadonlyArray<{ provider?: string | null }> | null | undefined,
  appMetadata?: SupabaseAppMetadataLike | null,
  accessToken?: string | null,
): AuthProviderInfo {
  const identityProviders = new Set(
    (identities ?? [])
      .map((item) => item.provider?.toLowerCase().trim())
      .filter((p): p is string => Boolean(p)),
  );

  const providers = new Set(identityProviders);
  const metaProvider = appMetadata?.provider?.toLowerCase().trim() || null;
  if (metaProvider) {
    providers.add(metaProvider);
  }
  for (const p of appMetadata?.providers ?? []) {
    const normalized = p?.toLowerCase().trim();
    if (normalized) {
      providers.add(normalized);
    }
  }

  const hasGoogle = providers.has("google");
  const hasEmail = providers.has("email");
  const isOAuthOnly = hasGoogle && !hasEmail;

  const amrMethods = decodeJwtAmrMethods(accessToken);
  const hasAmrOAuth = amrMethods.includes("oauth");
  const hasAmrPassword = amrMethods.includes("password");

  const isOAuthSession =
    isOAuthOnly ||
    (hasAmrOAuth && !hasAmrPassword) ||
    (metaProvider === "google" && !hasAmrPassword) ||
    (hasGoogle && !hasAmrPassword && amrMethods.length > 0);

  const canChangePassword = !isOAuthSession && hasEmail;

  const authProvider: "google" | "email" = isOAuthSession ? "google" : "email";
  const authMethodLabel = isOAuthSession ? "Google OAuth" : "Email & Mật khẩu";

  return {
    authProvider,
    hasGoogle,
    hasEmail,
    isOAuthOnly,
    isOAuthSession,
    canChangePassword,
    authMethodLabel,
  };
}

export const DUPLICATE_EMAIL_OAUTH_MESSAGE =
  "Email này đã tồn tại hoặc đã đăng ký bằng Google. Vui lòng đăng nhập bằng Google.";

export function isDuplicateEmailSignUpResult(
  user: { identities?: ReadonlyArray<unknown> | null } | null | undefined,
  errorMessage?: string | null,
): boolean {
  if (user && Array.isArray(user.identities) && user.identities.length === 0) {
    return true;
  }
  if (errorMessage) {
    const lower = errorMessage.toLowerCase();
    if (
      lower.includes("already registered") ||
      lower.includes("already exists") ||
      lower.includes("user already") ||
      lower.includes("duplicate")
    ) {
      return true;
    }
  }
  return false;
}
