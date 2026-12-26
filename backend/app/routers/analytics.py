from __future__ import annotations

from collections.abc import Iterable
from datetime import date, datetime, timedelta, timezone
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

VN_TZ = timezone(timedelta(hours=7))


class DailyScorePoint(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: str
    label: str
    avg_score: float | None = None
    attempts_count: int = Field(default=0, ge=0)


class SubjectBreakdownItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    subject: str
    accuracy_percent: float = Field(..., ge=0.0, le=100.0)
    attempts_count: int = Field(..., ge=0)
    total_questions: int = Field(..., ge=0)
    correct_count: int = Field(..., ge=0)


class UserAnalyticsOverviewResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    streak_days: int = Field(..., ge=0)
    total_attempts: int = Field(..., ge=0)
    avg_score: float | None = None
    total_questions_answered: int = Field(..., ge=0)
    due_flashcards_count: int = Field(..., ge=0)
    bookmarked_count: int = Field(..., ge=0)
    focus_minutes_today: int = Field(default=0, ge=0)
    focus_minutes_7d: int = Field(default=0, ge=0)
    focus_minutes_total: int = Field(default=0, ge=0)
    score_trend: list[DailyScorePoint]
    subject_breakdown: list[SubjectBreakdownItem]


def _parse_iso_to_local_date(value: Any, tz: timezone = VN_TZ) -> date | None:
    if isinstance(value, datetime):
        dt = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
        return dt.astimezone(tz).date()
    if isinstance(value, str) and value.strip():
        try:
            dt = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
            dt = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
            return dt.astimezone(tz).date()
        except ValueError:
            return None
    return None


def calculate_streak_days(
    activity_dates: Iterable[date],
    *,
    today: date | None = None,
) -> int:
    """
    Tính chuỗi ngày học liên tục hiện tại (tính tới hôm nay hoặc hôm qua nếu hôm nay chưa học).
    Nếu có ngày nghỉ giữa chừng thì chuỗi dừng tại ngày nghỉ đó; nếu cả hôm nay lẫn hôm qua đều nghỉ -> 0.
    """
    unique_days = set(activity_dates)
    if not unique_days:
        return 0

    ref_today = today or datetime.now(VN_TZ).date()
    if ref_today in unique_days:
        cursor = ref_today
    elif (ref_today - timedelta(days=1)) in unique_days:
        cursor = ref_today - timedelta(days=1)
    else:
        return 0

    streak = 0
    while cursor in unique_days:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


def compute_subject_breakdown(
    attempts: list[dict[str, Any]],
    quiz_subject_map: dict[str, str],
) -> list[SubjectBreakdownItem]:
    """Tổng hợp tỷ lệ đúng (%) theo từng môn học, xếp môn yếu nhất lên đầu."""
    buckets: dict[str, dict[str, int]] = {}
    for row in attempts:
        if row.get("status") != "submitted":
            continue
        quiz_id = str(row.get("quiz_id") or "")
        subject = quiz_subject_map.get(quiz_id, "").strip() or "Chưa phân môn"
        total_q = int(row.get("total_questions") or 0)
        correct_q = int(row.get("correct_count") or 0)
        if total_q <= 0:
            continue
        entry = buckets.setdefault(
            subject, {"attempts": 0, "total": 0, "correct": 0}
        )
        entry["attempts"] += 1
        entry["total"] += total_q
        entry["correct"] += min(correct_q, total_q)

    items: list[SubjectBreakdownItem] = []
    for subject, data in buckets.items():
        accuracy = round((data["correct"] / data["total"]) * 100.0, 1) if data["total"] > 0 else 0.0
        items.append(
            SubjectBreakdownItem(
                subject=subject,
                accuracy_percent=accuracy,
                attempts_count=data["attempts"],
                total_questions=data["total"],
                correct_count=data["correct"],
            )
        )

    # Môn yếu nhất (accuracy thấp nhất) lên đầu
    items.sort(key=lambda x: (x.accuracy_percent, -x.attempts_count, x.subject))
    return items


@router.get("/overview", response_model=UserAnalyticsOverviewResponse)
def get_user_analytics_overview(
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> UserAnalyticsOverviewResponse:
    """Thống kê tiến độ học tập cá nhân: Streak, điểm 14 ngày, phân tích môn yếu."""
    user_id_str = str(current_user.user_id)
    now_utc = datetime.now(timezone.utc)
    today_local = now_utc.astimezone(VN_TZ).date()

    attempts_rows: list[dict[str, Any]] = list(
        getattr(
            supabase.table("attempts")
            .select(
                "id, quiz_id, status, total_questions, correct_count, score, started_at, submitted_at"
            )
            .eq("user_id", user_id_str)
            .eq("status", "submitted")
            .execute(),
            "data",
            None,
        )
        or []
    )

    flashcard_rows: list[dict[str, Any]] = list(
        getattr(
            supabase.table("flashcard_reviews")
            .select("id, next_review_at, last_reviewed_at")
            .eq("user_id", user_id_str)
            .execute(),
            "data",
            None,
        )
        or []
    )

    annotation_rows: list[dict[str, Any]] = list(
        getattr(
            supabase.table("user_question_annotations")
            .select("id, is_bookmarked")
            .eq("user_id", user_id_str)
            .eq("is_bookmarked", True)
            .execute(),
            "data",
            None,
        )
        or []
    )

    # Lấy subject_tag cho các quiz đã làm
    quiz_ids = sorted({str(a["quiz_id"]) for a in attempts_rows if a.get("quiz_id")})
    quiz_subject_map: dict[str, str] = {}
    if quiz_ids:
        quizzes_rows: list[dict[str, Any]] = list(
            getattr(
                supabase.table("quizzes")
                .select("id, subject_tag")
                .in_("id", quiz_ids)
                .execute(),
                "data",
                None,
            )
            or []
        )
        for q in quizzes_rows:
            quiz_subject_map[str(q["id"])] = str(q.get("subject_tag") or "").strip()

    # Tính Streak (từ ngày nộp bài + ngày ôn flashcard)
    activity_dates: set[date] = set()
    scores: list[float] = []
    total_questions_answered = 0
    daily_scores: dict[date, list[float]] = {}

    for a in attempts_rows:
        total_questions_answered += int(a.get("total_questions") or 0)
        d = _parse_iso_to_local_date(a.get("submitted_at") or a.get("started_at"))
        if d is not None:
            activity_dates.add(d)
        raw_score = a.get("score")
        if raw_score is not None:
            try:
                val = float(raw_score)
                scores.append(val)
                if d is not None:
                    daily_scores.setdefault(d, []).append(val)
            except (TypeError, ValueError):
                pass

    due_flashcards_count = 0
    for fc in flashcard_rows:
        d_fc = _parse_iso_to_local_date(fc.get("last_reviewed_at"))
        if d_fc is not None:
            activity_dates.add(d_fc)
        next_rev = fc.get("next_review_at")
        if isinstance(next_rev, str) and next_rev.strip():
            try:
                dt_rev = datetime.fromisoformat(next_rev.strip().replace("Z", "+00:00"))
                dt_rev = dt_rev if dt_rev.tzinfo else dt_rev.replace(tzinfo=timezone.utc)
                if dt_rev <= now_utc:
                    due_flashcards_count += 1
            except ValueError:
                pass

    focus_minutes_today = 0
    focus_minutes_7d = 0
    focus_minutes_total = 0
    seven_days_ago_local = today_local - timedelta(days=6)
    try:
        focus_rows: list[dict[str, Any]] = list(
            getattr(
                supabase.table("study_focus_sessions")
                .select("duration_minutes, completed_at")
                .eq("user_id", user_id_str)
                .execute(),
                "data",
                None,
            )
            or []
        )
        for fs in focus_rows:
            mins = max(0, int(fs.get("duration_minutes") or 0))
            focus_minutes_total += mins
            d_fs = _parse_iso_to_local_date(fs.get("completed_at"))
            if d_fs is not None:
                activity_dates.add(d_fs)
                if d_fs == today_local:
                    focus_minutes_today += mins
                if d_fs >= seven_days_ago_local:
                    focus_minutes_7d += mins
    except Exception:
        # Bảng study_focus_sessions có thể chưa có trong môi trường test cũ
        pass

    streak_days = calculate_streak_days(activity_dates, today=today_local)
    avg_score = round(sum(scores) / len(scores), 1) if scores else None

    # Biểu đồ điểm 14 ngày gần nhất
    score_trend: list[DailyScorePoint] = []
    for offset in range(13, -1, -1):
        day = today_local - timedelta(days=offset)
        day_vals = daily_scores.get(day, [])
        score_trend.append(
            DailyScorePoint(
                date=day.isoformat(),
                label=day.strftime("%d/%m"),
                avg_score=round(sum(day_vals) / len(day_vals), 1) if day_vals else None,
                attempts_count=len(day_vals),
            )
        )

    subject_breakdown = compute_subject_breakdown(attempts_rows, quiz_subject_map)

    return UserAnalyticsOverviewResponse(
        streak_days=streak_days,
        total_attempts=len(attempts_rows),
        avg_score=avg_score,
        total_questions_answered=total_questions_answered,
        due_flashcards_count=due_flashcards_count,
        bookmarked_count=len(annotation_rows),
        focus_minutes_today=focus_minutes_today,
        focus_minutes_7d=focus_minutes_7d,
        focus_minutes_total=focus_minutes_total,
        score_trend=score_trend,
        subject_breakdown=subject_breakdown,
    )
