from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user, require_admin
from app.core.supabase_client import get_supabase_admin_client
from app.main import app


class _StrictPostgrestQuery:
    """
    Fake query mô phỏng chính xác hành vi postgrest-py v2:
    - .insert() / .update() / .upsert() KHÔNG có .single() (gọi sẽ raise AttributeError như SDK thật).
    - .insert() / .update() luôn trả về list[dict] trong .data.
    """

    def __init__(self, db: dict[str, list[dict[str, Any]]], table: str) -> None:
        self._db = db
        self._table = table
        self._filters: list[tuple[str, Any]] = []
        self._mode = "select"
        self._payload: Any = None
        self._single = False
        self._maybe_single = False

    def select(self, *_args: Any, **_kwargs: Any) -> _StrictPostgrestQuery:
        return self

    def insert(self, payload: Any) -> _StrictPostgrestQuery:
        self._mode = "insert"
        self._payload = payload
        return self

    def update(self, payload: dict[str, Any]) -> _StrictPostgrestQuery:
        self._mode = "update"
        self._payload = payload
        return self

    def upsert(self, payload: Any, **_kwargs: Any) -> _StrictPostgrestQuery:
        self._mode = "upsert"
        self._payload = payload
        return self

    def eq(self, col: str, val: Any) -> _StrictPostgrestQuery:
        self._filters.append((col, val))
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> _StrictPostgrestQuery:
        return self

    def limit(self, *_args: Any, **_kwargs: Any) -> _StrictPostgrestQuery:
        return self

    def single(self) -> _StrictPostgrestQuery:
        if self._mode in ("insert", "update", "upsert"):
            raise AttributeError(
                f"postgrest-py v2 {self._mode} builder has no attribute 'single'"
            )
        self._single = True
        return self

    def maybe_single(self) -> _StrictPostgrestQuery:
        if self._mode in ("insert", "update", "upsert"):
            raise AttributeError(
                f"postgrest-py v2 {self._mode} builder has no attribute 'maybe_single'"
            )
        self._maybe_single = True
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        return all(str(row.get(k)) == str(v) for k, v in self._filters)

    def execute(self) -> SimpleNamespace:
        rows = self._db.setdefault(self._table, [])

        if self._mode == "insert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            inserted = []
            for item in items:
                record = dict(item)
                record.setdefault("id", str(uuid4()))
                record.setdefault("started_at", datetime.now(timezone.utc).isoformat())
                rows.append(record)
                inserted.append(record)
            return SimpleNamespace(data=inserted)

        if self._mode == "upsert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            rows.extend(dict(item) for item in items)
            return SimpleNamespace(data=items)

        if self._mode == "update":
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self._payload)
                    updated.append(row)
            return SimpleNamespace(data=updated)

        matched = [row for row in rows if self._matches(row)]
        if self._maybe_single or self._single:
            return SimpleNamespace(data=matched[0] if matched else None)
        return SimpleNamespace(data=matched)


class _StrictSupabase:
    def __init__(self, db: dict[str, list[dict[str, Any]]]) -> None:
        self.db = db
        self.auth = SimpleNamespace(
            admin=SimpleNamespace(list_users=lambda **_kw: [])
        )

    def table(self, name: str) -> _StrictPostgrestQuery:
        return _StrictPostgrestQuery(self.db, name)


