from __future__ import annotations

import logging
import re
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.routers.quiz_sharing_and_tools import has_quiz_read_access

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["mnemonics"])


def _api_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"error": {"code": code, "message": message, "details": {}}},
    )


def _sanitize_mnemonic_text(raw: str) -> str:
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", raw).strip()
    cleaned = re.sub(r"\s{3,}", "  ", cleaned)
    return cleaned


def _resolve_author_name(supabase: Any, user_id: UUID) -> str:
    try:
        prof_resp = (
            supabase.table("profiles")
            .select("display_name")
            .eq("id", str(user_id))
            .maybe_single()
            .execute()
        )
        prof = getattr(prof_resp, "data", None)
        if prof and str(prof.get("display_name") or "").strip():
            return str(prof["display_name"]).strip()[:60]
    except Exception as exc:
        logger.warning("Could not resolve mnemonic author_name: %s", exc)
    return "Thành viên StudyCorner"


def _is_admin_user(supabase: Any, user_id: UUID) -> bool:
    try:
        prof_resp = (
            supabase.table("profiles")
            .select("role")
            .eq("id", str(user_id))
            .maybe_single()
            .execute()
        )
        prof = getattr(prof_resp, "data", None)
        return bool(prof and prof.get("role") == "admin")
    except Exception:
        return False


class MnemonicItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    quiz_id: UUID
    question_id: UUID
    author_name: str
    content: str
    upvotes_count: int = Field(..., ge=0)
    has_upvoted: bool = False
    is_owner: bool = False
    created_at: str


class MnemonicsListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[MnemonicItem]


class CreateMnemonicRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    content: str = Field(..., min_length=3, max_length=500)


class ToggleUpvoteResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mnemonic_id: UUID
    upvotes_count: int = Field(..., ge=0)
    has_upvoted: bool


class DeleteMnemonicResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    deleted: bool
    mnemonic_id: UUID


