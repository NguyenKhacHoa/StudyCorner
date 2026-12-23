from __future__ import annotations

import logging
import re
import unicodedata
from typing import Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.quiz import GradingStatus, QuestionType, SubQuestionGradeResult

logger = logging.getLogger(__name__)


class GradedAnswerResult(BaseModel):
    """Kết quả chấm điểm cho từng câu hỏi sau khi nộp bài."""

    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    selected_answers: list[str]
    correct_answers: list[str]
    is_correct: bool
    grading_status: GradingStatus = "incorrect"
    ai_feedback: str | None = None
    explanation: str | None = None
    sub_questions: list[dict[str, Any]] = Field(default_factory=list)
    sub_results: list[SubQuestionGradeResult] = Field(default_factory=list)


class GradingSummary(BaseModel):
    """Tổng hợp điểm số của một lượt làm bài."""

    model_config = ConfigDict(extra="forbid")

    total_questions: int = Field(..., ge=0)
    correct_count: int = Field(..., ge=0)
    score: float = Field(..., ge=0.0, le=100.0)
    results: list[GradedAnswerResult]


_PUNCTUATION_RE = re.compile(r"[.,;:!?\"'()\[\]{}\-–—•_/\\]+")
_EDGE_PUNCT_RE = re.compile(r"^[\s:;\-–—.•]+|[\s:;\-–—.•]+$")
_TAG_STRIP_RE = re.compile(r"</?student_answer>", re.IGNORECASE)

MAX_SHORT_ANSWER_CHARS = 1000
MAX_LONG_ANSWER_CHARS = 3000


def sanitize_and_wrap_student_answer(text: str, *, max_chars: int) -> str:
    """Giới hạn độ dài và bọc bài làm trong thẻ <student_answer> chống Prompt Injection."""
    cleaned = _TAG_STRIP_RE.sub("", text).strip()
    if len(cleaned) > max_chars:
        cleaned = cleaned[:max_chars]
    return f"<student_answer>{cleaned}</student_answer>"

_STOPWORDS = frozenset(
    {
        "a",
        "an",
        "the",
        "is",
        "are",
        "was",
        "were",
        "be",
        "been",
        "being",
        "of",
        "to",
        "in",
        "on",
        "for",
        "with",
        "and",
        "or",
        "that",
        "this",
        "it",
        "as",
        "by",
        "at",
        "from",
        "là",
        "và",
        "của",
        "các",
        "một",
        "những",
        "trong",
        "cho",
        "để",
        "với",
        "có",
        "được",
        "khi",
        "tại",
    }
)


def normalize_short_answer(text: str) -> str:
    """
    Chuẩn hóa câu trả lời ngắn (giữ tương thích ngược):
    - Chuẩn hóa Unicode (NFKC) và đưa về chữ thường.
    - Xóa khoảng trắng thừa và dấu câu mở đầu/kết thúc vô nghĩa.
    """
    normalized = unicodedata.normalize("NFKC", text)
    normalized = normalized.replace("\u2013", "-").replace("\u2014", "-")
    normalized = _EDGE_PUNCT_RE.sub("", normalized)
    normalized = re.sub(r"\s+", " ", normalized).strip().lower()
    return normalized


def normalize_for_exact_match(text: str) -> str:
    """
    Tầng 1 — Chuẩn hóa & so khớp bỏ qua toàn bộ dấu câu:
    - Unicode NFKC, chữ thường.
    - Loại bỏ toàn bộ dấu câu (.,;:!?-()\"'...).
    - Gom nhiều khoảng trắng thành 1 và trim.
    """
    normalized = unicodedata.normalize("NFKC", text).lower()
    normalized = _PUNCTUATION_RE.sub(" ", normalized)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    return normalized


def _normalize_option_id(value: str) -> str:
    return value.strip().upper()


def _extract_sub_answer(selected_answers: list[str], label: str) -> str:
    prefix = f"{label.strip()}::"
    for entry in selected_answers:
        if entry.startswith(prefix):
            return entry[len(prefix) :].strip()
    return ""


def _keyword_tokens(text: str) -> set[str]:
    norm = normalize_for_exact_match(text)
    if not norm:
        return set()
    tokens = {tok for tok in norm.split(" ") if tok and tok not in _STOPWORDS}
    return tokens or set(norm.split(" "))


