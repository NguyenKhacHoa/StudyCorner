from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.main import app
from app.services.sm2_service import (
    DEFAULT_EASE_FACTOR,
    MIN_EASE_FACTOR,
    compute_sm2_review,
)


def test_sm2_algorithm_all_four_ratings_and_ease_factor_floor() -> None:
    now = datetime(2026, 12, 26, 12, 0, 0, tzinfo=timezone.utc)

    # 1. good: reps 0 -> 1 (1 day), reps 1 -> 2 (6 days), reps 2 -> 3 (round(6 * 2.5) = 15 days)
    r1 = compute_sm2_review(rating="good", ease_factor=DEFAULT_EASE_FACTOR, interval_days=0, repetitions=0, now=now)
    assert r1.repetitions == 1
    assert r1.interval_days == 1
    assert r1.ease_factor == 2.50
    assert r1.next_review_at == now + timedelta(days=1)

    r2 = compute_sm2_review(rating="good", ease_factor=r1.ease_factor, interval_days=r1.interval_days, repetitions=r1.repetitions, now=now)
    assert r2.repetitions == 2
    assert r2.interval_days == 6

    r3 = compute_sm2_review(rating="good", ease_factor=r2.ease_factor, interval_days=r2.interval_days, repetitions=r2.repetitions, now=now)
    assert r3.repetitions == 3
    assert r3.interval_days == 15

    # 2. easy: new card -> 4 days, ease_factor increases by +0.15
    r_easy = compute_sm2_review(rating="easy", ease_factor=2.50, interval_days=0, repetitions=0, now=now)
    assert r_easy.repetitions == 1
    assert r_easy.interval_days == 4
    assert r_easy.ease_factor == 2.65

    # 3. hard: decreases ease_factor by 0.15, modest interval growth
    r_hard = compute_sm2_review(rating="hard", ease_factor=2.50, interval_days=6, repetitions=2, now=now)
    assert r_hard.repetitions == 3
    assert r_hard.interval_days == 7
    assert r_hard.ease_factor == 2.35

    # 4. again: resets repetitions = 0, interval_days = 0, ease_factor never drops below 1.30
    r_again = compute_sm2_review(rating="again", ease_factor=1.35, interval_days=15, repetitions=4, now=now)
    assert r_again.repetitions == 0
    assert r_again.interval_days == 0
    assert r_again.ease_factor == MIN_EASE_FACTOR
    assert r_again.next_review_at == now + timedelta(minutes=10)


class _FlashcardFakeQuery:
    def __init__(self, db: dict[str, list[dict[str, Any]]], table: str) -> None:
        self._db = db
        self._table = table
        self._filters: list[tuple[str, Any]] = []
        self._single = False
        self._op = "select"
        self._payload: Any = None

    def select(self, *_args: Any, **_kwargs: Any) -> _FlashcardFakeQuery:
        self._op = "select"
        return self

    def upsert(self, payload: Any, **_kwargs: Any) -> _FlashcardFakeQuery:
        self._op = "upsert"
        self._payload = payload
        return self

    def eq(self, col: str, val: Any) -> _FlashcardFakeQuery:
        self._filters.append((col, val))
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> _FlashcardFakeQuery:
        return self

    def maybe_single(self) -> _FlashcardFakeQuery:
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
        if self._single:
            return SimpleNamespace(data=matched[0] if matched else None)
        return SimpleNamespace(data=matched)


class _FlashcardFakeSupabase:
    def __init__(self, db: dict[str, list[dict[str, Any]]]) -> None:
        self.db = db

    def table(self, name: str) -> _FlashcardFakeQuery:
        return _FlashcardFakeQuery(self.db, name)


