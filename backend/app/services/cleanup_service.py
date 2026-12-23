from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.core.config import settings
from app.core.supabase_client import get_supabase_admin_client

logger = logging.getLogger(__name__)

CLEANED_MARKER = "CLEANED_UP"
STALE_STATUSES = ("failed", "pending")


class CleanupSummary(BaseModel):
    """Báo cáo kết quả sau khi chạy dọn dẹp extraction_jobs tồn đọng."""

    model_config = ConfigDict(extra="forbid")

    scanned: int = Field(default=0, ge=0)
    cleaned: int = Field(default=0, ge=0)
    storage_deleted: int = Field(default=0, ge=0)
    failed_deletes: int = Field(default=0, ge=0)
    cleaned_job_ids: list[str] = Field(default_factory=list)
    dry_run: bool = False


def _parse_iso_dt(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str) and value.strip():
        try:
            parsed = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def cleanup_stale_jobs(
    *,
    supabase_client: Any | None = None,
    older_than_hours: int = 24,
    bucket: str | None = None,
    dry_run: bool = False,
    now: datetime | None = None,
) -> CleanupSummary:
    """
    Tìm các `extraction_jobs` có trạng thái `failed` hoặc `pending` quá `older_than_hours` giờ,
    xóa tệp tương ứng trong Supabase Private Storage (`study-documents`) và đánh dấu đã dọn dẹp.
    """
    if older_than_hours < 1:
        raise ValueError("older_than_hours must be at least 1.")

    supabase = supabase_client or get_supabase_admin_client()
    target_bucket = bucket or settings.storage_bucket_documents
    current_time = now or datetime.now(timezone.utc)
    cutoff = current_time - timedelta(hours=older_than_hours)
    cutoff_iso = cutoff.isoformat()

    resp = (
        supabase.table("extraction_jobs")
        .select(
            "id, status, storage_path, current_step, error_code, error_message, updated_at, created_at"
        )
        .in_("status", list(STALE_STATUSES))
        .lt("updated_at", cutoff_iso)
        .execute()
    )
    rows: list[dict[str, Any]] = list(getattr(resp, "data", None) or [])

    eligible: list[dict[str, Any]] = []
    for row in rows:
        if row.get("status") not in STALE_STATUSES:
            continue
        if row.get("current_step") == CLEANED_MARKER:
            continue
        ts = _parse_iso_dt(row.get("updated_at")) or _parse_iso_dt(row.get("created_at"))
        if ts is not None and ts >= cutoff:
            continue
        eligible.append(row)

    summary = CleanupSummary(scanned=len(eligible), dry_run=dry_run)

    for row in eligible:
        job_id = str(row["id"])
        storage_path = str(row.get("storage_path") or "").strip()

        if dry_run:
            logger.info(
                "[DRY-RUN] Would clean stale job [job_id=%s status=%s storage_path=%s]",
                job_id,
                row.get("status"),
                storage_path,
            )
            summary.cleaned += 1
            summary.cleaned_job_ids.append(job_id)
            continue

        if storage_path:
            try:
                supabase.storage.from_(target_bucket).remove([storage_path])
                summary.storage_deleted += 1
            except Exception as exc:
                summary.failed_deletes += 1
                logger.error(
                    "Failed to delete storage object [job_id=%s bucket=%s path=%s]: %s",
                    job_id,
                    target_bucket,
                    storage_path,
                    exc,
                )
                continue

        try:
            existing_code = row.get("error_code")
            existing_message = row.get("error_message")
            supabase.table("extraction_jobs").update(
                {
                    "status": "failed",
                    "current_step": CLEANED_MARKER,
                    "error_code": existing_code or "STALE_JOB_EXPIRED",
                    "error_message": existing_message
                    or f"Tiến trình quá hạn {older_than_hours} giờ và tệp gốc đã được dọn dẹp.",
                }
            ).eq("id", job_id).execute()

            summary.cleaned += 1
            summary.cleaned_job_ids.append(job_id)
            logger.info(
                "Cleaned stale extraction job [job_id=%s bucket=%s path=%s]",
                job_id,
                target_bucket,
                storage_path,
            )
        except Exception as exc:
            summary.failed_deletes += 1
            logger.error(
                "Failed to mark extraction job as cleaned [job_id=%s]: %s",
                job_id,
                exc,
            )

    return summary


class AttemptCleanupSummary(BaseModel):
    """Báo cáo kết quả dọn dẹp các lượt làm bài in_progress trống (0 câu trả lời)."""

    model_config = ConfigDict(extra="forbid")

    scanned: int = Field(default=0, ge=0)
    deleted: int = Field(default=0, ge=0)
    deleted_attempt_ids: list[str] = Field(default_factory=list)
    dry_run: bool = False


def cleanup_empty_in_progress_attempts(
    *,
    supabase_client: Any | None = None,
    older_than_hours: int = 1,
    dry_run: bool = False,
    now: datetime | None = None,
) -> AttemptCleanupSummary:
    """
    Xóa các bản ghi `attempts` có trạng thái `in_progress` quá `older_than_hours` giờ
    và có 0 bản ghi trong `attempt_answers`.
    """
    if older_than_hours < 1:
        raise ValueError("older_than_hours must be at least 1.")

    supabase = supabase_client or get_supabase_admin_client()
    current_time = now or datetime.now(timezone.utc)
    cutoff = current_time - timedelta(hours=older_than_hours)
    cutoff_iso = cutoff.isoformat()

    resp = (
        supabase.table("attempts")
        .select("id, status, started_at, attempt_answers(id)")
        .eq("status", "in_progress")
        .lt("started_at", cutoff_iso)
        .execute()
    )
    rows: list[dict[str, Any]] = list(getattr(resp, "data", None) or [])

    eligible_ids: list[str] = []
    for row in rows:
        if row.get("status") != "in_progress":
            continue
        ts = _parse_iso_dt(row.get("started_at"))
        if ts is not None and ts >= cutoff:
            continue
        answers = row.get("attempt_answers") or []
        if isinstance(answers, list) and len(answers) > 0:
            continue
        eligible_ids.append(str(row["id"]))

    summary = AttemptCleanupSummary(scanned=len(eligible_ids), dry_run=dry_run)

    for attempt_id in eligible_ids:
        if dry_run:
            summary.deleted += 1
            summary.deleted_attempt_ids.append(attempt_id)
            continue

        supabase.table("attempts").delete().eq("id", attempt_id).execute()
        summary.deleted += 1
        summary.deleted_attempt_ids.append(attempt_id)
        logger.info("Deleted empty in_progress attempt [attempt_id=%s]", attempt_id)

    return summary
