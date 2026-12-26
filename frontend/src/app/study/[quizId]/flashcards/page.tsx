"use client";

import { useParams } from "next/navigation";
import { FlashcardPlayer } from "@/components/FlashcardPlayer";

export default function QuizFlashcardsPage() {
  const params = useParams<{ quizId: string }>();
  const quizId = typeof params?.quizId === "string" ? params.quizId : "";
  return <FlashcardPlayer quizId={quizId} />;
}
