from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/focus", tags=["focus"])

FocusMode = Literal["pomodoro", "custom"]


class FocusSessionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    duration_minutes: int = Field(..., ge=1, le=180)
    quiz_id: UUID | None = None
    mode: FocusMode = "pomodoro"
    client_event_id: str | None = Field(default=None, min_length=1, max_length=64)
    completed_at: datetime | None = None


class FocusSessionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    user_id: UUID
    quiz_id: UUID | None = None
    duration_minutes: int = Field(..., ge=1, le=180)
    mode: FocusMode
    client_event_id: str | None = None
    completed_at: str
    deduplicated: bool = False


def _api_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"error": {"code": code, "message": message, "details": {}}},
    )


@router.post("/sessions", response_model=FocusSessionResponse)
def create_focus_session(
    payload: FocusSessionCreateRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> FocusSessionResponse:
    """
    Lưu phiên tập trung Pomodoro / Custom vừa hoàn thành.
    Idempotent theo (user_id, client_event_id): gửi lặp lại trả 200 kèm bản ghi cũ.
    """
    user_id_str = str(current_user.user_id)
    event_id = payload.client_event_id.strip() if payload.client_event_id else None

    if event_id:
        existing_resp = (
            supabase.table("study_focus_sessions")
            .select("*")
            .eq("user_id", user_id_str)
            .eq("client_event_id", event_id)
            .maybe_single()
            .execute()
        )
        existing = getattr(existing_resp, "data", None)
        if existing:
            return FocusSessionResponse(
                id=UUID(str(existing["id"])),
                user_id=UUID(str(existing["user_id"])),
                quiz_id=UUID(str(existing["quiz_id"])) if existing.get("quiz_id") else None,
                duration_minutes=int(existing["duration_minutes"]),
                mode="custom" if existing.get("mode") == "custom" else "pomodoro",
                client_event_id=existing.get("client_event_id"),
                completed_at=str(existing.get("completed_at") or ""),
                deduplicated=True,
            )

    completed_iso = (
        payload.completed_at.astimezone(timezone.utc).isoformat()
        if payload.completed_at and payload.completed_at.tzinfo
        else payload.completed_at.replace(tzinfo=timezone.utc).isoformat()
        if payload.completed_at
        else datetime.now(timezone.utc).isoformat()
    )

    insert_resp = (
        supabase.table("study_focus_sessions")
        .insert(
            {
                "user_id": user_id_str,
                "quiz_id": str(payload.quiz_id) if payload.quiz_id else None,
                "duration_minutes": payload.duration_minutes,
                "mode": payload.mode,
                "client_event_id": event_id,
                "completed_at": completed_iso,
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
        raise _api_error(500, "INTERNAL_ERROR", "Không thể lưu phiên tập trung.")

    return FocusSessionResponse(
        id=UUID(str(row["id"])),
        user_id=UUID(str(row["user_id"])),
        quiz_id=UUID(str(row["quiz_id"])) if row.get("quiz_id") else None,
        duration_minutes=int(row["duration_minutes"]),
        mode="custom" if row.get("mode") == "custom" else "pomodoro",
        client_event_id=row.get("client_event_id"),
        completed_at=str(row.get("completed_at") or completed_iso),
        deduplicated=False,
    )
