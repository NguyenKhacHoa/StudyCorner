from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.main import app

USER_A = UUID("11111111-1111-4111-8111-111111111111")
USER_B = UUID("22222222-2222-4222-8222-222222222222")
QUIZ_A = UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
QUIZ_PRIVATE_B = UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
Q1_ID = UUID("cccccccc-cccc-4ccc-8ccc-cccccccccccc")


@dataclass
class _FakeResponse:
    data: Any


class _FakeQuery:
    def __init__(self, db: _FakeSupabase, table_name: str) -> None:
        self.db = db
        self.table_name = table_name
        self.op = "select"
        self.filters: list[tuple[str, Any]] = []
        self.payload: Any = None
        self.single_mode = False

    def select(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        self.op = "select"
        return self

    def eq(self, col: str, val: Any) -> _FakeQuery:
        self.filters.append((col, val))
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        return self

    def maybe_single(self) -> _FakeQuery:
        self.single_mode = True
        return self

    def insert(self, payload: Any) -> _FakeQuery:
        self.op = "insert"
        self.payload = payload
        return self

    def upsert(self, payload: Any, **_kwargs: Any) -> _FakeQuery:
        self.op = "upsert"
        self.payload = payload
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        for col, val in self.filters:
            if str(row.get(col)) != str(val):
                return False
        return True

    def execute(self) -> _FakeResponse:
        rows = self.db.tables[self.table_name]
        if self.op == "select":
            matched = [dict(r) for r in rows if self._matches(r)]
            if self.single_mode:
                return _FakeResponse(matched[0] if matched else None)
            return _FakeResponse(matched)

        if self.op == "insert":
            row = dict(self.payload)
            row.setdefault("id", str(uuid4()))
            rows.append(row)
            return _FakeResponse([dict(row)])

        if self.op == "upsert":
            row = dict(self.payload)
            if self.table_name == "flashcard_reviews":
                existing = next(
                    (
                        r
                        for r in rows
                        if r["user_id"] == row["user_id"]
                        and r["question_id"] == row["question_id"]
                    ),
                    None,
                )
                if existing:
                    existing.update(row)
                else:
                    rows.append(row)
            elif self.table_name == "sync_processed_events":
                existing = next(
                    (
                        r
                        for r in rows
                        if r["user_id"] == row["user_id"]
                        and r["client_event_id"] == row["client_event_id"]
                    ),
                    None,
                )
                if existing:
                    existing.update(row)
                else:
                    rows.append(row)
            elif self.table_name == "user_question_annotations":
                existing = next(
                    (
                        r
                        for r in rows
                        if r["user_id"] == row["user_id"]
                        and r["question_id"] == row["question_id"]
                    ),
                    None,
                )
                if existing:
                    existing.update(row)
                else:
                    rows.append(row)
            else:
                rows.append(row)
            return _FakeResponse([row])

        return _FakeResponse(None)


class _FakeSupabase:
    def __init__(self) -> None:
        now_iso = datetime.now(timezone.utc).isoformat()
        self.tables: dict[str, list[dict[str, Any]]] = {
            "quizzes": [
                {
                    "id": str(QUIZ_A),
                    "owner_id": str(USER_A),
                    "title": "Đề SPQM Offline",
                    "subject_tag": "SPQM",
                    "description": "Gói học offline",
                    "mode_default": "practice",
                    "is_public": False,
                    "visibility": "private",
                    "author_name": "Nguyễn A",
                    "cheat_sheet_md": "## Tóm tắt\n- ISO 9001: QMS",
                    "updated_at": now_iso,
                },
                {
                    "id": str(QUIZ_PRIVATE_B),
                    "owner_id": str(USER_B),
                    "title": "Đề Riêng Tư B",
                    "subject_tag": "Secret",
                    "description": None,
                    "mode_default": "practice",
                    "is_public": False,
                    "visibility": "private",
                    "author_name": "Trần B",
                    "cheat_sheet_md": None,
                    "updated_at": now_iso,
                },
            ],
            "questions": [
                {
                    "id": str(Q1_ID),
                    "quiz_id": str(QUIZ_A),
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "ISO 9001 là gì?",
                    "context_text": None,
                    "sub_questions": [],
                    "options": [{"id": "A", "label": "A", "content": "QMS"}],
                    "correct_answers": ["A"],
                    "explanation": "Hệ thống quản lý chất lượng.",
                    "ai_explanation": "AI: ISO 9001 là tiêu chuẩn QMS.",
                }
            ],
            "quiz_access_grants": [],
            "study_focus_sessions": [],
            "flashcard_reviews": [],
            "user_question_annotations": [],
            "sync_processed_events": [],
        }

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self, name)


