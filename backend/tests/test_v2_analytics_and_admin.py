from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from typing import Any
from uuid import UUID, uuid4

from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user, require_admin
from app.core.supabase_client import get_supabase_admin_client
from app.main import app
from app.routers.analytics import calculate_streak_days, compute_subject_breakdown
from app.services.cleanup_service import run_system_cleanup

ADMIN_ID = UUID("11111111-1111-4111-8111-111111111111")
USER_ID = UUID("22222222-2222-4222-8222-222222222222")


@dataclass
class _FakeResponse:
    data: Any


class _FakeStorageBucket:
    def __init__(self, removed: list[str]) -> None:
        self._removed = removed

    def remove(self, paths: list[str]) -> None:
        self._removed.extend(paths)


class _FakeStorage:
    def __init__(self) -> None:
        self.removed_paths: list[str] = []

    def from_(self, _bucket: str) -> _FakeStorageBucket:
        return _FakeStorageBucket(self.removed_paths)


class _FakeQuery:
    def __init__(self, db: _FakeSupabase, table_name: str) -> None:
        self.db = db
        self.table_name = table_name
        self.op = "select"
        self.eq_filters: list[tuple[str, Any]] = []
        self.lt_filters: list[tuple[str, str]] = []
        self.gte_filters: list[tuple[str, str]] = []
        self.in_filters: list[tuple[str, set[str]]] = []

    def select(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        self.op = "select"
        return self

    def delete(self) -> _FakeQuery:
        self.op = "delete"
        return self

    def eq(self, col: str, val: Any) -> _FakeQuery:
        self.eq_filters.append((col, val))
        return self

    def lt(self, col: str, val: str) -> _FakeQuery:
        self.lt_filters.append((col, val))
        return self

    def gte(self, col: str, val: str) -> _FakeQuery:
        self.gte_filters.append((col, val))
        return self

    def in_(self, col: str, vals: list[Any]) -> _FakeQuery:
        self.in_filters.append((col, {str(v) for v in vals}))
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        for col, val in self.eq_filters:
            if row.get(col) != val and str(row.get(col)) != str(val):
                return False
        for col, val in self.lt_filters:
            rv = row.get(col)
            if not isinstance(rv, str) or rv >= val:
                return False
        for col, val in self.gte_filters:
            rv = row.get(col)
            if not isinstance(rv, str) or rv < val:
                return False
        for col, vals in self.in_filters:
            if str(row.get(col)) not in vals:
                return False
        return True

    def execute(self) -> _FakeResponse:
        rows = self.db.tables[self.table_name]
        if self.op == "select":
            return _FakeResponse([dict(r) for r in rows if self._matches(r)])
        if self.op == "delete":
            kept = [r for r in rows if not self._matches(r)]
            self.db.tables[self.table_name] = kept
            return _FakeResponse([])
        return _FakeResponse([])


class _FakeSupabase:
    def __init__(self, now: datetime) -> None:
        self.storage = _FakeStorage()
        old_40d = (now - timedelta(days=40)).isoformat()
        recent_2d = (now - timedelta(days=2)).isoformat()
        old_20d = (now - timedelta(days=20)).isoformat()
        recent_5d = (now - timedelta(days=5)).isoformat()

        self.tables: dict[str, list[dict[str, Any]]] = {
            "attempts": [
                {
                    "id": str(uuid4()),
                    "user_id": str(USER_ID),
                    "quiz_id": "quiz-1",
                    "status": "in_progress",
                    "started_at": old_40d,  # stale -> SHOULD be deleted
                },
                {
                    "id": str(uuid4()),
                    "user_id": str(USER_ID),
                    "quiz_id": "quiz-1",
                    "status": "in_progress",
                    "started_at": recent_2d,  # recent -> MUST NOT be deleted
                },
                {
                    "id": str(uuid4()),
                    "user_id": str(USER_ID),
                    "quiz_id": "quiz-1",
                    "status": "submitted",
                    "started_at": old_40d,  # submitted -> MUST NOT be deleted
                },
            ],
            "extraction_jobs": [
                {
                    "id": str(uuid4()),
                    "status": "failed",
                    "quiz_id": None,
                    "storage_path": "user/old_failed.pdf",
                    "current_step": "Failed",
                    "updated_at": old_20d,  # stale -> SHOULD be deleted
                    "created_at": old_20d,
                },
                {
                    "id": str(uuid4()),
                    "status": "failed",
                    "quiz_id": None,
                    "storage_path": "user/recent_failed.pdf",
                    "current_step": "Failed",
                    "updated_at": recent_5d,  # recent -> MUST NOT be deleted
                    "created_at": recent_5d,
                },
                {
                    "id": str(uuid4()),
                    "status": "completed",
                    "quiz_id": "quiz-1",
                    "storage_path": "user/completed.pdf",
                    "current_step": "Done",
                    "updated_at": old_20d,  # completed -> MUST NOT be deleted
                    "created_at": old_20d,
                },
            ],
            "ai_usage_logs": [
                {
                    "user_id": str(USER_ID),
                    "action": "explain",
                    "status": "success",
                    "input_tokens": 200,
                    "output_tokens": 120,
                    "created_at": now.isoformat(),
                },
                {
                    "user_id": str(USER_ID),
                    "action": "extract_exam",
                    "status": "rate_limited",
                    "input_tokens": 0,
                    "output_tokens": 0,
                    "created_at": now.isoformat(),
                },
            ],
            "flashcard_reviews": [],
            "quizzes": [
                {"id": "quiz-1", "is_public": True, "visibility": "public"},
                {"id": "quiz-2", "is_public": False, "visibility": "unlisted"},
                {"id": "quiz-3", "is_public": False, "visibility": "private"},
            ],
            "profiles": [
                {"id": str(USER_ID), "display_name": "Học viên A", "role": "user"},
            ],
        }

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self, name)


