from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.rate_limit import rate_limiter
from app.core.supabase_client import get_supabase_admin_client
from app.main import app


class _PublicFakeQuery:
    def __init__(self, db: dict[str, list[dict[str, Any]]], table: str) -> None:
        self._db = db
        self._table = table
        self._filters: list[tuple[str, Any]] = []
        self._single = False
        self._op = "select"
        self._payload: Any = None

    def select(self, *_args: Any, **_kwargs: Any) -> _PublicFakeQuery:
        self._op = "select"
        return self

    def insert(self, payload: Any) -> _PublicFakeQuery:
        self._op = "insert"
        self._payload = payload
        return self

    def upsert(self, payload: Any, **_kwargs: Any) -> _PublicFakeQuery:
        self._op = "upsert"
        self._payload = payload
        return self

    def update(self, payload: dict[str, Any]) -> _PublicFakeQuery:
        self._op = "update"
        self._payload = payload
        return self

    def eq(self, col: str, val: Any) -> _PublicFakeQuery:
        self._filters.append((col, val))
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> _PublicFakeQuery:
        return self

    def limit(self, *_args: Any, **_kwargs: Any) -> _PublicFakeQuery:
        return self

    def maybe_single(self) -> _PublicFakeQuery:
        self._single = True
        return self

    def execute(self) -> SimpleNamespace:
        rows = self._db.setdefault(self._table, [])

        if self._op == "insert":
            rec = dict(self._payload)
            rec.setdefault("id", str(uuid4()))
            rec.setdefault("started_at", datetime.now(timezone.utc).isoformat())
            rows.append(rec)
            return SimpleNamespace(data=[rec])

        if self._op == "upsert":
            items = self._payload if isinstance(self._payload, list) else [self._payload]
            rows.extend(dict(x) for x in items)
            return SimpleNamespace(data=items)

        matched = [
            r for r in rows if all(str(r.get(k)) == str(v) for k, v in self._filters)
        ]

        if self._op == "update":
            for r in matched:
                r.update(self._payload)
            return SimpleNamespace(data=matched)

        if self._single:
            return SimpleNamespace(data=matched[0] if matched else None)
        return SimpleNamespace(data=matched)


class _PublicFakeSupabase:
    def __init__(self, db: dict[str, list[dict[str, Any]]]) -> None:
        self.db = db

    def table(self, name: str) -> _PublicFakeQuery:
        return _PublicFakeQuery(self.db, name)


