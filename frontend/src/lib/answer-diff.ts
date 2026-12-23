import type { GradingStatus } from "@/types/quiz.schema";

export type DiffKind = "equal" | "removed" | "added";

export interface GradingStatusStyle {
  status: GradingStatus;
  label: string;
  shortLabel: string;
  badgeClass: string;
  cardBorderClass: string;
  navTileClass: string;
  legendDotClass: string;
  feedbackBoxClass: string;
}

export const GRADING_STATUS_STYLES: Record<GradingStatus, GradingStatusStyle> = {
  exact_match: {
    status: "exact_match",
    label: "Đúng (Khớp mẫu)",
    shortLabel: "Khớp mẫu",
    badgeClass: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    cardBorderClass: "border-emerald-200",
    navTileClass:
      "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
    legendDotClass: "border-emerald-300 bg-emerald-50",
    feedbackBoxClass:
      "border-emerald-200 bg-emerald-50/70 text-emerald-900",
  },
  semantic_match: {
    status: "semantic_match",
    label: "Đúng (Đạt yêu cầu)",
    shortLabel: "Đạt yêu cầu",
    badgeClass: "bg-sky-50 text-sky-700 border border-sky-200",
    cardBorderClass: "border-sky-300",
    navTileClass: "border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100",
    legendDotClass: "border-sky-300 bg-sky-50",
    feedbackBoxClass: "border-sky-200 bg-sky-50/70 text-sky-900",
  },
  partial: {
    status: "partial",
    label: "Thiếu ý (0 điểm)",
    shortLabel: "Thiếu ý (0đ)",
    badgeClass: "bg-amber-50 text-amber-800 border border-amber-300",
    cardBorderClass: "border-amber-300",
    navTileClass:
      "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100",
    legendDotClass: "border-amber-300 bg-amber-50",
    feedbackBoxClass: "border-amber-200 bg-amber-50/80 text-amber-900",
  },
  incorrect: {
    status: "incorrect",
    label: "Sai (0 điểm)",
    shortLabel: "Sai (0đ)",
    badgeClass: "bg-red-50 text-red-700 border border-red-200",
    cardBorderClass: "border-red-200",
    navTileClass: "border-red-300 bg-red-50 text-red-700 hover:bg-red-100",
    legendDotClass: "border-red-300 bg-red-50",
    feedbackBoxClass: "border-red-200 bg-red-50/70 text-red-900",
  },
};

export function resolveGradingStatus(
  gradingStatus: GradingStatus | null | undefined,
  isCorrect: boolean | undefined,
): GradingStatus {
  if (gradingStatus) {
    return gradingStatus;
  }
  return isCorrect ? "exact_match" : "incorrect";
}

export function getGradingStatusStyle(
  gradingStatus: GradingStatus | null | undefined,
  isCorrect?: boolean,
): GradingStatusStyle {
  return GRADING_STATUS_STYLES[resolveGradingStatus(gradingStatus, isCorrect)];
}

export interface DiffSegment {
  text: string;
  kind: DiffKind;
}

export interface AnswerDiffResult {
  userSegments: DiffSegment[];
  expectedSegments: DiffSegment[];
}

function tokenizeForDiff(text: string): string[] {
  const matches = text.match(/\s+|\p{L}[\p{L}\p{N}_]*|\p{N}+|[^\s\p{L}\p{N}]+/gu);
  return matches ?? [];
}

function normalizeToken(token: string): string {
  if (/^\s+$/.test(token)) {
    return " ";
  }
  return token.normalize("NFKC").toLowerCase();
}

function mergeAdjacentSegments(segments: DiffSegment[]): DiffSegment[] {
  const merged: DiffSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.kind === seg.kind) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

/**
 * Tính diff theo từ/dấu câu giữa câu trả lời của người học và đáp án chuẩn bằng LCS.
 * - userSegments: phần sai/dư có kind = "removed" (bôi đỏ)
 * - expectedSegments: phần thiếu/khác có kind = "added" (bôi xanh)
 */
export function computeAnswerDiff(
  userAnswer: string,
  expectedAnswer: string,
): AnswerDiffResult {
  const userTokens = tokenizeForDiff(userAnswer);
  const expTokens = tokenizeForDiff(expectedAnswer);
  const m = userTokens.length;
  const n = expTokens.length;

  // Giới hạn an toàn cho câu rất dài để tránh tốn RAM/CPU
  if (m * n > 250_000) {
    return {
      userSegments: userAnswer ? [{ text: userAnswer, kind: "removed" }] : [],
      expectedSegments: expectedAnswer
        ? [{ text: expectedAnswer, kind: "added" }]
        : [],
    };
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    const uNorm = normalizeToken(userTokens[i]!);
    for (let j = n - 1; j >= 0; j -= 1) {
      if (uNorm === normalizeToken(expTokens[j]!)) {
        dp[i]![j] = dp[i + 1]![j + 1]! + 1;
      } else {
        dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
      }
    }
  }

  const userSegments: DiffSegment[] = [];
  const expectedSegments: DiffSegment[] = [];
  let i = 0;
  let j = 0;

  while (i < m && j < n) {
    if (normalizeToken(userTokens[i]!) === normalizeToken(expTokens[j]!)) {
      userSegments.push({ text: userTokens[i]!, kind: "equal" });
      expectedSegments.push({ text: expTokens[j]!, kind: "equal" });
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      userSegments.push({ text: userTokens[i]!, kind: "removed" });
      i += 1;
    } else {
      expectedSegments.push({ text: expTokens[j]!, kind: "added" });
      j += 1;
    }
  }

  while (i < m) {
    userSegments.push({ text: userTokens[i]!, kind: "removed" });
    i += 1;
  }
  while (j < n) {
    expectedSegments.push({ text: expTokens[j]!, kind: "added" });
    j += 1;
  }

  return {
    userSegments: mergeAdjacentSegments(userSegments),
    expectedSegments: mergeAdjacentSegments(expectedSegments),
  };
}
