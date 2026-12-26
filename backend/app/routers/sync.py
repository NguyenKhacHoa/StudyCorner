from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.routers.quiz_sharing_and_tools import has_quiz_read_access
from app.services.sm2_service import (
    DEFAULT_EASE_FACTOR,
    FlashcardRating,
    compute_sm2_review,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["offline-sync"])


def _api_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"error": {"code": code, "message": message, "details": {}}},
    )


class OfflineBundleQuizMeta(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    owner_id: UUID
    title: str
    subject_tag: str | None = None
    description: str | None = None
    mode_default: str = "practice"
    visibility: str = "private"
    author_name: str | None = None
    cheat_sheet_md: str | None = None
    updated_at: str


class OfflineBundleQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    order_index: int
    question_type: str
    stem: str
    context_text: str | None = None
    sub_questions: list[dict[str, Any]] = Field(default_factory=list)
    options: list[dict[str, Any]] = Field(default_factory=list)
    correct_answers: list[str] = Field(default_factory=list)
    explanation: str | None = None
    ai_explanation: str | None = None


class OfflineBundleFlashcardReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    ease_factor: float = DEFAULT_EASE_FACTOR
    interval_days: int = 0
    repetitions: int = 0
    next_review_at: str | None = None
    last_reviewed_at: str | None = None


class OfflineBundleAnnotation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    is_bookmarked: bool = False
    note: str | None = None
    updated_at: str | None = None


class OfflineQuizBundleResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    bundle_version: str
    quiz: OfflineBundleQuizMeta
    questions: list[OfflineBundleQuestion]
    flashcard_reviews: list[OfflineBundleFlashcardReview]
    annotations: list[OfflineBundleAnnotation]


class SyncFlashcardReviewItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_event_id: str = Field(..., min_length=1, max_length=64)
    question_id: UUID
    quiz_id: UUID
    rating: FlashcardRating
    reviewed_at: datetime


class SyncFocusSessionItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_event_id: str = Field(..., min_length=1, max_length=64)
    quiz_id: UUID | None = None
    duration_minutes: int = Field(..., ge=1, le=180)
    mode: Literal["pomodoro", "custom"] = "pomodoro"
    completed_at: datetime


class SyncAnnotationItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    client_event_id: str | None = Field(default=None, min_length=1, max_length=64)
    question_id: UUID
    quiz_id: UUID | None = None
    is_bookmarked: bool | None = None
    note: str | None = Field(default=None, max_length=2000)
    updated_at: datetime | None = None


class BatchSyncRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    flashcard_reviews: list[SyncFlashcardReviewItem] = Field(default_factory=list, max_length=200)
    focus_sessions: list[SyncFocusSessionItem] = Field(default_factory=list, max_length=100)
    annotations: list[SyncAnnotationItem] = Field(default_factory=list, max_length=200)


class BatchSyncResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    synced_count: int = Field(..., ge=0)
    skipped_duplicates: int = Field(..., ge=0)
    processed_event_ids: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
    server_time: str


@router.get("/quizzes/{quiz_id}/offline-bundle", response_model=OfflineQuizBundleResponse)
def get_offline_quiz_bundle(
    quiz_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> OfflineQuizBundleResponse:
    """Trả trọn gói JSON bộ đề (metadata, cheat_sheet, câu hỏi, SM-2 reviews, annotations) để lưu Offline."""
    quiz_resp = (
        supabase.table("quizzes")
        .select(
            "id, owner_id, title, subject_tag, description, mode_default, is_public, visibility, author_name, cheat_sheet_md, updated_at"
        )
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
    if not has_quiz_read_access(supabase, quiz, current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền tải bộ đề này về học offline.")

    q_resp = (
        supabase.table("questions")
        .select(
            "id, order_index, question_type, stem, context_text, sub_questions, options, correct_answers, explanation, ai_explanation"
        )
        .eq("quiz_id", str(quiz_id))
        .order("order_index", desc=False)
        .execute()
    )
    questions_rows: list[dict[str, Any]] = list(getattr(q_resp, "data", None) or [])

    fc_resp = (
        supabase.table("flashcard_reviews")
        .select("question_id, ease_factor, interval_days, repetitions, next_review_at, last_reviewed_at")
        .eq("user_id", str(current_user.user_id))
        .eq("quiz_id", str(quiz_id))
        .execute()
    )
    fc_rows: list[dict[str, Any]] = list(getattr(fc_resp, "data", None) or [])

    ann_resp = (
        supabase.table("user_question_annotations")
        .select("question_id, is_bookmarked, note, updated_at")
        .eq("user_id", str(current_user.user_id))
        .eq("quiz_id", str(quiz_id))
        .execute()
    )
    ann_rows: list[dict[str, Any]] = list(getattr(ann_resp, "data", None) or [])

    visibility = str(
        quiz.get("visibility") or ("public" if quiz.get("is_public") else "private")
    )

    return OfflineQuizBundleResponse(
        bundle_version=datetime.now(timezone.utc).isoformat(),
        quiz=OfflineBundleQuizMeta(
            id=UUID(str(quiz["id"])),
            owner_id=UUID(str(quiz["owner_id"])),
            title=str(quiz["title"]),
            subject_tag=quiz.get("subject_tag"),
            description=quiz.get("description"),
            mode_default=str(quiz.get("mode_default") or "practice"),
            visibility=visibility,
            author_name=quiz.get("author_name"),
            cheat_sheet_md=quiz.get("cheat_sheet_md"),
            updated_at=str(quiz.get("updated_at") or datetime.now(timezone.utc).isoformat()),
        ),
        questions=[
            OfflineBundleQuestion(
                id=UUID(str(q["id"])),
                order_index=int(q.get("order_index") or 1),
                question_type=str(q.get("question_type") or "single_choice"),
                stem=str(q.get("stem") or ""),
                context_text=q.get("context_text"),
                sub_questions=list(q.get("sub_questions") or []),
                options=list(q.get("options") or []),
                correct_answers=[str(a) for a in (q.get("correct_answers") or [])],
                explanation=q.get("explanation"),
                ai_explanation=q.get("ai_explanation"),
            )
            for q in questions_rows
        ],
        flashcard_reviews=[
            OfflineBundleFlashcardReview(
                question_id=UUID(str(r["question_id"])),
                ease_factor=float(r.get("ease_factor") or DEFAULT_EASE_FACTOR),
                interval_days=int(r.get("interval_days") or 0),
                repetitions=int(r.get("repetitions") or 0),
                next_review_at=str(r["next_review_at"]) if r.get("next_review_at") else None,
                last_reviewed_at=str(r["last_reviewed_at"]) if r.get("last_reviewed_at") else None,
            )
            for r in fc_rows
        ],
        annotations=[
            OfflineBundleAnnotation(
                question_id=UUID(str(a["question_id"])),
                is_bookmarked=bool(a.get("is_bookmarked", False)),
                note=a.get("note"),
                updated_at=str(a["updated_at"]) if a.get("updated_at") else None,
            )
            for a in ann_rows
        ],
    )


def _is_event_processed(supabase: Any, user_id_str: str, client_event_id: str) -> bool:
    resp = (
        supabase.table("sync_processed_events")
        .select("client_event_id")
        .eq("user_id", user_id_str)
        .eq("client_event_id", client_event_id)
        .maybe_single()
        .execute()
    )
    return bool(getattr(resp, "data", None))


def _mark_event_processed(
    supabase: Any,
    user_id_str: str,
    client_event_id: str,
    event_type: Literal["flashcard_review", "focus_session", "annotation"],
) -> None:
    supabase.table("sync_processed_events").upsert(
        {
            "user_id": user_id_str,
            "client_event_id": client_event_id,
            "event_type": event_type,
            "processed_at": datetime.now(timezone.utc).isoformat(),
        },
        on_conflict="user_id,client_event_id",
    ).execute()


@router.post("/sync/batch", response_model=BatchSyncResponse)
def sync_offline_batch(
    payload: BatchSyncRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> BatchSyncResponse:
    """
    Đồng bộ hàng loạt thao tác offline (flashcard_reviews, focus_sessions, annotations).
    Đảm bảo idempotent qua `sync_processed_events` để không tính lặp SM-2 hoặc tạo trùng phiên Pomodoro.
    """
    user_id_str = str(current_user.user_id)
    synced_count = 0
    skipped_duplicates = 0
    processed_event_ids: list[str] = []
    errors: list[str] = []

    # 1. Flashcard reviews (tuần tự theo reviewed_at ASC)
    sorted_reviews = sorted(payload.flashcard_reviews, key=lambda r: r.reviewed_at)
    for rev in sorted_reviews:
        event_id = rev.client_event_id.strip()
        try:
            if _is_event_processed(supabase, user_id_str, event_id):
                skipped_duplicates += 1
                processed_event_ids.append(event_id)
                continue

            existing_resp = (
                supabase.table("flashcard_reviews")
                .select("ease_factor, interval_days, repetitions")
                .eq("user_id", user_id_str)
                .eq("question_id", str(rev.question_id))
                .maybe_single()
                .execute()
            )
            existing = getattr(existing_resp, "data", None)
            prev_ef = float(existing["ease_factor"]) if existing else DEFAULT_EASE_FACTOR
            prev_interval = int(existing["interval_days"]) if existing else 0
            prev_reps = int(existing["repetitions"]) if existing else 0

            reviewed_dt = (
                rev.reviewed_at.astimezone(timezone.utc)
                if rev.reviewed_at.tzinfo
                else rev.reviewed_at.replace(tzinfo=timezone.utc)
            )
            sm2 = compute_sm2_review(
                rating=rev.rating,
                ease_factor=prev_ef,
                interval_days=prev_interval,
                repetitions=prev_reps,
                now=reviewed_dt,
            )

            supabase.table("flashcard_reviews").upsert(
                {
                    "user_id": user_id_str,
                    "quiz_id": str(rev.quiz_id),
                    "question_id": str(rev.question_id),
                    "ease_factor": sm2.ease_factor,
                    "interval_days": sm2.interval_days,
                    "repetitions": sm2.repetitions,
                    "next_review_at": sm2.next_review_at.isoformat(),
                    "last_reviewed_at": reviewed_dt.isoformat(),
                },
                on_conflict="user_id,question_id",
            ).execute()

            _mark_event_processed(supabase, user_id_str, event_id, "flashcard_review")
            synced_count += 1
            processed_event_ids.append(event_id)
        except Exception as exc:
            logger.warning("Sync flashcard_review failed [event=%s]: %s", event_id, exc)
            errors.append(f"flashcard_review:{event_id}:{exc}")

    # 2. Focus sessions (Pomodoro)
    for fs in payload.focus_sessions:
        event_id = fs.client_event_id.strip()
        try:
            if _is_event_processed(supabase, user_id_str, event_id):
                skipped_duplicates += 1
                processed_event_ids.append(event_id)
                continue

            dup_fs = (
                supabase.table("study_focus_sessions")
                .select("id")
                .eq("user_id", user_id_str)
                .eq("client_event_id", event_id)
                .maybe_single()
                .execute()
            )
            if getattr(dup_fs, "data", None):
                _mark_event_processed(supabase, user_id_str, event_id, "focus_session")
                skipped_duplicates += 1
                processed_event_ids.append(event_id)
                continue

            completed_dt = (
                fs.completed_at.astimezone(timezone.utc)
                if fs.completed_at.tzinfo
                else fs.completed_at.replace(tzinfo=timezone.utc)
            )
            supabase.table("study_focus_sessions").insert(
                {
                    "user_id": user_id_str,
                    "quiz_id": str(fs.quiz_id) if fs.quiz_id else None,
                    "duration_minutes": fs.duration_minutes,
                    "mode": fs.mode,
                    "client_event_id": event_id,
                    "completed_at": completed_dt.isoformat(),
                }
            ).execute()
            _mark_event_processed(supabase, user_id_str, event_id, "focus_session")
            synced_count += 1
            processed_event_ids.append(event_id)
        except Exception as exc:
            logger.warning("Sync focus_session failed [event=%s]: %s", event_id, exc)
            errors.append(f"focus_session:{event_id}:{exc}")

    # 3. Annotations (Bookmark + Ghi chú cá nhân)
    for ann in payload.annotations:
        event_id = ann.client_event_id.strip() if ann.client_event_id else None
        try:
            if event_id and _is_event_processed(supabase, user_id_str, event_id):
                skipped_duplicates += 1
                processed_event_ids.append(event_id)
                continue

            quiz_id_str = str(ann.quiz_id) if ann.quiz_id else None
            if not quiz_id_str:
                q_resp = (
                    supabase.table("questions")
                    .select("quiz_id")
                    .eq("id", str(ann.question_id))
                    .maybe_single()
                    .execute()
                )
                q_row = getattr(q_resp, "data", None)
                if not q_row or not q_row.get("quiz_id"):
                    errors.append(f"annotation:{ann.question_id}:not_found")
                    continue
                quiz_id_str = str(q_row["quiz_id"])

            updated_iso = (
                ann.updated_at.astimezone(timezone.utc).isoformat()
                if ann.updated_at and ann.updated_at.tzinfo
                else ann.updated_at.replace(tzinfo=timezone.utc).isoformat()
                if ann.updated_at
                else datetime.now(timezone.utc).isoformat()
            )
            upsert_data: dict[str, Any] = {
                "user_id": user_id_str,
                "quiz_id": quiz_id_str,
                "question_id": str(ann.question_id),
                "updated_at": updated_iso,
            }
            if ann.is_bookmarked is not None:
                upsert_data["is_bookmarked"] = ann.is_bookmarked
            if ann.note is not None:
                upsert_data["note"] = ann.note.strip() or None

            supabase.table("user_question_annotations").upsert(
                upsert_data,
                on_conflict="user_id,question_id",
            ).execute()

            if event_id:
                _mark_event_processed(supabase, user_id_str, event_id, "annotation")
                processed_event_ids.append(event_id)
            synced_count += 1
        except Exception as exc:
            logger.warning("Sync annotation failed [q=%s]: %s", ann.question_id, exc)
            errors.append(f"annotation:{ann.question_id}:{exc}")

    return BatchSyncResponse(
        synced_count=synced_count,
        skipped_duplicates=skipped_duplicates,
        processed_event_ids=processed_event_ids,
        errors=errors,
        server_time=datetime.now(timezone.utc).isoformat(),
    )
