from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, require_admin
from app.core.sanitize import sanitize_postgrest_search
from app.core.supabase_client import get_supabase_admin_client
from app.schemas.quiz import ExtractionStatus, SourceFileType
from app.services.extraction_service import run_extraction_job
from app.services.cleanup_service import (
    CleanupSummary,
    SystemCleanupReport,
    cleanup_stale_jobs,
    run_system_cleanup,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin", tags=["admin"])

UserRole = Literal["user", "admin"]


class AdminOverviewResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    total_users: int = Field(..., ge=0)
    total_quizzes: int = Field(..., ge=0)
    total_attempts: int = Field(default=0, ge=0)
    total_jobs: int = Field(..., ge=0)
    jobs_completed: int = Field(..., ge=0)
    jobs_review_ready: int = Field(default=0, ge=0)
    jobs_failed: int = Field(..., ge=0)
    jobs_processing: int = Field(..., ge=0)
    total_pages_processed: int = Field(..., ge=0)
    total_tokens_used: int = Field(..., ge=0)


class AdminUserItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    email: str | None = None
    display_name: str | None = None
    avatar_url: str | None = None
    role: UserRole = "user"
    daily_extraction_limit: int = Field(..., ge=0)
    daily_extractions_used: int = Field(..., ge=0)
    daily_pages_limit: int = Field(..., ge=0)
    daily_pages_used: int = Field(..., ge=0)
    quota_reset_date: str
    created_at: str


class AdminUsersListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AdminUserItem]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)


class AdminUpdateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    daily_page_quota: int | None = Field(default=None, ge=0, le=10000)
    daily_extraction_limit: int | None = Field(default=None, ge=0, le=1000)
    role: UserRole | None = None
    reset_daily_usage: bool = False


class AdminJobItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    user_id: UUID
    file_name: str
    source_file_type: SourceFileType
    status: ExtractionStatus
    total_pages: int = Field(..., ge=1)
    processed_pages: int = Field(..., ge=0)
    progress_percent: int = Field(..., ge=0, le=100)
    current_step: str | None = None
    total_tokens: int = Field(default=0, ge=0)
    error_code: str | None = None
    error_message: str | None = None
    created_at: str
    updated_at: str


class AdminJobsListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AdminJobItem]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)


class AdminCleanupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    older_than_hours: int = Field(default=24, ge=1, le=720)
    dry_run: bool = False


class AdminQuizItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: UUID
    title: str
    subject_tag: str | None = None
    owner_id: UUID
    owner_name: str | None = None
    owner_email: str | None = None
    question_count: int = Field(default=0, ge=0)
    is_public: bool = False
    created_at: str
    updated_at: str


class AdminQuizzesListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[AdminQuizItem]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)


class AdminDeleteQuizResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    deleted: bool
    quiz_id: UUID


class AdminUnpublishQuizResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quiz_id: UUID
    is_public: bool


class AdminAiDailyPoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: str
    label: str
    total_calls: int = Field(default=0, ge=0)
    rate_limited: int = Field(default=0, ge=0)


class AdminTopAiUserItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_id: str
    display_name: str | None = None
    email: str | None = None
    calls_today: int = Field(default=0, ge=0)
    total_tokens_today: int = Field(default=0, ge=0)


class AdminQuizVisibilityCounts(BaseModel):
    model_config = ConfigDict(extra="forbid")

    public: int = Field(default=0, ge=0)
    unlisted: int = Field(default=0, ge=0)
    private: int = Field(default=0, ge=0)


class AdminAnalyticsResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    active_users_7d: int = Field(default=0, ge=0)
    ai_calls_today: int = Field(default=0, ge=0)
    ai_calls_7d: int = Field(default=0, ge=0)
    rate_limited_today: int = Field(default=0, ge=0)
    rate_limited_7d: int = Field(default=0, ge=0)
    free_tier_daily_limit: int = Field(default=1500, ge=1)
    ai_calls_by_action: dict[str, int] = Field(default_factory=dict)
    ai_daily_trend: list[AdminAiDailyPoint] = Field(default_factory=list)
    quizzes_by_visibility: AdminQuizVisibilityCounts
    top_ai_users_today: list[AdminTopAiUserItem] = Field(default_factory=list)


class AdminSystemCleanupRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    attempts_older_than_days: int = Field(default=30, ge=1, le=365)
    jobs_older_than_days: int = Field(default=14, ge=1, le=365)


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


def _fetch_auth_email_map(supabase: Any) -> dict[str, str]:
    """Lấy map user_id -> email từ Supabase Auth Admin (best-effort)."""
    email_map: dict[str, str] = {}
    try:
        auth_admin = getattr(getattr(supabase, "auth", None), "admin", None)
        if auth_admin is None:
            return email_map
        result = auth_admin.list_users()
        users = result if isinstance(result, list) else getattr(result, "users", [])
        for user in users or []:
            uid = getattr(user, "id", None) or (user.get("id") if isinstance(user, dict) else None)
            email = getattr(user, "email", None) or (
                user.get("email") if isinstance(user, dict) else None
            )
            if uid and email:
                email_map[str(uid)] = str(email)
    except Exception as exc:
        logger.warning("Could not fetch auth email list for admin view: %s", exc)
    return email_map


@router.get("/overview", response_model=AdminOverviewResponse)
def get_admin_overview(
    _admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminOverviewResponse:
    """Thống kê tổng quan toàn hệ thống cho Admin."""
    profiles_rows = list(
        getattr(supabase.table("profiles").select("id").execute(), "data", None) or []
    )
    quizzes_rows = list(
        getattr(supabase.table("quizzes").select("id").execute(), "data", None) or []
    )
    attempts_rows = list(
        getattr(supabase.table("attempts").select("id").execute(), "data", None) or []
    )
    jobs_rows = list(
        getattr(
            supabase.table("extraction_jobs")
            .select("status, processed_pages, total_tokens")
            .execute(),
            "data",
            None,
        )
        or []
    )

    jobs_completed = 0
    jobs_review_ready = 0
    jobs_failed = 0
    jobs_processing = 0
    total_pages = 0
    total_tokens = 0

    for row in jobs_rows:
        status = str(row.get("status") or "")
        if status == "completed":
            jobs_completed += 1
        elif status == "review_ready":
            jobs_review_ready += 1
            jobs_completed += 1
        elif status == "failed":
            jobs_failed += 1
        elif status in ("pending", "queued", "processing"):
            jobs_processing += 1

        total_pages += int(row.get("processed_pages") or 0)
        total_tokens += int(row.get("total_tokens") or 0)

    return AdminOverviewResponse(
        total_users=len(profiles_rows),
        total_quizzes=len(quizzes_rows),
        total_attempts=len(attempts_rows),
        total_jobs=len(jobs_rows),
        jobs_completed=jobs_completed,
        jobs_review_ready=jobs_review_ready,
        jobs_failed=jobs_failed,
        jobs_processing=jobs_processing,
        total_pages_processed=total_pages,
        total_tokens_used=total_tokens,
    )


@router.get("/users", response_model=AdminUsersListResponse)
def list_admin_users(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: str = Query(default=""),
    role: UserRole | None = Query(default=None),
    _admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminUsersListResponse:
    """Danh sách user toàn hệ thống có tìm kiếm theo tên/email, lọc theo role và phân trang."""
    query = (
        supabase.table("profiles")
        .select(
            "id, display_name, avatar_url, role, daily_extraction_limit, daily_extractions_used, "
            "daily_pages_limit, daily_pages_used, quota_reset_date, created_at"
        )
        .order("created_at", desc=True)
    )
    if role is not None:
        query = query.eq("role", role)

    rows: list[dict[str, Any]] = list(getattr(query.execute(), "data", None) or [])
    email_map = _fetch_auth_email_map(supabase)

    enriched: list[AdminUserItem] = []
    keyword = sanitize_postgrest_search(search).lower()

    for row in rows:
        uid_str = str(row["id"])
        row_role: UserRole = "admin" if row.get("role") == "admin" else "user"
        if role is not None and row_role != role:
            continue

        email = row.get("email") or email_map.get(uid_str)
        display_name = row.get("display_name")

        if keyword:
            haystack = sanitize_postgrest_search(
                f"{display_name or ''} {email or ''}", max_length=500
            ).lower()
            if keyword not in haystack:
                continue

        enriched.append(
            AdminUserItem(
                id=UUID(uid_str),
                email=str(email) if email else None,
                display_name=str(display_name) if display_name else None,
                avatar_url=str(row["avatar_url"]) if row.get("avatar_url") else None,
                role=row_role,
                daily_extraction_limit=int(row.get("daily_extraction_limit", 20)),
                daily_extractions_used=int(row.get("daily_extractions_used", 0)),
                daily_pages_limit=int(row.get("daily_pages_limit", 100)),
                daily_pages_used=int(row.get("daily_pages_used", 0)),
                quota_reset_date=str(row.get("quota_reset_date") or ""),
                created_at=str(row.get("created_at") or ""),
            )
        )

    total = len(enriched)
    start = (page - 1) * page_size
    sliced = enriched[start : start + page_size]

    return AdminUsersListResponse(
        items=sliced,
        total=total,
        page=page,
        page_size=page_size,
    )


@router.patch("/users/{user_id}", response_model=AdminUserItem)
def update_admin_user(
    user_id: UUID,
    payload: AdminUpdateUserRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminUserItem:
    """Cho phép Admin cập nhật daily_page_quota, daily_extraction_limit, role hoặc reset quota hôm nay."""
    update_fields: dict[str, Any] = {}
    if payload.daily_page_quota is not None:
        update_fields["daily_pages_limit"] = payload.daily_page_quota
    if payload.daily_extraction_limit is not None:
        update_fields["daily_extraction_limit"] = payload.daily_extraction_limit
    if payload.reset_daily_usage:
        update_fields["daily_pages_used"] = 0
        update_fields["daily_extractions_used"] = 0
    if payload.role is not None:
        if str(user_id) == str(admin.user_id) and payload.role != "admin":
            raise _api_error(
                400,
                "FORBIDDEN",
                "Không thể tự hạ quyền admin của chính tài khoản đang đăng nhập.",
            )
        update_fields["role"] = payload.role

    if not update_fields:
        raise _api_error(400, "INTERNAL_ERROR", "Không có trường dữ liệu nào cần cập nhật.")

    existing_resp = (
        supabase.table("profiles")
        .select("*")
        .eq("id", str(user_id))
        .maybe_single()
        .execute()
    )
    if not getattr(existing_resp, "data", None):
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy người dùng.")

    update_resp = (
        supabase.table("profiles")
        .update(update_fields)
        .eq("id", str(user_id))
        .execute()
    )
    raw_row = getattr(update_resp, "data", None)
    row = (
        raw_row[0]
        if isinstance(raw_row, list) and raw_row
        else raw_row
        if isinstance(raw_row, dict)
        else None
    )
    if not row:
        raise _api_error(500, "INTERNAL_ERROR", "Không thể cập nhật thông tin người dùng.")

    email_map = _fetch_auth_email_map(supabase)
    uid_str = str(row["id"])
    return AdminUserItem(
        id=UUID(uid_str),
        email=row.get("email") or email_map.get(uid_str),
        display_name=row.get("display_name"),
        avatar_url=row.get("avatar_url"),
        role="admin" if row.get("role") == "admin" else "user",
        daily_extraction_limit=int(row.get("daily_extraction_limit", 20)),
        daily_extractions_used=int(row.get("daily_extractions_used", 0)),
        daily_pages_limit=int(row.get("daily_pages_limit", 100)),
        daily_pages_used=int(row.get("daily_pages_used", 0)),
        quota_reset_date=str(row.get("quota_reset_date") or ""),
        created_at=str(row.get("created_at") or ""),
    )


@router.get("/jobs", response_model=AdminJobsListResponse)
def list_admin_jobs(
    status: ExtractionStatus | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminJobsListResponse:
    """Xem danh sách extraction_jobs toàn hệ thống, hỗ trợ lọc theo trạng thái."""
    query = (
        supabase.table("extraction_jobs")
        .select(
            "id, user_id, file_name, source_file_type, status, total_pages, processed_pages, "
            "progress_percent, current_step, total_tokens, error_code, error_message, created_at, updated_at"
        )
        .order("created_at", desc=True)
    )
    if status is not None:
        query = query.eq("status", status)

    rows: list[dict[str, Any]] = list(getattr(query.execute(), "data", None) or [])
    total = len(rows)
    start = (page - 1) * page_size
    sliced = rows[start : start + page_size]

    items = [
        AdminJobItem(
            id=UUID(str(r["id"])),
            user_id=UUID(str(r["user_id"])),
            file_name=str(r["file_name"]),
            source_file_type=r["source_file_type"],
            status=r["status"],
            total_pages=int(r.get("total_pages") or 1),
            processed_pages=int(r.get("processed_pages") or 0),
            progress_percent=int(r.get("progress_percent") or 0),
            current_step=r.get("current_step"),
            total_tokens=int(r.get("total_tokens") or 0),
            error_code=r.get("error_code"),
            error_message=r.get("error_message"),
            created_at=str(r.get("created_at") or ""),
            updated_at=str(r.get("updated_at") or ""),
        )
        for r in sliced
    ]

    return AdminJobsListResponse(
        items=items,
        total=total,
        page=page,
        page_size=page_size,
    )


@router.post("/jobs/{job_id}/retry", response_model=AdminJobItem, status_code=202)
def retry_admin_job(
    job_id: UUID,
    background_tasks: BackgroundTasks,
    admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminJobItem:
    """Admin chạy lại một job bị lỗi giúp người dùng."""
    job_resp = (
        supabase.table("extraction_jobs")
        .select("*")
        .eq("id", str(job_id))
        .maybe_single()
        .execute()
    )
    row = getattr(job_resp, "data", None)
    if not row:
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy job bóc tách.")

    if row.get("status") != "failed":
        raise _api_error(
            400,
            "EXTRACTION_FAILED",
            "Chỉ có thể chạy lại job đang ở trạng thái failed.",
        )

    update_resp = (
        supabase.table("extraction_jobs")
        .update(
            {
                "status": "pending",
                "progress_percent": 0,
                "processed_pages": 0,
                "current_step": "Admin đã kích hoạt chạy lại...",
                "error_code": None,
                "error_message": None,
            }
        )
        .eq("id", str(job_id))
        .execute()
    )
    raw_updated = getattr(update_resp, "data", None)
    updated = (
        raw_updated[0]
        if isinstance(raw_updated, list) and raw_updated
        else raw_updated
        if isinstance(raw_updated, dict)
        else {
            **row,
            "status": "pending",
            "progress_percent": 0,
            "processed_pages": 0,
            "current_step": "Admin đã kích hoạt chạy lại...",
            "error_code": None,
            "error_message": None,
        }
    )

    owner_id = UUID(str(row["user_id"]))
    background_tasks.add_task(run_extraction_job, job_id, owner_id)
    logger.info(
        "Admin triggered retry for job [admin_id=%s job_id=%s owner_id=%s]",
        admin.user_id,
        job_id,
        owner_id,
    )

    return AdminJobItem(
        id=UUID(str(updated["id"])),
        user_id=owner_id,
        file_name=str(updated["file_name"]),
        source_file_type=updated["source_file_type"],
        status=updated["status"],
        total_pages=int(updated.get("total_pages") or 1),
        processed_pages=int(updated.get("processed_pages") or 0),
        progress_percent=int(updated.get("progress_percent") or 0),
        current_step=updated.get("current_step"),
        total_tokens=int(updated.get("total_tokens") or 0),
        error_code=updated.get("error_code"),
        error_message=updated.get("error_message"),
        created_at=str(updated.get("created_at") or ""),
        updated_at=str(updated.get("updated_at") or ""),
    )


@router.post("/jobs/cleanup", response_model=CleanupSummary)
def trigger_admin_cleanup(
    payload: AdminCleanupRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> CleanupSummary:
    """Kích hoạt dọn rác các extraction_jobs lỗi/tồn đọng quá hạn trên Private Storage."""
    logger.info(
        "Admin triggered stale job cleanup [admin_id=%s hours=%d dry_run=%s]",
        admin.user_id,
        payload.older_than_hours,
        payload.dry_run,
    )
    return cleanup_stale_jobs(
        supabase_client=supabase,
        older_than_hours=payload.older_than_hours,
        dry_run=payload.dry_run,
    )


@router.get("/quizzes", response_model=AdminQuizzesListResponse)
def list_admin_quizzes(
    search: str = Query(default=""),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    _admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminQuizzesListResponse:
    """Xem danh sách bộ đề toàn hệ thống, hỗ trợ tìm theo tên bộ đề hoặc tác giả."""
    quizzes_rows: list[dict[str, Any]] = list(
        getattr(
            supabase.table("quizzes")
            .select(
                "id, title, subject_tag, owner_id, is_public, created_at, updated_at, questions(id)"
            )
            .order("updated_at", desc=True)
            .execute(),
            "data",
            None,
        )
        or []
    )
    profiles_rows: list[dict[str, Any]] = list(
        getattr(
            supabase.table("profiles").select("id, display_name").execute(),
            "data",
            None,
        )
        or []
    )
    profile_name_map = {
        str(p["id"]): (str(p["display_name"]) if p.get("display_name") else None)
        for p in profiles_rows
    }
    email_map = _fetch_auth_email_map(supabase)

    keyword = sanitize_postgrest_search(search).lower()
    enriched: list[AdminQuizItem] = []

    for row in quizzes_rows:
        owner_id_str = str(row["owner_id"])
        owner_name = profile_name_map.get(owner_id_str)
        owner_email = email_map.get(owner_id_str)
        title = str(row.get("title") or "")

        if keyword:
            haystack = sanitize_postgrest_search(
                f"{title} {owner_name or ''} {owner_email or ''}", max_length=500
            ).lower()
            if keyword not in haystack:
                continue

        q_list = row.get("questions")
        question_count = len(q_list) if isinstance(q_list, list) else int(row.get("question_count") or 0)

        enriched.append(
            AdminQuizItem(
                id=UUID(str(row["id"])),
                title=title,
                subject_tag=str(row["subject_tag"]) if row.get("subject_tag") else None,
                owner_id=UUID(owner_id_str),
                owner_name=owner_name,
                owner_email=owner_email,
                question_count=question_count,
                is_public=bool(row.get("is_public", False)),
                created_at=str(row.get("created_at") or ""),
                updated_at=str(row.get("updated_at") or ""),
            )
        )

    total = len(enriched)
    start = (page - 1) * page_size
    sliced = enriched[start : start + page_size]

    return AdminQuizzesListResponse(
        items=sliced,
        total=total,
        page=page,
        page_size=page_size,
    )


@router.delete("/quizzes/{quiz_id}", response_model=AdminDeleteQuizResponse)
def delete_admin_quiz(
    quiz_id: UUID,
    admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminDeleteQuizResponse:
    """Admin xóa bộ đề vi phạm khỏi hệ thống."""
    existing_resp = (
        supabase.table("quizzes")
        .select("id")
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    if not getattr(existing_resp, "data", None):
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")

    supabase.table("quizzes").delete().eq("id", str(quiz_id)).execute()
    logger.info("Admin deleted quiz [admin_id=%s quiz_id=%s]", admin.user_id, quiz_id)

    return AdminDeleteQuizResponse(deleted=True, quiz_id=quiz_id)


@router.patch("/quizzes/{quiz_id}/unpublish", response_model=AdminUnpublishQuizResponse)
def unpublish_admin_quiz(
    quiz_id: UUID,
    admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminUnpublishQuizResponse:
    """Admin gỡ công khai (chuyển về riêng tư) một bộ đề vi phạm."""
    existing_resp = (
        supabase.table("quizzes")
        .select("id")
        .eq("id", str(quiz_id))
        .maybe_single()
        .execute()
    )
    if not getattr(existing_resp, "data", None):
        raise _api_error(404, "NOT_FOUND", "Không tìm thấy bộ đề.")

    supabase.table("quizzes").update({"is_public": False}).eq(
        "id", str(quiz_id)
    ).execute()
    logger.info("Admin unpublished quiz [admin_id=%s quiz_id=%s]", admin.user_id, quiz_id)

    return AdminUnpublishQuizResponse(quiz_id=quiz_id, is_public=False)


def _parse_iso_dt_safe(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    if isinstance(value, str) and value.strip():
        try:
            dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


@router.get("/analytics", response_model=AdminAnalyticsResponse)
def get_admin_analytics(
    _admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AdminAnalyticsResponse:
    """Thống kê nâng cao cho Admin: User hoạt động 7 ngày, lượt gọi Gemini, 429, Top user AI."""
    vn_tz = timezone(timedelta(hours=7))
    now_utc = datetime.now(timezone.utc)
    today_local = now_utc.astimezone(vn_tz).date()
    seven_days_ago = now_utc - timedelta(days=7)

    # 1. Active users trong 7 ngày (attempts + flashcard_reviews + ai_usage_logs)
    active_user_ids: set[str] = set()
    for table_name, ts_col in (
        ("attempts", "started_at"),
        ("flashcard_reviews", "last_reviewed_at"),
    ):
        try:
            rows = list(
                getattr(
                    supabase.table(table_name)
                    .select(f"user_id, {ts_col}")
                    .gte(ts_col, seven_days_ago.isoformat())
                    .execute(),
                    "data",
                    None,
                )
                or []
            )
            for row in rows:
                ts = _parse_iso_dt_safe(row.get(ts_col))
                if ts is not None and ts >= seven_days_ago and row.get("user_id"):
                    active_user_ids.add(str(row["user_id"]))
        except Exception as exc:
            logger.warning("Could not scan %s for active_users_7d: %s", table_name, exc)

    # 2. AI Usage logs 7 ngày gần nhất
    ai_logs: list[dict[str, Any]] = []
    try:
        ai_logs = list(
            getattr(
                supabase.table("ai_usage_logs")
                .select("user_id, action, status, input_tokens, output_tokens, created_at")
                .gte("created_at", seven_days_ago.isoformat())
                .execute(),
                "data",
                None,
            )
            or []
        )
    except Exception as exc:
        logger.warning("Could not query ai_usage_logs: %s", exc)

    ai_calls_today = 0
    ai_calls_7d = 0
    rate_limited_today = 0
    rate_limited_7d = 0
    ai_calls_by_action: dict[str, int] = {}
    daily_buckets: dict[str, dict[str, int]] = {}
    user_today_stats: dict[str, dict[str, int]] = {}

    for offset in range(6, -1, -1):
        day = today_local - timedelta(days=offset)
        daily_buckets[day.isoformat()] = {"total": 0, "rate_limited": 0}

    for row in ai_logs:
        ts = _parse_iso_dt_safe(row.get("created_at"))
        if ts is None or ts < seven_days_ago:
            continue
        ai_calls_7d += 1
        uid = str(row["user_id"]) if row.get("user_id") else None
        if uid:
            active_user_ids.add(uid)

        action = str(row.get("action") or "other")
        ai_calls_by_action[action] = ai_calls_by_action.get(action, 0) + 1

        is_rl = str(row.get("status") or "") == "rate_limited"
        if is_rl:
            rate_limited_7d += 1

        day_key = ts.astimezone(vn_tz).date().isoformat()
        if day_key in daily_buckets:
            daily_buckets[day_key]["total"] += 1
            if is_rl:
                daily_buckets[day_key]["rate_limited"] += 1

        if ts.astimezone(vn_tz).date() == today_local:
            ai_calls_today += 1
            if is_rl:
                rate_limited_today += 1
            if uid:
                entry = user_today_stats.setdefault(uid, {"calls": 0, "tokens": 0})
                entry["calls"] += 1
                entry["tokens"] += int(row.get("input_tokens") or 0) + int(
                    row.get("output_tokens") or 0
                )

    ai_daily_trend = [
        AdminAiDailyPoint(
            date=(today_local - timedelta(days=offset)).isoformat(),
            label=(today_local - timedelta(days=offset)).strftime("%d/%m"),
            total_calls=daily_buckets[(today_local - timedelta(days=offset)).isoformat()]["total"],
            rate_limited=daily_buckets[(today_local - timedelta(days=offset)).isoformat()]["rate_limited"],
        )
        for offset in range(6, -1, -1)
    ]

    # 3. Quiz visibility breakdown
    quizzes_rows: list[dict[str, Any]] = list(
        getattr(
            supabase.table("quizzes").select("id, is_public, visibility").execute(),
            "data",
            None,
        )
        or []
    )
    vis_counts = {"public": 0, "unlisted": 0, "private": 0}
    for q in quizzes_rows:
        vis = str(q.get("visibility") or ("public" if q.get("is_public") else "private"))
        if vis in vis_counts:
            vis_counts[vis] += 1
        else:
            vis_counts["private"] += 1

    # 4. Top AI users today
    profiles_rows: list[dict[str, Any]] = list(
        getattr(
            supabase.table("profiles").select("id, display_name").execute(),
            "data",
            None,
        )
        or []
    )
    name_map = {
        str(p["id"]): (str(p["display_name"]) if p.get("display_name") else None)
        for p in profiles_rows
    }
    email_map = _fetch_auth_email_map(supabase)

    top_ai_users_today = [
        AdminTopAiUserItem(
            user_id=uid,
            display_name=name_map.get(uid),
            email=email_map.get(uid),
            calls_today=stat["calls"],
            total_tokens_today=stat["tokens"],
        )
        for uid, stat in sorted(
            user_today_stats.items(),
            key=lambda kv: (-kv[1]["calls"], -kv[1]["tokens"]),
        )[:5]
    ]

    return AdminAnalyticsResponse(
        active_users_7d=len(active_user_ids),
        ai_calls_today=ai_calls_today,
        ai_calls_7d=ai_calls_7d,
        rate_limited_today=rate_limited_today,
        rate_limited_7d=rate_limited_7d,
        free_tier_daily_limit=1500,
        ai_calls_by_action=ai_calls_by_action,
        ai_daily_trend=ai_daily_trend,
        quizzes_by_visibility=AdminQuizVisibilityCounts(**vis_counts),
        top_ai_users_today=top_ai_users_today,
    )


@router.get("/cleanup/preview", response_model=SystemCleanupReport)
def preview_system_cleanup(
    attempts_older_than_days: int = Query(default=30, ge=1, le=365),
    jobs_older_than_days: int = Query(default=14, ge=1, le=365),
    _admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> SystemCleanupReport:
    """Quét thử (dry-run) số lượng dữ liệu rác quá hạn trước khi xóa."""
    return run_system_cleanup(
        supabase_client=supabase,
        attempts_older_than_days=attempts_older_than_days,
        jobs_older_than_days=jobs_older_than_days,
        dry_run=True,
    )


@router.post("/cleanup/run", response_model=SystemCleanupReport)
def execute_system_cleanup(
    payload: AdminSystemCleanupRequest,
    admin: AuthenticatedUser = Depends(require_admin),
    supabase: Any = Depends(get_supabase_admin_client),
) -> SystemCleanupReport:
    """Thực thi dọn dẹp dữ liệu rác quá hạn an toàn cho Admin."""
    logger.info(
        "Admin triggered system cleanup [admin_id=%s attempts_days=%d jobs_days=%d]",
        admin.user_id,
        payload.attempts_older_than_days,
        payload.jobs_older_than_days,
    )
    return run_system_cleanup(
        supabase_client=supabase,
        attempts_older_than_days=payload.attempts_older_than_days,
        jobs_older_than_days=payload.jobs_older_than_days,
        dry_run=False,
    )
