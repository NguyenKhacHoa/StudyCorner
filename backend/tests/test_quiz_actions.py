from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.main import app
from app.routers.quiz_actions import _get_gemini_client
from app.services.grading_service import (
    grade_attempt,
    is_answer_correct,
    normalize_short_answer,
)


class _FakeQuery:
    def __init__(self, db: dict[str, list[dict[str, Any]]], table: str) -> None:
        self._db = db
        self._table = table
        self._filters: list[tuple[str, Any]] = []
        self._mode = "select"
        self._payload: Any = None
        self._single = False
        self._maybe_single = False
        self._limit: int | None = None

    def select(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        if self._mode == "select":
            self._mode = "select"
        return self

    def insert(self, payload: Any) -> _FakeQuery:
        self._mode = "insert"
        self._payload = payload
        return self

    def update(self, payload: dict[str, Any]) -> _FakeQuery:
        self._mode = "update"
        self._payload = payload
        return self

    def upsert(self, payload: Any, **_kwargs: Any) -> _FakeQuery:
        self._mode = "upsert"
        self._payload = payload
        return self

    def eq(self, col: str, val: Any) -> _FakeQuery:
        self._filters.append((col, val))
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        return self

    def limit(self, n: int) -> _FakeQuery:
        self._limit = n
        return self

    def single(self) -> _FakeQuery:
        self._single = True
        return self

    def maybe_single(self) -> _FakeQuery:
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
            return SimpleNamespace(data=inserted[0] if self._single else inserted)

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
            return SimpleNamespace(data=updated[0] if (self._single and updated) else updated)

        matched = [row for row in rows if self._matches(row)]
        if self._limit is not None:
            matched = matched[: self._limit]
        if self._maybe_single or self._single:
            return SimpleNamespace(data=matched[0] if matched else None)
        return SimpleNamespace(data=matched)


class _FakeStorageBucket:
    def create_signed_url(self, path: str, ttl: int) -> dict[str, str]:
        return {"signedUrl": f"https://signed.local/{path}?ttl={ttl}"}


class _FakeStorage:
    def from_(self, _bucket: str) -> _FakeStorageBucket:
        return _FakeStorageBucket()


class _FakeSupabase:
    def __init__(self, db: dict[str, list[dict[str, Any]]]) -> None:
        self.db = db
        self.storage = _FakeStorage()

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self.db, name)


class _StubGeminiExplain:
    def __init__(self, text: str = "Lời giải AI: $(x^2)' = 2x$.") -> None:
        self.calls = 0
        self.text = text

    def generate_explanation(self, **_kwargs: Any) -> tuple[str, int, int, int]:
        self.calls += 1
        return self.text, 50, 30, 80


def test_grading_service_single_multiple_and_short_answer() -> None:
    # Single choice
    assert is_answer_correct("single_choice", ["A"], ["A"]) is True
    assert is_answer_correct("single_choice", ["A"], ["B"]) is False
    assert is_answer_correct("single_choice", ["A"], ["A", "B"]) is False

    # Multiple choice: exact set match regardless of order
    assert is_answer_correct("multiple_choice", ["A", "C"], ["C", "A"]) is True
    assert is_answer_correct("multiple_choice", ["A", "C"], ["A"]) is False
    assert is_answer_correct("multiple_choice", ["A", "C"], ["A", "B", "C"]) is False

    # Short & long answer: trim + case-insensitive + edge punctuation normalization
    assert normalize_short_answer(": ISO 9000 defines quality management.") == "iso 9000 defines quality management"
    assert is_answer_correct(
        "short_answer",
        ["ISO 9000 defines quality management."],
        [": ISO 9000 defines quality management"],
    ) is True
    assert is_answer_correct(
        "short_answer",
        ["Verification checks building right; validation checks right product"],
        ["verification checks building right; validation checks right product."],
    ) is True
    assert is_answer_correct(
        "short_answer",
        ["ISO 9000 defines quality management"],
        ["ISO 27001 defines information security"],
    ) is False
    assert is_answer_correct("short_answer", ["42", "bốn mươi hai"], ["  Bốn   mươi hai "]) is True
    assert is_answer_correct("short_answer", ["42"], ["43"]) is False
    assert is_answer_correct("long_answer", ["A structured set of activities"], ["  a structured   set of activities "]) is True
    assert is_answer_correct("long_answer", ["A structured set of activities"], ["Something else"]) is False

    q1_id = str(uuid4())
    q2_id = str(uuid4())
    summary = grade_attempt(
        [
            {"id": q1_id, "question_type": "single_choice", "correct_answers": ["A"], "explanation": "Exp 1"},
            {"id": q2_id, "question_type": "multiple_choice", "correct_answers": ["A", "C"], "explanation": None},
        ],
        {q1_id: ["A"], q2_id: ["A"]},
    )
    assert summary.total_questions == 2
    assert summary.correct_count == 1
    assert summary.score == 50.0
    assert summary.results[0].is_correct is True
    assert summary.results[1].is_correct is False


