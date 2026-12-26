from __future__ import annotations

import logging
import random
import re
import secrets
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.schemas.quiz import QuestionType
from app.services.export_service import (
    export_quiz_to_csv,
    export_quiz_to_docx,
    export_quiz_to_pdf,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["sharing-mixer-export"])

# Bảng ký tự dễ đọc (bỏ 0, O, 1, I để tránh đọc nhầm khi chia sẻ mã nhóm)
_SHARE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
QuizVisibility = Literal["private", "unlisted", "public"]
ExportFormat = Literal["docx", "pdf", "csv"]


def generate_share_code(length: int = 6) -> str:
    return "".join(secrets.choice(_SHARE_CODE_ALPHABET) for _ in range(length))


def _api_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"error": {"code": code, "message": message, "details": {}}},
    )


def has_quiz_read_access(
    supabase: Any,
    quiz: dict[str, Any],
    user_id: UUID,
) -> bool:
    """Kiểm tra quyền đọc bộ đề: chủ sở hữu, public, hoặc đã nhập mã trong quiz_access_grants."""
    user_id_str = str(user_id)
    if str(quiz.get("owner_id")) == user_id_str:
        return True
    if quiz.get("is_public") or quiz.get("visibility") == "public":
        return True
    grant_resp = (
        supabase.table("quiz_access_grants")
        .select("quiz_id")
        .eq("user_id", user_id_str)
        .eq("quiz_id", str(quiz["id"]))
        .maybe_single()
        .execute()
    )
    return bool(getattr(grant_resp, "data", None))


class JoinQuizRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    share_code: str = Field(..., min_length=4, max_length=12)


class JoinQuizResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: UUID
    title: str
    author_name: str
    visibility: QuizVisibility


class RegenerateShareCodeResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: UUID
    share_code: str


class MixSourceItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: UUID
    count: int = Field(..., ge=1, le=200)


class MixQuizRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=2, max_length=160)
    sources: list[MixSourceItem] = Field(..., min_length=1, max_length=10)
    question_types: list[QuestionType] | None = None
    save_as_quiz: bool = True


class MixQuizResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: UUID
    title: str
    total_questions: int = Field(..., ge=1)
    source_count: int = Field(..., ge=1)


@router.post("/quizzes/join", response_model=JoinQuizResponse)
def join_quiz_by_share_code(
    payload: JoinQuizRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> JoinQuizResponse:
    """Tham gia bộ đề unlisted/public qua mã mời 6 ký tự và lưu vào quiz_access_grants."""
    code = payload.share_code.strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{4,12}", code):
        raise _api_error(404, "INVALID_SHARE_CODE", "Mã bộ đề không tồn tại hoặc đã bị thu hồi.")

    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, title, author_name, is_public, visibility, share_code")
        .eq("share_code", code)
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "INVALID_SHARE_CODE", "Mã bộ đề không tồn tại hoặc đã bị thu hồi.")

    visibility = str(
        quiz.get("visibility") or ("public" if quiz.get("is_public") else "private")
    )
    if visibility == "private":
        raise _api_error(404, "INVALID_SHARE_CODE", "Bộ đề này đang ở chế độ riêng tư.")

    now_iso = datetime.now(timezone.utc).isoformat()
    supabase.table("quiz_access_grants").upsert(
        {
            "user_id": str(current_user.user_id),
            "quiz_id": str(quiz["id"]),
            "granted_at": now_iso,
        },
        on_conflict="user_id,quiz_id",
    ).execute()

    return JoinQuizResponse(
        quiz_id=UUID(str(quiz["id"])),
        title=str(quiz["title"]),
        author_name=str(quiz.get("author_name") or "").strip() or "Thành viên StudyCorner",
        visibility="public" if visibility == "public" else "unlisted",
    )