def _keyword_overlap_fallback(
    user_answer: str,
    expected_answers: list[str],
    *,
    threshold: float = 0.85,
) -> tuple[bool, GradingStatus, str]:
    """Fallback an toàn khi Gemini lỗi/timeout/hết quota."""
    user_tokens = _keyword_tokens(user_answer)
    if not user_tokens:
        return (
            False,
            "incorrect",
            "Chưa có câu trả lời (hệ thống chấm tự động dự phòng).",
        )

    best_ratio = 0.0
    for expected in expected_answers:
        exp_tokens = _keyword_tokens(expected)
        if not exp_tokens:
            continue
        overlap = len(user_tokens & exp_tokens) / len(exp_tokens)
        if overlap > best_ratio:
            best_ratio = overlap

    if best_ratio >= threshold:
        return (
            True,
            "semantic_match",
            "Đạt yêu cầu theo so khớp từ khóa dự phòng (AI tạm thời không khả dụng).",
        )

    return (
        False,
        "incorrect",
        "Chưa khớp đủ ý chính so với đáp án mẫu (chấm dự phòng do AI tạm thời không khả dụng).",
    )


def is_answer_correct(
    question_type: QuestionType,
    correct_answers: list[str],
    selected_answers: list[str],
) -> bool:
    """Chấm điểm Tầng 1 nhanh (trắc nghiệm + so khớp bỏ dấu câu cho tự luận)."""
    if not correct_answers or not selected_answers:
        return False

    if question_type in ("short_answer", "long_answer"):
        accepted = {
            normalize_for_exact_match(a)
            for a in correct_answers
            if normalize_for_exact_match(a)
        }
        submitted = [
            normalize_for_exact_match(s)
            for s in selected_answers
            if normalize_for_exact_match(s)
        ]
        if not accepted or not submitted:
            return False
        return any(ans in accepted for ans in submitted)

    expected_set = {_normalize_option_id(a) for a in correct_answers if a.strip()}
    selected_set = {_normalize_option_id(s) for s in selected_answers if s.strip()}

    if not expected_set or not selected_set:
        return False

    if question_type in ("single_choice", "true_false"):
        return len(selected_set) == 1 and selected_set == expected_set

    # multiple_choice: khớp tuyệt đối tập đáp án đúng (đủ và không thừa)
    return selected_set == expected_set


