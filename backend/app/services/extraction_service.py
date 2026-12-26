from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal
from uuid import UUID

import httpx

from app.core.config import settings
from app.core.supabase_client import get_supabase_admin_client
from app.schemas.quiz import ExtractionResultSchema, QuestionSchema
from app.services.gemini_client import (
    EXTRACTION_AUTO_SOLVE_SYSTEM_INSTRUCTION,
    THEORY_GENERATION_SYSTEM_INSTRUCTION,
    GeminiClient,
    GeminiClientError,
)
from app.services.parsers.docx_parser import parse_docx_bytes
from app.services.parsers.image_parser import normalize_image_bytes
from app.services.parsers.pdf_parser import PdfChunk, parse_pdf_bytes
from app.services.parsers.validator import FileValidationError, validate_document_bytes

logger = logging.getLogger(__name__)

ORPHAN_SCENARIO_REASON = (
    "Nghi ngờ bị tách từ câu tự luận có tình huống — thiếu nội dung Scenario."
)
_SUB_QUESTION_PREFIX_RE = re.compile(r"^(?:\(?[a-d]\)|[a-d]\.)\s+", re.IGNORECASE)
_CONTEXT_DEPENDENT_PHRASES = (
    "from the scenario",
    "in the scenario",
    "the current process",
    "the support team",
    "the company's",
    "the company",
    "tình huống trên",
    "đoạn văn trên",
)


_HEADING_ONLY_CONTEXT_RE = re.compile(
    r"^(?:lecture|chapter|part|section|step|unit|module|topic|bài|chương|phần|bước)\s*[0-9ivx]*\b",
    re.IGNORECASE,
)
_SECTION_TITLE_RE = re.compile(
    r"^(?:part|phần|section|chương|chapter)\s+[ivxlcdm\d]+\b",
    re.IGNORECASE,
)
_QUESTION_TYPE_ONLY_TITLE_RE = re.compile(
    r"^(?:câu\s+hỏi\s+)?(?:multiple[\s-]*choice|short[\s-]*answer|long[\s-]*answer|essay|true[\s/]*false|trắc\s+nghiệm|tự\s+luận|trả\s+lời\s+ngắn|trả\s+lời\s+dài)(?:\s+questions?)?[\s.:–—-]*$",
    re.IGNORECASE,
)
_DOCX_TAG_STRIP_RE = re.compile(
    r"\[/?(?:BOLD|UNDERLINE|COLOR(?::#[0-9A-Fa-f]+)?|HIGHLIGHT(?::[^\]]+)?)\]"
)
_NUMBERED_QUESTION_LINE_RE = re.compile(
    r"^(?:question\s+\d+|câu\s+\d+|\d+\s*[.)])\s+",
    re.IGNORECASE,
)


def is_section_heading_title(title: str | None) -> bool:
    """Kiểm tra tiêu đề có bị nhầm là tên phần con (PART I..., Short-Answer Questions...) không."""
    if not title or not title.strip():
        return True
    cleaned = title.strip()
    if _SECTION_TITLE_RE.match(cleaned):
        return True
    if _QUESTION_TYPE_ONLY_TITLE_RE.match(cleaned):
        return True
    return False


def clean_filename_to_title(file_name: str | None) -> str | None:
    """Chuyển tên file (bỏ đuôi, thay _/- bằng dấu cách) thành tiêu đề dự phòng sạch."""
    if not file_name or not file_name.strip():
        return None
    stem = re.sub(r"\.[^.]+$", "", file_name.strip())
    stem = re.sub(r"[_-]+", " ", stem)
    stem = re.sub(r"\s+", " ", stem).strip()
    return stem or None


def _join_header_lines(lines: list[str] | tuple[str, ...]) -> str | None:
    """Ghép tối đa 2 dòng tiêu đề đầu tiên hợp lệ thành 1 tên bộ đề gọn."""
    valid: list[str] = []
    for raw_line in lines:
        plain = _DOCX_TAG_STRIP_RE.sub("", raw_line).strip()
        if not plain:
            continue
        if is_section_heading_title(plain) or _NUMBERED_QUESTION_LINE_RE.match(plain):
            break
        if 3 <= len(plain) <= 140:
            valid.append(plain)
        if len(valid) >= 2:
            break
    if not valid:
        return None
    if len(valid) == 1:
        return valid[0]
    first = valid[0].rstrip(" -–—:")
    second = valid[1].lstrip(" -–—:")
    combined = f"{first} - {second}" if second else first
    return combined[:160].strip()


def extract_first_valid_title_line(raw_text: str | None) -> str | None:
    """Tìm và ghép gọn tối đa 2 dòng tiêu đề chung hợp lệ ở phần đầu tài liệu (trước PART I)."""
    if not raw_text:
        return None
    candidate_lines: list[str] = []
    for raw_line in raw_text.splitlines():
        plain = _DOCX_TAG_STRIP_RE.sub("", raw_line).strip()
        if not plain:
            continue
        if is_section_heading_title(plain) or _NUMBERED_QUESTION_LINE_RE.match(plain):
            break
        candidate_lines.append(plain)
        if len(candidate_lines) >= 5:
            break
    return _join_header_lines(candidate_lines)


