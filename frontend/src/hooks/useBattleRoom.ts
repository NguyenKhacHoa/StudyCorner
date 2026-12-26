"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { z } from "zod";
import { fetchWithSupabaseAuth, type SupabaseAuthLike } from "@/lib/api-client";
import { parseApiErrorMessage } from "@/lib/extraction-utils";
import { createClient } from "@/lib/supabase/client";

export const BattleStatusSchema = z.enum(["waiting", "in_progress", "finished"]);
export type BattleStatus = z.infer<typeof BattleStatusSchema>;

export const BattleParticipantSchema = z.object({
  user_id: z.string().uuid(),
  display_name: z.string(),
  score: z.number().int().min(0),
  correct_count: z.number().int().min(0),
  is_host: z.boolean(),
});

export const BattleQuestionPublicSchema = z.object({
  id: z.string().uuid(),
  stem: z.string(),
  question_type: z.string(),
  options: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      content: z.string(),
    }),
  ),
});

export const BattleRoomStateSchema = z.object({
  room_id: z.string().uuid(),
  room_code: z.string(),
  quiz_id: z.string().uuid(),
  quiz_title: z.string(),
  host_user_id: z.string().uuid(),
  is_host: z.boolean(),
  status: BattleStatusSchema,
  current_question_index: z.number().int().min(0),
  total_questions: z.number().int().min(0),
  time_per_question_sec: z.number().int().min(10).max(60),
  question_started_at: z.string().nullable().optional().default(null),
  participants: z.array(BattleParticipantSchema),
  current_question: BattleQuestionPublicSchema.nullable().optional().default(null),
  has_answered_current: z.boolean().optional().default(false),
  answered_count_current: z.number().int().min(0).optional().default(0),
});
export type BattleRoomState = z.infer<typeof BattleRoomStateSchema>;

export const CreateBattleResponseSchema = z.object({
  room_id: z.string().uuid(),
  room_code: z.string(),
  quiz_id: z.string().uuid(),
  status: BattleStatusSchema,
  total_questions: z.number().int().min(1),
  time_per_question_sec: z.number().int().min(10).max(60),
});
export type CreateBattleResponse = z.infer<typeof CreateBattleResponseSchema>;

export const JoinBattleResponseSchema = z.object({
  room_id: z.string().uuid(),
  room_code: z.string(),
  quiz_id: z.string().uuid(),
  status: BattleStatusSchema,
});
export type JoinBattleResponse = z.infer<typeof JoinBattleResponseSchema>;

export const LIVE_BATTLE_QUESTION_TYPES = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
] as const;
export type LiveBattleQuestionType = (typeof LIVE_BATTLE_QUESTION_TYPES)[number];

export function isMultiSelectBattleQuestion(questionType: string): boolean {
  return questionType === "multiple_choice" || questionType === "multi_select";
}

export function isShortAnswerBattleQuestion(questionType: string): boolean {
  return questionType === "short_answer";
}

export function getRecommendedBattleTimeSec(
  selectedTypes: readonly string[],
): number {
  return selectedTypes.includes("short_answer") ? 25 : 20;
}

export const BattleAnswerResponseSchema = z.object({
  question_id: z.string().uuid(),
  selected_answer: z.union([z.string(), z.array(z.string())]),
  is_correct: z.boolean(),
  points_earned: z.number().int().min(0),
  total_score: z.number().int().min(0),
  correct_count: z.number().int().min(0),
  time_taken_ms: z.number().int().min(0),
  correct_answers: z.array(z.string()),
});
export type BattleAnswerResponse = z.infer<typeof BattleAnswerResponseSchema>;

export function canShowBattleHostControls(
  room: Pick<BattleRoomState, "is_host"> | null | undefined,
): boolean {
  return Boolean(room?.is_host);
}

export async function createBattleRoomApi(
  supabase: SupabaseAuthLike,
  input: {
    quiz_id: string;
    question_count: number;
    time_per_question_sec: number;
    question_types?: string[];
  },
): Promise<CreateBattleResponse> {
  const { response, payload } = await fetchWithSupabaseAuth(
    supabase,
    "/api/battles",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
  if (!response.ok) {
    throw new Error(
      parseApiErrorMessage(payload, "Không thể tạo phòng Đấu trường."),
    );
  }
  const parsed = CreateBattleResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Phản hồi tạo phòng Đấu trường không hợp lệ.");
  }
  return parsed.data;
}

export async function joinBattleRoomApi(
  supabase: SupabaseAuthLike,
  roomCode: string,
): Promise<JoinBattleResponse> {
  const normalized = roomCode.trim().toUpperCase();
  const { response, payload } = await fetchWithSupabaseAuth(
    supabase,
    "/api/battles/join",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ room_code: normalized }),
    },
  );
  if (!response.ok) {
    throw new Error(
      parseApiErrorMessage(payload, "Không thể tham gia phòng đấu với mã này."),
    );
  }
  const parsed = JoinBattleResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error("Phản hồi tham gia phòng đấu không hợp lệ.");
  }
  return parsed.data;
}

