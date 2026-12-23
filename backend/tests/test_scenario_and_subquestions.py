from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.main import app
from app.schemas.quiz import ExtractionResultSchema, QuestionSchema, SubQuestionSchema
from app.services.extraction_service import (
    ORPHAN_SCENARIO_REASON,
    merge_and_normalize_results,
)


def test_question_schema_validates_context_text_and_sub_questions() -> None:
    q = QuestionSchema.model_validate(
        {
            "order_index": 1,
            "question_type": "long_answer",
            "stem": "Read the scenario and answer the following questions:",
            "context_text": "Company X has an ad-hoc support team with no SLA tracking.",
            "sub_questions": [
                {
                    "label": "a",
                    "prompt": "Identify two problems in the current process.",
                    "answer": "1) No SLA tracking. 2) Ad-hoc workflow.",
                    "translation": "Xác định hai vấn đề trong quy trình hiện tại.",
                },
                {
                    "label": "b",
                    "prompt": "Propose two improvements.",
                    "answer": "Define SLAs and standardize ticketing.",
                    "translation": None,
                },
            ],
            "options": [],
            "correct_answers": [],
            "confidence_level": "high",
            "needs_review": False,
        }
    )

    assert q.context_text is not None
    assert len(q.sub_questions) == 2
    assert isinstance(q.sub_questions[0], SubQuestionSchema)
    assert q.sub_questions[0].label == "a"


def test_guardrail_flags_orphan_subquestion_missing_scenario() -> None:
    orphan_chunk = ExtractionResultSchema.model_validate(
        {
            "detected_title": "SPQM Essay",
            "questions": [
                {
                    "order_index": 1,
                    "question_type": "short_answer",
                    "stem": "a) Identify two problems in the current process.",
                    "context_text": None,
                    "sub_questions": [],
                    "options": [],
                    "correct_answers": ["No SLA tracking"],
                    "confidence_level": "high",
                    "needs_review": False,
                },
                {
                    "order_index": 2,
                    "question_type": "long_answer",
                    "stem": "Analyze the case:",
                    "context_text": "A full scenario description is present here.",
                    "sub_questions": [
                        {
                            "label": "a",
                            "prompt": "Explain root cause.",
                            "answer": "",
                            "translation": None,
                        }
                    ],
                    "options": [],
                    "correct_answers": [],
                    "confidence_level": "high",
                    "needs_review": True,
                },
            ],
        }
    )

    merged = merge_and_normalize_results([orphan_chunk])
    assert len(merged.questions) == 2

    q1 = merged.questions[0]
    assert q1.needs_review is True
    assert q1.confidence_level == "low"
    assert q1.review_reason is not None
    assert ORPHAN_SCENARIO_REASON in q1.review_reason

    q2 = merged.questions[1]
    assert q2.needs_review is True
    assert q2.review_reason is not None
    assert "ý con" in q2.review_reason


