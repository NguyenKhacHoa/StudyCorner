from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import settings
from app.core.supabase_client import get_supabase_admin_client
from app.schemas.quiz import (
    QuestionOptionSchema,
    QuestionType,
    SubQuestionSchema,
)
from app.services.sm2_service import (
    DEFAULT_EASE_FACTOR,
    FlashcardRating,
    compute_sm2_review,
    preview_rating_intervals,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/flashcards", tags=["flashcards"])


class FlashcardItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    quiz_id: UUID
    quiz_title: str
    order_index: int = Field(..., ge=1)
    question_type: QuestionType
    stem: str
    context_text: str | None = None
    sub_questions: list[SubQuestionSchema] = Field(default_factory=list)
    options: list[QuestionOptionSchema] = Field(default_factory=list)
    correct_answers: list[str] = Field(default_factory=list)
    explanation: str | None = None
    image_url: str | None = None
    ease_factor: float = Field(default=DEFAULT_EASE_FACTOR, ge=1.30)
    interval_days: int = Field(default=0, ge=0)
    repetitions: int = Field(default=0, ge=0)
    next_review_at: datetime | None = None
    is_new: bool = True
    preview_intervals: dict[FlashcardRating, str] = Field(default_factory=dict)


class DueFlashcardsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total_due: int = Field(..., ge=0)
    due_count: int = Field(..., ge=0)
    new_count: int = Field(..., ge=0)
    items: list[FlashcardItem]


class FlashcardReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    quiz_id: UUID
    rating: FlashcardRating


class FlashcardReviewResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    quiz_id: UUID
    rating: FlashcardRating
    ease_factor: float = Field(..., ge=1.30)
    interval_days: int = Field(..., ge=0)
    repetitions: int = Field(..., ge=0)
    next_review_at: datetime
    last_reviewed_at: datetime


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


def _parse_iso_datetime(value: Any) -> datetime | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str) and value.strip():
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    return None


def _sign_image_url(supabase: Any, image_path: str | None) -> str | None:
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
        logger.warning("Failed to sign flashcard image %s: %s", image_path, exc)
    return None