def test_start_and_submit_quiz_with_long_answer_under_strict_postgrest_v2() -> None:
    user_id = uuid4()
    quiz_id = uuid4()
    q_mc_id = uuid4()
    q_long_id = uuid4()

    strict_sb = _StrictSupabase(
        {
            "quizzes": [
                {
                    "id": str(quiz_id),
                    "owner_id": str(user_id),
                    "title": "Exam Review Guide",
                    "is_public": False,
                    "default_time_limit": None,
                }
            ],
            "questions": [
                {
                    "id": str(q_mc_id),
                    "quiz_id": str(quiz_id),
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "What is a software process?",
                    "options": [
                        {"id": "A", "label": "A", "content": "A set of activities"},
                        {"id": "B", "label": "B", "content": "A hardware device"},
                    ],
                    "correct_answers": ["A"],
                    "explanation": None,
                    "image_url": None,
                    "source_page": 1,
                },
                {
                    "id": str(q_long_id),
                    "quiz_id": str(quiz_id),
                    "order_index": 2,
                    "question_type": "long_answer",
                    "stem": "Define a software process.",
                    "options": [],
                    "correct_answers": ["A structured set of activities"],
                    "explanation": None,
                    "image_url": None,
                    "source_page": 2,
                },
            ],
            "attempts": [],
            "attempt_answers": [],
        }
    )

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=user_id, email="student@example.com"
    )
    app.dependency_overrides[get_supabase_admin_client] = lambda: strict_sb

    try:
        client = TestClient(app)

        # 1. Start practice mode with CORS Origin header
        start_resp = client.post(
            f"/api/quizzes/{quiz_id}/start",
            json={"mode": "practice", "time_limit_seconds": None, "question_ids": None},
            headers={"Origin": "http://localhost:3000"},
        )
        assert start_resp.status_code == 201, start_resp.text
        assert start_resp.headers.get("access-control-allow-origin") == "http://localhost:3000"
        start_body = start_resp.json()
        assert start_body["total_questions"] == 2
        assert start_body["questions"][1]["question_type"] == "long_answer"
        attempt_id = start_body["attempt_id"]

        # 2. Submit answers and verify server grading
        submit_resp = client.post(
            f"/api/attempts/{attempt_id}/submit",
            json={
                "answers": [
                    {"question_id": str(q_mc_id), "selected_answers": ["A"]},
                    {
                        "question_id": str(q_long_id),
                        "selected_answers": ["  a structured set of activities  "],
                    },
                ]
            },
            headers={"Origin": "http://localhost:3000"},
        )
        assert submit_resp.status_code == 200, submit_resp.text
        submit_body = submit_resp.json()
        assert submit_body["correct_count"] == 2
        assert submit_body["score"] == 100.0
    finally:
        app.dependency_overrides.clear()


def test_extraction_and_admin_updates_under_strict_postgrest_v2() -> None:
    admin_id = uuid4()
    target_user_id = uuid4()
    job_id = uuid4()
    now_iso = datetime.now(timezone.utc).isoformat()

    strict_sb = _StrictSupabase(
        {
            "profiles": [
                {
                    "id": str(target_user_id),
                    "display_name": "Student",
                    "avatar_url": None,
                    "role": "user",
                    "daily_extraction_limit": 20,
                    "daily_extractions_used": 2,
                    "daily_pages_limit": 100,
                    "daily_pages_used": 10,
                    "quota_reset_date": "2026-12-23",
                    "created_at": now_iso,
                }
            ],
            "extraction_jobs": [
                {
                    "id": str(job_id),
                    "user_id": str(target_user_id),
                    "file_name": "exam.docx",
                    "source_file_type": "docx",
                    "status": "failed",
                    "total_pages": 5,
                    "processed_pages": 0,
                    "progress_percent": 0,
                    "current_step": None,
                    "error_code": "EXTRACTION_FAILED",
                    "error_message": "Old error",
                    "raw_extracted_json": None,
                    "created_at": now_iso,
                    "updated_at": now_iso,
                }
            ],
        }
    )

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=target_user_id, email="student@example.com"
    )
    app.dependency_overrides[require_admin] = lambda: AuthenticatedUser(
        user_id=admin_id, email="admin@example.com"
    )
    app.dependency_overrides[get_supabase_admin_client] = lambda: strict_sb

    try:
        client = TestClient(app)

        with patch("app.routers.extraction.get_supabase_admin_client", return_value=strict_sb), \
             patch("app.routers.extraction.run_extraction_job"), \
             patch("app.routers.admin.run_extraction_job"):
            # Extraction retry
            retry_resp = client.post(f"/api/extraction/jobs/{job_id}/retry")
            assert retry_resp.status_code == 202, retry_resp.text
            assert retry_resp.json()["status"] == "pending"

            # Admin update user quota
            patch_resp = client.patch(
                f"/api/admin/users/{target_user_id}",
                json={"daily_extraction_limit": 30},
            )
            assert patch_resp.status_code == 200, patch_resp.text
            assert patch_resp.json()["daily_extraction_limit"] == 30

            # Reset job to failed and test admin retry
            strict_sb.db["extraction_jobs"][0]["status"] = "failed"
            admin_retry = client.post(f"/api/admin/jobs/{job_id}/retry")
            assert admin_retry.status_code == 202, admin_retry.text
            assert admin_retry.json()["status"] == "pending"
    finally:
        app.dependency_overrides.clear()
