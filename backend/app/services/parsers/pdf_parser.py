from __future__ import annotations

from dataclasses import dataclass
import re
from typing import Literal

import fitz

from app.core.config import settings
from app.services.parsers.image_parser import normalize_image_bytes

PdfPageMode = Literal["text", "image"]

_PDF_SECTION_RE = re.compile(
    r"^(?:PART\s+[IVXLCDM0-9]+|PHẦN\s+[IVXLCDM0-9]+|SECTION\s+[A-Z0-9]+|CHAPTER\s+[IVXLCDM0-9]+|CHƯƠNG\s+[IVXLCDM0-9]+|ESSAY|CASE\s+STUDY|MULTIPLE[\s-]*CHOICE|SHORT[\s-]*ANSWER|LONG[\s-]*ANSWER)\b.*",
    re.IGNORECASE,
)
_PDF_QUESTION_BOUNDARY_RE = re.compile(
    r"^(?:Question\s+\d+|Câu\s+\d+|\d+\s*[.)])\s+",
    re.IGNORECASE,
)


def extract_pdf_header_lines(pages: list[PdfPageContent], *, max_lines: int = 5) -> tuple[str, ...]:
    """Trích xuất 3–5 dòng chữ khác rỗng đầu tiên của trang đầu PDF trước PART I / PHẦN I / SECTION 1."""
    headers: list[str] = []
    for page in pages[:2]:
        if not page.text:
            continue
        for raw_line in page.text.splitlines():
            plain = raw_line.strip()
            if not plain:
                continue
            if _PDF_SECTION_RE.match(plain) or _PDF_QUESTION_BOUNDARY_RE.match(plain):
                return tuple(headers)
            if 3 <= len(plain) <= 160:
                headers.append(plain)
            if len(headers) >= max_lines:
                return tuple(headers)
    return tuple(headers)


def _detect_last_section(text: str | None) -> str | None:
    if not text:
        return None
    found: str | None = None
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if line and _PDF_SECTION_RE.match(line):
            found = line[:160]
    return found


@dataclass(frozen=True)
class PdfPageContent:
    """Nội dung 1 trang PDF sau khi phân loại text hoặc ảnh scan."""

    page_number: int
    mode: PdfPageMode
    text: str | None = None
    image_bytes: bytes | None = None
    image_mime_type: str | None = None


@dataclass(frozen=True)
class PdfChunk:
    """Một lô (chunk) các trang PDF liên tiếp để gửi sang Gemini."""

    chunk_index: int
    start_page: int
    end_page: int
    pages: list[PdfPageContent]
    current_section: str | None = None


@dataclass(frozen=True)
class ParsedPdfResult:
    """Kết quả tiền xử lý PDF gồm danh sách trang và các lô đã chia."""

    total_pages: int
    pages: list[PdfPageContent]
    chunks: list[PdfChunk]
    document_header_lines: tuple[str, ...] = ()


def _should_render_as_image(page: fitz.Page, extracted_text: str, min_text_chars: int) -> bool:
    """Quyết định có cần render trang thành ảnh PNG không (scan hoặc nhiều hình/công thức)."""
    if len(extracted_text) < min_text_chars:
        return True

    # Nếu trang có quá nhiều ký tự lỗi font / replacement char, chuyển sang render ảnh
    replacement_count = extracted_text.count("\ufffd")
    if replacement_count >= 3:
        return True

    # Nếu trang chứa ảnh lớn (thường là đề chụp hoặc sơ đồ công thức dày đặc)
    images = page.get_images(full=False)
    if images and len(extracted_text) < min_text_chars * 3:
        return True

    return False


def chunk_pdf_pages(
    pages: list[PdfPageContent],
    *,
    chunk_size: int | None = None,
) -> list[PdfChunk]:
    """Chia danh sách trang PDF thành các lô có kích thước cố định (mặc định 5 trang/lô)."""
    effective_chunk_size = chunk_size if chunk_size is not None else settings.pdf_chunk_size
    if effective_chunk_size < 1:
        raise ValueError("chunk_size must be at least 1.")

    chunks: list[PdfChunk] = []
    active_section: str | None = None
    for start_idx in range(0, len(pages), effective_chunk_size):
        batch = pages[start_idx : start_idx + effective_chunk_size]
        chunk_section = active_section
        for p in batch:
            detected = _detect_last_section(p.text)
            if detected:
                if chunk_section is None:
                    chunk_section = detected
                active_section = detected
        chunks.append(
            PdfChunk(
                chunk_index=len(chunks) + 1,
                start_page=batch[0].page_number,
                end_page=batch[-1].page_number,
                pages=batch,
                current_section=chunk_section,
            )
        )
    return chunks


def parse_pdf_bytes(
    data: bytes,
    *,
    chunk_size: int = 5,
    min_text_chars: int = 40,
    render_dpi: int = 150,
    max_image_dimension: int = 2048,
) -> ParsedPdfResult:
    """Phân tích từng trang PDF bằng PyMuPDF: trích text rõ hoặc render PNG chuẩn hóa, rồi chia lô."""
    pages: list[PdfPageContent] = []

    with fitz.open(stream=data, filetype="pdf") as doc:
        total_pages = doc.page_count
        for index in range(total_pages):
            page = doc.load_page(index)
            page_number = index + 1
            text = page.get_text("text").strip()

            if _should_render_as_image(page, text, min_text_chars=min_text_chars):
                pix = page.get_pixmap(dpi=render_dpi, alpha=False)
                normalized = normalize_image_bytes(
                    pix.tobytes("png"),
                    max_dimension=max_image_dimension,
                    output_format="PNG",
                )
                pages.append(
                    PdfPageContent(
                        page_number=page_number,
                        mode="image",
                        text=text or None,
                        image_bytes=normalized.data,
                        image_mime_type=normalized.mime_type,
                    )
                )
            else:
                pages.append(
                    PdfPageContent(
                        page_number=page_number,
                        mode="text",
                        text=text,
                    )
                )

    chunks = chunk_pdf_pages(pages, chunk_size=chunk_size)
    header_lines = extract_pdf_header_lines(pages)
    return ParsedPdfResult(
        total_pages=total_pages,
        pages=pages,
        chunks=chunks,
        document_header_lines=header_lines,
    )