def sanitize_detected_title(
    detected_title: str | None,
    *,
    document_header_lines: list[str] | tuple[str, ...] | None = None,
    raw_text: str | None = None,
    file_name: str | None = None,
) -> str | None:
    """
    Chặn AI lấy nhầm tiêu đề phần con (PART I..., Multiple-Choice Questions...) làm tên bộ đề;
    tự động fallback sang document_header_lines (tối đa 2 dòng đầu hợp lệ), rồi raw_text,
    và cuối cùng là tên file đã làm sạch.
    """
    if detected_title and not is_section_heading_title(detected_title):
        return detected_title.strip()
    if document_header_lines:
        from_headers = _join_header_lines(document_header_lines)
        if from_headers:
            return from_headers
    from_doc = extract_first_valid_title_line(raw_text)
    if from_doc:
        return from_doc
    return clean_filename_to_title(file_name)


def is_heading_only_context(text: str | None) -> bool:
    """Phát hiện context_text chỉ là 1 dòng tiêu đề bài học/chương chứ không phải đoạn Scenario thật."""
    if not text or not text.strip():
        return False
    stripped = text.strip()
    lines = [ln.strip() for ln in stripped.splitlines() if ln.strip()]
    if len(lines) != 1:
        return False
    single_line = lines[0]
    if len(single_line) > 120:
        return False
    return bool(_HEADING_ONLY_CONTEXT_RE.match(single_line))


def sanitize_question_scenario_fields(
    question_type: str,
    context_text: str | None,
    sub_questions: list[Any],
) -> tuple[str | None, list[Any]]:
    """
    Chỉ cho phép context_text và sub_questions ở câu long_answer;
    đồng thời loại bỏ các tiêu đề bài học ngắn bị AI nhầm thành Scenario.
    """
    if question_type != "long_answer":
        return None, []
    cleaned_context = context_text.strip() if isinstance(context_text, str) and context_text.strip() else None
    if is_heading_only_context(cleaned_context):
        cleaned_context = None
    return cleaned_context, list(sub_questions)


def is_suspected_orphan_subquestion(question: QuestionSchema) -> bool:
    """Phát hiện câu hỏi có dấu hiệu bị tách rời khỏi Scenario cha (thiếu context_text)."""
    if question.context_text and question.context_text.strip():
        return False
    stem = question.stem.strip()
    if _SUB_QUESTION_PREFIX_RE.match(stem):
        return True
    lower_stem = stem.lower()
    return any(phrase in lower_stem for phrase in _CONTEXT_DEPENDENT_PHRASES)


_ANSWER_KEY_PHRASE_RE = re.compile(
    r"(?:^|\b)(?:answer|answers|ans|đáp\s*án|lời\s*giải|correct\s*answer|answer\s*key|bảng\s*đáp\s*án)\s*[:\-–—]",
    re.IGNORECASE | re.MULTILINE,
)
_CHECKMARK_OR_STAR_OPTION_RE = re.compile(
    r"[✓✔✅]|\*[A-H][\.\)]|[A-H]\*[\.\)]"
)
_COMPACT_ANSWER_PAIR_RE = re.compile(
    r"(?:câu\s*)?\d+\s*[\.\-:\)]\s*[A-H](?:\s|$|,|;|\|)",
    re.IGNORECASE,
)
_TABLE_KEY_CONTEXT_RE = re.compile(r"(?:đáp\s*án|answer\s*key|\bkey\b)", re.IGNORECASE)
_STYLE_TAG_STRIP_RE = re.compile(
    r"\[/?(?:BOLD|UNDERLINE|COLOR(?::#[0-9A-Fa-f]+)?|HIGHLIGHT(?::[^\]]+)?)\]"
)
_STYLE_TAG_TOKEN_RE = re.compile(
    r"\[(BOLD|UNDERLINE|COLOR:#[0-9A-Fa-f]+|HIGHLIGHT:[^\]]+)\]"
)
_OPTION_LINE_RE = re.compile(
    r"^\s*(?:\[/?(?:BOLD|UNDERLINE|COLOR(?::#[0-9A-Fa-f]+)?|HIGHLIGHT(?::[^\]]+)?)\]\s*)*"
    r"[A-H][\.\)]\s*(.+)$"
)
_OPTION_LABEL_PREFIX_RE = re.compile(
    r"^\s*(?:\[/?(?:BOLD|UNDERLINE|COLOR(?::#[0-9A-Fa-f]+)?|HIGHLIGHT(?::[^\]]+)?)\]\s*)*"
    r"[A-H][\.\)](?:\s*\[/(?:BOLD|UNDERLINE|COLOR|HIGHLIGHT)\])*\s*"
)
_AI_SUGGESTED_REVIEW_REASON = "Đáp án do AI tự giải gợi ý — vui lòng kiểm tra lại."
_MISSING_ANSWER_REVIEW_REASON = "Thiếu đáp án đúng trong tài liệu gốc."


_STYLE_TAG_CLOSE_RE = re.compile(r"\[/(BOLD|UNDERLINE|COLOR|HIGHLIGHT)\]")
_OPTION_LEADING_TAGS_RE = re.compile(
    r"^\s*((?:\[(?:BOLD|UNDERLINE|COLOR:#[0-9A-Fa-f]+|HIGHLIGHT:[^\]]+)\]\s*)+)[A-H][\.\)]"
)
_OPTION_LABEL_ONLY_CLOSED_RE = re.compile(
    r"^\s*(?:\[(?:BOLD|UNDERLINE|COLOR:#[0-9A-Fa-f]+|HIGHLIGHT:[^\]]+)\]\s*)+[A-H][\.\)]\s*(?:\[/(?:BOLD|UNDERLINE|COLOR|HIGHLIGHT)\]\s*)+"
)


