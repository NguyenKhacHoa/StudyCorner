from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.rate_limit import rate_limiter
from app.core.supabase_client import get_supabase_admin_client
from app.main import app
from app.routers.quiz_actions import _get_gemini_client
from app.services.gemini_client import GeminiClient


class _Wave1FakeQuery:
    def __init__(self, db: dict[str, list[dict[str, Any]]], table: str) -> None:
        self._db = db
        self._table = table
        self._filters: list[tuple[str, Any]] = []
        self._single = False
        self._op = "select"
        self._payload: Any = None

    def select(self, *_args: Any, **_kwargs: Any) -> _Wave1FakeQuery:
        self._op = "select"
        return self

    def update(self, payload: dict[str, Any]) -> _Wave1FakeQuery:
        self._op = "update"
        self._payload = payload
        return self

    def upsert(self, payload: dict[str, Any], **_kwargs: Any) -> _Wave1FakeQuery:
        self._op = "upsert"
        self._payload = payload
        return self

    def eq(self, col: str, val: Any) -> _Wave1FakeQuery:
        self._filters.append((col, val))
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> _Wave1FakeQuery:
        return self

    def limit(self, *_args: Any, **_kwargs: Any) -> _Wave1FakeQuery:
        return self

    def maybe_single(self) -> _Wave1FakeQuery:
        self._single = True
        return self

    def execute(self) -> SimpleNamespace:
        rows = self._db.setdefault(self._table, [])

        if self._op == "upsert":
            rec = dict(self._payload)
            replaced = False
            for idx, existing in enumerate(rows):
                if (
                    str(existing.get("user_id")) == str(rec.get("user_id"))
                    and str(existing.get("question_id")) == str(rec.get("question_id"))
                ):
                    rows[idx] = rec
                    replaced = True
                    break
            if not replaced:
                rows.append(rec)
            return SimpleNamespace(data=[rec])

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


class _Wave1FakeSupabase:
    def __init__(self, db: dict[str, list[dict[str, Any]]]) -> None:
        self.db = db

    def table(self, name: str) -> _Wave1FakeQuery:
        return _Wave1FakeQuery(self.db, name)


def test_explain_uses_db_cache_on_second_call_without_calling_gemini_or_rate_limit() -> None:
    user_id = uuid4()
    quiz_id = uuid4()
    q_id = uuid4()

    db: dict[str, list[dict[str, Any]]] = {
        "quizzes": [{"id": str(quiz_id), "owner_id": str(user_id), "is_public": False}],
        "questions": [
            {
                "id": str(q_id),
                "quiz_id": str(quiz_id),
                "question_type": "single_choice",
                "stem": "What is SQA?",
                "options": [{"id": "A", "label": "A", "content": "Software Quality Assurance"}],
                "correct_answers": ["A"],
                "explanation": None,
                "ai_explanation": None,
            }
        ],
        "attempts": [],
    }
    fake_sb = _Wave1FakeSupabase(db)

    calls = {"count": 0}

    class _CountingGemini:
        def generate_explanation(self, **_kw: Any) -> tuple[str, int, int, int]:
            calls["count"] += 1
            return "SQA là đảm bảo chất lượng phần mềm.", 10, 20, 30

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user_id=user_id)
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    app.dependency_overrides[_get_gemini_client] = lambda: _CountingGemini()
    rate_limiter.reset()
    try:
        client = TestClient(app)

        # Lần 1: chưa có cache -> gọi Gemini (cached=False) và lưu ai_explanation vào DB
        r1 = client.post(f"/api/questions/{q_id}/explain")
        assert r1.status_code == 200
        assert r1.json()["cached"] is False
        assert calls["count"] == 1
        assert db["questions"][0]["ai_explanation"] == "SQA là đảm bảo chất lượng phần mềm."

        # Lần 2..20: đọc thẳng từ DB cache -> 0 lần gọi Gemini, không bị dính rate limit 15/min!
        for _ in range(18):
            r_cached = client.post(f"/api/questions/{q_id}/explain")
            assert r_cached.status_code == 200
            assert r_cached.json()["cached"] is True
        assert calls["count"] == 1
    finally:
        app.dependency_overrides.clear()
        rate_limiter.reset()


