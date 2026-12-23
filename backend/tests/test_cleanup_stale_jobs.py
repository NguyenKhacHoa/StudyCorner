from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any

from app.services.cleanup_service import (
    CLEANED_MARKER,
    cleanup_empty_in_progress_attempts,
    cleanup_stale_jobs,
)


class _FakeCleanupQuery:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows
        self._mode = "select"
        self._payload: dict[str, Any] | None = None
        self._eq_filters: list[tuple[str, Any]] = []
        self._in_filters: list[tuple[str, set[Any]]] = []
        self._lt_filters: list[tuple[str, str]] = []

    def select(self, *_args: Any, **_kwargs: Any) -> _FakeCleanupQuery:
        return self

    def update(self, payload: dict[str, Any]) -> _FakeCleanupQuery:
        self._mode = "update"
        self._payload = payload
        return self

    def eq(self, col: str, val: Any) -> _FakeCleanupQuery:
        self._eq_filters.append((col, val))
        return self

    def in_(self, col: str, vals: list[Any]) -> _FakeCleanupQuery:
        self._in_filters.append((col, set(vals)))
        return self

    def lt(self, col: str, val: str) -> _FakeCleanupQuery:
        self._lt_filters.append((col, val))
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        for col, val in self._eq_filters:
            if str(row.get(col)) != str(val):
                return False
        for col, vals in self._in_filters:
            if row.get(col) not in vals:
                return False
        for col, val in self._lt_filters:
            if str(row.get(col) or "") >= val:
                return False
        return True

    def execute(self) -> SimpleNamespace:
        if self._mode == "update" and self._payload is not None:
            updated = []
            for row in self._rows:
                if self._matches(row):
                    row.update(self._payload)
                    updated.append(row)
            return SimpleNamespace(data=updated)
        return SimpleNamespace(data=[r for r in self._rows if self._matches(r)])


class _FakeStorageBucket:
    def __init__(self, removed: list[str], fail_paths: set[str] | None = None) -> None:
        self._removed = removed
        self._fail_paths = fail_paths or set()

    def remove(self, paths: list[str]) -> list[str]:
        for path in paths:
            if path in self._fail_paths:
                raise RuntimeError(f"Storage delete failed for {path}")
            self._removed.append(path)
        return paths


class _FakeSupabaseForCleanup:
    def __init__(
        self,
        rows: list[dict[str, Any]],
        fail_paths: set[str] | None = None,
    ) -> None:
        self.rows = rows
        self.removed_paths: list[str] = []
        self._fail_paths = fail_paths or set()
        self.storage = SimpleNamespace(
            from_=lambda _bucket: _FakeStorageBucket(self.removed_paths, self._fail_paths)
        )

    def table(self, _name: str) -> _FakeCleanupQuery:
        return _FakeCleanupQuery(self.rows)


def test_cleanup_stale_jobs_deletes_only_expired_failed_and_pending() -> None:
    now = datetime(2026, 12, 22, 12, 0, 0, tzinfo=timezone.utc)
    old_ts = (now - timedelta(hours=30)).isoformat()
    recent_ts = (now - timedelta(hours=2)).isoformat()

    rows: list[dict[str, Any]] = [
        {
            "id": "job-stale-failed",
            "status": "failed",
            "storage_path": "u1/jobs/job-stale-failed/a.pdf",
            "current_step": "Xử lý thất bại",
            "error_code": "INVALID_MIME",
            "error_message": "Sai định dạng",
            "updated_at": old_ts,
        },
        {
            "id": "job-stale-pending",
            "status": "pending",
            "storage_path": "u1/jobs/job-stale-pending/b.docx",
            "current_step": "Đang chờ",
            "error_code": None,
            "error_message": None,
            "updated_at": old_ts,
        },
        {
            "id": "job-recent-failed",
            "status": "failed",
            "storage_path": "u1/jobs/job-recent-failed/c.pdf",
            "current_step": "Xử lý thất bại",
            "error_code": "INTERNAL_ERROR",
            "error_message": "Lỗi tạm thời",
            "updated_at": recent_ts,
        },
        {
            "id": "job-stale-completed",
            "status": "completed",
            "storage_path": "u1/jobs/job-stale-completed/d.pdf",
            "current_step": "Hoàn tất",
            "error_code": None,
            "error_message": None,
            "updated_at": old_ts,
        },
        {
            "id": "job-already-cleaned",
            "status": "failed",
            "storage_path": "u1/jobs/job-already-cleaned/e.pdf",
            "current_step": CLEANED_MARKER,
            "error_code": "STALE_JOB_EXPIRED",
            "error_message": "Đã dọn dẹp",
            "updated_at": old_ts,
        },
    ]

    sb = _FakeSupabaseForCleanup(rows)
    summary = cleanup_stale_jobs(
        supabase_client=sb,
        older_than_hours=24,
        bucket="study-documents",
        now=now,
    )

    assert summary.scanned == 2
    assert summary.cleaned == 2
    assert summary.storage_deleted == 2
    assert summary.failed_deletes == 0
    assert set(summary.cleaned_job_ids) == {"job-stale-failed", "job-stale-pending"}
    assert set(sb.removed_paths) == {
        "u1/jobs/job-stale-failed/a.pdf",
        "u1/jobs/job-stale-pending/b.docx",
    }

    by_id = {r["id"]: r for r in rows}
    assert by_id["job-stale-failed"]["current_step"] == CLEANED_MARKER
    assert by_id["job-stale-failed"]["error_code"] == "INVALID_MIME"
    assert by_id["job-stale-pending"]["status"] == "failed"
    assert by_id["job-stale-pending"]["current_step"] == CLEANED_MARKER
    assert by_id["job-stale-pending"]["error_code"] == "STALE_JOB_EXPIRED"
    assert by_id["job-recent-failed"]["current_step"] == "Xử lý thất bại"