def _extract_option_content_style_tags(raw_line: str) -> frozenset[str]:
    """
    Trích các thẻ định dạng áp dụng lên PHẦN NỘI DUNG của lựa chọn (A./B./C./D.).
    Bỏ qua trường hợp chỉ riêng nhãn 'A.' được in đậm ([BOLD]A.[/BOLD] nội dung thường),
    nhưng giữ lại khi cả dòng được bọc ([BOLD]A. Nội dung đúng[/BOLD]).
    """
    content_part = _OPTION_LABEL_PREFIX_RE.sub("", raw_line, count=1).strip()
    if not content_part:
        return frozenset()

    tags: set[str] = set(_STYLE_TAG_TOKEN_RE.findall(content_part))

    # Nếu nhãn đầu dòng được bọc style nhưng KHÔNG đóng ngay sau dấu chấm ('A.'),
    # nghĩa là style đó kéo dài vào phần nội dung lựa chọn (vd: [BOLD]A. Correct[/BOLD]).
    if not _OPTION_LABEL_ONLY_CLOSED_RE.match(raw_line):
        leading = _OPTION_LEADING_TAGS_RE.match(raw_line)
        if leading:
            tags.update(_STYLE_TAG_TOKEN_RE.findall(leading.group(1)))

    # Bổ sung fallback nếu content_part có thẻ đóng mà không có thẻ mở tương ứng
    for close_name in _STYLE_TAG_CLOSE_RE.findall(content_part):
        if close_name in ("BOLD", "UNDERLINE") and close_name not in tags:
            tags.add(close_name)

    return frozenset(tags)


def document_has_explicit_answer_signals(raw_text: str | None) -> bool:
    """
    Kiểm tra xem văn bản gốc của đề thi có dấu hiệu chứa đáp án rõ ràng hay không.
    - Nếu raw_text rỗng/None (PDF scan thuần hoặc ảnh) -> trả True để không xóa đáp án Vision nhìn thấy.
    - Trả True nếu có từ khóa Answer:/Đáp án:/Key:, dấu tick/dấu *, bảng đáp án,
      hoặc có ít nhất một lựa chọn có định dạng (BOLD/UNDERLINE/COLOR/HIGHLIGHT) khác biệt với lựa chọn còn lại.
    """
    if raw_text is None or not raw_text.strip():
        return True

    plain_text = _STYLE_TAG_STRIP_RE.sub("", raw_text)
    if _ANSWER_KEY_PHRASE_RE.search(plain_text):
        return True
    if _CHECKMARK_OR_STAR_OPTION_RE.search(plain_text):
        return True

    compact_matches = _COMPACT_ANSWER_PAIR_RE.findall(plain_text)
    if len(compact_matches) >= 2:
        return True
    if len(compact_matches) == 1 and _TABLE_KEY_CONTEXT_RE.search(plain_text):
        return True

    option_style_signatures: list[frozenset[str]] = []
    for raw_line in raw_text.splitlines():
        if not _OPTION_LINE_RE.match(raw_line):
            continue
        option_style_signatures.append(_extract_option_content_style_tags(raw_line))

    if len(option_style_signatures) >= 2:
        unique_signatures = set(option_style_signatures)
        if len(unique_signatures) > 1:
            return True

    return False