def test_exam_mode_start_strips_correct_answers_and_explanation() -> None:
    user_id = uuid4()
    quiz_id = uuid4()
    q1_id = uuid4()

    fake_sb = _FakeSupabase(
        {
            "quizzes": [
                {
                    "id": str(quiz_id),
                    "owner_id": str(user_id),
                    "title": "Đề thi Toán",
                    "is_public": False,
                    "default_time_limit": 900,
                }
            ],
            "questions": [
                {
                    "id": str(q1_id),
                    "quiz_id": str(quiz_id),
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "Đạo hàm của $x^2$?",
                    "options": [
                        {"id": "A", "label": "A", "content": "$2x$"},
                        {"id": "B", "label": "B", "content": "$x$"},
                    ],
                    "correct_answers": ["A"],
                    "explanation": "Bí mật không được lộ ở Exam Mode",
                    "image_url": None,
                    "source_page": 1,
                }
            ],
            "attempts": [],
        }
    )

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user_id=user_id)
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    try:
        client = TestClient(app)
        resp = client.post(f"/api/quizzes/{quiz_id}/start", json={"mode": "exam"})
        assert resp.status_code == 201
        data = resp.json()
        assert data["mode"] == "exam"
        assert len(data["questions"]) == 1
        assert "correct_answers" not in data["questions"][0]
        assert "explanation" not in data["questions"][0]
    finally:
        app.dependency_overrides.clear()


def test_submit_attempt_grades_server_side_and_saves_answers() -> None:
    user_id = uuid4()
    quiz_id = uuid4()
    attempt_id = uuid4()
    q1_id = uuid4()
    q2_id = uuid4()

    fake_sb = _FakeSupabase(
        {
            "attempts": [
                {
                    "id": str(attempt_id),
                    "quiz_id": str(quiz_id),
                    "user_id": str(user_id),
                    "mode": "exam",
                    "status": "in_progress",
                    "total_questions": 2,
                    "started_at": datetime.now(timezone.utc).isoformat(),
                }
            ],
            "questions": [
                {
                    "id": str(q1_id),
                    "quiz_id": str(quiz_id),
                    "order_index": 1,
                    "question_type": "single_choice",
                    "correct_answers": ["A"],
                    "explanation": "Vì $(x^2)' = 2x$",
                },
                {
                    "id": str(q2_id),
                    "quiz_id": str(quiz_id),
                    "order_index": 2,
                    "question_type": "multiple_choice",
                    "correct_answers": ["B", "D"],
                    "explanation": None,
                },
            ],
            "attempt_answers": [],
        }
    )

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user_id=user_id)
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    try:
        client = TestClient(app)
        resp = client.post(
            f"/api/attempts/{attempt_id}/submit",
            json={
                "answers": [
                    {"question_id": str(q1_id), "selected_answers": ["A"]},
                    {"question_id": str(q2_id), "selected_answers": ["D", "B"]},
                ]
            },
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["score"] == 100.0
        assert body["correct_count"] == 2
        assert len(fake_sb.db["attempt_answers"]) == 2
        assert fake_sb.db["attempts"][0]["status"] == "submitted"
    finally:
        app.dependency_overrides.clear()


def test_explain_question_cache_hit_and_cache_miss() -> None:
    user_id = uuid4()
    quiz_id = uuid4()
    q_cached_id = uuid4()
    q_miss_id = uuid4()

    fake_sb = _FakeSupabase(
        {
            "quizzes": [
                {"id": str(quiz_id), "owner_id": str(user_id), "is_public": False}
            ],
            "questions": [
                {
                    "id": str(q_cached_id),
                    "quiz_id": str(quiz_id),
                    "question_type": "single_choice",
                    "stem": "Câu đã có cache",
                    "options": [],
                    "correct_answers": ["A"],
                    "explanation": "Lời giải đã lưu sẵn trong DB",
                },
                {
                    "id": str(q_miss_id),
                    "quiz_id": str(quiz_id),
                    "question_type": "single_choice",
                    "stem": "Câu chưa có cache",
                    "options": [{"id": "A", "label": "A", "content": "$2x$"}],
                    "correct_answers": ["A"],
                    "explanation": None,
                },
            ],
            "attempts": [],
        }
    )
    stub_gemini = _StubGeminiExplain("Lời giải mới từ Gemini")

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user_id=user_id)
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    app.dependency_overrides[_get_gemini_client] = lambda: stub_gemini
    try:
        client = TestClient(app)

        # Cache HIT: không gọi Gemini
        hit_resp = client.post(f"/api/questions/{q_cached_id}/explain")
        assert hit_resp.status_code == 200
        assert hit_resp.json()["cached"] is True
        assert hit_resp.json()["explanation"] == "Lời giải đã lưu sẵn trong DB"
        assert stub_gemini.calls == 0

        # Cache MISS: gọi Gemini 1 lần và lưu vào DB
        miss_resp = client.post(f"/api/questions/{q_miss_id}/explain")
        assert miss_resp.status_code == 200
        assert miss_resp.json()["cached"] is False
        assert miss_resp.json()["explanation"] == "Lời giải mới từ Gemini"
        assert stub_gemini.calls == 1

        # Gọi lần 2 cho cùng câu hỏi -> giờ đã là Cache HIT
        second_resp = client.post(f"/api/questions/{q_miss_id}/explain")
        assert second_resp.status_code == 200
        assert second_resp.json()["cached"] is True
        assert stub_gemini.calls == 1
    finally:
        app.dependency_overrides.clear()


