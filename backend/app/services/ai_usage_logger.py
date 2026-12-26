from __future__ import annotations

import logging
from typing import Any, Literal
from uuid import UUID

from app.core.supabase_client import get_supabase_admin_client

logger = logging.getLogger(__name__)

AiUsageAction = Literal[
    "extract_exam",
    "generate_theory",
    "grade_batch",
    "explain",
    "cheat_sheet",
]
AiUsageStatus = Literal["success", "rate_limited", "error"]


def log_ai_usage(
    *,
    action: AiUsageAction,
    model_name: str,
    status: AiUsageStatus,
    user_id: UUID | str | None = None,
    input_tokens: int | None = None,
    output_tokens: int | None = None,
    supabase_client: Any | None = None,
) -> None:
    """
    Ghi 1 bản ghi nhẹ vào `public.ai_usage_logs` khi Backend gọi Gemini thật.
    Bọc try/except để không bao giờ làm hỏng luồng chính (nhưng vẫn log cảnh báo).
    """
    try:
        supabase = supabase_client or get_supabase_admin_client()
        supabase.table("ai_usage_logs").insert(
            {
                "user_id": str(user_id) if user_id else None,
                "action": action,
                "model_name": model_name,
                "status": status,
                "input_tokens": input_tokens,
                "output_tokens": output_tokens,
            }
        ).execute()
    except Exception as exc:  # noqa: BLE001 - non-blocking telemetry
        logger.warning(
            "Failed to record ai_usage_logs [action=%s status=%s user_id=%s]: %s",
            action,
            status,
            user_id,
            exc,
        )