def test_annotations_upsert_and_strict_user_isolation() -> None:
    user_a = uuid4()
    user_b = uuid4()
    public_quiz_id = uuid4()
    private_quiz_id = uuid4()
    q_public = uuid4()
    q_private = uuid4()

    db: dict[str, list[dict[str, Any]]] = {
        "quizzes": [
            {"id": str(public_quiz_id), "owner_id": str(user_a), "title": "Public Quiz", "is_public": True},
            {"id": str(private_quiz_id), "owner_id": str(user_a), "title": "Private Quiz", "is_public": False},
        ],
        "questions": [
            {"id": str(q_public), "quiz_id": str(public_quiz_id), "order_index": 1, "question_type": "short_answer", "stem": "Public Q"},
            {"id": str(q_private), "quiz_id": str(private_quiz_id), "order_index": 1, "question_type": "short_answer", "stem": "Private Q"},
        ],
        "user_question_annotations": [],
    }
    fake_sb = _Wave1FakeSupabase(db)
    actor = {"user": AuthenticatedUser(user_id=user_a)}

    app.dependency_overrides[get_current_user] = lambda: actor["user"]
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    try:
        client = TestClient(app)

        # User A đánh dấu câu tủ + ghi chú riêng
        r_put = client.put(
            f"/api/questions/{q_public}/annotation",
            json={"is_bookmarked": True, "note": "Ghi chú bí mật của User A"},
        )
        assert r_put.status_code == 200
        assert r_put.json()["is_bookmarked"] is True
        assert r_put.json()["note"] == "Ghi chú bí mật của User A"

        # User A xem /api/bookmarks -> thấy câu tủ của mình
        r_bm_a = client.get("/api/bookmarks")
        assert r_bm_a.status_code == 200
        assert r_bm_a.json()["total"] == 1

        # User B đọc annotations trên cùng bộ đề public -> KHÔNG thấy ghi chú của User A
        actor["user"] = AuthenticatedUser(user_id=user_b)
        r_ann_b = client.get(f"/api/quizzes/{public_quiz_id}/annotations")
        assert r_ann_b.status_code == 200
        assert r_ann_b.json()["items"] == []

        # User B cố ghi chú vào bộ đề private của User A -> 403
        r_priv = client.put(
            f"/api/questions/{q_private}/annotation",
            json={"is_bookmarked": True},
        )
        assert r_priv.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_gemini_client_retries_429_with_exponential_backoff() -> None:
    attempts = {"n": 0}
    sleeps: list[float] = []

    class _Transient429(Exception):
        status_code = 429

    class _FakeModels:
        def generate_content(self, **_kw: Any) -> Any:
            attempts["n"] += 1
            if attempts["n"] <= 2:
                raise _Transient429("429 RESOURCE_EXHAUSTED")
            return SimpleNamespace(
                text="## Khái niệm trọng tâm\n- SQA",
                usage_metadata=SimpleNamespace(
                    prompt_token_count=10,
                    candidates_token_count=20,
                    total_token_count=30,
                ),
            )

    fake_sdk = SimpleNamespace(models=_FakeModels())
    client = GeminiClient(
        api_key="fake-key",
        model="gemini-3.5-flash-lite",
        client=fake_sdk,
        max_rate_limit_retries=2,
        base_backoff_seconds=0.5,
        sleep_fn=sleeps.append,
    )

    md, _, _, total = client.generate_cheat_sheet(
        title="SPQM",
        content_text="Software Quality Assurance content",
    )
    assert "Khái niệm trọng tâm" in md
    assert total == 30
    assert attempts["n"] == 3
    assert sleeps == [0.5, 1.0]