def test_calculate_streak_days_and_gap_reset() -> None:
    today = date(2026, 12, 26)
    # 3 consecutive days ending today
    assert (
        calculate_streak_days(
            [date(2026, 12, 24), date(2026, 12, 25), date(2026, 12, 26)],
            today=today,
        )
        == 3
    )
    # Gap on Dec 25 -> only Dec 26 counts (streak = 1)
    assert (
        calculate_streak_days(
            [date(2026, 12, 23), date(2026, 12, 24), date(2026, 12, 26)],
            today=today,
        )
        == 1
    )
    # Missed both today and yesterday -> reset to 0
    assert (
        calculate_streak_days([date(2026, 12, 20), date(2026, 12, 24)], today=today)
        == 0
    )


def test_compute_subject_breakdown_sorts_weakest_first() -> None:
    attempts = [
        {"quiz_id": "q1", "status": "submitted", "total_questions": 10, "correct_count": 9},
        {"quiz_id": "q2", "status": "submitted", "total_questions": 10, "correct_count": 4},
        {"quiz_id": "q3", "status": "submitted", "total_questions": 10, "correct_count": 7},
    ]
    subject_map = {"q1": "Giải tích", "q2": "SPQM", "q3": "Mạng máy tính"}
    breakdown = compute_subject_breakdown(attempts, subject_map)
    assert [b.subject for b in breakdown] == ["SPQM", "Mạng máy tính", "Giải tích"]
    assert breakdown[0].accuracy_percent == 40.0
    assert breakdown[2].accuracy_percent == 90.0


def test_admin_analytics_and_cleanup_block_non_admin_with_403() -> None:
    now = datetime.now(timezone.utc)
    db = _FakeSupabase(now)

    def _forbid_non_admin() -> AuthenticatedUser:
        raise HTTPException(status_code=403, detail="Admin access required")

    app.dependency_overrides[get_supabase_admin_client] = lambda: db
    app.dependency_overrides[require_admin] = _forbid_non_admin
    client = TestClient(app)
    try:
        assert client.get("/api/admin/analytics").status_code == 403
        assert client.get("/api/admin/cleanup/preview").status_code == 403
        assert client.post("/api/admin/cleanup/run", json={}).status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_system_cleanup_preview_and_run_preserve_recent_and_submitted() -> None:
    now = datetime.now(timezone.utc)
    db = _FakeSupabase(now)

    # Preview (dry_run=True) does not delete anything
    preview = run_system_cleanup(supabase_client=db, dry_run=True, now=now)
    assert preview.stale_attempts_found == 1
    assert preview.stale_jobs_found == 1
    assert preview.storage_files_found == 1
    assert preview.deleted_attempts == 0
    assert len(db.tables["attempts"]) == 3
    assert len(db.tables["extraction_jobs"]) == 3

    # Run (dry_run=False) deletes ONLY stale records, keeps recent & submitted/completed
    result = run_system_cleanup(supabase_client=db, dry_run=False, now=now)
    assert result.deleted_attempts == 1
    assert result.deleted_jobs == 1
    assert result.deleted_storage_files == 1
    assert db.storage.removed_paths == ["user/old_failed.pdf"]
    assert len(db.tables["attempts"]) == 2
    assert len(db.tables["extraction_jobs"]) == 2


def test_admin_analytics_endpoint_returns_expected_aggregates() -> None:
    now = datetime.now(timezone.utc)
    db = _FakeSupabase(now)
    app.dependency_overrides[get_supabase_admin_client] = lambda: db
    app.dependency_overrides[require_admin] = lambda: AuthenticatedUser(
        user_id=ADMIN_ID, email="admin@example.com"
    )
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=ADMIN_ID, email="admin@example.com"
    )
    client = TestClient(app)
    try:
        resp = client.get("/api/admin/analytics")
        assert resp.status_code == 200
        body = resp.json()
        assert body["ai_calls_today"] == 2
        assert body["rate_limited_today"] == 1
        assert body["quizzes_by_visibility"] == {"public": 1, "unlisted": 1, "private": 1}
        assert len(body["ai_daily_trend"]) == 7
        assert body["top_ai_users_today"][0]["calls_today"] == 2
    finally:
        app.dependency_overrides.clear()
