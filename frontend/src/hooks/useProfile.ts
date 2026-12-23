"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  ProfileRowSchema,
  UpdateProfileFormSchema,
  computeDailyQuota,
  type DailyQuotaSummary,
  type ProfileRow,
  type UpdateProfileFormInput,
} from "@/types/auth.schema";

export const PROFILE_QUERY_KEY = ["studycorner", "profile"] as const;

export interface ProfileQueryData {
  profile: ProfileRow;
  email: string | null;
  dailyQuota: DailyQuotaSummary;
}

export function useProfile() {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const profileQuery = useQuery<ProfileQueryData | null, Error>({
    queryKey: PROFILE_QUERY_KEY,
    queryFn: async () => {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw new Error(userError.message);
      }
      if (!user) {
        return null;
      }

      const { data, error: profileError } = await supabase
        .from("profiles")
        .select(
          "id, display_name, avatar_url, study_goal, role, daily_extraction_limit, daily_extractions_used, daily_pages_limit, daily_pages_used, quota_reset_date, created_at, updated_at",
        )
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) {
        throw new Error(profileError.message);
      }
      if (!data) {
        return null;
      }

      const parsed = ProfileRowSchema.safeParse(data);
      if (!parsed.success) {
        throw new Error("Dữ liệu hồ sơ từ máy chủ không khớp schema chuẩn.");
      }

      return {
        profile: parsed.data,
        email: user.email ?? null,
        dailyQuota: computeDailyQuota(parsed.data),
      };
    },
  });

  const updateMutation = useMutation<ProfileRow, Error, UpdateProfileFormInput>({
    mutationFn: async (input) => {
      const parsedInput = UpdateProfileFormSchema.safeParse(input);
      if (!parsedInput.success) {
        throw new Error(
          parsedInput.error.issues[0]?.message ?? "Thông tin cập nhật chưa hợp lệ.",
        );
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.");
      }

      const { data, error: updateError } = await supabase
        .from("profiles")
        .update({
          display_name: parsedInput.data.display_name,
          study_goal: parsedInput.data.study_goal,
        })
        .eq("id", user.id)
        .select(
          "id, display_name, avatar_url, study_goal, role, daily_extraction_limit, daily_extractions_used, daily_pages_limit, daily_pages_used, quota_reset_date, created_at, updated_at",
        )
        .single();

      if (updateError) {
        throw new Error(updateError.message);
      }

      const parsedRow = ProfileRowSchema.safeParse(data);
      if (!parsedRow.success) {
        throw new Error("Dữ liệu hồ sơ trả về sau cập nhật không hợp lệ.");
      }

      return parsedRow.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY });
    },
  });

  const role = profileQuery.data?.profile.role ?? "user";

  return {
    profile: profileQuery.data?.profile ?? null,
    email: profileQuery.data?.email ?? null,
    role,
    isAdmin: role === "admin",
    dailyQuota: profileQuery.data?.dailyQuota ?? null,
    isLoading: profileQuery.isLoading,
    isError: profileQuery.isError,
    error: profileQuery.error,
    refetch: profileQuery.refetch,
    updateProfile: updateMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
    updateError: updateMutation.error,
  };
}
