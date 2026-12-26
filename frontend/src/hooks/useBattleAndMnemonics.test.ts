import { describe, expect, it } from "vitest";
import {
  BattleAnswerResponseSchema,
  BattleRoomStateSchema,
  canShowBattleHostControls,
  getRecommendedBattleTimeSec,
  isMultiSelectBattleQuestion,
  isShortAnswerBattleQuestion,
} from "@/hooks/useBattleRoom";
import {
  applyOptimisticUpvote,
  MnemonicItemSchema,
  type MnemonicItem,
} from "@/hooks/useMnemonics";

describe("Live Quiz Battle — Lobby & Host Controls", () => {
  it("shows start/next host controls ONLY for host, hides for regular players", () => {
    const baseRoom = {
      room_id: "11111111-1111-4111-8111-111111111111",
      room_code: "SPQM7K",
      quiz_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      quiz_title: "Đề SPQM",
      host_user_id: "22222222-2222-4222-8222-222222222222",
      status: "waiting" as const,
      current_question_index: 0,
      total_questions: 10,
      time_per_question_sec: 20,
      question_started_at: null,
      participants: [
        {
          user_id: "22222222-2222-4222-8222-222222222222",
          display_name: "Host An",
          score: 0,
          correct_count: 0,
          is_host: true,
        },
        {
          user_id: "33333333-3333-4333-8333-333333333333",
          display_name: "Player Bình",
          score: 0,
          correct_count: 0,
          is_host: false,
        },
      ],
      current_question: null,
      has_answered_current: false,
      answered_count_current: 0,
    };

    const hostView = BattleRoomStateSchema.parse({ ...baseRoom, is_host: true });
    const playerView = BattleRoomStateSchema.parse({ ...baseRoom, is_host: false });

    expect(canShowBattleHostControls(hostView)).toBe(true);
    expect(canShowBattleHostControls(playerView)).toBe(false);
    expect(canShowBattleHostControls(null)).toBe(false);
  });
});

describe("Community Mnemonics — Display & Upvote Toggle", () => {
  it("parses mnemonics and toggles upvote count with top-first ordering", () => {
    const items: MnemonicItem[] = [
      MnemonicItemSchema.parse({
        id: "11111111-1111-4111-8111-111111111111",
        quiz_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        question_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        author_name: "Nguyễn An",
        content: "Mẹo 1: 9001 là quản lý chất lượng.",
        upvotes_count: 2,
        has_upvoted: false,
        is_owner: false,
        created_at: "2026-12-26T10:00:00Z",
      }),
      MnemonicItemSchema.parse({
        id: "22222222-2222-4222-8222-222222222222",
        quiz_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        question_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        author_name: "Trần Bình",
        content: "Mẹo 2: CMMI có 5 bậc như 5 ngón tay.",
        upvotes_count: 2,
        has_upvoted: false,
        is_owner: true,
        created_at: "2026-12-26T10:05:00Z",
      }),
    ];

    // Upvote item 2 -> moves to top with 3 upvotes
    const targetId = items[1]?.id ?? "";
    const afterUp = applyOptimisticUpvote(items, targetId);
    expect(afterUp[0]?.id).toBe(targetId);
    expect(afterUp[0]?.upvotes_count).toBe(3);
    expect(afterUp[0]?.has_upvoted).toBe(true);

    // Toggle off -> returns to 2 upvotes
    const afterDown = applyOptimisticUpvote(afterUp, targetId);
    const second = afterDown.find((m) => m.id === targetId);
    expect(second?.upvotes_count).toBe(2);
    expect(second?.has_upvoted).toBe(false);
  });
});


describe("Live Battle — Multi-select & Short-answer support", () => {
  it("classifies question types, recommends 25s for short_answer, and parses array/string answers", () => {
    expect(isMultiSelectBattleQuestion("multiple_choice")).toBe(true);
    expect(isMultiSelectBattleQuestion("multi_select")).toBe(true);
    expect(isMultiSelectBattleQuestion("single_choice")).toBe(false);
    expect(isShortAnswerBattleQuestion("short_answer")).toBe(true);

    expect(getRecommendedBattleTimeSec(["single_choice", "true_false"])).toBe(20);
    expect(getRecommendedBattleTimeSec(["single_choice", "short_answer"])).toBe(25);

    const multiAns = BattleAnswerResponseSchema.parse({
      question_id: "11111111-1111-4111-8111-111111111111",
      selected_answer: ["A", "C"],
      is_correct: true,
      points_earned: 880,
      total_score: 880,
      correct_count: 1,
      time_taken_ms: 4800,
      correct_answers: ["A", "C"],
    });
    expect(multiAns.selected_answer).toEqual(["A", "C"]);

    const shortAns = BattleAnswerResponseSchema.parse({
      question_id: "22222222-2222-4222-8222-222222222222",
      selected_answer: "Waterfall",
      is_correct: true,
      points_earned: 920,
      total_score: 1800,
      correct_count: 2,
      time_taken_ms: 3200,
      correct_answers: ["Waterfall | Thác nước"],
    });
    expect(shortAns.selected_answer).toBe("Waterfall");
  });
});
