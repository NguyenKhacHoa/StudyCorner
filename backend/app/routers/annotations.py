from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.schemas.quiz import QuestionType

router = APIRouter(prefix="/api", tags=["annotations"])


class QuestionAnnotationItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    quiz_id: UUID
    is_bookmarked: bool = False
    note: str | None = None
    updated_at: datetime | None = None


class QuizAnnotationsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: UUID
    items: list[QuestionAnnotationItem]


class UpsertAnnotationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    is_bookmarked: bool | None = None
    note: str | None = Field(default=None, max_length=2000)


class BookmarkedQuestionItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: UUID
    quiz_id: UUID
    quiz_title: str
    order_index: int = Field(..., ge=1)
    question_type: QuestionType
    stem: str
    note: str | None = None
    updated_at: datetime | None = None


class BookmarksListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total: int = Field(..., ge=0)
    items: list[BookmarkedQuestionItem]


def _api_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"error": {"code": code, "message": message, "details": {}}},
    )


def _parse_dt(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str) and value.strip():
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
    return None


@router.get("/quizzes/{quiz_id}/annotations", response_model=QuizAnnotationsResponse)
def get_quiz_annotations(
    quiz_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> QuizAnnotationsResponse:
    """Trả về danh sách đánh dấu câu tủ & ghi chú cá nhân của user hiện tại cho bộ đề."""
    user_id_str = str(current_user.user_id)
    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, is_public")
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
    if str(quiz["owner_id"]) != user_id_str and not quiz.get("is_public"):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền truy cập bộ đề này.")

    rows_resp = (
        supabase.table("user_question_annotations")
        .select("question_id, quiz_id, is_bookmarked, note, updated_at")
        .eq("user_id", user_id_str)
        .eq("quiz_id", str(quiz_id))
        .execute()
    )
    rows: list[dict[str, Any]] = list(getattr(rows_resp, "data", None) or [])

    items = [
        QuestionAnnotationItem(
            question_id=UUID(str(r["question_id"])),
            quiz_id=UUID(str(r["quiz_id"])),
            is_bookmarked=bool(r.get("is_bookmarked", False)),
            note=r.get("note"),
            updated_at=_parse_dt(r.get("updated_at")),
        )
        for r in rows
    ]
    return QuizAnnotationsResponse(quiz_id=quiz_id, items=items)


@router.put("/questions/{question_id}/annotation", response_model=QuestionAnnotationItem)
def upsert_question_annotation(
    question_id: UUID,
    payload: UpsertAnnotationRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> QuestionAnnotationItem:
    """Tạo hoặc cập nhật trạng thái đánh dấu câu tủ và ghi chú cá nhân (tối đa 2000 ký tự)."""
    user_id_str = str(current_user.user_id)
    q_resp = (
        supabase.table("questions")
        .select("id, quiz_id")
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
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
    if str(quiz["owner_id"]) != user_id_str and not quiz.get("is_public"):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền ghi chú cho câu hỏi này.")

    existing_resp = (
        supabase.table("user_question_annotations")
        .select("is_bookmarked, note")
        .eq("user_id", user_id_str)
        .eq("question_id", str(question_id))
        .maybe_single()
        .execute()
    )
    existing = getattr(existing_resp, "data", None) or {}

    next_bookmarked = (
        payload.is_bookmarked
        if payload.is_bookmarked is not None
        else bool(existing.get("is_bookmarked", False))
    )
    if "note" in payload.model_fields_set:
        cleaned_note = payload.note.strip() if isinstance(payload.note, str) else None
        next_note = cleaned_note if cleaned_note else None
    else:
        next_note = existing.get("note")

    now_utc = datetime.now(timezone.utc)
    supabase.table("user_question_annotations").upsert(
        {
            "user_id": user_id_str,
            "quiz_id": quiz_id_str,
            "question_id": str(question_id),
            "is_bookmarked": next_bookmarked,
            "note": next_note,
            "updated_at": now_utc.isoformat(),
        },
        on_conflict="user_id,question_id",
    ).execute()

    return QuestionAnnotationItem(
        question_id=question_id,
        quiz_id=UUID(quiz_id_str),
        is_bookmarked=next_bookmarked,
        note=next_note,
        updated_at=now_utc,
    )


@router.get("/bookmarks", response_model=BookmarksListResponse)
def list_user_bookmarks(
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> BookmarksListResponse:
    """Trả toàn bộ câu tủ đã đánh dấu của user hiện tại (hỗ trợ gom nhóm theo quiz_id)."""
    user_id_str = str(current_user.user_id)
    ann_resp = (
        supabase.table("user_question_annotations")
        .select("question_id, quiz_id, note, updated_at")
        .eq("user_id", user_id_str)
        .eq("is_bookmarked", True)
        .order("updated_at", desc=True)
        .execute()
    )
    ann_rows: list[dict[str, Any]] = list(getattr(ann_resp, "data", None) or [])
    if not ann_rows:
        return BookmarksListResponse(total=0, items=[])

    quiz_ids = {str(r["quiz_id"]) for r in ann_rows}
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

    items: list[BookmarkedQuestionItem] = []
    for ann in ann_rows:
        qz_id = str(ann["quiz_id"])
        qz = quizzes_map.get(qz_id)
        if not qz:
            continue
        q_resp = (
            supabase.table("questions")
            .select("id, order_index, question_type, stem")
            .eq("id", str(ann["question_id"]))
            .maybe_single()
            .execute()
        )
        q = getattr(q_resp, "data", None)
        if not q:
            continue
        items.append(
            BookmarkedQuestionItem(
                question_id=UUID(str(q["id"])),
                quiz_id=UUID(qz_id),
                quiz_title=str(qz["title"]),
                order_index=int(q.get("order_index") or 1),
                question_type=q["question_type"],
                stem=str(q["stem"]),
                note=ann.get("note"),
                updated_at=_parse_dt(ann.get("updated_at")),
            )
        )

    return BookmarksListResponse(total=len(items), items=items)