def merge_and_normalize_results(
    chunk_results: list[ExtractionResultSchema],
    *,
    document_header_lines: list[str] | tuple[str, ...] | None = None,
    raw_text: str | None = None,
    file_name: str | None = None,
    deduplicate_stems: bool = False,
    auto_solve_missing_answers: bool = False,
    enforce_answer_key_guardrail: bool = False,
) -> ExtractionResultSchema:
    """
    Gộp kết quả từ nhiều chunk, đánh số lại order_index từ 1..N,
    tùy chọn loại bỏ câu trùng lặp (khi sinh nhiều cụm từ lý thuyết),
    tùy chọn áp dụng guardrail chống AI tự giải đáp án khi đề không có answer key,
    và tự động set needs_review = True nếu thiếu đáp án, dưới 2 lựa chọn,
    hoặc confidence_level == 'low'.
    """
    detected_subject: str | None = None
    detected_title: str | None = None
    normalized_questions: list[QuestionSchema] = []
    seen_stems: set[str] = set()
    missing_explicit_answers = (
        enforce_answer_key_guardrail
        and raw_text is not None
        and not document_has_explicit_answer_signals(raw_text)
    )

    for chunk in chunk_results:
        if not detected_subject and chunk.detected_subject:
            detected_subject = chunk.detected_subject
        if not detected_title and chunk.detected_title:
            detected_title = chunk.detected_title

        for raw_q in chunk.questions:
            if deduplicate_stems:
                stem_key = re.sub(r"\W+", "", raw_q.stem.lower())
                if stem_key and stem_key in seen_stems:
                    continue
                if stem_key:
                    seen_stems.add(stem_key)
            sanitized_context, sanitized_subs = sanitize_question_scenario_fields(
                raw_q.question_type,
                raw_q.context_text,
                raw_q.sub_questions,
            )
            working_q = raw_q.model_copy(
                update={
                    "context_text": sanitized_context,
                    "sub_questions": sanitized_subs,
                }
            )

            reasons: list[str] = []
            if working_q.review_reason:
                reasons.append(working_q.review_reason)

            needs_review = working_q.needs_review
            confidence_level = working_q.confidence_level
            correct_answers = list(working_q.correct_answers)

            if missing_explicit_answers:
                if not auto_solve_missing_answers:
                    correct_answers = []
                    if working_q.sub_questions:
                        working_q = working_q.model_copy(
                            update={
                                "sub_questions": [
                                    sq.model_copy(update={"answer": ""})
                                    for sq in working_q.sub_questions
                                ]
                            }
                        )
                    needs_review = True
                    confidence_level = "low"
                    if _MISSING_ANSWER_REVIEW_REASON.lower() not in " ".join(reasons).lower():
                        reasons.append(_MISSING_ANSWER_REVIEW_REASON)
                else:
                    has_any_answer = bool(correct_answers) or any(
                        bool(sq.answer.strip()) for sq in working_q.sub_questions
                    )
                    if has_any_answer:
                        needs_review = True
                        if confidence_level == "high":
                            confidence_level = "medium"
                        if "ai tự giải" not in " ".join(reasons).lower():
                            reasons.append(_AI_SUGGESTED_REVIEW_REASON)

            working_q = working_q.model_copy(update={"correct_answers": correct_answers})

            has_complete_sub_answers = (
                len(working_q.sub_questions) > 0
                and all(bool(sq.answer.strip()) for sq in working_q.sub_questions)
            )
            has_missing_sub_answer = (
                len(working_q.sub_questions) > 0
                and any(not sq.answer.strip() for sq in working_q.sub_questions)
            )

            if len(working_q.correct_answers) == 0 and not has_complete_sub_answers:
                needs_review = True
                if "thiếu đáp án" not in " ".join(reasons).lower():
                    reasons.append(_MISSING_ANSWER_REVIEW_REASON)

            if has_missing_sub_answer:
                needs_review = True
                reasons.append("Một hoặc nhiều ý con trong câu tự luận chưa có đáp án mẫu.")

            if working_q.question_type not in ("short_answer", "long_answer") and len(working_q.options) < 2:
                needs_review = True
                reasons.append("Câu hỏi trắc nghiệm có ít hơn 2 lựa chọn.")

            if is_suspected_orphan_subquestion(working_q):
                needs_review = True
                confidence_level = "low"
                reasons.append(ORPHAN_SCENARIO_REASON)

            if confidence_level == "low":
                needs_review = True
                if not reasons:
                    reasons.append("Độ tin cậy bóc tách thấp (low).")

            merged_reason = " ".join(dict.fromkeys(r.strip() for r in reasons if r.strip())) or None

            normalized_questions.append(
                QuestionSchema.model_validate(
                    {
                        **working_q.model_dump(),
                        "order_index": len(normalized_questions) + 1,
                        "confidence_level": confidence_level,
                        "needs_review": needs_review,
                        "review_reason": merged_reason if needs_review else None,
                    }
                )
            )

    final_title = sanitize_detected_title(
        detected_title,
        document_header_lines=document_header_lines,
        raw_text=raw_text,
        file_name=file_name,
    )

    return ExtractionResultSchema(
        detected_subject=detected_subject,
        detected_title=final_title,
        questions=normalized_questions,
    )


def _extract_signed_url(signed_payload: Any) -> str:
    if isinstance(signed_payload, dict):
        url = signed_payload.get("signedURL") or signed_payload.get("signedUrl") or signed_payload.get("signed_url")
        if isinstance(url, str) and url:
            return url
    raise RuntimeError("Supabase Storage không trả về Signed URL hợp lệ.")


def _download_from_private_storage(
    supabase: Any,
    storage_path: str,
    *,
    bucket: str | None = None,
    ttl_seconds: int | None = None,
) -> bytes:
    target_bucket = bucket or settings.storage_bucket_documents
    ttl = ttl_seconds or settings.signed_url_ttl_seconds
    signed = supabase.storage.from_(target_bucket).create_signed_url(storage_path, ttl)
    signed_url = _extract_signed_url(signed)

    with httpx.Client(timeout=60.0) as http_client:
        resp = http_client.get(signed_url)
        resp.raise_for_status()
        return resp.content


def _build_pdf_chunk_prompt(chunk: PdfChunk) -> tuple[str, list[tuple[bytes, str]]]:
    text_sections: list[str] = [
        f"Bóc tách toàn bộ câu hỏi từ các trang {chunk.start_page} đến {chunk.end_page} của tài liệu PDF."
    ]
    images: list[tuple[bytes, str]] = []

    for page in chunk.pages:
        if page.mode == "image" and page.image_bytes and page.image_mime_type:
            text_sections.append(
                f"--- TRANG {page.page_number} (ĐÍNH KÈM ẢNH SCAN/CÔNG THỨC) ---"
            )
            if page.text:
                text_sections.append(f"Gợi ý OCR sơ bộ:\n{page.text}")
            images.append((page.image_bytes, page.image_mime_type))
        else:
            text_sections.append(f"--- TRANG {page.page_number} ---\n{page.text or ''}")

    return "\n\n".join(text_sections), images


def _update_job(supabase: Any, job_id: str, fields: dict[str, Any]) -> None:
    supabase.table("extraction_jobs").update(fields).eq("id", job_id).execute()