def grade_attempt(
    questions: list[dict[str, Any]],
    submitted_answers: dict[str, list[str]],
    *,
    gemini_client: Any | None = None,
    attempt_id: str | None = None,
) -> GradingSummary:
    """
    Chấm điểm Hybrid 2 tầng cho toàn bộ lượt làm bài:
    - Tầng 1: Trắc nghiệm + so khớp bỏ dấu câu (miễn phí, không gọi Gemini).
    - Tầng 2: Gom tất cả câu tự luận & ý con chưa khớp Tầng 1 vào 01 batch duy nhất gửi Gemini.
    - Fallback an toàn theo độ trùng từ khóa (>= 0.85) nếu Gemini gặp lỗi.
    """
    # Lưu trạng thái tạm cho từng câu hỏi trước khi gọi batch Tầng 2
    pending_batch_items: list[dict[str, str]] = []
    # Map item_key -> (user_answer, expected_answers) cho fallback
    batch_fallback_map: dict[str, tuple[str, list[str]]] = {}

    # Intermediate state per question
    question_states: list[dict[str, Any]] = []

    for q in questions:
        qid_str = str(q["id"])
        q_type: QuestionType = q["question_type"]
        correct_ans = [str(a) for a in (q.get("correct_answers") or [])]
        selected_ans = [str(s) for s in submitted_answers.get(qid_str, [])]
        sub_questions = [
            sq for sq in (q.get("sub_questions") or []) if isinstance(sq, dict)
        ]
        stem = str(q.get("stem") or "")
        context_text = str(q.get("context_text") or "")

        # 1. Trắc nghiệm / Đúng-Sai -> chỉ Tầng 1
        if q_type not in ("short_answer", "long_answer"):
            correct = is_answer_correct(q_type, correct_ans, selected_ans)
            question_states.append(
                {
                    "kind": "resolved",
                    "question": q,
                    "selected_answers": selected_ans,
                    "correct_answers": correct_ans,
                    "is_correct": correct,
                    "grading_status": "exact_match" if correct else "incorrect",
                    "ai_feedback": None,
                    "sub_questions": sub_questions,
                    "sub_results": [],
                }
            )
            continue

        # 2. long_answer có sub_questions -> chấm từng ý con theo 2 tầng
        if q_type == "long_answer" and len(sub_questions) > 0:
            sub_entries: list[dict[str, Any]] = []
            for idx, sq in enumerate(sub_questions):
                label = str(sq.get("label") or chr(97 + idx))
                prompt = str(sq.get("prompt") or "")
                expected = str(sq.get("answer") or "")
                user_sub = _extract_sub_answer(selected_ans, label)
                norm_user = normalize_for_exact_match(user_sub)
                norm_exp = normalize_for_exact_match(expected)

                if not norm_user:
                    sub_entries.append(
                        {
                            "label": label,
                            "resolved": True,
                            "is_correct": False,
                            "grading_status": "incorrect",
                            "ai_feedback": "Chưa trả lời ý này.",
                        }
                    )
                elif norm_exp and norm_user == norm_exp:
                    sub_entries.append(
                        {
                            "label": label,
                            "resolved": True,
                            "is_correct": True,
                            "grading_status": "exact_match",
                            "ai_feedback": None,
                        }
                    )
                elif not norm_exp:
                    sub_entries.append(
                        {
                            "label": label,
                            "resolved": True,
                            "is_correct": False,
                            "grading_status": "incorrect",
                            "ai_feedback": "Chưa có đáp án mẫu cho ý này.",
                        }
                    )
                else:
                    item_key = f"{qid_str}::sub::{label}"
                    pending_batch_items.append(
                        {
                            "item_key": item_key,
                            "question": f"{context_text}\n{stem}\nÝ {label}) {prompt}".strip(),
                            "expected_answer": expected,
                            "student_answer": sanitize_and_wrap_student_answer(
                                user_sub,
                                max_chars=MAX_LONG_ANSWER_CHARS,
                            ),
                        }
                    )
                    batch_fallback_map[item_key] = (user_sub, [expected])
                    sub_entries.append(
                        {
                            "label": label,
                            "resolved": False,
                            "item_key": item_key,
                        }
                    )

            question_states.append(
                {
                    "kind": "sub_questions",
                    "question": q,
                    "selected_answers": selected_ans,
                    "correct_answers": correct_ans,
                    "sub_questions": sub_questions,
                    "sub_entries": sub_entries,
                }
            )
            continue

        # 3. short_answer hoặc long_answer không có sub_questions
        user_text = selected_ans[0] if selected_ans else ""
        norm_user = normalize_for_exact_match(user_text)

        if not norm_user:
            question_states.append(
                {
                    "kind": "resolved",
                    "question": q,
                    "selected_answers": selected_ans,
                    "correct_answers": correct_ans,
                    "is_correct": False,
                    "grading_status": "incorrect",
                    "ai_feedback": None,
                    "sub_questions": [],
                    "sub_results": [],
                }
            )
            continue

        if is_answer_correct(q_type, correct_ans, [user_text]):
            question_states.append(
                {
                    "kind": "resolved",
                    "question": q,
                    "selected_answers": selected_ans,
                    "correct_answers": correct_ans,
                    "is_correct": True,
                    "grading_status": "exact_match",
                    "ai_feedback": None,
                    "sub_questions": [],
                    "sub_results": [],
                }
            )
            continue

        if not correct_ans:
            question_states.append(
                {
                    "kind": "resolved",
                    "question": q,
                    "selected_answers": selected_ans,
                    "correct_answers": correct_ans,
                    "is_correct": False,
                    "grading_status": "incorrect",
                    "ai_feedback": "Câu hỏi chưa có đáp án mẫu để chấm.",
                    "sub_questions": [],
                    "sub_results": [],
                }
            )
            continue

        item_key = f"{qid_str}::main"
        max_len = (
            MAX_SHORT_ANSWER_CHARS
            if q_type == "short_answer"
            else MAX_LONG_ANSWER_CHARS
        )
        pending_batch_items.append(
            {
                "item_key": item_key,
                "question": f"{context_text}\n{stem}".strip(),
                "expected_answer": " | ".join(correct_ans),
                "student_answer": sanitize_and_wrap_student_answer(
                    user_text,
                    max_chars=max_len,
                ),
            }
        )
        batch_fallback_map[item_key] = (user_text, correct_ans)
        question_states.append(
            {
                "kind": "pending_open",
                "question": q,
                "selected_answers": selected_ans,
                "correct_answers": correct_ans,
                "item_key": item_key,
            }
        )

    # Gọi Tầng 2 đúng 01 lần batch cho toàn bộ câu cần chấm AI
    batch_results: dict[str, tuple[GradingStatus, str]] = {}
    if pending_batch_items:
        if gemini_client is not None:
            try:
                batch_results = gemini_client.grade_open_answers_batch(
                    pending_batch_items,
                    attempt_id=attempt_id,
                )
            except Exception as exc:
                logger.warning(
                    "Gemini batch grading failed [attempt_id=%s items=%d], using keyword fallback: %s",
                    attempt_id,
                    len(pending_batch_items),
                    exc,
                )
                batch_results = {}

    def _resolve_tier2(item_key: str) -> tuple[bool, GradingStatus, str]:
        if item_key in batch_results:
            status, feedback = batch_results[item_key]
            # Chỉ semantic_match / exact_match mới được tính điểm (is_correct = True); partial = False (0 điểm)
            is_ok = status in ("exact_match", "semantic_match")
            return is_ok, status, feedback
        user_ans, exp_list = batch_fallback_map[item_key]
        return _keyword_overlap_fallback(user_ans, exp_list)

    results: list[GradedAnswerResult] = []
    correct_count = 0

    for state in question_states:
        q = state["question"]
        qid = UUID(str(q["id"]))

        if state["kind"] == "resolved":
            if state["is_correct"]:
                correct_count += 1
            results.append(
                GradedAnswerResult(
                    question_id=qid,
                    selected_answers=state["selected_answers"],
                    correct_answers=state["correct_answers"],
                    is_correct=state["is_correct"],
                    grading_status=state["grading_status"],
                    ai_feedback=state["ai_feedback"],
                    explanation=q.get("explanation"),
                    sub_questions=state["sub_questions"],
                    sub_results=state["sub_results"],
                )
            )
            continue

        if state["kind"] == "pending_open":
            is_ok, status, feedback = _resolve_tier2(state["item_key"])
            if is_ok:
                correct_count += 1
            results.append(
                GradedAnswerResult(
                    question_id=qid,
                    selected_answers=state["selected_answers"],
                    correct_answers=state["correct_answers"],
                    is_correct=is_ok,
                    grading_status=status,
                    ai_feedback=feedback,
                    explanation=q.get("explanation"),
                    sub_questions=[],
                    sub_results=[],
                )
            )
            continue

        # state["kind"] == "sub_questions"
        sub_results: list[SubQuestionGradeResult] = []
        for entry in state["sub_entries"]:
            if entry["resolved"]:
                sub_results.append(
                    SubQuestionGradeResult(
                        label=entry["label"],
                        is_correct=entry["is_correct"],
                        grading_status=entry["grading_status"],
                        ai_feedback=entry["ai_feedback"],
                    )
                )
            else:
                is_ok, status, feedback = _resolve_tier2(entry["item_key"])
                sub_results.append(
                    SubQuestionGradeResult(
                        label=entry["label"],
                        is_correct=is_ok,
                        grading_status=status,
                        ai_feedback=feedback,
                    )
                )

        all_correct = len(sub_results) > 0 and all(sr.is_correct for sr in sub_results)
        any_correct_or_partial = any(
            sr.is_correct or sr.grading_status == "partial" for sr in sub_results
        )

        if all_correct:
            parent_status: GradingStatus = (
                "exact_match"
                if all(sr.grading_status == "exact_match" for sr in sub_results)
                else "semantic_match"
            )
            parent_correct = True
            parent_feedback = (
                None
                if parent_status == "exact_match"
                else "Tất cả các ý con đều đạt yêu cầu đề bài."
            )
        elif any_correct_or_partial:
            parent_status = "partial"
            parent_correct = False
            failed_labels = [sr.label for sr in sub_results if not sr.is_correct]
            parent_feedback = f"Chưa đạt đủ tất cả các ý (cần bổ sung ý {', '.join(failed_labels)})."
        else:
            parent_status = "incorrect"
            parent_correct = False
            parent_feedback = "Các ý trả lời chưa đáp ứng yêu cầu đề bài."

        if parent_correct:
            correct_count += 1

        results.append(
            GradedAnswerResult(
                question_id=qid,
                selected_answers=state["selected_answers"],
                correct_answers=state["correct_answers"],
                is_correct=parent_correct,
                grading_status=parent_status,
                ai_feedback=parent_feedback,
                explanation=q.get("explanation"),
                sub_questions=state["sub_questions"],
                sub_results=sub_results,
            )
        )

    total = len(questions)
    score = round((correct_count * 100.0) / total, 2) if total > 0 else 0.0
    return GradingSummary(
        total_questions=total,
        correct_count=correct_count,
        score=score,
        results=results,
    )
