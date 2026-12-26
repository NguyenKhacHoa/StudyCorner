from __future__ import annotations

import logging
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.rate_limit import rate_limiter
from app.core.supabase_client import get_supabase_admin_client
from app.schemas.quiz import ExtractionJobStatus, QuestionType
from app.services.extraction_service import (
    TheoryDifficulty,
    TheoryGenerationOptions,
    QuestionCountMode,
    run_extraction_job,
)
from app.services.parsers.validator import FileValidationError, check_daily_quota

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/extraction", tags=["extraction"])

ExtractionMode = Literal["extract_exam", "generate_from_theory"]


class StartExtractionJobRequest(BaseModel):
    """Payload khởi động worker cho một extraction_jobs record đã tạo."""

    model_config = ConfigDict(extra="forbid")

    job_id: UUID
    mode: ExtractionMode = "extract_exam"
    question_count_mode: QuestionCountMode = "auto"
    question_count: int | None = Field(default=None)
    question_types: list[QuestionType] = Field(
        default_factory=lambda: ["single_choice", "short_answer"],
        min_length=1,
    )
    difficulty: TheoryDifficulty = "mixed"
    generate_cheat_sheet: bool = True
    auto_solve_missing_answers: bool = False

    @model_validator(mode="after")
    def validate_question_count(self) -> StartExtractionJobRequest:
        if self.mode == "generate_from_theory":
            if self.question_count_mode == "custom":
                if self.question_count is None:
                    raise ValueError(
                        "Vui lòng nhập số lượng câu hỏi khi chọn chế độ tùy chỉnh."
                    )
                if not (5 <= self.question_count <= 100):
                    raise ValueError(
                        "Số lượng câu hỏi tùy chỉnh phải nằm trong khoảng từ 5 đến 100."
                    )
            elif self.question_count is not None and not (5 <= self.question_count <= 100):
                raise ValueError(
                    "Số lượng câu hỏi phải nằm trong khoảng từ 5 đến 100."
                )
        return self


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


def _row_to_job_status(row: dict[str, Any]) -> ExtractionJobStatus:
    return ExtractionJobStatus.model_validate(
        {
            "job_id": row["id"],
            "status": row["status"],
            "file_name": row["file_name"],
            "source_file_type": row["source_file_type"],
            "total_pages": row.get("total_pages", 1),
            "processed_pages": row.get("processed_pages", 0),
            "progress_percent": row.get("progress_percent", 0),
            "current_step": row.get("current_step"),
            "quiz_id": row.get("quiz_id"),
            "error_code": row.get("error_code"),
            "error_message": row.get("error_message"),
            "total_tokens_used": row.get("total_tokens", 0),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }
    )


def _fetch_owned_job(supabase: Any, job_id: UUID, user_id: UUID) -> dict[str, Any]:
    resp = (
        supabase.table("extraction_jobs")
        .select("*")
        .eq("id", str(job_id))
        .maybe_single()
        .execute()
    )
    row = getattr(resp, "data", None)
    if not row:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy tiến trình bóc tách tài liệu.")
    if str(row.get("user_id")) != str(user_id):
        raise _api_error(403, "FORBIDDEN", "Bạn không có quyền truy cập tiến trình này.")
    return row


def _check_user_quota(supabase: Any, user_id: UUID) -> None:
    profile_resp = (
        supabase.table("profiles")
        .select("*")
        .eq("id", str(user_id))
        .maybe_single()
        .execute()
    )
    profile = getattr(profile_resp, "data", None)
    if not profile:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy hồ sơ người dùng.")

    try:
        check_daily_quota(profile, pages_needed=1)
    except FileValidationError as exc:
        raise _api_error(exc.status_code, exc.code, exc.message) from exc


