from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.main import app
from app.routers.battles import calculate_battle_points, grade_battle_answer

HOST_ID = UUID("11111111-1111-4111-8111-111111111111")
PLAYER_ID = UUID("22222222-2222-4222-8222-222222222222")
OTHER_ID = UUID("33333333-3333-4333-8333-333333333333")
QUIZ_ID = UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
Q1_ID = UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
Q2_ID = UUID("cccccccc-cccc-4ccc-8ccc-cccccccccccc")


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

    def maybe_single(self) -> _FakeQuery:
        self.single_mode = True
        return self

    def insert(self, payload: Any) -> _FakeQuery:
        self.op = "insert"
        self.payload = payload
        return self

    def update(self, payload: Any) -> _FakeQuery:
        self.op = "update"
        self.payload = payload
        return self

    def upsert(self, payload: Any, **_kwargs: Any) -> _FakeQuery:
        self.op = "upsert"
        self.payload = payload
        return self

    def delete(self) -> _FakeQuery:
        self.op = "delete"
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
            items = self.payload if isinstance(self.payload, list) else [self.payload]
            inserted: list[dict[str, Any]] = []
            for item in items:
                row = dict(item)
                row.setdefault("id", str(uuid4()))
                row.setdefault("created_at", datetime.now(timezone.utc).isoformat())
                rows.append(row)
                inserted.append(dict(row))
            return _FakeResponse(inserted)

        if self.op == "update":
            updated: list[dict[str, Any]] = []
            for r in rows:
                if self._matches(r):
                    r.update(self.payload)
                    updated.append(dict(r))
            return _FakeResponse(updated)

        if self.op == "upsert":
            row = dict(self.payload)
            if self.table_name == "battle_participants":
                existing = next(
                    (
                        r
                        for r in rows
                        if r["room_id"] == row["room_id"] and r["user_id"] == row["user_id"]
                    ),
                    None,
                )
                if existing:
                    existing.update(row)
                else:
                    row.setdefault("joined_at", datetime.now(timezone.utc).isoformat())
                    rows.append(row)
            else:
                rows.append(row)
            return _FakeResponse([row])

        if self.op == "delete":
            self.db.tables[self.table_name] = [r for r in rows if not self._matches(r)]
            return _FakeResponse([])

        return _FakeResponse(None)


class _FakeSupabase:
    def __init__(self) -> None:
        self.tables: dict[str, list[dict[str, Any]]] = {
            "quizzes": [
                {
                    "id": str(QUIZ_ID),
                    "owner_id": str(HOST_ID),
                    "title": "Đề SPQM Trắc Nghiệm",
                    "is_public": True,
                    "visibility": "public",
                }
            ],
            "questions": [
                {
                    "id": str(Q1_ID),
                    "quiz_id": str(QUIZ_ID),
                    "question_type": "single_choice",
                    "stem": "ISO 9001 thuộc nhóm tiêu chuẩn nào?",
                    "options": [
                        {"id": "A", "label": "A", "content": "Quản lý chất lượng"},
                        {"id": "B", "label": "B", "content": "An toàn thông tin"},
                    ],
                    "correct_answers": ["A"],
                    "explanation": "ISO 9001 là QMS.",
                },
                {
                    "id": str(Q2_ID),
                    "quiz_id": str(QUIZ_ID),
                    "question_type": "single_choice",
                    "stem": "CMMI có bao nhiêu mức trưởng thành?",
                    "options": [
                        {"id": "A", "label": "A", "content": "3"},
                        {"id": "B", "label": "B", "content": "5"},
                    ],
                    "correct_answers": ["B"],
                    "explanation": "CMMI có 5 mức.",
                },
            ],
            "profiles": [
                {"id": str(HOST_ID), "display_name": "Host An", "role": "user"},
                {"id": str(PLAYER_ID), "display_name": "Player Bình", "role": "user"},
                {"id": str(OTHER_ID), "display_name": "Player Cường", "role": "user"},
            ],
            "quiz_access_grants": [],
            "battle_rooms": [],
            "battle_participants": [],
            "battle_answers": [],
            "question_mnemonics": [],
            "mnemonic_upvotes": [],
        }

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self, name)


