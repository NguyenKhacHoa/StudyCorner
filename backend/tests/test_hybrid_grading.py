from __future__ import annotations

from typing import Any
from uuid import uuid4

from app.schemas.quiz import GradingStatus
from app.services.grading_service import grade_attempt, normalize_for_exact_match


class _CountingGeminiGrader:
    def __init__(self, responses: dict[str, tuple[GradingStatus, str]]) -> None:
        self.calls = 0
        self.last_items: list[dict[str, str]] = []
        self._responses = responses

    def grade_open_answers_batch(
        self,
        items: list[dict[str, str]],
        *,
        attempt_id: str | None = None,
    ) -> dict[str, tuple[GradingStatus, str]]:
        self.calls += 1
        self.last_items = list(items)
        return {
            item["item_key"]: self._responses[item["item_key"]]
            for item in items
            if item["item_key"] in self._responses
        }


class _FailingGeminiGrader:
    def grade_open_answers_batch(
        self,
        items: list[dict[str, str]],
        *,
        attempt_id: str | None = None,
    ) -> dict[str, tuple[GradingStatus, str]]:
        raise RuntimeError("Gemini quota exhausted")


def test_tier1_punctuation_insensitive_exact_match_skips_gemini() -> None:
    qid = str(uuid4())
    grader = _CountingGeminiGrader({})

    assert normalize_for_exact_match(": ISO 9000 defines quality!") == "iso 9000 defines quality"

    summary = grade_attempt(
        [
            {
                "id": qid,
                "question_type": "short_answer",
                "stem": "What does ISO 9000 define?",
                "correct_answers": ["ISO 9000 defines quality."],
                "explanation": None,
            }
        ],
        {qid: [": ISO 9000 defines quality!"]},
        gemini_client=grader,
    )

    assert grader.calls == 0
    assert summary.correct_count == 1
    assert summary.score == 100.0
    res = summary.results[0]
    assert res.is_correct is True
    assert res.grading_status == "exact_match"
    assert res.ai_feedback is None


def test_tier2_batch_grading_handles_semantic_partial_incorrect_and_sub_questions_in_single_call() -> None:
    q_semantic = str(uuid4())
    q_partial = str(uuid4())
    q_incorrect = str(uuid4())
    q_essay_subs = str(uuid4())

    grader = _CountingGeminiGrader(
        {
            f"{q_semantic}::main": (
                "semantic_match",
                "Diễn đạt khác mẫu nhưng đáp ứng đầy đủ 2 lợi ích đề bài yêu cầu.",
            ),
            f"{q_partial}::main": (
                "partial",
                "Mới nêu đúng Verification, còn thiếu phần phân biệt Validation.",
            ),
            f"{q_incorrect}::main": (
                "incorrect",
                "Nội dung lạc đề, không liên quan đến chuẩn quản lý chất lượng.",
            ),
            f"{q_essay_subs}::sub::a": (
                "semantic_match",
                "Đã chỉ ra đúng 2 vấn đề cốt lõi từ tình huống.",
            ),
            f"{q_essay_subs}::sub::b": (
                "partial",
                "Mới đề xuất 1 cải tiến, đề bài yêu cầu 2 cải tiến.",
            ),
        }
    )

    summary = grade_attempt(
        [
            {
                "id": q_semantic,
                "question_type": "short_answer",
                "stem": "State two benefits of code review.",
                "correct_answers": ["Finds defects early and shares knowledge"],
            },
            {
                "id": q_partial,
                "question_type": "short_answer",
                "stem": "Distinguish verification and validation.",
                "correct_answers": [
                    "Verification checks building right; validation checks right product"
                ],
            },
            {
                "id": q_incorrect,
                "question_type": "short_answer",
                "stem": "What is ISO 9000?",
                "correct_answers": ["A family of quality management standards"],
            },
            {
                "id": q_essay_subs,
                "question_type": "long_answer",
                "stem": "Analyze the support team scenario:",
                "context_text": "Support team handles tickets with no SLA.",
                "correct_answers": [],
                "sub_questions": [
                    {
                        "label": "a",
                        "prompt": "Identify two problems.",
                        "answer": "No SLA tracking and ad-hoc prioritization.",
                    },
                    {
                        "label": "b",
                        "prompt": "Propose two improvements.",
                        "answer": "Introduce SLAs and automated triage.",
                    },
                ],
            },
        ],
        {
            q_semantic: ["Helps catch bugs early and spreads team knowledge"],
            q_partial: ["Verification means checking whether we build the product right"],
            q_incorrect: ["A programming language"],
            q_essay_subs: [
                "a::They lack SLA targets and handle requests randomly",
                "b::Add SLA targets",
            ],
        },
        gemini_client=grader,
        attempt_id="att-batch-1",
    )

    # Quan trọng: chỉ gọi Gemini ĐÚNG 1 LẦN duy nhất cho tất cả 5 item Tầng 2!
    assert grader.calls == 1
    assert len(grader.last_items) == 5

    by_id = {str(r.question_id): r for r in summary.results}

    # semantic_match -> is_correct = True (1 điểm)
    assert by_id[q_semantic].grading_status == "semantic_match"
    assert by_id[q_semantic].is_correct is True

    # partial -> is_correct = False (0 điểm)
    assert by_id[q_partial].grading_status == "partial"
    assert by_id[q_partial].is_correct is False
    assert "Validation" in (by_id[q_partial].ai_feedback or "")

    # incorrect -> is_correct = False (0 điểm)
    assert by_id[q_incorrect].grading_status == "incorrect"
    assert by_id[q_incorrect].is_correct is False

    # long_answer có 1 ý đúng + 1 ý partial -> câu lớn partial (0 điểm), sub_results rõ từng ý
    essay_res = by_id[q_essay_subs]
    assert essay_res.grading_status == "partial"
    assert essay_res.is_correct is False
    assert len(essay_res.sub_results) == 2
    assert essay_res.sub_results[0].grading_status == "semantic_match"
    assert essay_res.sub_results[0].is_correct is True
    assert essay_res.sub_results[1].grading_status == "partial"
    assert essay_res.sub_results[1].is_correct is False

    # Tổng: chỉ đúng 1/4 câu = 25.0 điểm
    assert summary.correct_count == 1
    assert summary.score == 25.0


def test_tier2_fallback_when_gemini_raises_exception() -> None:
    q_high_overlap = str(uuid4())
    q_low_overlap = str(uuid4())

    summary = grade_attempt(
        [
            {
                "id": q_high_overlap,
                "question_type": "short_answer",
                "stem": "Define SQA.",
                "correct_answers": ["Software Quality Assurance monitors process quality"],
            },
            {
                "id": q_low_overlap,
                "question_type": "short_answer",
                "stem": "Define CMMI.",
                "correct_answers": ["Capability Maturity Model Integration"],
            },
        ],
        {
            q_high_overlap: ["Software Quality Assurance monitors the process quality"],
            q_low_overlap: ["Random unrelated words"],
        },
        gemini_client=_FailingGeminiGrader(),
    )

    by_id = {str(r.question_id): r for r in summary.results}
    assert by_id[q_high_overlap].grading_status == "semantic_match"
    assert by_id[q_high_overlap].is_correct is True
    assert by_id[q_low_overlap].grading_status == "incorrect"
    assert by_id[q_low_overlap].is_correct is False
    assert summary.correct_count == 1