def test_flashcard_access_control_public_quiz_and_isolated_user_reviews() -> None:
    user_a = uuid4()
    user_b = uuid4()
    public_quiz_id = uuid4()
    private_quiz_id = uuid4()
    q_public = uuid4()
    q_private = uuid4()

    future_iso = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()

    db: dict[str, list[dict[str, Any]]] = {
        "quizzes": [
            {
                "id": str(public_quiz_id),
                "owner_id": str(user_a),
                "title": "Public Deck A",
                "is_public": True,
            },
            {
                "id": str(private_quiz_id),
                "owner_id": str(user_a),
                "title": "Private Deck A",
                "is_public": False,
            },
        ],
        "questions": [
            {
                "id": str(q_public),
                "quiz_id": str(public_quiz_id),
                "order_index": 1,
                "question_type": "short_answer",
                "stem": "What is SM-2?",
                "options": [],
                "correct_answers": ["Spaced Repetition algorithm"],
                "explanation": "SuperMemo 2",
                "sub_questions": [],
            },
            {
                "id": str(q_private),
                "quiz_id": str(private_quiz_id),
                "order_index": 1,
                "question_type": "short_answer",
                "stem": "Secret question",
                "options": [],
                "correct_answers": ["Secret"],
                "sub_questions": [],
            },
        ],
        # User A đã ôn q_public và hẹn 10 ngày nữa mới ôn lại
        "flashcard_reviews": [
            {
                "user_id": str(user_a),
                "quiz_id": str(public_quiz_id),
                "question_id": str(q_public),
                "ease_factor": 2.65,
                "interval_days": 10,
                "repetitions": 3,
                "next_review_at": future_iso,
            }
        ],
    }

    fake_sb = _FlashcardFakeSupabase(db)
    actor = {"user": AuthenticatedUser(user_id=user_b, email="b@example.com")}

    app.dependency_overrides[get_current_user] = lambda: actor["user"]
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    try:
        client = TestClient(app)

        # User B mở bộ đề public của User A -> thấy thẻ mới (KHÔNG bị ảnh hưởng bởi review của User A)
        r_due_b = client.get("/api/flashcards/due", params={"quiz_id": str(public_quiz_id)})
        assert r_due_b.status_code == 200
        body_b = r_due_b.json()
        assert body_b["total_due"] == 1
        assert body_b["items"][0]["is_new"] is True
        assert body_b["items"][0]["repetitions"] == 0

        # User B review thành công trên bộ đề public của User A
        r_rev_b = client.post(
            "/api/flashcards/review",
            json={
                "question_id": str(q_public),
                "quiz_id": str(public_quiz_id),
                "rating": "good",
            },
        )
        assert r_rev_b.status_code == 200
        assert r_rev_b.json()["repetitions"] == 1
        assert r_rev_b.json()["interval_days"] == 1

        # Dữ liệu flashcard_reviews của User A vẫn nguyên vẹn, tách biệt khỏi User B
        assert len(db["flashcard_reviews"]) == 2
        review_a = next(r for r in db["flashcard_reviews"] if r["user_id"] == str(user_a))
        assert review_a["repetitions"] == 3

        # User B không thể học bộ đề private của User A -> 403
        r_priv = client.get("/api/flashcards/due", params={"quiz_id": str(private_quiz_id)})
        assert r_priv.status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_generate_from_theory_rejects_out_of_range_question_count_with_422() -> None:
    user_id = uuid4()
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=user_id, email="user@example.com"
    )
    try:
        client = TestClient(app)

        # Custom dưới 5 -> 422
        r_low = client.post(
            "/api/extraction/jobs",
            json={
                "job_id": str(uuid4()),
                "mode": "generate_from_theory",
                "question_count_mode": "custom",
                "question_count": 3,
                "question_types": ["single_choice"],
                "difficulty": "medium",
            },
        )
        assert r_low.status_code == 422

        # Custom vượt 100 -> 422
        r_high = client.post(
            "/api/extraction/jobs",
            json={
                "job_id": str(uuid4()),
                "mode": "generate_from_theory",
                "question_count_mode": "custom",
                "question_count": 120,
                "question_types": ["single_choice"],
                "difficulty": "hard",
            },
        )
        assert r_high.status_code == 422

        # Custom nhưng không truyền question_count -> 422
        r_missing = client.post(
            "/api/extraction/jobs",
            json={
                "job_id": str(uuid4()),
                "mode": "generate_from_theory",
                "question_count_mode": "custom",
                "question_types": ["single_choice"],
                "difficulty": "mixed",
            },
        )
        assert r_missing.status_code == 422

        # Độ khó sai allowlist -> 422
        r_diff = client.post(
            "/api/extraction/jobs",
            json={
                "job_id": str(uuid4()),
                "mode": "generate_from_theory",
                "question_count_mode": "auto",
                "difficulty": "impossible",
            },
        )
        assert r_diff.status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_auto_question_count_estimation_and_chunk_allocation() -> None:
    from app.services.extraction_service import (
        allocate_chunk_question_targets,
        estimate_auto_question_count,
        split_text_for_theory_chunks,
    )

    # Tài liệu ngắn (1 trang, 200 từ) -> kẹp tối thiểu 8 câu
    assert estimate_auto_question_count(total_pages=1, word_count=200) == 8
    # Tài liệu trung bình (5 trang, 1800 từ) -> 20 câu
    assert estimate_auto_question_count(total_pages=5, word_count=1800) == 20
    # Tài liệu rất dài (30 trang, 15000 từ) -> kẹp tối đa 60 câu
    assert estimate_auto_question_count(total_pages=30, word_count=15000) == 60

    # Chia cụm khi tổng câu > 30
    long_doc = "\n".join(f"Đoạn lý thuyết số {i} về quản lý chất lượng phần mềm." for i in range(1, 31))
    chunks = split_text_for_theory_chunks(long_doc, total_target=60, existing_chunks=[long_doc])
    assert len(chunks) >= 3
    targets = allocate_chunk_question_targets(60, len(chunks))
    assert sum(targets) == 60
    assert all(t <= 25 for t in targets)


def test_bloom_taxonomy_prompt_builder_all_four_levels() -> None:
    from app.services.extraction_service import (
        TheoryGenerationOptions,
        build_theory_generation_prompt,
    )

    p_mixed = build_theory_generation_prompt(
        "Nội dung lý thuyết",
        options=TheoryGenerationOptions(
            mode="generate_from_theory",
            question_types=("single_choice", "true_false", "short_answer"),
            difficulty="mixed",
        ),
        target_count=15,
        part_label="cụm 1/1",
    )
    assert "30% Nhận biết" in p_mixed and "50% Hiểu & Vận dụng" in p_mixed and "20% Phân tích" in p_mixed

    p_easy = build_theory_generation_prompt(
        "Nội dung lý thuyết",
        options=TheoryGenerationOptions(mode="generate_from_theory", difficulty="easy"),
        target_count=10,
        part_label="cụm 1/1",
    )
    assert "Nhận biết" in p_easy and "khái niệm" in p_easy

    p_medium = build_theory_generation_prompt(
        "Nội dung lý thuyết",
        options=TheoryGenerationOptions(mode="generate_from_theory", difficulty="medium"),
        target_count=15,
        part_label="cụm 1/1",
    )
    assert "Hiểu & Vận dụng" in p_medium and "so sánh" in p_medium

    p_hard = build_theory_generation_prompt(
        "Nội dung lý thuyết",
        options=TheoryGenerationOptions(mode="generate_from_theory", difficulty="hard"),
        target_count=15,
        part_label="cụm 1/1",
    )
    assert "Phân tích & Tình huống" in p_hard and "case study" in p_hard