@router.get("/questions/{question_id}/mnemonics", response_model=MnemonicsListResponse)
def list_question_mnemonics(
    question_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> MnemonicsListResponse:
    """Lấy danh sách Mẹo nhớ cộng đồng cho 1 câu hỏi (xếp upvote cao nhất lên đầu)."""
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

    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, is_public, visibility")
        .eq("id", str(question["quiz_id"]))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz or not has_quiz_read_access(supabase, quiz, current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền xem bộ đề này.")

    m_resp = (
        supabase.table("question_mnemonics")
        .select("id, quiz_id, question_id, user_id, author_name, content, upvotes_count, created_at")
        .eq("question_id", str(question_id))
        .execute()
    )
    rows: list[dict[str, Any]] = list(getattr(m_resp, "data", None) or [])
    rows.sort(
        key=lambda r: (-int(r.get("upvotes_count") or 0), str(r.get("created_at") or "")),
    )

    upvoted_ids: set[str] = set()
    if rows:
        up_resp = (
            supabase.table("mnemonic_upvotes")
            .select("mnemonic_id")
            .eq("user_id", str(current_user.user_id))
            .execute()
        )
        for u in list(getattr(up_resp, "data", None) or []):
            if u.get("mnemonic_id"):
                upvoted_ids.add(str(u["mnemonic_id"]))

    items = [
        MnemonicItem(
            id=UUID(str(r["id"])),
            quiz_id=UUID(str(r["quiz_id"])),
            question_id=UUID(str(r["question_id"])),
            author_name=str(r.get("author_name") or "Thành viên StudyCorner"),
            content=str(r.get("content") or ""),
            upvotes_count=max(0, int(r.get("upvotes_count") or 0)),
            has_upvoted=str(r["id"]) in upvoted_ids,
            is_owner=str(r.get("user_id")) == str(current_user.user_id),
            created_at=str(r.get("created_at") or ""),
        )
        for r in rows
    ]
    return MnemonicsListResponse(items=items)


@router.post(
    "/questions/{question_id}/mnemonics",
    response_model=MnemonicItem,
    status_code=201,
)
def create_question_mnemonic(
    question_id: UUID,
    payload: CreateMnemonicRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> MnemonicItem:
    """Đăng Mẹo nhớ mới cho câu hỏi thuộc bộ đề public/unlisted mà user có quyền xem."""
    content = _sanitize_mnemonic_text(payload.content)
    if len(content) < 3 or len(content) > 500:
        raise _api_error(400, "INVALID_CONTENT", "Mẹo nhớ cần có độ dài từ 3 đến 500 ký tự.")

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

    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, is_public, visibility")
        .eq("id", str(question["quiz_id"]))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz or not has_quiz_read_access(supabase, quiz, current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền truy cập bộ đề này.")

    visibility = str(
        quiz.get("visibility") or ("public" if quiz.get("is_public") else "private")
    )
    if visibility == "private":
        raise _api_error(
            403,
            "QUIZ_IS_PRIVATE",
            "Mẹo nhớ cộng đồng chỉ khả dụng cho bộ đề Công khai hoặc Chia sẻ nhóm.",
        )

    author_name = _resolve_author_name(supabase, current_user.user_id)
    insert_resp = (
        supabase.table("question_mnemonics")
        .insert(
            {
                "quiz_id": str(quiz["id"]),
                "question_id": str(question_id),
                "user_id": str(current_user.user_id),
                "author_name": author_name,
                "content": content,
                "upvotes_count": 0,
            }
        )
        .execute()
    )
    raw = getattr(insert_resp, "data", None)
    row = (
        raw[0]
        if isinstance(raw, list) and raw
        else raw
        if isinstance(raw, dict)
        else None
    )
    if not row or not row.get("id"):
        raise _api_error(500, "INTERNAL_ERROR", "Không thể lưu mẹo nhớ.")

    return MnemonicItem(
        id=UUID(str(row["id"])),
        quiz_id=UUID(str(row["quiz_id"])),
        question_id=UUID(str(row["question_id"])),
        author_name=author_name,
        content=content,
        upvotes_count=int(row.get("upvotes_count") or 0),
        has_upvoted=False,
        is_owner=True,
        created_at=str(row.get("created_at") or ""),
    )


@router.post("/mnemonics/{mnemonic_id}/upvote", response_model=ToggleUpvoteResponse)
def toggle_mnemonic_upvote(
    mnemonic_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> ToggleUpvoteResponse:
    """Toggle upvote cho 1 mẹo nhớ và đồng bộ upvotes_count."""
    m_resp = (
        supabase.table("question_mnemonics")
        .select("id, quiz_id, upvotes_count")
        .eq("id", str(mnemonic_id))
        .maybe_single()
        .execute()
    )
    mnemonic = getattr(m_resp, "data", None)
    if not mnemonic:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy mẹo nhớ.")

    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, is_public, visibility")
        .eq("id", str(mnemonic["quiz_id"]))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz or not has_quiz_read_access(supabase, quiz, current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền tương tác với bộ đề này.")

    up_resp = (
        supabase.table("mnemonic_upvotes")
        .select("mnemonic_id")
        .eq("mnemonic_id", str(mnemonic_id))
        .eq("user_id", str(current_user.user_id))
        .maybe_single()
        .execute()
    )
    already_upvoted = bool(getattr(up_resp, "data", None))
    current_count = max(0, int(mnemonic.get("upvotes_count") or 0))

    if already_upvoted:
        supabase.table("mnemonic_upvotes").delete().eq(
            "mnemonic_id", str(mnemonic_id)
        ).eq("user_id", str(current_user.user_id)).execute()
        new_count = max(0, current_count - 1)
        has_upvoted = False
    else:
        supabase.table("mnemonic_upvotes").insert(
            {
                "mnemonic_id": str(mnemonic_id),
                "user_id": str(current_user.user_id),
            }
        ).execute()
        new_count = current_count + 1
        has_upvoted = True

    supabase.table("question_mnemonics").update({"upvotes_count": new_count}).eq(
        "id", str(mnemonic_id)
    ).execute()

    return ToggleUpvoteResponse(
        mnemonic_id=mnemonic_id,
        upvotes_count=new_count,
        has_upvoted=has_upvoted,
    )


@router.delete("/mnemonics/{mnemonic_id}", response_model=DeleteMnemonicResponse)
def delete_mnemonic(
    mnemonic_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> DeleteMnemonicResponse:
    """Chỉ tác giả hoặc Admin được xóa mẹo nhớ."""
    m_resp = (
        supabase.table("question_mnemonics")
        .select("id, user_id")
        .eq("id", str(mnemonic_id))
        .maybe_single()
        .execute()
    )
    mnemonic = getattr(m_resp, "data", None)
    if not mnemonic:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy mẹo nhớ.")

    is_owner = str(mnemonic.get("user_id")) == str(current_user.user_id)
    if not is_owner and not _is_admin_user(supabase, current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền xóa mẹo nhớ của người khác.")

    supabase.table("question_mnemonics").delete().eq("id", str(mnemonic_id)).execute()
    return DeleteMnemonicResponse(deleted=True, mnemonic_id=mnemonic_id)
