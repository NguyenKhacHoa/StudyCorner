from __future__ import annotations

import io
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any
from unittest.mock import patch
from uuid import UUID, uuid4

from docx import Document
from docx.shared import RGBColor
from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.main import app
from app.schemas.quiz import ExtractionResultSchema
from app.services.extraction_service import (
    document_has_explicit_answer_signals,
    merge_and_normalize_results,
)
from app.services.gemini_client import (
    EXTRACTION_AUTO_SOLVE_SYSTEM_INSTRUCTION,
    THEORY_GENERATION_SYSTEM_INSTRUCTION,
    GeminiClient,
)
from app.services.parsers.docx_parser import _is_neutral_dark_color, parse_docx_bytes

USER_ID = UUID("11111111-1111-4111-8111-111111111111")
JOB_ID = UUID("22222222-2222-4222-8222-222222222222")


def test_docx_parser_ignores_neutral_dark_gray_and_keeps_real_highlight_colors() -> None:
    assert _is_neutral_dark_color("000000") is True
    assert _is_neutral_dark_color("1F2937") is True
    assert _is_neutral_dark_color("222222") is True
    assert _is_neutral_dark_color("333333") is True
    assert _is_neutral_dark_color("FF0000") is False
    assert _is_neutral_dark_color("2563EB") is False
    assert _is_neutral_dark_color("008000") is False

    doc = Document()
    p_gray = doc.add_paragraph()
    r_gray = p_gray.add_run("A. Normal dark gray text")
    r_gray.font.color.rgb = RGBColor(0x1F, 0x29, 0x37)

    p_blue = doc.add_paragraph()
    r_blue = p_blue.add_run("B. Highlighted blue answer")
    r_blue.font.color.rgb = RGBColor(0x25, 0x63, 0xEB)

    buf = io.BytesIO()
    doc.save(buf)

    parsed = parse_docx_bytes(buf.getvalue())
    assert "[COLOR:#1F2937]" not in parsed.full_text
    assert "[COLOR:#2563EB]B. Highlighted blue answer[/COLOR]" in parsed.full_text


def test_document_has_explicit_answer_signals_accuracy() -> None:
    # Plain exam with NO answers (even with bolded question and uniformly bolded A./B. prefixes)
    plain_exam = (
        "[BOLD]Question 1: What is SDLC?[/BOLD]\n"
        "[BOLD]A.[/BOLD] Software Development Life Cycle\n"
        "[BOLD]B.[/BOLD] System Data Link Control\n"
        "[BOLD]C.[/BOLD] Sequential Design Logic Core\n"
        "[BOLD]D.[/BOLD] Standard Device Level Code\n"
    )
    assert document_has_explicit_answer_signals(plain_exam) is False

    # Uniformly bolded entire option lines should NOT trigger false positive
    uniform_bold = (
        "[BOLD]A. Option one[/BOLD]\n"
        "[BOLD]B. Option two[/BOLD]\n"
    )
    assert document_has_explicit_answer_signals(uniform_bold) is False

    # Pure scanned PDF / image (no extracted text) -> True (trust Vision)
    assert document_has_explicit_answer_signals(None) is True
    assert document_has_explicit_answer_signals("   ") is True

    # Real explicit answer signals
    assert document_has_explicit_answer_signals("Q1: Test?\nAnswer: A") is True
    assert document_has_explicit_answer_signals("Câu 1: Test?\nĐáp án: B") is True
    assert document_has_explicit_answer_signals("A. One\nB. Two ✓") is True
    assert document_has_explicit_answer_signals("Bảng đáp án:\n1-A, 2-C") is True
    assert (
        document_has_explicit_answer_signals(
            "[BOLD]A. Correct option[/BOLD]\nB. Wrong option\nC. Wrong option\n"
        )
        is True
    )
    assert (
        document_has_explicit_answer_signals(
            "A. Wrong option\n[COLOR:#FF0000]B. Correct option[/COLOR]\n"
        )
        is True
    )