export function useBattleRoom(rawRoomCode: string) {
  const roomCode = rawRoomCode.trim().toUpperCase();
  const supabase = useMemo(() => createClient(), []);
  const queryClient = useQueryClient();

  const roomQuery = useQuery<BattleRoomState, Error>({
    queryKey: ["studycorner", "battle-room", roomCode],
    enabled: roomCode.length >= 4,
    refetchInterval: (query) =>
      query.state.data?.status === "finished" ? false : 3500,
    queryFn: async () => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/battles/${encodeURIComponent(roomCode)}`,
      );
      if (response.status === 403) {
        // Thử auto-join nếu phòng đang waiting
        await joinBattleRoomApi(supabase, roomCode);
        const retry = await fetchWithSupabaseAuth(
          supabase,
          `/api/battles/${encodeURIComponent(roomCode)}`,
        );
        if (!retry.response.ok) {
          throw new Error(
            parseApiErrorMessage(retry.payload, "Không thể tải phòng đấu."),
          );
        }
        const parsedRetry = BattleRoomStateSchema.safeParse(retry.payload);
        if (!parsedRetry.success) {
          throw new Error("Dữ liệu phòng đấu không khớp schema chuẩn.");
        }
        return parsedRetry.data;
      }
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể tải trạng thái phòng đấu."),
        );
      }
      const parsed = BattleRoomStateSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Dữ liệu phòng đấu không khớp schema chuẩn.");
      }
      return parsed.data;
    },
  });

  const roomId = roomQuery.data?.room_id ?? null;

  useEffect(() => {
    if (!roomCode || !roomId) return;
    const channel = supabase
      .channel(`battle-room-${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "battle_rooms",
          filter: `id=eq.${roomId}`,
        },
        () => {
          void queryClient.invalidateQueries({
            queryKey: ["studycorner", "battle-room", roomCode],
          });
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "battle_participants",
          filter: `room_id=eq.${roomId}`,
        },
        () => {
          void queryClient.invalidateQueries({
            queryKey: ["studycorner", "battle-room", roomCode],
          });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, queryClient, roomCode, roomId]);

  const startMutation = useMutation<BattleRoomState, Error, void>({
    mutationFn: async () => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/battles/${encodeURIComponent(roomCode)}/start`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể bắt đầu trận đấu."),
        );
      }
      const parsed = BattleRoomStateSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi bắt đầu trận đấu không hợp lệ.");
      }
      return parsed.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["studycorner", "battle-room", roomCode], data);
    },
  });

  const nextMutation = useMutation<BattleRoomState, Error, void>({
    mutationFn: async () => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/battles/${encodeURIComponent(roomCode)}/next`,
        { method: "POST" },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể chuyển câu hỏi tiếp theo."),
        );
      }
      const parsed = BattleRoomStateSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi chuyển câu không hợp lệ.");
      }
      return parsed.data;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["studycorner", "battle-room", roomCode], data);
    },
  });

  const answerMutation = useMutation<
    BattleAnswerResponse,
    Error,
    { questionId: string; selectedAnswer: string | string[] }
  >({
    mutationFn: async ({ questionId, selectedAnswer }) => {
      const { response, payload } = await fetchWithSupabaseAuth(
        supabase,
        `/api/battles/${encodeURIComponent(roomCode)}/answer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question_id: questionId,
            selected_answer: selectedAnswer,
          }),
        },
      );
      if (!response.ok) {
        throw new Error(
          parseApiErrorMessage(payload, "Không thể nộp đáp án."),
        );
      }
      const parsed = BattleAnswerResponseSchema.safeParse(payload);
      if (!parsed.success) {
        throw new Error("Phản hồi chấm điểm không hợp lệ.");
      }
      return parsed.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["studycorner", "battle-room", roomCode],
      });
    },
  });

  return {
    room: roomQuery.data ?? null,
    isLoading: roomQuery.isLoading,
    isError: roomQuery.isError,
    error: roomQuery.error,
    refetch: roomQuery.refetch,

    startBattle: startMutation.mutateAsync,
    isStarting: startMutation.isPending,
    startError: startMutation.error,

    nextQuestion: nextMutation.mutateAsync,
    isAdvancing: nextMutation.isPending,
    nextError: nextMutation.error,

    submitAnswer: answerMutation.mutateAsync,
    isSubmittingAnswer: answerMutation.isPending,
    lastAnswerResult: answerMutation.data ?? null,
    answerError: answerMutation.error,
    resetAnswerResult: answerMutation.reset,
  };
}
