"use client";

import { useMemo } from "react";
import { computeAnswerDiff, getGradingStatusStyle } from "@/lib/answer-diff";
import type { GradingStatus } from "@/types/quiz.schema";

interface AnswerDiffViewProps {
  userAnswer: string;
  expectedAnswer: string;
  gradingStatus?: GradingStatus;
  aiFeedback?: string | null;
}

export function AnswerDiffView({
  userAnswer,
  expectedAnswer,
  gradingStatus = "incorrect",
  aiFeedback = null,
}: AnswerDiffViewProps) {
  const { userSegments, expectedSegments } = useMemo(
    () => computeAnswerDiff(userAnswer, expectedAnswer),
    [userAnswer, expectedAnswer],
  );

  const isSemantic = gradingStatus === "semantic_match";
  const statusStyle = getGradingStatusStyle(gradingStatus);

  const userHighlightClass = isSemantic
    ? "rounded-xs bg-sky-100 px-0.5 font-medium text-sky-800"
    : "rounded-xs bg-red-100 px-0.5 font-medium text-red-700 underline decoration-red-400 underline-offset-2";

  const expectedHighlightClass = isSemantic
    ? "rounded-xs bg-sky-50 px-0.5 font-medium text-sky-800"
    : "rounded-xs bg-emerald-100 px-0.5 font-semibold text-emerald-800";

  return (
    <div className="space-y-2.5">
      <div className="grid gap-2.5 rounded-xl bg-background p-3.5 text-xs sm:grid-cols-2">
        <div className="space-y-1">
          <span className="block font-medium text-muted">
            {isSemantic
              ? "Bạn nhập (tô xanh nhẹ phần diễn đạt khác):"
              : "Bạn nhập (bôi đỏ chỗ sai/dư):"}
          </span>
          <p className="leading-relaxed text-foreground break-words">
            {userSegments.map((seg, idx) =>
              seg.kind === "removed" ? (
                <span key={`u-${idx}`} className={userHighlightClass}>
                  {seg.text}
                </span>
              ) : (
                <span key={`u-${idx}`}>{seg.text}</span>
              ),
            )}
          </p>
        </div>

        <div className="space-y-1">
          <span className="block font-medium text-muted">
            {isSemantic
              ? "Đáp án mẫu tham khảo:"
              : "Đáp án đúng (bôi xanh phần thiếu/khác):"}
          </span>
          <p className="leading-relaxed text-foreground break-words">
            {expectedSegments.map((seg, idx) =>
              seg.kind === "added" ? (
                <span key={`e-${idx}`} className={expectedHighlightClass}>
                  {seg.text}
                </span>
              ) : (
                <span key={`e-${idx}`}>{seg.text}</span>
              ),
            )}
          </p>
        </div>
      </div>

      {aiFeedback ? (
        <div
          className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${statusStyle.feedbackBoxClass}`}
        >
          <span className="font-semibold">Nhận xét chấm điểm: </span>
          {aiFeedback}
        </div>
      ) : null}
    </div>
  );
}