def _sample_chunk_with_hallucinated_answer() -> ExtractionResultSchema:
    return ExtractionResultSchema.model_validate(
        {
            "detected_subject": "SPQM",
            "detected_title": "Midterm Exam",
            "questions": [
                {
                    "order_index": 1,
                    "question_type": "single_choice",
                    "stem": "What is ISO 9001?",
                    "options": [
                        {"id": "A", "label": "A", "content": "Quality management"},
                        {"id": "B", "label": "B", "content": "Network routing"},
                    ],
                    "correct_answers": ["A"],
                    "source_page": 1,
                    "confidence_level": "high",
                    "needs_review": False,
                },
                {
                    "order_index": 2,
                    "question_type": "long_answer",
                    "stem": "Analyze the case.",
                    "context_text": "A company delayed delivery for two consecutive sprints without QA review.",
                    "sub_questions": [
                        {
                            "label": "a",
                            "prompt": "Identify the root cause.",
                            "answer": "Missing QA gate.",
                            "translation": None,
                        }
                    ],
                    "options": [],
                    "correct_answers": [],
                    "source_page": 1,
                    "confidence_level": "high",
                    "needs_review": False,
                },
            ],
        }
    )


def test_merge_guardrail_strips_when_auto_solve_off_and_flags_when_on() -> None:
    plain_text = (
        "Midterm Exam\n"
        "Question 1: What is ISO 9001?\n"
        "A. Quality management\n"
        "B. Network routing\n"
        "Question 2: Analyze the case.\n"
        "a) Identify the root cause.\n"
    )

    # 1. auto_solve=False on exam with NO answer signals -> strip answers + flag low/needs_review
    stripped = merge_and_normalize_results(
        [_sample_chunk_with_hallucinated_answer()],
        raw_text=plain_text,
        auto_solve_missing_answers=False,
        enforce_answer_key_guardrail=True,
    )
    assert stripped.questions[0].correct_answers == []
    assert stripped.questions[0].needs_review is True
    assert stripped.questions[0].confidence_level == "low"
    assert "thiếu đáp án" in (stripped.questions[0].review_reason or "").lower()
    assert stripped.questions[1].sub_questions[0].answer == ""
    assert stripped.questions[1].needs_review is True

    # 2. auto_solve=True on exam with NO answer signals -> keep answers + force needs_review + cap confidence at medium
    suggested = merge_and_normalize_results(
        [_sample_chunk_with_hallucinated_answer()],
        raw_text=plain_text,
        auto_solve_missing_answers=True,
        enforce_answer_key_guardrail=True,
    )
    assert suggested.questions[0].correct_answers == ["A"]
    assert suggested.questions[0].needs_review is True
    assert suggested.questions[0].confidence_level == "medium"
    assert "ai tự giải" in (suggested.questions[0].review_reason or "").lower()
    assert suggested.questions[1].sub_questions[0].answer == "Missing QA gate."
    assert suggested.questions[1].needs_review is True
    assert suggested.questions[1].confidence_level == "medium"

    # 3. Exam WITH explicit answer signals -> keep answers untouched and valid
    with_key_text = plain_text + "\nAnswer Key:\n1-A\n"
    kept = merge_and_normalize_results(
        [_sample_chunk_with_hallucinated_answer()],
        raw_text=with_key_text,
        auto_solve_missing_answers=False,
        enforce_answer_key_guardrail=True,
    )
    assert kept.questions[0].correct_answers == ["A"]
    assert kept.questions[0].needs_review is False
    assert kept.questions[0].confidence_level == "high"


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

    def update(self, payload: Any) -> _FakeQuery:
        self.op = "update"
        self.payload = payload
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        return all(str(row.get(c)) == str(v) for c, v in self.filters)

    def execute(self) -> _FakeResponse:
        rows = self.db.tables[self.table_name]
        if self.op == "select":
            matched = [dict(r) for r in rows if self._matches(r)]
            return _FakeResponse(matched[0] if self.single_mode and matched else (None if self.single_mode else matched))
        if self.op == "update":
            updated = []
            for r in rows:
                if self._matches(r):
                    r.update(self.payload)
                    updated.append(dict(r))
            return _FakeResponse(updated)
        return _FakeResponse(None)


