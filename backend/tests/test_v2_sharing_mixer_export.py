from __future__ import annotations

from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.main import app

USER_A = UUID("11111111-1111-4111-8111-111111111111")
USER_B = UUID("22222222-2222-4222-8222-222222222222")
QUIZ_1 = UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
QUIZ_2 = UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
QUIZ_PRIVATE_B = UUID("cccccccc-cccc-4ccc-8ccc-cccccccccccc")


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
        self.order_col: str | None = None
        self.order_desc = False

    def select(self, *_args: Any, **_kwargs: Any) -> _FakeQuery:
        self.op = "select"
        return self

    def eq(self, col: str, val: Any) -> _FakeQuery:
        self.filters.append((col, val))
        return self

    def order(self, col: str, desc: bool = False) -> _FakeQuery:
        self.order_col = col
        self.order_desc = desc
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

    def _matches(self, row: dict[str, Any]) -> bool:
        for col, val in self.filters:
            if str(row.get(col)) != str(val):
                return False
        return True

    def execute(self) -> _FakeResponse:
        rows = self.db.tables[self.table_name]
        if self.op == "select":
            matched = [dict(r) for r in rows if self._matches(r)]
            if self.order_col:
                matched.sort(
                    key=lambda r: r.get(self.order_col) or 0,
                    reverse=self.order_desc,
                )
            if self.single_mode:
                return _FakeResponse(matched[0] if matched else None)
            return _FakeResponse(matched)

        if self.op == "insert":
            items = self.payload if isinstance(self.payload, list) else [self.payload]
            inserted: list[dict[str, Any]] = []
            for item in items:
                row = dict(item)
                row.setdefault("id", str(uuid4()))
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
            if self.table_name == "quiz_access_grants":
                existing = next(
                    (
                        r
                        for r in rows
                        if r["user_id"] == row["user_id"] and r["quiz_id"] == row["quiz_id"]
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
        self.tables: dict[str, list[dict[str, Any]]] = {
            "quizzes": [
                {
                    "id": str(QUIZ_1),
                    "owner_id": str(USER_A),
                    "title": "Đề SPQM Chương 1",
                    "subject_tag": "SPQM",
                    "author_name": "Nguyễn Văn A",
                    "is_public": False,
                    "visibility": "unlisted",
                    "share_code": "SPQM7K",
                },
                {
                    "id": str(QUIZ_2),
                    "owner_id": str(USER_A),
                    "title": "Đề SPQM Chương 2",
                    "subject_tag": "SPQM",
                    "author_name": "Nguyễn Văn A",
                    "is_public": True,
                    "visibility": "public",
                    "share_code": "SPQM8M",
                },
                {
                    "id": str(QUIZ_PRIVATE_B),
                    "owner_id": str(USER_B),
                    "title": "Đề Riêng Tư Của B",
                    "subject_tag": "Private",
                    "author_name": "Trần Văn B",
                    "is_public": False,
                    "visibility": "private",
                    "share_code": "PRIV99",
                },
            ],
            "questions": [
                {
                    "id": str(uuid4()),
                    "quiz_id": str(QUIZ_1),
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "ISO 9001 tập trung vào điều gì?",
                    "context_text": None,
                    "sub_questions": [],
                    "options": [
                        {"id": "A", "label": "A", "content": "Quản lý chất lượng"},
                        {"id": "B", "label": "B", "content": "Quản lý nhân sự"},
                    ],
                    "correct_answers": ["A"],
                    "explanation": "ISO 9001 là tiêu chuẩn hệ thống quản lý chất lượng.",
                    "ai_explanation": None,
                },
                {
                    "id": str(uuid4()),
                    "quiz_id": str(QUIZ_1),
                    "order_index": 2,
                    "question_type": "short_answer",
                    "stem": "Viết tắt của CMMI là gì?",
                    "context_text": None,
                    "sub_questions": [],
                    "options": [],
                    "correct_answers": ["Capability Maturity Model Integration"],
                    "explanation": "Mô hình tích hợp năng lực trưởng thành.",
                    "ai_explanation": None,
                },
                {
                    "id": str(uuid4()),
                    "quiz_id": str(QUIZ_2),
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "Scrum có mấy sự kiện chính?",
                    "context_text": None,
                    "sub_questions": [],
                    "options": [
                        {"id": "A", "label": "A", "content": "4"},
                        {"id": "B", "label": "B", "content": "5"},
                    ],
                    "correct_answers": ["B"],
                    "explanation": "Sprint và 4 sự kiện bên trong.",
                    "ai_explanation": None,
                },
                {
                    "id": str(uuid4()),
                    "quiz_id": str(QUIZ_PRIVATE_B),
                    "order_index": 1,
                    "question_type": "short_answer",
                    "stem": "Câu hỏi bí mật của B",
                    "context_text": None,
                    "sub_questions": [],
                    "options": [],
                    "correct_answers": ["Secret"],
                    "explanation": None,
                    "ai_explanation": None,
                },
            ],
            "quiz_access_grants": [],
            "profiles": [
                {"id": str(USER_A), "full_name": "Nguyễn Văn A", "role": "user"},
                {"id": str(USER_B), "full_name": "Trần Văn B", "role": "user"},
            ],
        }

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self, name)


def _make_client(db: _FakeSupabase, current_user_id: UUID) -> TestClient:
    app.dependency_overrides[get_supabase_admin_client] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=current_user_id,
        email="user@example.com",
    )
    return TestClient(app)


