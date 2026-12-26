from __future__ import annotations

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

NonEmptyStr = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]

QuizMode = Literal["practice", "exam"]
QuestionType = Literal[
    "single_choice", "multiple_choice", "true_false", "short_answer", "long_answer"
]
SUPPORTED_QUESTION_TYPES: tuple[dict[str, str], ...] = (
    {
        "value": "single_choice",
        "label": "Trắc nghiệm (1 đáp án)",
        "shortDescription": "Chọn 1 đáp án đúng nhất trong các lựa chọn A–D",
    },
    {
        "value": "multiple_choice",
        "label": "Trắc nghiệm (nhiều đáp án)",
        "shortDescription": "Chọn từ 2 đáp án đúng trở lên",
    },
    {
        "value": "true_false",
        "label": "Đúng / Sai",
        "shortDescription": "Đánh giá nhận định Đúng hoặc Sai theo lý thuyết",
    },
    {
        "value": "short_answer",
        "label": "Trả lời ngắn",
        "shortDescription": "Điền khái niệm, định nghĩa hoặc mệnh đề ngắn",
    },
    {
        "value": "long_answer",
        "label": "Tự luận / Tình huống",
        "shortDescription": "Phân tích sâu hoặc giải quyết tình huống thực tế",
    },
)
GradingStatus = Literal["exact_match", "semantic_match", "partial", "incorrect"]
ConfidenceLevel = Literal["high", "medium", "low"]
ExtractionStatus = Literal[
    "pending", "queued", "processing", "review_ready", "completed", "failed"
]
SourceFileType = Literal["pdf", "docx", "image"]


class QuestionOptionSchema(BaseModel):
    """Một lựa chọn đáp án trong câu hỏi trắc nghiệm / đúng-sai."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: str = Field(..., min_length=1)
    label: str = Field(..., min_length=1)
    content: str = Field(..., min_length=1)


class SubQuestionSchema(BaseModel):
    """Một ý con (a, b, c, d...) trong câu hỏi tự luận có tình huống (Scenario)."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    label: str = Field(..., min_length=1)
    prompt: str = Field(..., min_length=1)
    answer: str = ""
    translation: str | None = None


class SubQuestionForExamSchema(BaseModel):
    """DTO ý con ở chế độ Exam Mode — TUYỆT ĐỐI KHÔNG chứa answer hay translation."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    label: str = Field(..., min_length=1)
    prompt: str = Field(..., min_length=1)


class SubQuestionGradeResult(BaseModel):
    """Kết quả chấm điểm riêng cho từng ý con (a, b, c, d) của câu tự luận."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    label: str = Field(..., min_length=1)
    is_correct: bool
    grading_status: GradingStatus
    ai_feedback: str | None = None


class QuestionSchema(BaseModel):
    """Schema chuẩn của một câu hỏi (Single Source of Truth theo docs/SCHEMA.md)."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    order_index: int = Field(..., ge=1)
    question_type: QuestionType
    stem: str = Field(..., min_length=1)
    context_text: str | None = None
    sub_questions: list[SubQuestionSchema] = Field(default_factory=list)
    options: list[QuestionOptionSchema] = Field(default_factory=list)
    correct_answers: list[NonEmptyStr] = Field(default_factory=list)
    explanation: str | None = None
    image_url: str | None = None
    source_page: int | None = Field(default=None, ge=1)
    confidence_level: ConfidenceLevel
    needs_review: bool
    review_reason: str | None = None

    @model_validator(mode="after")
    def validate_question_invariants(self) -> QuestionSchema:
        option_ids = [opt.id for opt in self.options]
        if len(option_ids) != len(set(option_ids)):
            raise ValueError("Option IDs must be unique within a question.")

        if self.question_type in ("short_answer", "long_answer"):
            if len(self.options) != 0:
                raise ValueError(
                    f"{self.question_type} questions must have an empty options list."
                )
        else:
            if len(self.options) < 2 and not self.needs_review:
                raise ValueError(
                    f"{self.question_type} questions with fewer than 2 options must have needs_review=True."
                )
            option_id_set = set(option_ids)
            invalid_answers = [
                ans for ans in self.correct_answers if ans not in option_id_set
            ]
            if invalid_answers:
                raise ValueError(
                    f"correct_answers contain IDs not found in options: {invalid_answers}"
                )
            if (
                self.question_type in ("single_choice", "true_false")
                and len(self.correct_answers) > 1
            ):
                raise ValueError(
                    f"{self.question_type} questions cannot have more than 1 correct answer."
                )

        has_complete_sub_answers = (
            len(self.sub_questions) > 0
            and all(bool(sq.answer.strip()) for sq in self.sub_questions)
        )
        if len(self.correct_answers) == 0 and not has_complete_sub_answers and not self.needs_review:
            raise ValueError(
                "Questions without correct_answers must have needs_review=True."
            )

        return self


class QuestionForExamSchema(BaseModel):
    """DTO câu hỏi ở chế độ Exam Mode — TUYỆT ĐỐI KHÔNG chứa correct_answers, explanation hay sub_questions[*].answer/translation."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: UUID
    order_index: int = Field(..., ge=1)
    question_type: QuestionType
    stem: str = Field(..., min_length=1)
    context_text: str | None = None
    sub_questions: list[SubQuestionForExamSchema] = Field(default_factory=list)
    options: list[QuestionOptionSchema] = Field(default_factory=list)
    image_url: str | None = None
    source_page: int | None = Field(default=None, ge=1)


class ExtractionResultSchema(BaseModel):
    """Schema đầu ra từ Gemini API cho một chunk hoặc toàn bộ tài liệu."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    detected_subject: str | None = None
    detected_title: str | None = None
    cheat_sheet_md: str | None = None
    questions: list[QuestionSchema] = Field(default_factory=list)


class ExtractionJobStatus(BaseModel):
    """Contract trạng thái job bóc tách trả về cho Frontend khi upload & polling."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    job_id: UUID
    status: ExtractionStatus
    file_name: str = Field(..., min_length=1)
    source_file_type: SourceFileType
    total_pages: int = Field(..., ge=1)
    processed_pages: int = Field(..., ge=0)
    progress_percent: int = Field(..., ge=0, le=100)
    current_step: str | None = None
    quiz_id: UUID | None = None
    error_code: str | None = None
    error_message: str | None = None
    total_tokens_used: int = Field(default=0, ge=0)
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="after")
    def validate_job_invariants(self) -> ExtractionJobStatus:
        if self.processed_pages > self.total_pages:
            raise ValueError("processed_pages cannot exceed total_pages.")
        if self.status in ("completed", "review_ready") and self.progress_percent != 100:
            raise ValueError(f"{self.status} job must have progress_percent equal to 100.")
        if self.status == "failed" and not (self.error_code or self.error_message):
            raise ValueError("failed job must include error_code or error_message.")
        return self