def test_public_quiz_flow_permissions_validation_and_no_email_leak() -> None:
    user_a = uuid4()
    user_b = uuid4()
    admin_id = uuid4()
    quiz_id = uuid4()
    empty_quiz_id = uuid4()
    incomplete_quiz_id = uuid4()
    q_id = uuid4()

    db: dict[str, list[dict[str, Any]]] = {
        "profiles": [
            {"id": str(user_a), "display_name": "Nguyễn Văn A", "email": "secret-a@example.com", "role": "user"},
            {"id": str(user_b), "display_name": "Trần Thị B", "email": "secret-b@example.com", "role": "user"},
            {"id": str(admin_id), "display_name": "Admin", "email": "admin@example.com", "role": "admin"},
        ],
        "quizzes": [
            {
                "id": str(quiz_id),
                "owner_id": str(user_a),
                "title": "Đề ôn thi SPQM",
                "description": "Bộ đề chất lượng",
                "subject_tag": "SPQM",
                "mode_default": "practice",
                "default_time_limit": None,
                "is_public": False,
                "published_at": None,
                "author_name": None,
                "updated_at": "2026-12-23T10:00:00Z",
                "questions": [{"id": str(q_id)}],
            },
            {
                "id": str(empty_quiz_id),
                "owner_id": str(user_a),
                "title": "Đề rỗng",
                "is_public": False,
                "updated_at": "2026-12-23T10:00:00Z",
            },
            {
                "id": str(incomplete_quiz_id),
                "owner_id": str(user_a),
                "title": "Đề thiếu đáp án",
                "is_public": False,
                "updated_at": "2026-12-23T10:00:00Z",
            },
        ],
        "questions": [
            {
                "id": str(q_id),
                "quiz_id": str(quiz_id),
                "order_index": 1,
                "question_type": "single_choice",
                "stem": "What is SQA?",
                "options": [
                    {"id": "A", "label": "A", "content": "Software Quality Assurance"},
                    {"id": "B", "label": "B", "content": "Simple Query API"},
                ],
                "correct_answers": ["A"],
                "explanation": "SQA stands for Software Quality Assurance.",
                "sub_questions": [],
            },
            {
                "id": str(uuid4()),
                "quiz_id": str(incomplete_quiz_id),
                "order_index": 1,
                "question_type": "short_answer",
                "stem": "Missing answer question",
                "options": [],
                "correct_answers": [],
                "sub_questions": [],
            },
        ],
        "attempts": [],
        "attempt_answers": [],
    }
    fake_sb = _PublicFakeSupabase(db)
    current_actor: dict[str, AuthenticatedUser] = {
        "user": AuthenticatedUser(user_id=user_a, email="secret-a@example.com")
    }

    app.dependency_overrides[get_current_user] = lambda: current_actor["user"]
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    rate_limiter.reset()

    try:
        client = TestClient(app)

        # 1. Không cho công khai bộ đề 0 câu hỏi hoặc thiếu đáp án -> 400
        r_empty = client.patch(f"/api/quizzes/{empty_quiz_id}/visibility", json={"is_public": True})
        assert r_empty.status_code == 400

        r_incomplete = client.patch(f"/api/quizzes/{incomplete_quiz_id}/visibility", json={"is_public": True})
        assert r_incomplete.status_code == 400

        # 2. User A bật is_public = true -> thành công & gắn author_name
        r_pub = client.patch(f"/api/quizzes/{quiz_id}/visibility", json={"is_public": True})
        assert r_pub.status_code == 200
        pub_data = r_pub.json()
        assert pub_data["is_public"] is True
        assert pub_data["author_name"] == "Nguyễn Văn A"
        assert pub_data["published_at"] is not None

        # 3. User B xem /api/quizzes/public -> không bao giờ lộ email
        current_actor["user"] = AuthenticatedUser(user_id=user_b, email="secret-b@example.com")
        r_list = client.get("/api/quizzes/public", params={"search": "SPQM"})
        assert r_list.status_code == 200
        list_body = r_list.json()
        assert list_body["total"] == 1
        assert list_body["items"][0]["author_name"] == "Nguyễn Văn A"
        assert "email" not in str(list_body).lower()
        assert "secret-a@example.com" not in str(list_body)

        # 4. User B có thể gọi /start và /submit trên bộ đề public của User A
        r_start = client.post(f"/api/quizzes/{quiz_id}/start", json={"mode": "exam"})
        assert r_start.status_code == 201
        attempt_id = r_start.json()["attempt_id"]
        assert "correct_answers" not in r_start.json()["questions"][0]

        r_submit = client.post(
            f"/api/attempts/{attempt_id}/submit",
            json={"answers": [{"question_id": str(q_id), "selected_answers": ["A"]}]},
        )
        assert r_submit.status_code == 200
        assert r_submit.json()["score"] == 100.0

        # 5. User B cố tắt is_public bộ đề của User A -> bị chặn 403
        r_forbid = client.patch(f"/api/quizzes/{quiz_id}/visibility", json={"is_public": False})
        assert r_forbid.status_code == 403

        # 6. Admin có thể gỡ công khai bộ đề vi phạm
        current_actor["user"] = AuthenticatedUser(user_id=admin_id, email="admin@example.com")
        r_unpub = client.patch(f"/api/admin/quizzes/{quiz_id}/unpublish")
        assert r_unpub.status_code == 200
        assert r_unpub.json()["is_public"] is False
    finally:
        app.dependency_overrides.clear()
        rate_limiter.reset()
