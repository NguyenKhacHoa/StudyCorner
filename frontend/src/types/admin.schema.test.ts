import { describe, expect, it } from "vitest";
import {
  getPasswordInputType,
  getPasswordToggleLabel,
  togglePasswordVisibility,
} from "@/components/ui/PasswordInput";
import {
  isAdminPath,
  isProtectedPath,
  resolveRouteAccess,
} from "@/lib/supabase/middleware";
import {
  AdminCleanupSummarySchema,
  AdminDeleteQuizResponseSchema,
  AdminJobsListSchema,
  AdminOverviewSchema,
  AdminQuizzesListSchema,
  AdminUpdateUserInputSchema,
  AdminUsersListSchema,
  computeJobStatusPercentages,
} from "@/types/admin.schema";
import { ProfileRowSchema } from "@/types/auth.schema";

describe("PasswordInput visibility toggle helpers", () => {
  it("toggles between password and text with accessible Vietnamese labels", () => {
    let visible = false;
    expect(getPasswordInputType(visible)).toBe("password");
    expect(getPasswordToggleLabel(visible)).toBe("Hiện mật khẩu");

    visible = togglePasswordVisibility(visible);
    expect(visible).toBe(true);
    expect(getPasswordInputType(visible)).toBe("text");
    expect(getPasswordToggleLabel(visible)).toBe("Ẩn mật khẩu");

    visible = togglePasswordVisibility(visible);
    expect(visible).toBe(false);
    expect(getPasswordInputType(visible)).toBe("password");
  });
});

describe("Admin route guard & middleware helpers", () => {
  it("identifies /admin as protected and admin-only", () => {
    expect(isProtectedPath("/admin")).toBe(true);
    expect(isProtectedPath("/admin/users")).toBe(true);
    expect(isAdminPath("/admin")).toBe(true);
    expect(isAdminPath("/admin/jobs")).toBe(true);
    expect(isAdminPath("/quizzes")).toBe(false);
  });

  it("redirects unauthenticated to /login, non-admin to /quizzes, and allows admin", () => {
    expect(resolveRouteAccess("/admin", false, null)).toBe("redirect_login");
    expect(resolveRouteAccess("/admin", true, "user")).toBe("redirect_quizzes");
    expect(resolveRouteAccess("/admin", true, null)).toBe("redirect_quizzes");
    expect(resolveRouteAccess("/admin", true, "admin")).toBe("allow");
    expect(resolveRouteAccess("/quizzes", true, "user")).toBe("allow");
  });
});

describe("Admin & Profile Role Zod Schemas", () => {
  it("validates role on ProfileRowSchema with default user", () => {
    const base = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      display_name: "Admin User",
      avatar_url: null,
      daily_extraction_limit: 5,
      daily_extractions_used: 0,
      daily_pages_limit: 100,
      daily_pages_used: 0,
      quota_reset_date: "2026-12-22",
      created_at: "2026-12-22T01:00:00Z",
      updated_at: "2026-12-22T01:00:00Z",
    };

    expect(ProfileRowSchema.parse(base).role).toBe("user");
    expect(ProfileRowSchema.parse({ ...base, role: "admin" }).role).toBe("admin");
    expect(ProfileRowSchema.safeParse({ ...base, role: "superadmin" }).success).toBe(
      false,
    );
  });

  it("validates AdminOverviewSchema & computes job status breakdown percentages", () => {
    const overview = AdminOverviewSchema.parse({
      total_users: 12,
      total_quizzes: 40,
      total_attempts: 95,
      total_jobs: 50,
      jobs_completed: 40,
      jobs_review_ready: 15,
      jobs_failed: 5,
      jobs_processing: 5,
      total_pages_processed: 410,
      total_tokens_used: 125000,
    });
    expect(overview.total_attempts).toBe(95);
    expect(computeJobStatusPercentages(overview)).toEqual({
      completedPct: 80,
      processingPct: 10,
      failedPct: 10,
    });
  });

  it("validates AdminUsersListSchema, reset_daily_usage, AdminJobsListSchema, and AdminQuizzesListSchema", () => {
    const users = AdminUsersListSchema.parse({
      items: [
        {
          id: "550e8400-e29b-41d4-a716-446655440000",
          email: "student@studycorner.vn",
          display_name: "An",
          avatar_url: null,
          role: "user",
          daily_extraction_limit: 5,
          daily_extractions_used: 1,
          daily_pages_limit: 100,
          daily_pages_used: 20,
          quota_reset_date: "2026-12-22",
          created_at: "2026-12-22T01:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });
    expect(users.items).toHaveLength(1);

    expect(AdminUpdateUserInputSchema.safeParse({}).success).toBe(false);
    expect(
      AdminUpdateUserInputSchema.safeParse({ reset_daily_usage: true }).success,
    ).toBe(true);

    const jobs = AdminJobsListSchema.parse({
      items: [
        {
          id: "550e8400-e29b-41d4-a716-446655440001",
          user_id: "550e8400-e29b-41d4-a716-446655440000",
          file_name: "de-thi.pdf",
          source_file_type: "pdf",
          status: "failed",
          total_pages: 5,
          processed_pages: 0,
          progress_percent: 0,
          current_step: "Thất bại",
          total_tokens: 0,
          error_code: "INVALID_MIME",
          error_message: "Sai định dạng",
          created_at: "2026-12-22T01:00:00Z",
          updated_at: "2026-12-22T01:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });
    expect(jobs.items[0]!.status).toBe("failed");

    const quizzes = AdminQuizzesListSchema.parse({
      items: [
        {
          id: "550e8400-e29b-41d4-a716-446655440002",
          title: "Đề Toán 12",
          subject_tag: "Toán học",
          owner_id: "550e8400-e29b-41d4-a716-446655440000",
          owner_name: "An",
          owner_email: "student@studycorner.vn",
          question_count: 20,
          is_public: false,
          created_at: "2026-12-22T01:00:00Z",
          updated_at: "2026-12-22T01:00:00Z",
        },
      ],
      total: 1,
      page: 1,
      page_size: 20,
    });
    expect(quizzes.items[0]!.question_count).toBe(20);

    expect(
      AdminDeleteQuizResponseSchema.parse({
        deleted: true,
        quiz_id: "550e8400-e29b-41d4-a716-446655440002",
      }).deleted,
    ).toBe(true);

    expect(
      AdminCleanupSummarySchema.parse({
        scanned: 3,
        cleaned: 3,
        storage_deleted: 3,
        failed_deletes: 0,
        cleaned_job_ids: ["j1", "j2", "j3"],
        dry_run: false,
      }).cleaned,
    ).toBe(3);
  });
});
