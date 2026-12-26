import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  advanceFlashcardQueue,
  resolveFlashcardShortcut,
} from "./flashcard-utils";

describe("Flashcard player shortcuts & SM-2 queue progression", () => {
  it("flips card on Space and maps keys 1-4 to SM-2 ratings only after flipping", () => {
    // Chưa lật thẻ: Space -> flip, phím 3 (good) chưa được phép rate
    expect(
      resolveFlashcardShortcut(
        { key: " ", code: "Space" },
        { isFlipped: false, isSubmitting: false, isTypingInInput: false },
      ),
    ).toEqual({ type: "flip" });

    expect(
      resolveFlashcardShortcut(
        { key: "3" },
        { isFlipped: false, isSubmitting: false, isTypingInInput: false },
      ),
    ).toEqual({ type: "none" });

    // Sau khi lật thẻ: 1=again, 2=hard, 3=good, 4=easy
    expect(
      resolveFlashcardShortcut(
        { key: "1" },
        { isFlipped: true, isSubmitting: false, isTypingInInput: false },
      ),
    ).toEqual({ type: "rate", rating: "again" });
    expect(
      resolveFlashcardShortcut(
        { key: "2" },
        { isFlipped: true, isSubmitting: false, isTypingInInput: false },
      ),
    ).toEqual({ type: "rate", rating: "hard" });
    expect(
      resolveFlashcardShortcut(
        { key: "3" },
        { isFlipped: true, isSubmitting: false, isTypingInInput: false },
      ),
    ).toEqual({ type: "rate", rating: "good" });
    expect(
      resolveFlashcardShortcut(
        { key: "4" },
        { isFlipped: true, isSubmitting: false, isTypingInInput: false },
      ),
    ).toEqual({ type: "rate", rating: "easy" });
  });

  it("advances to next card on good rating and re-queues card at end on again rating", () => {
    const cards = [{ id: "c1" }, { id: "c2" }];

    // Đánh giá good ở c1 -> chuyển sang c2 (index 1), không thêm lại c1
    const afterGood = advanceFlashcardQueue(cards, 0, "good");
    expect(afterGood.nextIndex).toBe(1);
    expect(afterGood.nextQueue).toHaveLength(2);
    expect(afterGood.completed).toBe(false);

    // Đánh giá again ở c1 -> c1 được đẩy xuống cuối hàng đợi để ôn lại ngay trong phiên
    const afterAgain = advanceFlashcardQueue(cards, 0, "again");
    expect(afterAgain.nextIndex).toBe(1);
    expect(afterAgain.nextQueue.map((c) => c.id)).toEqual(["c1", "c2", "c1"]);
    expect(afterAgain.completed).toBe(false);

    // Đánh giá good ở thẻ cuối -> completed = true
    const afterLast = advanceFlashcardQueue(cards, 1, "good");
    expect(afterLast.completed).toBe(true);
  });

  it("wires click flip, Space shortcut, and SM-2 rating buttons in FlashcardPlayer", () => {
    const source = readFileSync(
      resolve(process.cwd(), "src/components/FlashcardPlayer.tsx"),
      "utf-8",
    );
    expect(source).toContain("onClick={fc.flipCard}");
    expect(source).toContain("resolveFlashcardShortcut");
    expect(source).toContain("fc.rateCurrentCard");
  });
});