@router.get("/due", response_model=DueFlashcardsResponse)
def get_due_flashcards(
    quiz_id: UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> DueFlashcardsResponse:
    """
    Trả về danh sách thẻ Flashcard đến hạn ôn (`next_review_at <= now()`)
    và các câu chưa từng học (nếu có truyền `quiz_id`).
    Hỗ trợ cả bộ đề của chính user và bộ đề công khai (`is_public = true`).
    Chỉ đọc bản ghi `flashcard_reviews` thuộc `current_user.user_id`.
    """
    now = datetime.now(timezone.utc)
    user_id_str = str(current_user.user_id)

    if quiz_id is not None:
        quiz_resp = (
            supabase.table("quizzes")
            .select("id, owner_id, title, is_public")
            .eq("id", str(quiz_id))
            .maybe_single()
            .execute()
        )
        quiz = getattr(quiz_resp, "data", None)
        if not quiz:
            raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
        if str(quiz["owner_id"]) != user_id_str and not quiz.get("is_public"):
            raise _api_error(403, "FORBIDDEN", "Bạn không có quyền học bộ đề này.")

        q_resp = (
            supabase.table("questions")
            .select(
                "id, quiz_id, order_index, question_type, stem, context_text, sub_questions, options, correct_answers, explanation, image_url"
            )
            .eq("quiz_id", str(quiz_id))
            .order("order_index", desc=False)
            .execute()
        )
        questions = list(getattr(q_resp, "data", None) or [])

        rev_resp = (
            supabase.table("flashcard_reviews")
            .select("question_id, ease_factor, interval_days, repetitions, next_review_at")
            .eq("user_id", user_id_str)
            .eq("quiz_id", str(quiz_id))
            .execute()
        )
        reviews_by_qid: dict[str, dict[str, Any]] = {
            str(r["question_id"]): r for r in (getattr(rev_resp, "data", None) or [])
        }

        due_items: list[FlashcardItem] = []
        new_items: list[FlashcardItem] = []

        for q in questions:
            qid_str = str(q["id"])
            rev = reviews_by_qid.get(qid_str)
            if rev is not None:
                next_dt = _parse_iso_datetime(rev.get("next_review_at"))
                if next_dt is not None and next_dt > now:
                    continue
                ef = float(rev.get("ease_factor") or DEFAULT_EASE_FACTOR)
                interval = int(rev.get("interval_days") or 0)
                reps = int(rev.get("repetitions") or 0)
                due_items.append(
                    FlashcardItem(
                        question_id=UUID(qid_str),
                        quiz_id=quiz_id,
                        quiz_title=str(quiz["title"]),
                        order_index=int(q.get("order_index") or 1),
                        question_type=q["question_type"],
                        stem=str(q["stem"]),
                        context_text=q.get("context_text"),
                        sub_questions=q.get("sub_questions") or [],
                        options=q.get("options") or [],
                        correct_answers=q.get("correct_answers") or [],
                        explanation=q.get("explanation"),
                        image_url=_sign_image_url(supabase, q.get("image_url")),
                        ease_factor=ef,
                        interval_days=interval,
                        repetitions=reps,
                        next_review_at=next_dt,
                        is_new=False,
                        preview_intervals=preview_rating_intervals(
                            ease_factor=ef,
                            interval_days=interval,
                            repetitions=reps,
                            now=now,
                        ),
                    )
                )
            else:
                new_items.append(
                    FlashcardItem(
                        question_id=UUID(qid_str),
                        quiz_id=quiz_id,
                        quiz_title=str(quiz["title"]),
                        order_index=int(q.get("order_index") or 1),
                        question_type=q["question_type"],
                        stem=str(q["stem"]),
                        context_text=q.get("context_text"),
                        sub_questions=q.get("sub_questions") or [],
                        options=q.get("options") or [],
                        correct_answers=q.get("correct_answers") or [],
                        explanation=q.get("explanation"),
                        image_url=_sign_image_url(supabase, q.get("image_url")),
                        ease_factor=DEFAULT_EASE_FACTOR,
                        interval_days=0,
                        repetitions=0,
                        next_review_at=None,
                        is_new=True,
                        preview_intervals=preview_rating_intervals(now=now),
                    )
                )

        combined = (due_items + new_items)[:limit]
        return DueFlashcardsResponse(
            total_due=len(due_items) + len(new_items),
            due_count=len(due_items),
            new_count=len(new_items),
            items=combined,
        )

    # Global due queue: tất cả thẻ đã học của user hiện tại có next_review_at <= now()
    rev_resp = (
        supabase.table("flashcard_reviews")
        .select("question_id, quiz_id, ease_factor, interval_days, repetitions, next_review_at")
        .eq("user_id", user_id_str)
        .order("next_review_at", desc=False)
        .execute()
    )
    all_reviews: list[dict[str, Any]] = list(getattr(rev_resp, "data", None) or [])
    due_reviews = [
        r
        for r in all_reviews
        if (_parse_iso_datetime(r.get("next_review_at")) or now) <= now
    ]
    if not due_reviews:
        return DueFlashcardsResponse(total_due=0, due_count=0, new_count=0, items=[])

    quiz_ids = {str(r["quiz_id"]) for r in due_reviews}
    quizzes_map: dict[str, dict[str, Any]] = {}
    for qz_id in quiz_ids:
        qz_resp = (
            supabase.table("quizzes")
            .select("id, owner_id, title, is_public")
            .eq("id", qz_id)
            .maybe_single()
            .execute()
        )
        qz = getattr(qz_resp, "data", None)
        if qz and (str(qz["owner_id"]) == user_id_str or qz.get("is_public")):
            quizzes_map[qz_id] = qz

    items: list[FlashcardItem] = []
    for rev in due_reviews:
        qz_id = str(rev["quiz_id"])
        qz = quizzes_map.get(qz_id)
        if not qz:
            continue
        q_resp = (
            supabase.table("questions")
            .select(
                "id, quiz_id, order_index, question_type, stem, context_text, sub_questions, options, correct_answers, explanation, image_url"
            )
            .eq("id", str(rev["question_id"]))
            .maybe_single()
            .execute()
        )
        q = getattr(q_resp, "data", None)
        if not q:
            continue

        ef = float(rev.get("ease_factor") or DEFAULT_EASE_FACTOR)
        interval = int(rev.get("interval_days") or 0)
        reps = int(rev.get("repetitions") or 0)
        next_dt = _parse_iso_datetime(rev.get("next_review_at"))

        items.append(
            FlashcardItem(
                question_id=UUID(str(q["id"])),
                quiz_id=UUID(qz_id),
                quiz_title=str(qz["title"]),
                order_index=int(q.get("order_index") or 1),
                question_type=q["question_type"],
                stem=str(q["stem"]),
                context_text=q.get("context_text"),
                sub_questions=q.get("sub_questions") or [],
                options=q.get("options") or [],
                correct_answers=q.get("correct_answers") or [],
                explanation=q.get("explanation"),
                image_url=_sign_image_url(supabase, q.get("image_url")),
                ease_factor=ef,
                interval_days=interval,
                repetitions=reps,
                next_review_at=next_dt,
                is_new=False,
                preview_intervals=preview_rating_intervals(
                    ease_factor=ef,
                    interval_days=interval,
                    repetitions=reps,
                    now=now,
                ),
            )
        )
        if len(items) >= limit:
            break

    return DueFlashcardsResponse(
        total_due=len(items),
        due_count=len(items),
        new_count=0,
        items=items,
    )


@router.post("/review", response_model=FlashcardReviewResponse)
def submit_flashcard_review(
    payload: FlashcardReviewRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> FlashcardReviewResponse:
    """Chấm mức nhớ Flashcard theo thuật toán SM-2 và lưu tiến độ riêng của current_user."""
    user_id_str = str(current_user.user_id)
    quiz_id_str = str(payload.quiz_id)
    question_id_str = str(payload.question_id)

    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, is_public")
        .eq("id", quiz_id_str)
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
    if str(quiz["owner_id"]) != user_id_str and not quiz.get("is_public"):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền ôn tập bộ đề này.")

    q_resp = (
        supabase.table("questions")
        .select("id, quiz_id")
        .eq("id", question_id_str)
        .maybe_single()
        .execute()
    )
    q_row = getattr(q_resp, "data", None)
    if not q_row or str(q_row.get("quiz_id")) != quiz_id_str:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy câu hỏi thuộc bộ đề này.")

    existing_resp = (
        supabase.table("flashcard_reviews")
        .select("ease_factor, interval_days, repetitions")
        .eq("user_id", user_id_str)
        .eq("question_id", question_id_str)
        .maybe_single()
        .execute()
    )
    existing = getattr(existing_resp, "data", None) or {}

    sm2 = compute_sm2_review(
        rating=payload.rating,
        ease_factor=float(existing.get("ease_factor") or DEFAULT_EASE_FACTOR),
        interval_days=int(existing.get("interval_days") or 0),
        repetitions=int(existing.get("repetitions") or 0),
    )

    supabase.table("flashcard_reviews").upsert(
        {
            "user_id": user_id_str,
            "quiz_id": quiz_id_str,
            "question_id": question_id_str,
            "ease_factor": sm2.ease_factor,
            "interval_days": sm2.interval_days,
            "repetitions": sm2.repetitions,
            "next_review_at": sm2.next_review_at.isoformat(),
            "last_reviewed_at": sm2.last_reviewed_at.isoformat(),
        },
        on_conflict="user_id,question_id",
    ).execute()

    return FlashcardReviewResponse(
        question_id=payload.question_id,
        quiz_id=payload.quiz_id,
        rating=payload.rating,
        ease_factor=sm2.ease_factor,
        interval_days=sm2.interval_days,
        repetitions=sm2.repetitions,
        next_review_at=sm2.next_review_at,
        last_reviewed_at=sm2.last_reviewed_at,
    )
