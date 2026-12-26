from __future__ import annotations

import logging
import random
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import settings
from app.core.rate_limit import rate_limiter
from app.core.sanitize import sanitize_postgrest_search
from app.core.supabase_client import get_supabase_admin_client
from app.schemas.quiz import (
    QuestionForExamSchema,
    QuestionOptionSchema,
    QuestionType,
    QuizMode,
    SubQuestionForExamSchema,
    SubQuestionSchema,
)
from app.routers.quiz_sharing_and_tools import (
    QuizVisibility,
    generate_share_code,
    has_quiz_read_access,
)
from app.services.gemini_client import GeminiClient, GeminiClientError
from app.services.grading_service import GradedAnswerResult, grade_attempt

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["quiz-actions"])


class StartQuizRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: QuizMode = "practice"
    time_limit_seconds: int | None = Field(default=None, gt=0)
    question_ids: list[UUID] | None = None
    question_types: list[QuestionType] | None = None
    bookmarked_only: bool = False
    shuffle_questions: bool = False
    shuffle_options: bool = False
    question_limit: int | None = Field(default=None, gt=0)


class QuestionForPracticeSchema(BaseModel):
    """DTO câu hỏi ở Practice Mode (có kèm correct_answers, cached explanation & sub_questions đầy đủ)."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: UUID
    order_index: int = Field(..., ge=1)
    question_type: QuestionType
    stem: str = Field(..., min_length=1)
    context_text: str | None = None
    sub_questions: list[SubQuestionSchema] = Field(default_factory=list)
    options: list[QuestionOptionSchema] = Field(default_factory=list)
    correct_answers: list[str] = Field(default_factory=list)
    explanation: str | None = None
    image_url: str | None = None
    source_page: int | None = Field(default=None, ge=1)


class StartQuizResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attempt_id: UUID
    quiz_id: UUID
    quiz_title: str
    mode: QuizMode
    time_limit_seconds: int | None = None
    total_questions: int = Field(..., ge=0)
    quiz_total_questions: int = Field(..., ge=0)
    selected_question_types: list[QuestionType] = Field(default_factory=list)
    started_at: datetime
    questions: list[QuestionForExamSchema] | list[QuestionForPracticeSchema]


class SubmittedAnswerInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    selected_answers: list[str] = Field(default_factory=list)


class SubmitAttemptRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    answers: list[SubmittedAnswerInput] = Field(default_factory=list)


class SubmitAttemptResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attempt_id: UUID
    quiz_id: UUID
    mode: QuizMode
    total_questions: int = Field(..., ge=0)
    correct_count: int = Field(..., ge=0)
    score: float = Field(..., ge=0.0, le=100.0)
    duration_seconds: int = Field(..., ge=0)
    submitted_at: datetime
    results: list[GradedAnswerResult]


class ExplainQuestionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    explanation: str
    cached: bool


class CheatSheetResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: UUID
    cheat_sheet_md: str
    generated_at: datetime


class UpdateQuizVisibilityRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    visibility: QuizVisibility | None = None
    is_public: bool | None = None


class UpdateQuizVisibilityResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    is_public: bool
    visibility: QuizVisibility = "private"
    share_code: str | None = None
    published_at: str | None = None
    author_name: str | None = None


class PublicQuizItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    owner_id: UUID
    title: str
    description: str | None = None
    subject_tag: str | None = None
    author_name: str
    question_count: int = Field(default=0, ge=0)
    mode_default: QuizMode = "practice"
    published_at: str | None = None
    updated_at: str


class PublicQuizzesListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[PublicQuizItem]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)


def _question_has_valid_answer(row: dict[str, Any]) -> bool:
    q_type = str(row.get("question_type") or "")
    raw_subs = row.get("sub_questions")
    subs = raw_subs if isinstance(raw_subs, list) else []
    if q_type == "long_answer" and len(subs) > 0:
        return all(
            isinstance(sq, dict) and bool(str(sq.get("answer") or "").strip())
            for sq in subs
        )
    raw_answers = row.get("correct_answers")
    answers = raw_answers if isinstance(raw_answers, list) else []
    has_answer = any(bool(str(a or "").strip()) for a in answers)
    if not has_answer:
        return False
    if q_type not in ("short_answer", "long_answer"):
        raw_opts = row.get("options")
        opts = raw_opts if isinstance(raw_opts, list) else []
        if len(opts) < 2:
            return False
    return True


def _api_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={
            "error": {
                "code": code,
                "message": message,
                "details": {},
            }
        },
    )


def _get_gemini_client() -> GeminiClient:
    return GeminiClient()


def _sign_question_image_url(supabase: Any, image_path: str | None) -> str | None:
    if not image_path:
        return None
    if image_path.startswith("http://") or image_path.startswith("https://"):
        return image_path
    try:
        signed = supabase.storage.from_(settings.storage_bucket_images).create_signed_url(
            image_path, settings.signed_url_ttl_seconds
        )
        if isinstance(signed, dict):
            url = signed.get("signedURL") or signed.get("signedUrl") or signed.get("signed_url")
            if isinstance(url, str) and url:
                return url
    except Exception as exc:
        logger.warning("Failed to sign question image path %s: %s", image_path, exc)
    return None


def _first_row(data: Any) -> dict[str, Any] | None:
    if isinstance(data, list):
        return data[0] if data and isinstance(data[0], dict) else None
    if isinstance(data, dict):
        return data
    return None


def _parse_iso_datetime(value: Any) -> datetime:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str):
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    return datetime.now(timezone.utc)


@router.post("/quizzes/{quiz_id}/start", response_model=StartQuizResponse, status_code=201)
def start_quiz_attempt(
    quiz_id: UUID,
    payload: StartQuizRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> StartQuizResponse:
    """
    Khởi tạo lượt làm bài (`attempts`).
    Nếu mode == 'exam', TUYỆT ĐỐI loại bỏ `correct_answers` và `explanation`.
    """
    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, title, is_public, visibility, default_time_limit")
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")

    if not has_quiz_read_access(supabase, quiz, current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền truy cập bộ đề này.")

    q_resp = (
        supabase.table("questions")
        .select(
            "id, order_index, question_type, stem, context_text, sub_questions, options, correct_answers, explanation, image_url, source_page"
        )
        .eq("quiz_id", str(quiz_id))
        .order("order_index", desc=False)
        .execute()
    )
    question_rows: list[dict[str, Any]] = list(getattr(q_resp, "data", None) or [])
    quiz_total_questions = len(question_rows)

    if payload.question_ids:
        allowed_ids = {str(qid) for qid in payload.question_ids}
        question_rows = [q for q in question_rows if str(q["id"]) in allowed_ids]

    if payload.bookmarked_only:
        bm_resp = (
            supabase.table("user_question_annotations")
            .select("question_id")
            .eq("user_id", str(current_user.user_id))
            .eq("quiz_id", str(quiz_id))
            .eq("is_bookmarked", True)
            .execute()
        )
        bm_ids = {str(r["question_id"]) for r in (getattr(bm_resp, "data", None) or [])}
        question_rows = [q for q in question_rows if str(q["id"]) in bm_ids]
        if not question_rows:
            raise _api_error(
                400,
                "NO_BOOKMARKED_QUESTIONS",
                "Bạn chưa đánh dấu câu tủ nào trong bộ đề này.",
            )

    if payload.question_types is not None:
        if len(payload.question_types) == 0:
            raise _api_error(
                400,
                "INVALID_QUESTION_TYPES",
                "Vui lòng chọn ít nhất 1 loại câu hỏi.",
            )
        allowed_types = set(payload.question_types)
        question_rows = [
            q for q in question_rows if q.get("question_type") in allowed_types
        ]
        if not question_rows:
            raise _api_error(
                400,
                "NO_MATCHING_QUESTIONS",
                "Không có câu hỏi nào thuộc loại đã chọn trong bộ đề này.",
            )

    if not question_rows:
        raise _api_error(400, "NOT_FOUND", "Bộ đề chưa có câu hỏi nào để bắt đầu làm bài.")

    if payload.shuffle_questions:
        random.shuffle(question_rows)

    if payload.question_limit is not None and payload.question_limit < len(question_rows):
        question_rows = question_rows[: payload.question_limit]

    if payload.shuffle_options:
        shuffled_rows: list[dict[str, Any]] = []
        for q in question_rows:
            q_copy = dict(q)
            raw_opts = list(q_copy.get("options") or [])
            if (
                q_copy.get("question_type") not in ("short_answer", "long_answer")
                and len(raw_opts) >= 2
            ):
                random.shuffle(raw_opts)
                q_copy["options"] = raw_opts
            shuffled_rows.append(q_copy)
        question_rows = shuffled_rows

    effective_time_limit = (
        payload.time_limit_seconds
        if payload.time_limit_seconds is not None
        else quiz.get("default_time_limit")
    )

    attempt_resp = (
        supabase.table("attempts")
        .insert(
            {
                "quiz_id": str(quiz_id),
                "user_id": str(current_user.user_id),
                "mode": payload.mode,
                "status": "in_progress",
                "time_limit_seconds": effective_time_limit,
                "total_questions": len(question_rows),
            }
        )
        .execute()
    )
    attempt_row = _first_row(getattr(attempt_resp, "data", None))
    if not attempt_row or not attempt_row.get("id"):
        raise _api_error(500, "INTERNAL_ERROR", "Không thể khởi tạo lượt làm bài.")

    if payload.mode == "exam":
        exam_questions = [
            QuestionForExamSchema.model_validate(
                {
                    "id": q["id"],
                    "order_index": q["order_index"],
                    "question_type": q["question_type"],
                    "stem": q["stem"],
                    "context_text": q.get("context_text"),
                    "sub_questions": [
                        SubQuestionForExamSchema(
                            label=str(sq.get("label", "")),
                            prompt=str(sq.get("prompt", "")),
                        ).model_dump()
                        for sq in (q.get("sub_questions") or [])
                        if isinstance(sq, dict)
                    ],
                    "options": q.get("options") or [],
                    "image_url": _sign_question_image_url(supabase, q.get("image_url")),
                    "source_page": q.get("source_page"),
                }
            )
            for q in question_rows
        ]
        response_questions: list[QuestionForExamSchema] | list[QuestionForPracticeSchema] = (
            exam_questions
        )
    else:
        practice_questions = [
            QuestionForPracticeSchema.model_validate(
                {
                    "id": q["id"],
                    "order_index": q["order_index"],
                    "question_type": q["question_type"],
                    "stem": q["stem"],
                    "context_text": q.get("context_text"),
                    "sub_questions": q.get("sub_questions") or [],
                    "options": q.get("options") or [],
                    "correct_answers": q.get("correct_answers") or [],
                    "explanation": q.get("explanation"),
                    "image_url": _sign_question_image_url(supabase, q.get("image_url")),
                    "source_page": q.get("source_page"),
                }
            )
            for q in question_rows
        ]
        response_questions = practice_questions

    actual_types_order: list[QuestionType] = [
        "single_choice",
        "multiple_choice",
        "true_false",
        "short_answer",
        "long_answer",
    ]
    present_types = {str(q.get("question_type")) for q in question_rows}
    selected_question_types: list[QuestionType] = [
        t for t in actual_types_order if t in present_types
    ]

    return StartQuizResponse(
        attempt_id=UUID(str(attempt_row["id"])),
        quiz_id=quiz_id,
        quiz_title=str(quiz["title"]),
        mode=payload.mode,
        time_limit_seconds=effective_time_limit,
        total_questions=len(question_rows),
        quiz_total_questions=quiz_total_questions,
        selected_question_types=selected_question_types,
        started_at=_parse_iso_datetime(attempt_row.get("started_at")),
        questions=response_questions,
    )


@router.post("/attempts/{attempt_id}/submit", response_model=SubmitAttemptResponse)
def submit_quiz_attempt(
    attempt_id: UUID,
    payload: SubmitAttemptRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> SubmitAttemptResponse:
    """Chấm điểm phía server, lưu attempt_answers, cập nhật điểm số & thời gian hoàn thành."""
    rate_limiter.check(
        scope="quiz_submit",
        key=str(current_user.user_id),
        max_requests=15,
        window_seconds=60.0,
    )
    attempt_resp = (
        supabase.table("attempts")
        .select("*")
        .eq("id", str(attempt_id))
        .maybe_single()
        .execute()
    )
    attempt = getattr(attempt_resp, "data", None)
    if not attempt:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy lượt làm bài.")

    if str(attempt["user_id"]) != str(current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền nộp lượt làm bài này.")

    quiz_id_str = str(attempt["quiz_id"])
    q_resp = (
        supabase.table("questions")
        .select(
            "id, question_type, stem, context_text, correct_answers, explanation, sub_questions, order_index"
        )
        .eq("quiz_id", quiz_id_str)
        .order("order_index", desc=False)
        .execute()
    )
    all_questions: list[dict[str, Any]] = list(getattr(q_resp, "data", None) or [])

    submitted_map: dict[str, list[str]] = {
        str(item.question_id): item.selected_answers for item in payload.answers
    }

    # Nếu lượt làm chỉ là tập con câu hỏi (ví dụ ôn câu sai / giới hạn số câu),
    # ưu tiên chấm đúng tập câu hỏi đã gửi nếu khớp total_questions của attempt
    attempt_total = int(attempt.get("total_questions") or 0)
    if submitted_map and 0 < attempt_total < len(all_questions):
        subset = [q for q in all_questions if str(q["id"]) in submitted_map]
        questions_to_grade = subset if subset else all_questions
    else:
        questions_to_grade = all_questions

    gemini_for_grading: GeminiClient | None = None
    try:
        gemini_for_grading = _get_gemini_client()
    except Exception as exc:
        logger.warning(
            "Gemini client unavailable for grading [attempt_id=%s], will use fallback: %s",
            attempt_id,
            exc,
        )

    summary = grade_attempt(
        questions_to_grade,
        submitted_map,
        gemini_client=gemini_for_grading,
        attempt_id=str(attempt_id),
    )

    now_utc = datetime.now(timezone.utc)
    started_at = _parse_iso_datetime(attempt.get("started_at"))
    duration_seconds = max(0, int((now_utc - started_at).total_seconds()))

    answer_rows = [
        {
            "attempt_id": str(attempt_id),
            "question_id": str(res.question_id),
            "selected_answers": res.selected_answers,
            "is_correct": res.is_correct,
            "grading_status": res.grading_status,
            "ai_feedback": res.ai_feedback,
            "sub_results": [sr.model_dump() for sr in res.sub_results]
            if res.sub_results
            else None,
            "answered_at": now_utc.isoformat(),
        }
        for res in summary.results
    ]
    if answer_rows:
        supabase.table("attempt_answers").upsert(
            answer_rows,
            on_conflict="attempt_id,question_id",
        ).execute()

    supabase.table("attempts").update(
        {
            "status": "submitted",
            "total_questions": summary.total_questions,
            "correct_count": summary.correct_count,
            "score": summary.score,
            "submitted_at": now_utc.isoformat(),
        }
    ).eq("id", str(attempt_id)).execute()

    return SubmitAttemptResponse(
        attempt_id=attempt_id,
        quiz_id=UUID(quiz_id_str),
        mode=attempt["mode"],
        total_questions=summary.total_questions,
        correct_count=summary.correct_count,
        score=summary.score,
        duration_seconds=duration_seconds,
        submitted_at=now_utc,
        results=summary.results,
    )


@router.delete("/attempts/{attempt_id}", status_code=204)
def delete_quiz_attempt(
    attempt_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> None:
    """Xóa một lượt làm bài thuộc quyền sở hữu của người dùng (kèm cascade attempt_answers)."""
    attempt_resp = (
        supabase.table("attempts")
        .select("id, user_id")
        .eq("id", str(attempt_id))
        .maybe_single()
        .execute()
    )
    attempt = getattr(attempt_resp, "data", None)
    if not attempt:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy lượt làm bài.")

    if str(attempt["user_id"]) != str(current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền xóa lượt làm bài này.")

    supabase.table("attempts").delete().eq("id", str(attempt_id)).execute()


@router.post("/questions/{question_id}/explain", response_model=ExplainQuestionResponse)
def explain_question(
    question_id: UUID,
    force_refresh: bool = Query(default=False),
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
    gemini: GeminiClient = Depends(_get_gemini_client),
) -> ExplainQuestionResponse:
    """
    On-demand AI Explanation với cơ chế DB cache bắt buộc:
    - Kiểm tra `questions.ai_explanation` (hoặc `explanation`) trước: nếu đã có và `force_refresh != true`
      -> trả thẳng từ DB (`cached=True`), KHÔNG gọi Gemini và KHÔNG trừ rate limit AI.
    - Nếu chưa có -> kiểm tra rate limit, gọi `gemini_client.generate_explanation()`,
      lưu vào `ai_explanation` + `ai_explanation_updated_at` + `explanation`, trả về (`cached=False`).
    """
    q_resp = (
        supabase.table("questions")
        .select(
            "id, quiz_id, question_type, stem, options, correct_answers, explanation, ai_explanation"
        )
        .eq("id", str(question_id))
        .maybe_single()
        .execute()
    )
    question = getattr(q_resp, "data", None)
    if not question:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy câu hỏi.")

    quiz_id_str = str(question["quiz_id"])
    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, is_public")
        .eq("id", quiz_id_str)
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề chứa câu hỏi này.")

    if str(quiz["owner_id"]) != str(current_user.user_id) and not quiz.get("is_public"):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền xem câu hỏi này.")

    # Bảo vệ Exam Mode: không trả lời giải khi user đang có lượt Exam Mode chưa nộp
    active_exam_resp = (
        supabase.table("attempts")
        .select("id")
        .eq("quiz_id", quiz_id_str)
        .eq("user_id", str(current_user.user_id))
        .eq("mode", "exam")
        .eq("status", "in_progress")
        .limit(1)
        .execute()
    )
    if getattr(active_exam_resp, "data", None):
        raise _api_error(
            403,
            "FORBIDDEN",
            "Không thể xem giải thích bằng AI khi đang làm bài ở chế độ Exam Mode chưa nộp.",
        )

    cached_ai = question.get("ai_explanation") or question.get("explanation")
    if not force_refresh and isinstance(cached_ai, str) and cached_ai.strip():
        return ExplainQuestionResponse(
            question_id=question_id,
            explanation=cached_ai.strip(),
            cached=True,
        )

    # Chỉ trừ rate limit AI khi thực sự cần gọi Gemini (cache miss / force_refresh)
    rate_limiter.check(
        scope="ai_explain",
        key=str(current_user.user_id),
        max_requests=15,
        window_seconds=60.0,
    )

    try:
        explanation_text, _, _, _ = gemini.generate_explanation(
            stem=str(question["stem"]),
            question_type=str(question["question_type"]),
            options=list(question.get("options") or []),
            correct_answers=[str(a) for a in (question.get("correct_answers") or [])],
            question_id=str(question_id),
        )
    except GeminiClientError as exc:
        raise _api_error(502, exc.code, str(exc)) from exc

    now_iso = datetime.now(timezone.utc).isoformat()
    supabase.table("questions").update(
        {
            "ai_explanation": explanation_text,
            "ai_explanation_updated_at": now_iso,
            "explanation": explanation_text,
        }
    ).eq("id", str(question_id)).execute()

    return ExplainQuestionResponse(
        question_id=question_id,
        explanation=explanation_text,
        cached=False,
    )


@router.post("/quizzes/{quiz_id}/cheat-sheet", response_model=CheatSheetResponse)
def generate_quiz_cheat_sheet(
    quiz_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
    gemini: GeminiClient = Depends(_get_gemini_client),
) -> CheatSheetResponse:
    """Chủ sở hữu tạo hoặc tạo lại bảng tóm tắt ý chính (Cheat Sheet Markdown + KaTeX) cho bộ đề."""
    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, title")
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
    if str(quiz["owner_id"]) != str(current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Chỉ chủ sở hữu mới được tạo Cheat Sheet cho bộ đề này.")

    rate_limiter.check(
        scope="ai_cheatsheet",
        key=str(current_user.user_id),
        max_requests=5,
        window_seconds=60.0,
    )

    q_resp = (
        supabase.table("questions")
        .select("order_index, stem, correct_answers, explanation, ai_explanation")
        .eq("quiz_id", str(quiz_id))
        .order("order_index", desc=False)
        .execute()
    )
    questions = list(getattr(q_resp, "data", None) or [])
    if not questions:
        raise _api_error(400, "EMPTY_QUIZ", "Bộ đề chưa có câu hỏi để tạo tóm tắt.")

    lines: list[str] = []
    for q in questions[:60]:
        ans = ", ".join(str(a) for a in (q.get("correct_answers") or []))
        exp = str(q.get("ai_explanation") or q.get("explanation") or "").strip()
        line = f"- Câu {q.get('order_index')}: {q.get('stem')} | Đáp án: {ans}"
        if exp:
            line += f" | Giải thích: {exp[:200]}"
        lines.append(line)

    try:
        cheat_sheet_md, _, _, _ = gemini.generate_cheat_sheet(
            title=str(quiz["title"]),
            content_text="\n".join(lines),
            quiz_id=str(quiz_id),
        )
    except GeminiClientError as exc:
        raise _api_error(502, exc.code, str(exc)) from exc

    supabase.table("quizzes").update({"cheat_sheet_md": cheat_sheet_md}).eq(
        "id", str(quiz_id)
    ).execute()

    return CheatSheetResponse(
        quiz_id=quiz_id,
        cheat_sheet_md=cheat_sheet_md,
        generated_at=datetime.now(timezone.utc),
    )


@router.get("/quizzes/public", response_model=PublicQuizzesListResponse)
def list_public_quizzes(
    search: str = Query(default=""),
    subject: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    _current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> PublicQuizzesListResponse:
    """Trả về danh sách bộ đề công khai trong Thư viện cộng đồng (KHÔNG bao giờ trả email)."""
    rows: list[dict[str, Any]] = list(
        getattr(
            supabase.table("quizzes")
            .select(
                "id, owner_id, title, description, subject_tag, author_name, mode_default, published_at, updated_at, questions(id)"
            )
            .eq("is_public", True)
            .order("published_at", desc=True)
            .execute(),
            "data",
            None,
        )
        or []
    )

    keyword = sanitize_postgrest_search(search).lower()
    subject_filter = sanitize_postgrest_search(subject).lower() if subject else ""

    matched: list[PublicQuizItem] = []
    for row in rows:
        title = str(row.get("title") or "")
        desc = str(row.get("description") or "") if row.get("description") else None
        subj = str(row.get("subject_tag") or "") if row.get("subject_tag") else None
        author = str(row.get("author_name") or "").strip() or "Thành viên StudyCorner"

        if subject_filter:
            subj_norm = sanitize_postgrest_search(subj or "").lower()
            if subj_norm != subject_filter:
                continue

        if keyword:
            haystack = f"{title} {desc or ''} {subj or ''} {author}".lower()
            norm_haystack = sanitize_postgrest_search(haystack, max_length=500).lower()
            if keyword not in haystack and keyword not in norm_haystack:
                continue

        q_list = row.get("questions")
        q_count = (
            len(q_list)
            if isinstance(q_list, list)
            else int(row.get("question_count") or 0)
        )

        matched.append(
            PublicQuizItem(
                id=UUID(str(row["id"])),
                owner_id=UUID(str(row["owner_id"])),
                title=title,
                description=desc,
                subject_tag=subj,
                author_name=author,
                question_count=q_count,
                mode_default="exam" if row.get("mode_default") == "exam" else "practice",
                published_at=str(row["published_at"]) if row.get("published_at") else None,
                updated_at=str(row.get("updated_at") or ""),
            )
        )

    total = len(matched)
    start = (page - 1) * page_size
    sliced = matched[start : start + page_size]

    return PublicQuizzesListResponse(
        items=sliced,
        total=total,
        page=page,
        page_size=page_size,
    )


@router.patch(
    "/quizzes/{quiz_id}/visibility",
    response_model=UpdateQuizVisibilityResponse,
)
def update_quiz_visibility(
    quiz_id: UUID,
    payload: UpdateQuizVisibilityRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> UpdateQuizVisibilityResponse:
    """Bật/tắt chế độ công khai cho bộ đề (chủ sở hữu, hoặc Admin khi gỡ công khai)."""
    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, is_public, visibility, share_code, published_at, author_name")
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")

    target_visibility: QuizVisibility = (
        payload.visibility
        if payload.visibility is not None
        else ("public" if payload.is_public else "private")
    )
    target_is_public = target_visibility == "public"

    is_owner = str(quiz["owner_id"]) == str(current_user.user_id)
    if not is_owner:
        # Chỉ cho phép Admin tắt công khai (gỡ kiểm duyệt); user thường bị chặn 403
        if target_visibility != "private":
            raise _api_error(403, "FORBIDDEN", "Bạn không có quyền thay đổi trạng thái công khai của bộ đề này.")
        prof_resp = (
            supabase.table("profiles")
            .select("role")
            .eq("id", str(current_user.user_id))
            .maybe_single()
            .execute()
        )
        prof_row = getattr(prof_resp, "data", None)
        if not prof_row or prof_row.get("role") != "admin":
            raise _api_error(403, "FORBIDDEN", "Bạn không có quyền thay đổi trạng thái công khai của bộ đề này.")

    if target_visibility in ("public", "unlisted"):
        q_resp = (
            supabase.table("questions")
            .select("id, question_type, options, correct_answers, sub_questions")
            .eq("quiz_id", str(quiz_id))
            .execute()
        )
        questions = list(getattr(q_resp, "data", None) or [])
        if len(questions) == 0:
            raise _api_error(
                400,
                "INVALID_QUIZ_FOR_PUBLIC",
                "Bộ đề phải có ít nhất 1 câu hỏi trước khi chia sẻ hoặc công khai.",
            )
        if target_is_public:
            missing_count = sum(1 for q in questions if not _question_has_valid_answer(q))
            if missing_count > 0:
                raise _api_error(
                    400,
                    "INVALID_QUIZ_FOR_PUBLIC",
                    f"Còn {missing_count} câu hỏi chưa có đáp án đầy đủ. Vui lòng hoàn thiện trước khi công khai.",
                )

        author_resp = (
            supabase.table("profiles")
            .select("display_name")
            .eq("id", str(quiz["owner_id"]))
            .maybe_single()
            .execute()
        )
        author_row = getattr(author_resp, "data", None)
        raw_name = (
            str(author_row.get("display_name") or "").strip()
            if isinstance(author_row, dict)
            else ""
        )
        author_name = raw_name or "Thành viên StudyCorner"
        now_iso = datetime.now(timezone.utc).isoformat()
        share_code = str(quiz.get("share_code") or "").strip() or generate_share_code(6)

        supabase.table("quizzes").update(
            {
                "is_public": target_is_public,
                "visibility": target_visibility,
                "share_code": share_code,
                "published_at": now_iso if target_is_public else quiz.get("published_at"),
                "author_name": author_name,
            }
        ).eq("id", str(quiz_id)).execute()

        return UpdateQuizVisibilityResponse(
            id=quiz_id,
            is_public=target_is_public,
            visibility=target_visibility,
            share_code=share_code,
            published_at=now_iso if target_is_public else (str(quiz["published_at"]) if quiz.get("published_at") else None),
            author_name=author_name,
        )

    supabase.table("quizzes").update(
        {"is_public": False, "visibility": "private"}
    ).eq("id", str(quiz_id)).execute()

    return UpdateQuizVisibilityResponse(
        id=quiz_id,
        is_public=False,
        visibility="private",
        share_code=str(quiz["share_code"]) if quiz.get("share_code") else None,
        published_at=str(quiz["published_at"]) if quiz.get("published_at") else None,
        author_name=str(quiz["author_name"]) if quiz.get("author_name") else None,
    )