def _client_as(db: _FakeSupabase, user_id: UUID) -> TestClient:
    app.dependency_overrides[get_supabase_admin_client] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=user_id, email="u@example.com"
    )
    return TestClient(app)


def test_battle_points_speed_formula() -> None:
    assert calculate_battle_points(is_correct=False, time_taken_ms=1000, time_limit_sec=20) == 0
    assert calculate_battle_points(is_correct=True, time_taken_ms=0, time_limit_sec=20) == 1000
    assert calculate_battle_points(is_correct=True, time_taken_ms=20000, time_limit_sec=20) == 500
    mid = calculate_battle_points(is_correct=True, time_taken_ms=10000, time_limit_sec=20)
    assert 500 <= mid <= 1000


def test_battle_lifecycle_permissions_anti_cheat_and_scoring() -> None:
    db = _FakeSupabase()
    try:
        # 1. Host creates battle room
        host_client = _client_as(db, HOST_ID)
        create_resp = host_client.post(
            "/api/battles",
            json={"quiz_id": str(QUIZ_ID), "question_count": 2, "time_per_question_sec": 20},
        )
        assert create_resp.status_code == 201
        room_code = create_resp.json()["room_code"]
        assert len(room_code) == 6

        # 2. Player joins battle room
        player_client = _client_as(db, PLAYER_ID)
        join_resp = player_client.post("/api/battles/join", json={"room_code": room_code})
        assert join_resp.status_code == 200

        # 3. Non-host cannot start or next (403)
        assert player_client.post(f"/api/battles/{room_code}/start").status_code == 403
        assert player_client.post(f"/api/battles/{room_code}/next").status_code == 403

        # 4. Host starts room -> GET hides correct_answers
        host_client = _client_as(db, HOST_ID)
        start_resp = host_client.post(f"/api/battles/{room_code}/start")
        assert start_resp.status_code == 200

        player_client = _client_as(db, PLAYER_ID)
        state_resp = player_client.get(f"/api/battles/{room_code}")
        assert state_resp.status_code == 200
        state_json = state_resp.json()
        assert state_json["status"] == "in_progress"
        current_q = state_json["current_question"]
        assert current_q is not None
        assert "correct_answers" not in current_q
        assert "explanation" not in current_q

        # 5. Player answers correctly -> 500..1000 points; duplicate submission blocked (409)
        qid = current_q["id"]
        correct_opt = "A" if qid == str(Q1_ID) else "B"
        ans_resp = player_client.post(
            f"/api/battles/{room_code}/answer",
            json={"question_id": qid, "selected_answer": correct_opt},
        )
        assert ans_resp.status_code == 200
        ans_body = ans_resp.json()
        assert ans_body["is_correct"] is True
        assert 500 <= ans_body["points_earned"] <= 1000
        assert ans_body["total_score"] == ans_body["points_earned"]

        dup_resp = player_client.post(
            f"/api/battles/{room_code}/answer",
            json={"question_id": qid, "selected_answer": correct_opt},
        )
        assert dup_resp.status_code == 409
    finally:
        app.dependency_overrides.clear()


def test_mnemonics_create_toggle_upvote_and_delete_permission() -> None:
    db = _FakeSupabase()
    try:
        # 1. Player creates mnemonic on public quiz question
        player_client = _client_as(db, PLAYER_ID)
        create_resp = player_client.post(
            f"/api/questions/{Q1_ID}/mnemonics",
            json={"content": "Nhớ nhanh: 9001 = 9 điểm Chất lượng (QMS)!"},
        )
        assert create_resp.status_code == 201
        m_id = create_resp.json()["id"]
        assert create_resp.json()["author_name"] == "Player Bình"
        assert create_resp.json()["upvotes_count"] == 0

        # 2. Another user toggles upvote ON (+1) then OFF (-1)
        other_client = _client_as(db, OTHER_ID)
        up_on = other_client.post(f"/api/mnemonics/{m_id}/upvote")
        assert up_on.status_code == 200
        assert up_on.json()["has_upvoted"] is True
        assert up_on.json()["upvotes_count"] == 1

        up_off = other_client.post(f"/api/mnemonics/{m_id}/upvote")
        assert up_off.status_code == 200
        assert up_off.json()["has_upvoted"] is False
        assert up_off.json()["upvotes_count"] == 0

        # 3. Other non-admin user cannot delete Player's mnemonic (403)
        del_forbid = other_client.delete(f"/api/mnemonics/{m_id}")
        assert del_forbid.status_code == 403

        # 4. Author can delete own mnemonic (200)
        player_client = _client_as(db, PLAYER_ID)
        del_ok = player_client.delete(f"/api/mnemonics/{m_id}")
        assert del_ok.status_code == 200
        assert del_ok.json()["deleted"] is True
    finally:
        app.dependency_overrides.clear()


