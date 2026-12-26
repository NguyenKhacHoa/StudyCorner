"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { z } from "zod";
import { fetchWithSupabaseAuth } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import { createClient } from "@/lib/supabase/client";

export const MnemonicItemSchema = z.object({
  id: z.string().uuid(),
  quiz_id: z.string().uuid(),
  question_id: z.string().uuid(),
  author_name: z.string(),
  content: z.string(),
  upvotes_count: z.number().int().min(0),
  has_upvoted: z.boolean(),
  is_owner: z.boolean(),
  created_at: z.string(),
});
export type MnemonicItem = z.infer<typeof MnemonicItemSchema>;

export const MnemonicsListSchema = z.object({
  items: z.array(MnemonicItemSchema),
});

export const ToggleUpvoteResponseSchema = z.object({
  mnemonic_id: z.string().uuid(),
  upvotes_count: z.number().int().min(0),
  has_upvoted: z.boolean(),
});
export type ToggleUpvoteResponse = z.infer<typeof ToggleUpvoteResponseSchema>;

export function applyOptimisticUpvote(
  items: readonly MnemonicItem[],
  mnemonicId: string,
): MnemonicItem[] {
  return items
    .map((m) => {
      if (m.id !== mnemonicId) return m;
      const nextUpvoted = !m.has_upvoted;
      return {
        ...m,
        has_upvoted: nextUpvoted,
        upvotes_count: Math.max(0, m.upvotes_count + (nextUpvoted ? 1 : -1)),
      };
    })
    .sort((a, b) => b.upvotes_count - a.upvotes_count);
}

export function useMnemonics(questionId: string, enabled: boolean = true) {
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();
  const queryKey = ["studycorner", "mnemonics", questionId] as const;

  const listQuery = useQuery<MnemonicItem[], Error>({
    queryKey,
    enabled: Boolean(questionId) && enabled,
    queryFn: async () => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/questions/${encodeURIComponent(questionId)}/mnemonics`,
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tải mẹo nhớ cộng đồng."),
        );
      }
      const parsed = MnemonicsListSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu mẹo nhớ cộng đồng không khớp schema chuẩn.");
      }
      return parsed.data.items;
    },
  });

  const createMutation = useMutation<MnemonicItem, Error, string>({
    mutationFn: async (content) => {
      const trimmed = content.trim();
      if (trimmed.length < 3 || trimmed.length > 500) {
        throw new Error("Mẹo nhớ cần có từ 3 đến 500 ký tự.");
      }
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/questions/${encodeURIComponent(questionId)}/mnemonics`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: trimmed }),
        },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể đăng mẹo nhớ mới."),
        );
      }
      const parsed = MnemonicItemSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi đăng mẹo nhớ không hợp lệ.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  const upvoteMutation = useMutation<ToggleUpvoteResponse, Error, string>({
    mutationFn: async (mnemonicId) => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/mnemonics/${encodeURIComponent(mnemonicId)}/upvote`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể cập nhật lượt thích."),
        );
      }
      const parsed = ToggleUpvoteResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi upvote không hợp lệ.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  const deleteMutation = useMutation<void, Error, string>({
    mutationFn: async (mnemonicId) => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/mnemonics/${encodeURIComponent(mnemonicId)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể xóa mẹo nhớ."),
        );
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  return {
    items: listQuery.data ?? [],
    isLoading: listQuery.isLoading,
    error: listQuery.error,
    addMnemonic: createMutation.mutateAsync,
    isAdding: createMutation.isPending,
    addError: createMutation.error,
    toggleUpvote: upvoteMutation.mutateAsync,
    isUpvoting: upvoteMutation.isPending,
    deleteMnemonic: deleteMutation.mutateAsync,
    isDeleting: deleteMutation.isPending,
  };
}