@router.post(
    "/quizzes/{quiz_id}/share-code/regenerate",
    response_model=RegenerateShareCodeResponse,
)
def regenerate_quiz_share_code(
    quiz_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> RegenerateShareCodeResponse:
    """Chủ sở hữu tạo lại mã mời 6 ký tự mới để thu hồi mã/link cũ."""
    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id")
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
    if str(quiz["owner_id"]) != str(current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Chỉ chủ sở hữu mới có quyền đổi mã chia sẻ.")

    new_code = generate_share_code(6)
    supabase.table("quizzes").update({"share_code": new_code}).eq(
        "id", str(quiz_id)
    ).execute()

    return RegenerateShareCodeResponse(quiz_id=quiz_id, share_code=new_code)


@router.post("/quizzes/mix", response_model=MixQuizResponse, status_code=201)
def mix_multiple_quizzes(
    payload: MixQuizRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> MixQuizResponse:
    """Trộn câu hỏi ngẫu nhiên từ nhiều bộ đề có quyền truy cập thành 1 bộ đề tổng hợp mới."""
    allowed_types = set(payload.question_types) if payload.question_types else None
    collected: list[dict[str, Any]] = []
    seen_stems: set[str] = set()

    for source in payload.sources:
        qz_resp = (
            supabase.table("quizzes")
            .select("id, owner_id, is_public, visibility")
            .eq("id", str(source.quiz_id))
            .maybe_single()
            .execute()
        )
        qz = getattr(qz_resp, "data", None)
        if not qz:
            raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề nguồn để trộn.")
        if not has_quiz_read_access(supabase, qz, current_user.user_id):
            raise _api_error(
                403,
                "FORBIDDEN",
                "Bạn không có quyền truy cập một trong các bộ đề nguồn đã chọn.",
            )

        q_resp = (
            supabase.table("questions")
            .select(
                "id, question_type, stem, context_text, sub_questions, options, correct_answers, explanation, ai_explanation, image_url, source_page"
            )
            .eq("quiz_id", str(source.quiz_id))
            .execute()
        )
        pool: list[dict[str, Any]] = list(getattr(q_resp, "data", None) or [])
        if allowed_types is not None:
            pool = [q for q in pool if q.get("question_type") in allowed_types]

        random.shuffle(pool)
        picked = 0
        for q in pool:
            if picked >= source.count:
                break
            stem_key = re.sub(r"\W+", "", str(q.get("stem") or "").lower())
            if stem_key and stem_key in seen_stems:
                continue
            if stem_key:
                seen_stems.add(stem_key)
            collected.append(q)
            picked += 1

    if not collected:
        raise _api_error(
            400,
            "NO_QUESTIONS_TO_MIX",
            "Không có câu hỏi hợp lệ nào từ các bộ đề nguồn đã chọn.",
        )

    random.shuffle(collected)

    quiz_insert_resp = (
        supabase.table("quizzes")
        .insert(
            {
                "owner_id": str(current_user.user_id),
                "title": payload.title.strip(),
                "subject_tag": "Đề tổng hợp",
                "description": f"Trộn từ {len(payload.sources)} bộ đề ({len(collected)} câu hỏi).",
                "mode_default": "exam",
                "is_public": False,
                "visibility": "private",
            }
        )
        .execute()
    )
    raw_quiz = getattr(quiz_insert_resp, "data", None)
    new_quiz = (
        raw_quiz[0]
        if isinstance(raw_quiz, list) and raw_quiz
        else raw_quiz
        if isinstance(raw_quiz, dict)
        else None
    )
    if not new_quiz or not new_quiz.get("id"):
        raise _api_error(500, "INTERNAL_ERROR", "Không thể tạo bộ đề tổng hợp.")

    new_quiz_id = str(new_quiz["id"])
    rows_to_insert = [
        {
            "quiz_id": new_quiz_id,
            "order_index": idx,
            "question_type": q["question_type"],
            "stem": q["stem"],
            "context_text": q.get("context_text"),
            "sub_questions": q.get("sub_questions") or [],
            "options": q.get("options") or [],
            "correct_answers": q.get("correct_answers") or [],
            "explanation": q.get("explanation"),
            "ai_explanation": q.get("ai_explanation"),
            "image_url": q.get("image_url"),
            "source_page": q.get("source_page"),
            "confidence_level": "high",
            "needs_review": False,
        }
        for idx, q in enumerate(collected, start=1)
    ]
    supabase.table("questions").insert(rows_to_insert).execute()

    return MixQuizResponse(
        quiz_id=UUID(new_quiz_id),
        title=payload.title.strip(),
        total_questions=len(rows_to_insert),
        source_count=len(payload.sources),
    )


@router.get("/quizzes/{quiz_id}/export")
def export_quiz_file(
    quiz_id: UUID,
    format: ExportFormat = Query(default="docx"),
    include_answers: bool = Query(default=True),
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> Response:
    """Xuất bộ đề sang Word (.docx), PDF (Unicode tiếng Việt), hoặc CSV (Anki/Excel)."""
    quiz_resp = (
        supabase.table("quizzes")
        .select("id, owner_id, title, subject_tag, is_public, visibility")
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    quiz = getattr(quiz_resp, "data", None)
    if not quiz:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")
    if not has_quiz_read_access(supabase, quiz, current_user.user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền xuất bộ đề này.")

    q_resp = (
        supabase.table("questions")
        .select(
            "order_index, question_type, stem, context_text, sub_questions, options, correct_answers, explanation, ai_explanation"
        )
        .eq("quiz_id", str(quiz_id))
        .order("order_index", desc=False)
        .execute()
    )
    questions: list[dict[str, Any]] = list(getattr(q_resp, "data", None) or [])
    title = str(quiz.get("title") or "StudyCorner_Quiz")
    subject = str(quiz.get("subject_tag")) if quiz.get("subject_tag") else None
    safe_filename = re.sub(r"[^A-Za-z0-9_-]+", "_", title).strip("_")[:60] or "studycorner_quiz"

    if format == "docx":
        data = export_quiz_to_docx(
            title=title,
            subject_tag=subject,
            questions=questions,
            include_answers=include_answers,
        )
        media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ext = "docx"
    elif format == "pdf":
        data = export_quiz_to_pdf(
            title=title,
            subject_tag=subject,
            questions=questions,
            include_answers=include_answers,
        )
        media_type = "application/pdf"
        ext = "pdf"
    else:
        data = export_quiz_to_csv(
            subject_tag=subject,
            questions=questions,
            include_answers=include_answers,
        )
        media_type = "text/csv; charset=utf-8"
        ext = "csv"

    return Response(
        content=data,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_filename}.{ext}"',
        },
    )