def test_start_quiz_filters_by_question_types_limit_and_preserves_exam_security() -> None:
    user_id = uuid4()
    quiz_id = uuid4()
    q_sc1 = uuid4()
    q_sc2 = uuid4()
    q_short = uuid4()
    q_long1 = uuid4()
    q_long2 = uuid4()

    fake_sb = _FakeSupabase(
        {
            "quizzes": [
                {
                    "id": str(quiz_id),
                    "owner_id": str(user_id),
                    "title": "Mixed Types Quiz",
                    "is_public": False,
                    "default_time_limit": None,
                }
            ],
            "questions": [
                {
                    "id": str(q_sc1),
                    "quiz_id": str(quiz_id),
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "SC 1",
                    "options": [
                        {"id": "A", "label": "A", "content": "Opt A"},
                        {"id": "B", "label": "B", "content": "Opt B"},
                    ],
                    "correct_answers": ["A"],
                    "explanation": "Exp SC 1",
                    "image_url": None,
                    "source_page": 1,
                },
                {
                    "id": str(q_sc2),
                    "quiz_id": str(quiz_id),
                    "order_index": 2,
                    "question_type": "single_choice",
                    "stem": "SC 2",
                    "options": [
                        {"id": "A", "label": "A", "content": "Opt A"},
                        {"id": "B", "label": "B", "content": "Opt B"},
                    ],
                    "correct_answers": ["B"],
                    "explanation": "Exp SC 2",
                    "image_url": None,
                    "source_page": 1,
                },
                {
                    "id": str(q_short),
                    "quiz_id": str(quiz_id),
                    "order_index": 3,
                    "question_type": "short_answer",
                    "stem": "Short 1",
                    "options": [],
                    "correct_answers": ["42"],
                    "explanation": "Exp Short",
                    "image_url": None,
                    "source_page": 2,
                },
                {
                    "id": str(q_long1),
                    "quiz_id": str(quiz_id),
                    "order_index": 4,
                    "question_type": "long_answer",
                    "stem": "Long 1",
                    "options": [],
                    "correct_answers": ["Detailed answer 1"],
                    "explanation": "Exp Long 1",
                    "image_url": None,
                    "source_page": 3,
                },
                {
                    "id": str(q_long2),
                    "quiz_id": str(quiz_id),
                    "order_index": 5,
                    "question_type": "long_answer",
                    "stem": "Long 2",
                    "options": [],
                    "correct_answers": ["Detailed answer 2"],
                    "explanation": "Exp Long 2",
                    "image_url": None,
                    "source_page": 3,
                },
            ],
            "attempts": [],
        }
    )

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user_id=user_id)
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    try:
        client = TestClient(app)

        # 1. Chọn 1 loại (chỉ long_answer) -> chỉ trả long_answer
        only_long = client.post(
            f"/api/quizzes/{quiz_id}/start",
            json={"mode": "practice", "question_types": ["long_answer"]},
        )
        assert only_long.status_code == 201, only_long.text
        body1 = only_long.json()
        assert body1["total_questions"] == 2
        assert all(q["question_type"] == "long_answer" for q in body1["questions"])

        # 2. Chọn kết hợp 2 loại (single_choice + short_answer) + question_limit=2
        combo = client.post(
            f"/api/quizzes/{quiz_id}/start",
            json={
                "mode": "practice",
                "question_types": ["single_choice", "short_answer"],
                "shuffle_questions": True,
                "shuffle_options": True,
                "question_limit": 2,
            },
        )
        assert combo.status_code == 201, combo.text
        body2 = combo.json()
        assert body2["total_questions"] == 2
        assert len(body2["questions"]) == 2
        assert all(
            q["question_type"] in ("single_choice", "short_answer")
            for q in body2["questions"]
        )

        # 3. Chọn loại không có câu nào (true_false) -> 400
        empty_type = client.post(
            f"/api/quizzes/{quiz_id}/start",
            json={"mode": "practice", "question_types": ["true_false"]},
        )
        assert empty_type.status_code == 400

        # 4. Exam Mode kèm question_types vẫn ẩn hoàn toàn correct_answers và explanation
        exam_filtered = client.post(
            f"/api/quizzes/{quiz_id}/start",
            json={"mode": "exam", "question_types": ["single_choice", "long_answer"]},
        )
        assert exam_filtered.status_code == 201, exam_filtered.text
        body4 = exam_filtered.json()
        assert body4["total_questions"] == 4
        for q in body4["questions"]:
            assert "correct_answers" not in q
            assert "explanation" not in q
    finally:
        app.dependency_overrides.clear()