def _increment_profile_quota(
    supabase: Any,
    user_id: str,
    profile: dict[str, Any],
    pages_processed: int,
) -> None:
    today = date.today()
    today_iso = today.isoformat()
    raw_reset = str(profile.get("quota_reset_date") or "")[:10]

    if raw_reset < today_iso:
        new_files_used = 1
        new_pages_used = pages_processed
    else:
        new_files_used = int(profile.get("daily_extractions_used", 0)) + 1
        new_pages_used = int(profile.get("daily_pages_used", 0)) + pages_processed

    supabase.table("profiles").update(
        {
            "daily_extractions_used": new_files_used,
            "daily_pages_used": new_pages_used,
            "quota_reset_date": today_iso,
        }
    ).eq("id", user_id).execute()


QuestionCountMode = Literal["auto", "custom"]
TheoryDifficulty = Literal["mixed", "easy", "medium", "hard"]

MAX_QUESTIONS_PER_THEORY_CHUNK = 25

BLOOM_DIFFICULTY_CRITERIA: dict[TheoryDifficulty, str] = {
    "mixed": (
        "Hỗn hợp – Chuẩn đề thi (Thang Bloom): phân bổ khoảng 30% Nhận biết "
        "(khái niệm, định nghĩa cơ bản), 50% Hiểu & Vận dụng (so sánh, giải thích nguyên lý, "
        "áp dụng ví dụ), và 20% Phân tích & Tình huống (case study, tìm lỗi sai, tổng hợp nhiều ý)."
    ),
    "easy": (
        "Dễ – Nhận biết (Bloom Remember): hỏi trực tiếp khái niệm, định nghĩa, thuật ngữ, "
        "liệt kê ý chính có sẵn trong tài liệu; các phương án nhiễu rõ ràng, dễ phân biệt."
    ),
    "medium": (
        "Trung bình – Hiểu & Vận dụng (Bloom Understand & Apply): yêu cầu so sánh, giải thích "
        "nguyên lý hoạt động, hoặc áp dụng kiến thức vào ví dụ cụ thể; đáp án nhiễu hợp lý."
    ),
    "hard": (
        "Khó – Phân tích & Tình huống (Bloom Analyze & Evaluate): đặt bài toán hoặc tình huống "
        "thực tế (case study), tìm lỗi sai, đánh giá hoặc tổng hợp nhiều ý; đáp án nhiễu rất sát."
    ),
}


@dataclass(frozen=True)
class TheoryGenerationOptions:
    """Cấu hình sinh câu hỏi tự động từ tài liệu lý thuyết."""

    mode: Literal["extract_exam", "generate_from_theory"] = "extract_exam"
    question_count_mode: QuestionCountMode = "auto"
    question_count: int | None = None
    question_types: tuple[str, ...] = ("single_choice", "short_answer")
    difficulty: TheoryDifficulty = "mixed"
    generate_cheat_sheet: bool = True
    auto_solve_missing_answers: bool = False


def estimate_auto_question_count(
    *,
    total_pages: int = 1,
    word_count: int = 0,
) -> int:
    """
    Ước lượng số câu hỏi hợp lý cho chế độ Tự động theo độ dài tài liệu:
    ~4 câu mỗi trang lý thuyết (hoặc ~1 câu mỗi 120 từ), kẹp trong khoảng [8, 60].
    """
    page_based = max(1, int(total_pages)) * 4
    word_based = round(max(0, int(word_count)) / 120) if word_count > 0 else 0
    raw = max(page_based, word_based) if word_based > 0 else page_based
    return max(8, min(60, raw))


def allocate_chunk_question_targets(
    total_target: int,
    num_chunks: int,
) -> list[int]:
    """Phân bổ đều số câu cần sinh cho từng cụm chunk sao cho tổng khớp total_target."""
    safe_chunks = max(1, num_chunks)
    safe_total = max(safe_chunks, total_target)
    base = safe_total // safe_chunks
    remainder = safe_total % safe_chunks
    return [base + (1 if idx < remainder else 0) for idx in range(safe_chunks)]