@router.post("/jobs", response_model=ExtractionJobStatus, status_code=202)
def start_extraction_job(
    payload: StartExtractionJobRequest,
    background_tasks: BackgroundTasks,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ExtractionJobStatus:
    """Xác thực JWT, kiểm tra quyền & quota, đẩy job vào BackgroundTasks và trả về pending."""
    rate_limiter.check(
        scope="extraction_start",
        key=str(current_user.user_id),
        max_requests=5,
        window_seconds=60.0,
    )
    supabase = get_supabase_admin_client()
    job_row = _fetch_owned_job(supabase, payload.job_id, current_user.user_id)
    _check_user_quota(supabase, current_user.user_id)

    update_resp = (
        supabase.table("extraction_jobs")
        .update(
            {
                "status": "pending",
                "progress_percent": 0,
                "processed_pages": 0,
                "current_step": "Đang xếp hàng xử lý...",
                "error_code": None,
                "error_message": None,
            }
        )
        .eq("id", str(payload.job_id))
        .execute()
    )
    raw_updated = getattr(update_resp, "data", None)
    updated_row = (
        raw_updated[0]
        if isinstance(raw_updated, list) and raw_updated
        else raw_updated
        if isinstance(raw_updated, dict)
        else {
            **job_row,
            "status": "pending",
            "progress_percent": 0,
            "processed_pages": 0,
            "current_step": "Đang xếp hàng xử lý...",
            "error_code": None,
            "error_message": None,
        }
    )

    generation_options = TheoryGenerationOptions(
        mode=payload.mode,
        question_count_mode=payload.question_count_mode,
        question_count=payload.question_count,
        question_types=tuple(dict.fromkeys(payload.question_types)),
        difficulty=payload.difficulty,
        generate_cheat_sheet=payload.generate_cheat_sheet,
        auto_solve_missing_answers=payload.auto_solve_missing_answers,
    )

    background_tasks.add_task(
        run_extraction_job,
        payload.job_id,
        current_user.user_id,
        generation_options=generation_options,
    )
    logger.info(
        "Queued extraction job [job_id=%s user_id=%s mode=%s]",
        payload.job_id,
        current_user.user_id,
        payload.mode,
    )
    return _row_to_job_status(updated_row)


@router.get("/jobs/{job_id}", response_model=ExtractionJobStatus)
def get_extraction_job_status(
    job_id: UUID,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ExtractionJobStatus:
    """Trả về trạng thái & tiến trình chi tiết của job bóc tách cho polling."""
    supabase = get_supabase_admin_client()
    row = _fetch_owned_job(supabase, job_id, current_user.user_id)
    return _row_to_job_status(row)


@router.post("/jobs/{job_id}/retry", response_model=ExtractionJobStatus, status_code=202)
def retry_extraction_job(
    job_id: UUID,
    background_tasks: BackgroundTasks,
    current_user: AuthenticatedUser = Depends(get_current_user),
) -> ExtractionJobStatus:
    """Chạy lại một job bóc tách đã thất bại."""
    rate_limiter.check(
        scope="extraction_start",
        key=str(current_user.user_id),
        max_requests=5,
        window_seconds=60.0,
    )
    supabase = get_supabase_admin_client()
    job_row = _fetch_owned_job(supabase, job_id, current_user.user_id)

    if job_row.get("status") not in ("failed", "pending", "queued"):
        raise _api_error(
            400,
            "EXTRACTION_FAILED",
            "Chỉ có thể chạy lại tiến trình đang ở trạng thái thất bại (failed) hoặc chờ xử lý (pending).",
        )

    _check_user_quota(supabase, current_user.user_id)

    update_resp = (
        supabase.table("extraction_jobs")
        .update(
            {
                "status": "pending",
                "progress_percent": 0,
                "processed_pages": 0,
                "current_step": "Đang thử lại quá trình bóc tách...",
                "error_code": None,
                "error_message": None,
            }
        )
        .eq("id", str(job_id))
        .execute()
    )
    raw_updated = getattr(update_resp, "data", None)
    updated_row = (
        raw_updated[0]
        if isinstance(raw_updated, list) and raw_updated
        else raw_updated
        if isinstance(raw_updated, dict)
        else {
            **job_row,
            "status": "pending",
            "progress_percent": 0,
            "processed_pages": 0,
            "current_step": "Đang thử lại quá trình bóc tách...",
            "error_code": None,
            "error_message": None,
        }
    )

    background_tasks.add_task(run_extraction_job, job_id, current_user.user_id)
    logger.info(
        "Retrying extraction job [job_id=%s user_id=%s]",
        job_id,
        current_user.user_id,
    )
    return _row_to_job_status(updated_row)