class _FakeSupabase:
    def __init__(self) -> None:
        now_iso = datetime.now(timezone.utc).isoformat()
        self.tables: dict[str, list[dict[str, Any]]] = {
            "profiles": [
                {
                    "id": str(USER_ID),
                    "role": "user",
                    "daily_extraction_limit": 20,
                    "daily_extractions_used": 0,
                    "daily_pages_limit": 100,
                    "daily_pages_used": 0,
                    "quota_reset_date": datetime.now(timezone.utc).date().isoformat(),
                }
            ],
            "extraction_jobs": [
                {
                    "id": str(JOB_ID),
                    "user_id": str(USER_ID),
                    "file_name": "no_answers.docx",
                    "storage_path": f"{USER_ID}/{JOB_ID}/no_answers.docx",
                    "source_file_type": "docx",
                    "mime_type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    "file_size_bytes": 1024,
                    "status": "pending",
                    "total_pages": 1,
                    "processed_pages": 0,
                    "progress_percent": 0,
                    "current_step": None,
                    "quiz_id": None,
                    "error_code": None,
                    "error_message": None,
                    "total_tokens": 0,
                    "created_at": now_iso,
                    "updated_at": now_iso,
                }
            ],
        }

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self, name)


def test_start_extraction_job_forwards_auto_solve_option() -> None:
    db = _FakeSupabase()
    captured: list[Any] = []

    def _fake_run(job_id: UUID, user_id: UUID, *, generation_options: Any = None) -> None:
        captured.append((job_id, user_id, generation_options))

    app.dependency_overrides[get_supabase_admin_client] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=USER_ID, email="user@example.com"
    )
    client = TestClient(app)
    try:
        with (
            patch("app.routers.extraction.get_supabase_admin_client", return_value=db),
            patch("app.routers.extraction.run_extraction_job", side_effect=_fake_run),
        ):
            # Default: auto_solve_missing_answers is False
            r1 = client.post(
                "/api/extraction/jobs",
                json={"job_id": str(JOB_ID), "mode": "extract_exam"},
            )
            assert r1.status_code == 202
            assert captured[-1][2].auto_solve_missing_answers is False

            # Explicit True
            r2 = client.post(
                "/api/extraction/jobs",
                json={
                    "job_id": str(JOB_ID),
                    "mode": "extract_exam",
                    "auto_solve_missing_answers": True,
                },
            )
            assert r2.status_code == 202
            assert captured[-1][2].auto_solve_missing_answers is True
    finally:
        app.dependency_overrides.clear()


def test_gemini_client_logs_extract_exam_action_for_auto_solve_prompt() -> None:
    class _FakeModels:
        def generate_content(self, **_kwargs: Any) -> Any:
            return type(
                "_Resp",
                (),
                {
                    "text": _sample_chunk_with_hallucinated_answer().model_dump_json(),
                    "usage_metadata": type(
                        "_Usage",
                        (),
                        {
                            "prompt_token_count": 100,
                            "candidates_token_count": 50,
                            "total_token_count": 150,
                        },
                    )(),
                },
            )()

    fake_sdk = type("_Sdk", (), {"models": _FakeModels()})()
    logged_actions: list[str] = []

    def _capture_log(**kwargs: Any) -> None:
        logged_actions.append(str(kwargs.get("action")))

    client = GeminiClient(
        api_key="fake-key",
        model="gemini-2.5-flash",
        client=fake_sdk,
    )
    with patch("app.services.gemini_client.log_ai_usage", side_effect=_capture_log):
        client.extract_questions(
            prompt_text="Test",
            system_instruction=EXTRACTION_AUTO_SOLVE_SYSTEM_INSTRUCTION,
        )
        client.extract_questions(
            prompt_text="Test theory",
            system_instruction=THEORY_GENERATION_SYSTEM_INSTRUCTION,
        )

    assert logged_actions == ["extract_exam", "generate_theory"]