def test_exam_mode_strips_sub_question_answers_and_translations() -> None:
    user_id = uuid4()
    quiz_id = uuid4()
    q_id = uuid4()

    db: dict[str, list[dict[str, Any]]] = {
        "quizzes": [
            {
                "id": str(quiz_id),
                "owner_id": str(user_id),
                "title": "Scenario Exam",
                "is_public": False,
                "default_time_limit": 1800,
            }
        ],
        "questions": [
            {
                "id": str(q_id),
                "quiz_id": str(quiz_id),
                "order_index": 1,
                "question_type": "long_answer",
                "stem": "Answer parts a and b:",
                "context_text": "Scenario: Support team handles 200 tickets/day without tracking.",
                "sub_questions": [
                    {
                        "label": "a",
                        "prompt": "Identify two problems.",
                        "answer": "Secret model answer A",
                        "translation": "Bản dịch bí mật A",
                    },
                    {
                        "label": "b",
                        "prompt": "Recommend a fix.",
                        "answer": "Secret model answer B",
                        "translation": "Bản dịch bí mật B",
                    },
                ],
                "options": [],
                "correct_answers": [],
                "explanation": "Secret explanation",
                "image_url": None,
                "source_page": 4,
            }
        ],
        "attempts": [],
        "attempt_answers": [],
    }

    class _FakeQ:
        def __init__(self, table: str) -> None:
            self._table = table
            self._mode = "select"
            self._filters: list[tuple[str, Any]] = []
            self._payload: Any = None
            self._single = False

        def select(self, *_a: Any) -> _FakeQ:
            return self

        def insert(self, payload: Any) -> _FakeQ:
            self._mode = "insert"
            self._payload = payload
            return self

        def eq(self, col: str, val: Any) -> _FakeQ:
            self._filters.append((col, val))
            return self

        def order(self, *_a: Any, **_kw: Any) -> _FakeQ:
            return self

        def maybe_single(self) -> _FakeQ:
            self._single = True
            return self

        def execute(self) -> SimpleNamespace:
            rows = db.setdefault(self._table, [])
            if self._mode == "insert":
                rec = dict(self._payload)
                rec.setdefault("id", str(uuid4()))
                rec.setdefault("started_at", datetime.now(timezone.utc).isoformat())
                rows.append(rec)
                return SimpleNamespace(data=[rec])
            matched = [
                r for r in rows if all(str(r.get(k)) == str(v) for k, v in self._filters)
            ]
            if self._single:
                return SimpleNamespace(data=matched[0] if matched else None)
            return SimpleNamespace(data=matched)

    class _FakeSb:
        def table(self, name: str) -> _FakeQ:
            return _FakeQ(name)

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user_id=user_id)
    app.dependency_overrides[get_supabase_admin_client] = lambda: _FakeSb()
    try:
        client = TestClient(app)

        exam_resp = client.post(
            f"/api/quizzes/{quiz_id}/start",
            json={"mode": "exam"},
        )
        assert exam_resp.status_code == 201, exam_resp.text
        exam_q = exam_resp.json()["questions"][0]
        assert exam_q["context_text"].startswith("Scenario:")
        assert len(exam_q["sub_questions"]) == 2
        for sq in exam_q["sub_questions"]:
            assert "answer" not in sq
            assert "translation" not in sq
        assert "correct_answers" not in exam_q
        assert "explanation" not in exam_q

        practice_resp = client.post(
            f"/api/quizzes/{quiz_id}/start",
            json={"mode": "practice"},
        )
        assert practice_resp.status_code == 201, practice_resp.text
        practice_q = practice_resp.json()["questions"][0]
        assert practice_q["sub_questions"][0]["answer"] == "Secret model answer A"
        assert practice_q["sub_questions"][0]["translation"] == "Bản dịch bí mật A"
    finally:
        app.dependency_overrides.clear()


def test_sanitizer_enforces_long_answer_only_and_strips_heading_context() -> None:
    chunk = ExtractionResultSchema.model_validate(
        {
            "detected_title": "ISO 9000 Review",
            "questions": [
                {
                    "order_index": 1,
                    "question_type": "short_answer",
                    "stem": "What does QA stand for?",
                    "context_text": "Lecture 07 – ISO 9000",
                    "sub_questions": [
                        {
                            "label": "a",
                            "prompt": "Sub",
                            "answer": "Quality Assurance",
                        }
                    ],
                    "options": [],
                    "correct_answers": ["Quality Assurance"],
                    "confidence_level": "high",
                    "needs_review": False,
                },
                {
                    "order_index": 2,
                    "question_type": "long_answer",
                    "stem": "Explain the key principles of ISO 9000.",
                    "context_text": "Lecture 07 – ISO 9000",
                    "sub_questions": [],
                    "options": [],
                    "correct_answers": [
                        "Customer focus, leadership, engagement of people, process approach."
                    ],
                    "confidence_level": "high",
                    "needs_review": False,
                },
                {
                    "order_index": 3,
                    "question_type": "long_answer",
                    "stem": "Compare verification and validation.",
                    "context_text": None,
                    "sub_questions": [],
                    "options": [],
                    "correct_answers": [
                        "Verification checks building the product right; validation checks building the right product."
                    ],
                    "confidence_level": "high",
                    "needs_review": False,
                },
            ],
        }
    )

    merged = merge_and_normalize_results([chunk])
    assert len(merged.questions) == 3

    # 1. short_answer -> context_text bị ép None và sub_questions bị ép []
    q1 = merged.questions[0]
    assert q1.context_text is None
    assert q1.sub_questions == []
    assert q1.needs_review is False

    # 2. long_answer có tiêu đề bài học 'Lecture 07 – ISO 9000' -> tự xóa khỏi context_text và vẫn hợp lệ
    q2 = merged.questions[1]
    assert q2.context_text is None
    assert q2.needs_review is False

    # 3. long_answer thông thường không có Scenario -> hợp lệ, needs_review = False
    q3 = merged.questions[2]
    assert q3.context_text is None
    assert q3.sub_questions == []
    assert q3.needs_review is False


