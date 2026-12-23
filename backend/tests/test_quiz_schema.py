from datetime import datetime, timezone
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.schemas.quiz import (
    ExtractionJobStatus,
    ExtractionResultSchema,
    QuestionForExamSchema,
    QuestionSchema,
)


def make_valid_single_choice() -> dict[str, object]:
    return {
        "order_index": 1,
        "question_type": "single_choice",
        "stem": "Tính đạo hàm của hàm số $f(x) = x^3$.",
        "options": [
            {"id": "A", "label": "A", "content": "$3x^2$"},
            {"id": "B", "label": "B", "content": "$x^2$"},
            {"id": "C", "label": "C", "content": "$3x$"},
            {"id": "D", "label": "D", "content": "$x^3$"},
        ],
        "correct_answers": ["A"],
        "explanation": "Áp dụng công thức $(x^n)' = n x^{n-1}$.",
        "image_url": None,
        "source_page": 1,
        "confidence_level": "high",
        "needs_review": False,
        "review_reason": None,
    }


def test_question_schema_valid_single_choice() -> None:
    q = QuestionSchema.model_validate(make_valid_single_choice())
    assert q.question_type == "single_choice"
    assert q.correct_answers == ["A"]


def test_question_schema_valid_multiple_choice() -> None:
    payload = make_valid_single_choice()
    payload["question_type"] = "multiple_choice"
    payload["correct_answers"] = ["A", "C"]
    q = QuestionSchema.model_validate(payload)
    assert q.correct_answers == ["A", "C"]


def test_question_schema_valid_short_answer() -> None:
    q = QuestionSchema.model_validate(
        {
            "order_index": 2,
            "question_type": "short_answer",
            "stem": "Kết quả của $2 + 2$ là bao nhiêu?",
            "options": [],
            "correct_answers": ["4", "bốn"],
            "source_page": 2,
            "confidence_level": "high",
            "needs_review": False,
        }
    )
    assert q.options == []
    assert q.explanation is None


def test_question_schema_missing_answers_requires_needs_review() -> None:
    payload = make_valid_single_choice()
    payload["correct_answers"] = []
    payload["confidence_level"] = "low"
    payload["needs_review"] = True
    q = QuestionSchema.model_validate(payload)
    assert q.needs_review is True

    payload["needs_review"] = False
    with pytest.raises(ValidationError):
        QuestionSchema.model_validate(payload)


def test_question_schema_rejects_multiple_answers_for_single_choice() -> None:
    payload = make_valid_single_choice()
    payload["correct_answers"] = ["A", "B"]
    with pytest.raises(ValidationError):
        QuestionSchema.model_validate(payload)


def test_question_schema_rejects_unknown_answer_id() -> None:
    payload = make_valid_single_choice()
    payload["correct_answers"] = ["Z"]
    with pytest.raises(ValidationError):
        QuestionSchema.model_validate(payload)


def test_question_schema_rejects_duplicate_option_ids() -> None:
    payload = make_valid_single_choice()
    payload["options"] = [
        {"id": "A", "label": "A", "content": "1"},
        {"id": "A", "label": "B", "content": "2"},
    ]
    with pytest.raises(ValidationError):
        QuestionSchema.model_validate(payload)


def test_question_schema_rejects_short_answer_with_options() -> None:
    payload = make_valid_single_choice()
    payload["question_type"] = "short_answer"
    with pytest.raises(ValidationError):
        QuestionSchema.model_validate(payload)


def test_question_schema_rejects_extra_fields() -> None:
    payload = make_valid_single_choice()
    payload["injected_field"] = "hack"
    with pytest.raises(ValidationError):
        QuestionSchema.model_validate(payload)


def test_question_for_exam_schema_forbids_correct_answers() -> None:
    valid = QuestionForExamSchema.model_validate(
        {
            "id": uuid4(),
            "order_index": 1,
            "question_type": "single_choice",
            "stem": "Câu 1",
            "options": [
                {"id": "A", "label": "A", "content": "1"},
                {"id": "B", "label": "B", "content": "2"},
            ],
            "image_url": None,
            "source_page": 1,
        }
    )
    assert valid.order_index == 1

    with pytest.raises(ValidationError):
        QuestionForExamSchema.model_validate(
            {
                "id": uuid4(),
                "order_index": 1,
                "question_type": "single_choice",
                "stem": "Câu 1",
                "options": [
                    {"id": "A", "label": "A", "content": "1"},
                    {"id": "B", "label": "B", "content": "2"},
                ],
                "correct_answers": ["A"],
            }
        )


def test_extraction_result_schema() -> None:
    result = ExtractionResultSchema.model_validate(
        {
            "detected_subject": "Toán học",
            "detected_title": "Đề kiểm tra Giải tích",
            "questions": [make_valid_single_choice()],
        }
    )
    assert len(result.questions) == 1

    bad_q = make_valid_single_choice()
    bad_q["order_index"] = 0
    with pytest.raises(ValidationError):
        ExtractionResultSchema.model_validate({"questions": [bad_q]})


def test_extraction_job_status_invariants() -> None:
    now = datetime.now(timezone.utc)
    base_payload: dict[str, object] = {
        "job_id": uuid4(),
        "status": "processing",
        "file_name": "de-thi-toan-12.pdf",
        "source_file_type": "pdf",
        "total_pages": 10,
        "processed_pages": 4,
        "progress_percent": 40,
        "current_step": "Extracting chunk 1/3",
        "quiz_id": None,
        "error_code": None,
        "error_message": None,
        "total_tokens_used": 1200,
        "created_at": now,
        "updated_at": now,
    }
    job = ExtractionJobStatus.model_validate(base_payload)
    assert job.progress_percent == 40

    completed = ExtractionJobStatus.model_validate(
        {
            **base_payload,
            "status": "completed",
            "processed_pages": 10,
            "progress_percent": 100,
            "quiz_id": uuid4(),
        }
    )
    assert completed.status == "completed"

    with pytest.raises(ValidationError):
        ExtractionJobStatus.model_validate({**base_payload, "processed_pages": 11})

    with pytest.raises(ValidationError):
        ExtractionJobStatus.model_validate(
            {**base_payload, "status": "completed", "progress_percent": 90}
        )

    with pytest.raises(ValidationError):
        ExtractionJobStatus.model_validate(
            {**base_payload, "status": "failed", "error_code": None, "error_message": None}
        )