def test_join_unlisted_quiz_valid_and_invalid_share_code() -> None:
    db = _FakeSupabase()
    client = _make_client(db, USER_B)
    try:
        # 1. Join unlisted quiz with valid share code (case-insensitive)
        ok_resp = client.post("/api/quizzes/join", json={"share_code": "spqm7k"})
        assert ok_resp.status_code == 200
        body = ok_resp.json()
        assert body["quiz_id"] == str(QUIZ_1)
        assert body["visibility"] == "unlisted"
        assert len(db.tables["quiz_access_grants"]) == 1
        assert db.tables["quiz_access_grants"][0]["user_id"] == str(USER_B)

        # 2. Invalid share code -> 404
        bad_resp = client.post("/api/quizzes/join", json={"share_code": "ZZZZ99"})
        assert bad_resp.status_code == 404

        # 3. Private quiz share code -> 404 (cannot bypass private)
        priv_resp = client.post("/api/quizzes/join", json={"share_code": "PRIV99"})
        assert priv_resp.status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_regenerate_share_code_owner_only() -> None:
    db = _FakeSupabase()
    # Non-owner forbidden
    client_b = _make_client(db, USER_B)
    try:
        resp_forbidden = client_b.post(f"/api/quizzes/{QUIZ_1}/share-code/regenerate")
        assert resp_forbidden.status_code == 403
    finally:
        app.dependency_overrides.clear()

    # Owner succeeds with 6-char readable code
    client_a = _make_client(db, USER_A)
    try:
        resp_ok = client_a.post(f"/api/quizzes/{QUIZ_1}/share-code/regenerate")
        assert resp_ok.status_code == 200
        new_code = resp_ok.json()["share_code"]
        assert len(new_code) == 6
        assert all(ch not in "0O1I" for ch in new_code)
    finally:
        app.dependency_overrides.clear()


def test_mix_two_quizzes_and_block_unauthorized_source() -> None:
    db = _FakeSupabase()
    client = _make_client(db, USER_A)
    try:
        # 1. Mix 2 authorized quizzes (2 from QUIZ_1 + 1 from QUIZ_2 = 3 questions)
        mix_resp = client.post(
            "/api/quizzes/mix",
            json={
                "title": "Đề Tổng Hợp Cuối Kỳ",
                "sources": [
                    {"quiz_id": str(QUIZ_1), "count": 2},
                    {"quiz_id": str(QUIZ_2), "count": 1},
                ],
            },
        )
        assert mix_resp.status_code == 201
        data = mix_resp.json()
        assert data["total_questions"] == 3
        assert data["source_count"] == 2

        created_quiz = next(q for q in db.tables["quizzes"] if q["id"] == data["quiz_id"])
        assert created_quiz["subject_tag"] == "Đề tổng hợp"
        created_questions = [
            q for q in db.tables["questions"] if q["quiz_id"] == data["quiz_id"]
        ]
        assert len(created_questions) == 3

        # 2. Attempt to mix unauthorized private quiz of USER_B -> 403
        unauth_resp = client.post(
            "/api/quizzes/mix",
            json={
                "title": "Trộn Trái Phép",
                "sources": [
                    {"quiz_id": str(QUIZ_1), "count": 1},
                    {"quiz_id": str(QUIZ_PRIVATE_B), "count": 1},
                ],
            },
        )
        assert unauth_resp.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_export_quiz_docx_pdf_csv_and_forbidden() -> None:
    db = _FakeSupabase()
    client_a = _make_client(db, USER_A)
    try:
        # DOCX
        r_docx = client_a.get(
            f"/api/quizzes/{QUIZ_1}/export?format=docx&include_answers=true"
        )
        assert r_docx.status_code == 200
        assert (
            r_docx.headers["content-type"]
            == "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        )
        assert r_docx.content[:2] == b"PK"

        # PDF (Unicode Vietnamese)
        r_pdf = client_a.get(
            f"/api/quizzes/{QUIZ_1}/export?format=pdf&include_answers=true"
        )
        assert r_pdf.status_code == 200
        assert r_pdf.headers["content-type"] == "application/pdf"
        assert r_pdf.content[:5] == b"%PDF-"
        assert len(r_pdf.content) > 500

        # CSV (UTF-8 BOM + Anki columns)
        r_csv = client_a.get(
            f"/api/quizzes/{QUIZ_1}/export?format=csv&include_answers=true"
        )
        assert r_csv.status_code == 200
        assert r_csv.headers["content-type"].startswith("text/csv")
        assert r_csv.content.startswith(b"\xef\xbb\xbf")
        csv_text = r_csv.content.decode("utf-8-sig")
        assert "Question,Answer,Explanation,Tags" in csv_text
        assert "ISO 9001" in csv_text

        # Forbidden exporting private quiz of USER_B
        r_forbid = client_a.get(
            f"/api/quizzes/{QUIZ_PRIVATE_B}/export?format=csv&include_answers=false"
        )
        assert r_forbid.status_code == 403
    finally:
        app.dependency_overrides.clear()