def test_battle_mixed_question_types_excludes_long_answer_and_grades_tier1() -> None:
    # 1. Pure Tier-1 grading tests (0 Gemini calls)
    assert (
        grade_battle_answer(
            question_type="multiple_choice",
            selected_answer=["C", "A"],
            correct_answers=["A", "C"],
        )
        is True
    )
    assert (
        grade_battle_answer(
            question_type="multiple_choice",
            selected_answer=["A"],
            correct_answers=["A", "C"],
        )
        is False
    )
    assert (
        grade_battle_answer(
            question_type="short_answer",
            selected_answer="  iso 9001! ",
            correct_answers=["ISO 9001; Quality Management"],
        )
        is True
    )
    assert (
        grade_battle_answer(
            question_type="short_answer",
            selected_answer="waterfall",  # 1-char typo tolerance for >=6 chars
            correct_answers=["Waterfal"],
        )
        is True
    )

    # 2. Room creation with mixed types automatically excludes long_answer
    db = _FakeSupabase()
    q_multi_id = UUID("dddddddd-dddd-4ddd-8ddd-dddddddddddd")
    q_short_id = UUID("eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee")
    q_long_id = UUID("ffffffff-ffff-4fff-8fff-ffffffffffff")

    db.tables["questions"].extend(
        [
            {
                "id": str(q_multi_id),
                "quiz_id": str(QUIZ_ID),
                "question_type": "multiple_choice",
                "stem": "Chọn các nguyên tắc Agile:",
                "options": [
                    {"id": "A", "label": "A", "content": "Phản hồi sớm"},
                    {"id": "B", "label": "B", "content": "Tài liệu cứng nhắc"},
                    {"id": "C", "label": "C", "content": "Thích ứng thay đổi"},
                ],
                "correct_answers": ["A", "C"],
            },
            {
                "id": str(q_short_id),
                "quiz_id": str(QUIZ_ID),
                "question_type": "short_answer",
                "stem": "Tên mô hình phát triển theo tuần tự tuyến tính?",
                "options": [],
                "correct_answers": ["Waterfall | Thác nước"],
            },
            {
                "id": str(q_long_id),
                "quiz_id": str(QUIZ_ID),
                "question_type": "long_answer",
                "stem": "Phân tích tình huống triển khai ISO 9001.",
                "options": [],
                "correct_answers": ["Bài luận dài..."],
            },
        ]
    )

    try:
        host_client = _client_as(db, HOST_ID)
        resp = host_client.post(
            "/api/battles",
            json={
                "quiz_id": str(QUIZ_ID),
                "question_count": 10,
                "time_per_question_sec": 25,
                "question_types": [
                    "single_choice",
                    "multi_select",
                    "short_answer",
                    "long_answer",
                ],
            },
        )
        assert resp.status_code == 201
        body = resp.json()
        # 2 single_choice + 1 multiple_choice + 1 short_answer = 4 (long_answer excluded!)
        assert body["total_questions"] == 4
        room_row = db.tables["battle_rooms"][-1]
        assert str(q_long_id) not in room_row["question_ids"]
        assert str(q_multi_id) in room_row["question_ids"]
        assert str(q_short_id) in room_row["question_ids"]
    finally:
        app.dependency_overrides.clear()