def test_merge_keeps_long_answer_with_complete_sub_questions_valid() -> None:
    chunk = ExtractionResultSchema.model_validate(
        {
            "detected_title": "Case Study",
            "questions": [
                {
                    "order_index": 1,
                    "question_type": "long_answer",
                    "stem": "Analyze the following scenario:",
                    "context_text": "A software company has frequent production outages due to missing QA gates.",
                    "sub_questions": [
                        {
                            "label": "a",
                            "prompt": "Identify root causes.",
                            "answer": "Lack of automated testing and code review.",
                        },
                        {
                            "label": "b",
                            "prompt": "Propose improvements.",
                            "answer": "Add CI/CD quality gates and peer review.",
                        },
                    ],
                    "options": [],
                    "correct_answers": [],
                    "confidence_level": "high",
                    "needs_review": False,
                }
            ],
        }
    )

    merged = merge_and_normalize_results([chunk])
    assert len(merged.questions) == 1
    assert merged.questions[0].needs_review is False
    assert merged.questions[0].review_reason is None


def test_sanitize_detected_title_rejects_section_headings_and_falls_back() -> None:
    from app.services.extraction_service import sanitize_detected_title

    raw_doc = (
        "[BOLD]Software Process and Quality Management - Exam Review Guide[/BOLD]\n"
        "PART I. MULTIPLE-CHOICE QUESTIONS\n"
        "Question 1: What is a software process?\n"
    )

    # 1. Chặn PART I... -> fallback sang dòng tiêu đề đầu tiên của tài liệu
    assert (
        sanitize_detected_title(
            "PART I. MULTIPLE-CHOICE QUESTIONS",
            raw_text=raw_doc,
            file_name="SPQM_Review_Answers-v4.docx",
        )
        == "Software Process and Quality Management - Exam Review Guide"
    )

    # 2. Chặn tên chỉ là loại câu hỏi (Short-Answer Questions) khi không có raw_text -> fallback tên file sạch
    assert (
        sanitize_detected_title(
            "Short-Answer Questions",
            raw_text=None,
            file_name="SPQM_Review_Answers-v4.docx",
        )
        == "SPQM Review Answers v4"
    )

    # 3. Giữ nguyên tiêu đề hợp lệ
    assert (
        sanitize_detected_title(
            "Software Process and Quality Management - Exam Review Guide",
            raw_text=raw_doc,
            file_name="SPQM_Review_Answers-v4.docx",
        )
        == "Software Process and Quality Management - Exam Review Guide"
    )


def test_docx_header_lines_and_title_sanitizer_join_document_title_and_fallback_filename() -> None:
    import io
    from docx import Document
    from app.services.extraction_service import sanitize_detected_title
    from app.services.parsers.docx_parser import parse_docx_bytes

    doc = Document()
    doc.add_paragraph("SOFTWARE PROCESS AND QUALITY MANAGEMENT")
    doc.add_paragraph("EXAM REVIEW GUIDE")
    doc.add_paragraph("PART I. MULTIPLE-CHOICE QUESTIONS")
    doc.add_paragraph("1. What is SQA?")
    buf = io.BytesIO()
    doc.save(buf)

    parsed = parse_docx_bytes(buf.getvalue())
    assert parsed.document_header_lines == (
        "SOFTWARE PROCESS AND QUALITY MANAGEMENT",
        "EXAM REVIEW GUIDE",
    )

    resolved = sanitize_detected_title(
        "PART I. MULTIPLE-CHOICE QUESTIONS",
        document_header_lines=parsed.document_header_lines,
        file_name="SPQM_Review_Answers-v4.docx",
    )
    assert resolved == "SOFTWARE PROCESS AND QUALITY MANAGEMENT - EXAM REVIEW GUIDE"

    # Fallback về tên file khi không có header trước PART I
    fallback = sanitize_detected_title(
        "Chapter 1: Multiple-Choice Questions",
        document_header_lines=(),
        raw_text="PART I. MULTIPLE-CHOICE QUESTIONS\n1. Question A?",
        file_name="SPQM_Review_Answers-v4.docx",
    )
    assert fallback == "SPQM Review Answers v4"