def split_text_for_theory_chunks(
    text: str,
    *,
    total_target: int,
    existing_chunks: list[str],
) -> list[str]:
    """Khi tổng số câu > 30, đảm bảo chia đủ số cụm (mỗi cụm <= 25 câu) để không cắt cụt JSON."""
    min_chunks_needed = max(
        len(existing_chunks),
        (total_target + MAX_QUESTIONS_PER_THEORY_CHUNK - 1) // MAX_QUESTIONS_PER_THEORY_CHUNK,
    )
    if min_chunks_needed <= len(existing_chunks) or not text.strip():
        return existing_chunks if existing_chunks else [text]

    lines = [ln for ln in text.splitlines() if ln.strip()]
    if len(lines) < min_chunks_needed:
        return existing_chunks if existing_chunks else [text]

    chunk_size = max(1, (len(lines) + min_chunks_needed - 1) // min_chunks_needed)
    return [
        "\n".join(lines[i : i + chunk_size])
        for i in range(0, len(lines), chunk_size)
    ]


def build_theory_generation_prompt(
    content_text: str,
    *,
    options: TheoryGenerationOptions,
    target_count: int,
    part_label: str,
) -> str:
    bloom_criteria = BLOOM_DIFFICULTY_CRITERIA[options.difficulty]
    type_map = {
        "single_choice": "Trắc nghiệm 1 đáp án (single_choice, đủ 4 lựa chọn A–D)",
        "multiple_choice": "Trắc nghiệm nhiều đáp án (multiple_choice, đủ 4 lựa chọn A–D, có >= 2 đáp án đúng)",
        "true_false": "Đúng / Sai (true_false, 2 lựa chọn Đúng / Sai)",
        "short_answer": "Trả lời ngắn (short_answer)",
        "long_answer": "Tự luận / Tình huống (long_answer)",
    }
    allowed_types_desc = ", ".join(
        type_map.get(t, t) for t in options.question_types
    )
    return (
        f"Hãy đọc kỹ tài liệu LÝ THUYẾT ({part_label}) dưới đây và TỰ SINH đúng khoảng {target_count} câu hỏi ôn tập không trùng lặp.\n"
        f"- Loại câu hỏi được phép sinh: {allowed_types_desc}.\n"
        f"- Tiêu chí độ khó (Thang Bloom): {bloom_criteria}\n"
        f"- Mỗi câu hỏi BẮT BUỘC có đáp án đúng rõ ràng và lời giải thích ngắn gọn (1–2 câu).\n\n"
        f"NỘI DUNG TÀI LIỆU LÝ THUYẾT:\n{content_text}"
    )


def run_extraction_job(
    job_id: UUID,
    user_id: UUID,
    *,
    supabase_client: Any | None = None,
    gemini_client: GeminiClient | None = None,
    download_fn: Any | None = None,
    generation_options: TheoryGenerationOptions | None = None,
) -> None:
    """
    Background worker thực thi pipeline bóc tách:
    Tải file bằng Signed URL -> Validate -> Parse & Chunk -> Gọi Gemini ->
    Gộp câu hỏi & set needs_review -> Lưu raw_extracted_json & chuyển review_ready.
    """
    job_id_str = str(job_id)
    user_id_str = str(user_id)
    supabase = supabase_client or get_supabase_admin_client()
    gemini = gemini_client or GeminiClient()

    try:
        job_resp = (
            supabase.table("extraction_jobs")
            .select("*")
            .eq("id", job_id_str)
            .eq("user_id", user_id_str)
            .single()
            .execute()
        )
        job_row: dict[str, Any] = job_resp.data

        profile_resp = (
            supabase.table("profiles")
            .select("*")
            .eq("id", user_id_str)
            .single()
            .execute()
        )
        profile_row: dict[str, Any] = profile_resp.data

        _update_job(
            supabase,
            job_id_str,
            {
                "status": "processing",
                "progress_percent": 5,
                "current_step": "Đang tải tệp từ kho lưu trữ bảo mật...",
                "error_code": None,
                "error_message": None,
            },
        )

        storage_path = str(job_row["storage_path"])
        if download_fn is not None:
            file_bytes = download_fn(storage_path)
        else:
            file_bytes = _download_from_private_storage(supabase, storage_path)

        validated = validate_document_bytes(file_bytes, profile=profile_row)

        total_pages = validated.page_count
        _update_job(
            supabase,
            job_id_str,
            {
                "mime_type": validated.mime_type,
                "source_file_type": validated.source_file_type,
                "file_size_bytes": validated.file_size_bytes,
                "total_pages": total_pages,
                "processed_pages": 0,
                "progress_percent": 15,
                "current_step": "Đang phân tích cấu trúc tài liệu...",
            },
        )

        chunk_results: list[ExtractionResultSchema] = []
        raw_document_text: str | None = None
        document_header_lines: tuple[str, ...] = ()
        total_prompt_tokens = 0
        total_candidates_tokens = 0
        total_tokens = 0
        model_used = gemini.model

        is_theory_mode = (
            generation_options is not None
            and generation_options.mode == "generate_from_theory"
        )
        auto_solve = bool(
            not is_theory_mode
            and generation_options is not None
            and generation_options.auto_solve_missing_answers
        )
        custom_system_instruction = (
            THEORY_GENERATION_SYSTEM_INSTRUCTION
            if is_theory_mode
            else EXTRACTION_AUTO_SOLVE_SYSTEM_INSTRUCTION
            if auto_solve
            else None
        )

        if validated.source_file_type == "docx":
            parsed_docx = parse_docx_bytes(file_bytes)
            raw_document_text = parsed_docx.full_text
            document_header_lines = parsed_docx.document_header_lines
            total_pages = parsed_docx.total_pages
            chunks = parsed_docx.chunks

            if is_theory_mode and generation_options is not None:
                word_count = len((raw_document_text or "").split())
                total_target = (
                    generation_options.question_count
                    if generation_options.question_count_mode == "custom"
                    and generation_options.question_count is not None
                    else estimate_auto_question_count(
                        total_pages=total_pages, word_count=word_count
                    )
                )
                theory_texts = split_text_for_theory_chunks(
                    raw_document_text or "",
                    total_target=total_target,
                    existing_chunks=[c.text for c in chunks],
                )
                total_chunks = max(len(theory_texts), 1)
                targets = allocate_chunk_question_targets(total_target, total_chunks)

                _update_job(
                    supabase,
                    job_id_str,
                    {
                        "total_pages": total_pages,
                        "progress_percent": 20,
                        "current_step": f"Đang sinh ~{total_target} câu hỏi từ lý thuyết Word ({total_chunks} cụm)...",
                    },
                )

                for idx, chunk_text in enumerate(theory_texts, start=1):
                    prompt = build_theory_generation_prompt(
                        chunk_text,
                        options=generation_options,
                        target_count=targets[idx - 1],
                        part_label=f"cụm {idx}/{total_chunks}",
                    )
                    ai_resp = gemini.extract_questions(
                        prompt_text=prompt,
                        job_id=job_id_str,
                        chunk_label=f"docx-theory-{idx}/{total_chunks}",
                        system_instruction=custom_system_instruction,
                    )
                    chunk_results.append(ai_resp.result)
                    total_prompt_tokens += ai_resp.prompt_tokens
                    total_candidates_tokens += ai_resp.candidates_tokens
                    total_tokens += ai_resp.total_tokens
                    model_used = ai_resp.model_used

                    processed_pages = min(total_pages, max(1, round(total_pages * idx / total_chunks)))
                    progress = min(95, 20 + round(75 * idx / total_chunks))
                    _update_job(
                        supabase,
                        job_id_str,
                        {
                            "processed_pages": processed_pages,
                            "progress_percent": progress,
                            "current_step": f"Đã sinh câu hỏi cụm {idx}/{total_chunks}",
                            "prompt_tokens": total_prompt_tokens,
                            "candidates_tokens": total_candidates_tokens,
                            "total_tokens": total_tokens,
                            "model_used": model_used,
                        },
                    )
            else:
                total_chunks = max(len(chunks), 1)

                _update_job(
                    supabase,
                    job_id_str,
                    {
                        "total_pages": total_pages,
                        "progress_percent": 20,
                        "current_step": f"Đang bóc tách tài liệu Word ({total_chunks} phần)...",
                    },
                )

                for idx, chunk in enumerate(chunks, start=1):
                    section_hint = (
                        f"\nNgữ cảnh phần hiện tại: {chunk.current_section}\n"
                        if chunk.current_section
                        else "\n"
                    )
                    prompt = (
                        f"Bóc tách toàn bộ câu hỏi từ phần {idx}/{total_chunks} của đề Word sau đây "
                        "(chú ý các thẻ [BOLD], [UNDERLINE], [COLOR:...], [HIGHLIGHT:...] đánh dấu đáp án đúng; "
                        "KHÔNG tách các ý a), b), c), d) của cùng 1 Scenario thành nhiều câu rời rạc):"
                        f"{section_hint}\n{chunk.text}"
                    )
                    ai_resp = gemini.extract_questions(
                        prompt_text=prompt,
                        job_id=job_id_str,
                        chunk_label=f"docx-{idx}/{total_chunks}",
                        system_instruction=custom_system_instruction,
                    )
                    chunk_results.append(ai_resp.result)
                    total_prompt_tokens += ai_resp.prompt_tokens
                    total_candidates_tokens += ai_resp.candidates_tokens
                    total_tokens += ai_resp.total_tokens
                    model_used = ai_resp.model_used

                    processed_pages = min(total_pages, max(1, round(total_pages * idx / total_chunks)))
                    progress = min(95, 20 + round(75 * idx / total_chunks))
                    _update_job(
                        supabase,
                        job_id_str,
                        {
                            "processed_pages": processed_pages,
                            "progress_percent": progress,
                            "current_step": f"Đã bóc tách phần {idx}/{total_chunks}",
                            "prompt_tokens": total_prompt_tokens,
                            "candidates_tokens": total_candidates_tokens,
                            "total_tokens": total_tokens,
                            "model_used": model_used,
                        },
                    )

        elif validated.source_file_type == "pdf":
            parsed_pdf = parse_pdf_bytes(file_bytes, chunk_size=settings.pdf_chunk_size)
            all_pdf_text = "\n".join(p.text for p in parsed_pdf.pages if p.text).strip()
            raw_document_text = all_pdf_text or None
            document_header_lines = parsed_pdf.document_header_lines
            total_pages = parsed_pdf.total_pages
            total_chunks = max(len(parsed_pdf.chunks), 1)
            processed_pages = 0

            pdf_word_count = sum(
                len((p.text or "").split()) for p in parsed_pdf.pages
            )
            pdf_total_target = (
                generation_options.question_count
                if is_theory_mode
                and generation_options is not None
                and generation_options.question_count_mode == "custom"
                and generation_options.question_count is not None
                else estimate_auto_question_count(
                    total_pages=total_pages, word_count=pdf_word_count
                )
            )
            pdf_targets = allocate_chunk_question_targets(pdf_total_target, total_chunks)

            for chunk_idx_zero, chunk in enumerate(parsed_pdf.chunks):
                prompt, images = _build_pdf_chunk_prompt(chunk)
                if is_theory_mode and generation_options is not None:
                    prompt = build_theory_generation_prompt(
                        prompt,
                        options=generation_options,
                        target_count=pdf_targets[chunk_idx_zero],
                        part_label=f"lô {chunk.chunk_index}/{total_chunks} (trang {chunk.start_page}-{chunk.end_page})",
                    )
                _update_job(
                    supabase,
                    job_id_str,
                    {
                        "current_step": (
                            f"Đang sinh câu hỏi từ lý thuyết lô {chunk.chunk_index}/{total_chunks} "
                            f"(trang {chunk.start_page}-{chunk.end_page})"
                            if is_theory_mode
                            else f"Đang bóc tách lô {chunk.chunk_index}/{total_chunks} "
                            f"(trang {chunk.start_page}-{chunk.end_page})"
                        ),
                    },
                )
                ai_resp = gemini.extract_questions(
                    prompt_text=prompt,
                    images=images or None,
                    job_id=job_id_str,
                    chunk_label=f"pdf-{chunk.chunk_index}/{total_chunks}",
                    system_instruction=custom_system_instruction,
                )
                chunk_results.append(ai_resp.result)
                total_prompt_tokens += ai_resp.prompt_tokens
                total_candidates_tokens += ai_resp.candidates_tokens
                total_tokens += ai_resp.total_tokens
                model_used = ai_resp.model_used

                processed_pages = min(total_pages, chunk.end_page)
                progress = min(95, 20 + round(75 * processed_pages / max(total_pages, 1)))
                _update_job(
                    supabase,
                    job_id_str,
                    {
                        "processed_pages": processed_pages,
                        "progress_percent": progress,
                        "prompt_tokens": total_prompt_tokens,
                        "candidates_tokens": total_candidates_tokens,
                        "total_tokens": total_tokens,
                        "model_used": model_used,
                    },
                )

        else:
            normalized_img = normalize_image_bytes(file_bytes)
            _update_job(
                supabase,
                job_id_str,
                {
                    "progress_percent": 30,
                    "current_step": "Đang bóc tách câu hỏi từ hình ảnh...",
                },
            )
            img_target = (
                generation_options.question_count
                if is_theory_mode
                and generation_options is not None
                and generation_options.question_count_mode == "custom"
                and generation_options.question_count is not None
                else estimate_auto_question_count(total_pages=1, word_count=0)
            )
            img_prompt = (
                build_theory_generation_prompt(
                    "(Xem nội dung lý thuyết trong hình ảnh đính kèm.)",
                    options=generation_options,
                    target_count=img_target,
                    part_label="hình ảnh tài liệu",
                )
                if is_theory_mode and generation_options is not None
                else "Bóc tách toàn bộ câu hỏi và đáp án từ hình ảnh đề thi đính kèm."
            )
            ai_resp = gemini.extract_questions(
                prompt_text=img_prompt,
                images=[(normalized_img.data, normalized_img.mime_type)],
                job_id=job_id_str,
                chunk_label="image-1/1",
                system_instruction=custom_system_instruction,
            )
            chunk_results.append(ai_resp.result)
            total_prompt_tokens += ai_resp.prompt_tokens
            total_candidates_tokens += ai_resp.candidates_tokens
            total_tokens += ai_resp.total_tokens
            model_used = ai_resp.model_used

        merged = merge_and_normalize_results(
            chunk_results,
            document_header_lines=document_header_lines,
            raw_text=raw_document_text,
            file_name=str(job_row.get("file_name") or ""),
            deduplicate_stems=is_theory_mode,
            auto_solve_missing_answers=auto_solve,
            enforce_answer_key_guardrail=(not is_theory_mode),
        )

        # Sinh kèm Cheat Sheet khi ở chế độ lý thuyết và người dùng bật generate_cheat_sheet
        if (
            is_theory_mode
            and generation_options is not None
            and generation_options.generate_cheat_sheet
            and raw_document_text
        ):
            try:
                cs_md, cs_p, cs_c, cs_t = gemini.generate_cheat_sheet(
                    title=merged.detected_title or str(job_row.get("file_name") or "Tài liệu ôn tập"),
                    content_text=raw_document_text,
                    quiz_id=job_id_str,
                )
                merged = merged.model_copy(update={"cheat_sheet_md": cs_md})
                total_prompt_tokens += cs_p
                total_candidates_tokens += cs_c
                total_tokens += cs_t
            except Exception as cs_exc:
                logger.warning(
                    "Optional cheat sheet generation failed [job_id=%s]: %s",
                    job_id_str,
                    cs_exc,
                )

        _update_job(
            supabase,
            job_id_str,
            {
                "status": "review_ready",
                "total_pages": total_pages,
                "processed_pages": total_pages,
                "progress_percent": 100,
                "current_step": f"Hoàn tất bóc tách ({len(merged.questions)} câu hỏi), sẵn sàng duyệt.",
                "raw_extracted_json": merged.model_dump(mode="json"),
                "prompt_tokens": total_prompt_tokens,
                "candidates_tokens": total_candidates_tokens,
                "total_tokens": total_tokens,
                "model_used": model_used,
                "error_code": None,
                "error_message": None,
            },
        )
        _increment_profile_quota(supabase, user_id_str, profile_row, total_pages)
        logger.info(
            "Extraction job completed [job_id=%s user_id=%s pages=%d questions=%d total_tokens=%d]",
            job_id_str,
            user_id_str,
            total_pages,
            len(merged.questions),
            total_tokens,
        )

    except FileValidationError as exc:
        logger.warning(
            "Extraction job validation failed [job_id=%s user_id=%s code=%s]: %s",
            job_id_str,
            user_id_str,
            exc.code,
            exc.message,
        )
        _update_job(
            supabase,
            job_id_str,
            {
                "status": "failed",
                "current_step": "Kiểm tra tệp thất bại",
                "error_code": exc.code,
                "error_message": exc.message,
            },
        )
    except GeminiClientError as exc:
        logger.error(
            "Extraction job Gemini failed [job_id=%s user_id=%s code=%s]: %s",
            job_id_str,
            user_id_str,
            exc.code,
            exc,
        )
        _update_job(
            supabase,
            job_id_str,
            {
                "status": "failed",
                "current_step": "Bóc tách bằng AI thất bại",
                "error_code": exc.code,
                "error_message": str(exc),
            },
        )
    except Exception as exc:
        logger.exception(
            "Extraction job unexpected failure [job_id=%s user_id=%s]",
            job_id_str,
            user_id_str,
        )
        _update_job(
            supabase,
            job_id_str,
            {
                "status": "failed",
                "current_step": "Xử lý thất bại",
                "error_code": "INTERNAL_ERROR",
                "error_message": f"Đã xảy ra lỗi trong quá trình xử lý tài liệu: {exc}",
            },
        )