def _client_as(db: _FakeSupabase, user_id: UUID) -> TestClient:
    app.dependency_overrides[get_supabase_admin_client] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=user_id, email="user@example.com"
    )
    return TestClient(app)


def test_focus_session_creation_and_idempotency() -> None:
    db = _FakeSupabase()
    client = _client_as(db, USER_A)
    try:
        payload = {
            "duration_minutes": 25,
            "quiz_id": str(QUIZ_A),
            "mode": "pomodoro",
            "client_event_id": "evt-pomo-001",
        }
        r1 = client.post("/api/focus/sessions", json=payload)
        assert r1.status_code == 200
        b1 = r1.json()
        assert b1["duration_minutes"] == 25
        assert b1["deduplicated"] is False
        assert len(db.tables["study_focus_sessions"]) == 1

        # Sending the exact same client_event_id again -> 200 deduplicated, no extra row
        r2 = client.post("/api/focus/sessions", json=payload)
        assert r2.status_code == 200
        b2 = r2.json()
        assert b2["id"] == b1["id"]
        assert b2["deduplicated"] is True
        assert len(db.tables["study_focus_sessions"]) == 1
    finally:
        app.dependency_overrides.clear()


def test_offline_bundle_authorized_and_blocks_private_other_user() -> None:
    db = _FakeSupabase()
    client = _client_as(db, USER_A)
    try:
        r_ok = client.get(f"/api/quizzes/{QUIZ_A}/offline-bundle")
        assert r_ok.status_code == 200
        body = r_ok.json()
        assert body["quiz"]["cheat_sheet_md"] == "## Tóm tắt\n- ISO 9001: QMS"
        assert len(body["questions"]) == 1
        assert body["questions"][0]["ai_explanation"] == "AI: ISO 9001 là tiêu chuẩn QMS."

        # Private quiz owned by USER_B -> 403
        r_forbid = client.get(f"/api/quizzes/{QUIZ_PRIVATE_B}/offline-bundle")
        assert r_forbid.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_batch_sync_idempotency_no_double_sm2() -> None:
    db = _FakeSupabase()
    client = _client_as(db, USER_A)
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        batch_payload = {
            "flashcard_reviews": [
                {
                    "client_event_id": "fc-evt-1",
                    "question_id": str(Q1_ID),
                    "quiz_id": str(QUIZ_A),
                    "rating": "good",
                    "reviewed_at": now_iso,
                }
            ],
            "focus_sessions": [
                {
                    "client_event_id": "focus-evt-1",
                    "quiz_id": str(QUIZ_A),
                    "duration_minutes": 25,
                    "mode": "pomodoro",
                    "completed_at": now_iso,
                }
            ],
            "annotations": [
                {
                    "client_event_id": "ann-evt-1",
                    "question_id": str(Q1_ID),
                    "quiz_id": str(QUIZ_A),
                    "is_bookmarked": True,
                    "note": "Ghi chú offline",
                    "updated_at": now_iso,
                }
            ],
        }

        # Run 1 -> all 3 synced
        r1 = client.post("/api/sync/batch", json=batch_payload)
        assert r1.status_code == 200
        b1 = r1.json()
        assert b1["synced_count"] == 3
        assert b1["skipped_duplicates"] == 0
        assert len(db.tables["flashcard_reviews"]) == 1
        reps_after_first = db.tables["flashcard_reviews"][0]["repetitions"]
        assert reps_after_first == 1

        # Run 2 with identical batch -> all 3 skipped as duplicates, SM-2 repetitions unchanged!
        r2 = client.post("/api/sync/batch", json=batch_payload)
        assert r2.status_code == 200
        b2 = r2.json()
        assert b2["synced_count"] == 0
        assert b2["skipped_duplicates"] == 3
        assert db.tables["flashcard_reviews"][0]["repetitions"] == reps_after_first
        assert len(db.tables["study_focus_sessions"]) == 1
    finally:
        app.dependency_overrides.clear()