def test_cleanup_stale_jobs_dry_run_does_not_mutate_storage_or_db() -> None:
    now = datetime(2026, 12, 22, 12, 0, 0, tzinfo=timezone.utc)
    old_ts = (now - timedelta(hours=48)).isoformat()
    rows = [
        {
            "id": "job-dry",
            "status": "pending",
            "storage_path": "u1/jobs/job-dry/test.pdf",
            "current_step": "Pending",
            "error_code": None,
            "error_message": None,
            "updated_at": old_ts,
        }
    ]

    sb = _FakeSupabaseForCleanup(rows)
    summary = cleanup_stale_jobs(
        supabase_client=sb,
        older_than_hours=24,
        dry_run=True,
        now=now,
    )

    assert summary.dry_run is True
    assert summary.scanned == 1
    assert summary.cleaned == 1
    assert summary.storage_deleted == 0
    assert sb.removed_paths == []
    assert rows[0]["current_step"] == "Pending"


def test_cleanup_empty_in_progress_attempts_deletes_only_stale_zero_answer_rows() -> None:
    now = datetime(2026, 12, 23, 13, 0, 0, tzinfo=timezone.utc)
    old_ts = (now - timedelta(hours=2)).isoformat()
    recent_ts = (now - timedelta(minutes=20)).isoformat()

    attempts = [
        {
            "id": "att-stale-empty",
            "status": "in_progress",
            "started_at": old_ts,
            "attempt_answers": [],
        },
        {
            "id": "att-stale-answered",
            "status": "in_progress",
            "started_at": old_ts,
            "attempt_answers": [{"id": "ans-1"}],
        },
        {
            "id": "att-recent-empty",
            "status": "in_progress",
            "started_at": recent_ts,
            "attempt_answers": [],
        },
        {
            "id": "att-submitted",
            "status": "submitted",
            "started_at": old_ts,
            "attempt_answers": [],
        },
    ]

    deleted_ids: list[str] = []

    class _AttemptsQuery:
        def __init__(self) -> None:
            self._mode = "select"
            self._eq_id: str | None = None

        def select(self, *_a: object) -> _AttemptsQuery:
            return self

        def eq(self, col: str, val: str) -> _AttemptsQuery:
            if col == "id":
                self._eq_id = val
            return self

        def lt(self, *_a: object) -> _AttemptsQuery:
            return self

        def delete(self) -> _AttemptsQuery:
            self._mode = "delete"
            return self

        def execute(self) -> object:
            from types import SimpleNamespace

            if self._mode == "delete" and self._eq_id:
                deleted_ids.append(self._eq_id)
                return SimpleNamespace(data=[{"id": self._eq_id}])
            return SimpleNamespace(data=attempts)

    class _FakeSb:
        def table(self, _name: str) -> _AttemptsQuery:
            return _AttemptsQuery()

    summary = cleanup_empty_in_progress_attempts(
        supabase_client=_FakeSb(),
        older_than_hours=1,
        now=now,
    )

    assert summary.scanned == 1
    assert summary.deleted == 1
    assert summary.deleted_attempt_ids == ["att-stale-empty"]
    assert deleted_ids == ["att-stale-empty"]
