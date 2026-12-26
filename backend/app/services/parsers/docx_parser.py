from __future__ import annotations

import io
import re
from dataclasses import dataclass

from docx import Document
from docx.document import Document as DocumentType
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.text.run import Run

_STRIP_TAGS_RE = re.compile(r"\[/?(?:BOLD|UNDERLINE|COLOR(?::#[0-9A-Fa-f]+)?|HIGHLIGHT(?::[^\]]+)?)\]")
_SECTION_HEADING_RE = re.compile(
    r"^(?:PART\s+[IVXLCDM0-9]+|PHẦN\s+[IVXLCDM0-9]+|SECTION\s+[A-Z0-9]+|CHAPTER\s+[IVXLCDM0-9]+|CHƯƠNG\s+[IVXLCDM0-9]+|ESSAY|CASE\s+STUDY|MULTIPLE[\s-]*CHOICE|SHORT[\s-]*ANSWER|LONG[\s-]*ANSWER)\b",
    re.IGNORECASE,
)
_QUESTION_BOUNDARY_RE = re.compile(
    r"^(?:Question\s+\d+|Câu\s+\d+|\d+\s*[.)]|PART\s+[IVXLCDM0-9]+|PHẦN\s+[IVXLCDM0-9]+|SECTION\s+[A-Z0-9]+|ESSAY|CASE\s+STUDY)\b",
    re.IGNORECASE,
)
_SUB_ITEM_RE = re.compile(r"^(?:\(?[a-z]\)|[a-z]\.)\s+", re.IGNORECASE)


def _plain_text(line: str) -> str:
    return _STRIP_TAGS_RE.sub("", line).strip()


@dataclass(frozen=True)
class DocxChunk:
    """Một lô văn bản DOCX đã giữ nguyên metadata định dạng và ngữ cảnh phần hiện tại."""

    chunk_index: int
    text: str
    current_section: str | None = None


@dataclass(frozen=True)
class ParsedDocxResult:
    """Kết quả trích xuất tệp Word kèm metadata định dạng đáp án."""

    full_text: str
    chunks: list[DocxChunk]
    total_pages: int
    document_header_lines: tuple[str, ...] = ()


def extract_document_header_lines(lines: list[str], *, max_lines: int = 5) -> tuple[str, ...]:
    """Trích xuất 3–5 dòng chữ khác rỗng đầu tiên trước PART I / PHẦN I / SECTION 1."""
    headers: list[str] = []
    for raw_line in lines:
        plain = _plain_text(raw_line)
        if not plain:
            continue
        if _SECTION_HEADING_RE.match(plain) or _QUESTION_BOUNDARY_RE.match(plain):
            break
        if 3 <= len(plain) <= 160:
            headers.append(plain)
        if len(headers) >= max_lines:
            break
    return tuple(headers)


def _is_neutral_dark_color(hex_color: str) -> bool:
    """Bỏ qua màu đen hoặc xám đậm trung tính (body text thường dùng như #1F2937, #222222, #333333)."""
    cleaned = hex_color.lstrip("#").upper()
    if len(cleaned) != 6:
        return cleaned == "000000"
    try:
        r = int(cleaned[0:2], 16)
        g = int(cleaned[2:4], 16)
        b = int(cleaned[4:6], 16)
    except ValueError:
        return cleaned == "000000"
    high = max(r, g, b)
    low = min(r, g, b)
    return high <= 95 and (high - low) <= 30


def _run_style_tags(run: Run) -> list[str]:
    tags: list[str] = []
    if run.bold is True:
        tags.append("BOLD")
    if run.underline:
        tags.append("UNDERLINE")

    color = run.font.color
    if color is not None and color.rgb is not None:
        hex_color = str(color.rgb).upper()
        if not _is_neutral_dark_color(hex_color):
            tags.append(f"COLOR:#{hex_color}")

    highlight = run.font.highlight_color
    if highlight is not None:
        highlight_name = getattr(highlight, "name", str(highlight))
        tags.append(f"HIGHLIGHT:{highlight_name}")

    return tags


def _wrap_with_tags(text: str, tags: list[str]) -> str:
    if not tags or not text.strip():
        return text

    leading_ws_len = len(text) - len(text.lstrip())
    trailing_ws_len = len(text) - len(text.rstrip())
    leading_ws = text[:leading_ws_len]
    trailing_ws = text[len(text) - trailing_ws_len :] if trailing_ws_len else ""
    core = text[leading_ws_len : len(text) - trailing_ws_len if trailing_ws_len else len(text)]

    open_tags = "".join(f"[{tag}]" for tag in tags)
    close_tags = "".join(f"[/{tag.split(':', 1)[0]}]" for tag in reversed(tags))
    return f"{leading_ws}{open_tags}{core}{close_tags}{trailing_ws}"


def _format_paragraph(paragraph: Paragraph) -> str:
    merged_segments: list[tuple[tuple[str, ...], str]] = []

    for run in paragraph.runs:
        if not run.text:
            continue
        tags = tuple(_run_style_tags(run))
        if merged_segments and merged_segments[-1][0] == tags:
            prev_tags, prev_text = merged_segments[-1]
            merged_segments[-1] = (prev_tags, prev_text + run.text)
        else:
            merged_segments.append((tags, run.text))

    if not merged_segments:
        return paragraph.text.strip()

    formatted = "".join(_wrap_with_tags(text, list(tags)) for tags, text in merged_segments)
    return formatted.strip()


def _iter_block_lines(doc: DocumentType) -> list[str]:
    lines: list[str] = []
    body = doc.element.body

    for child in body.iterchildren():
        if isinstance(child, CT_P):
            text = _format_paragraph(Paragraph(child, doc))
            if text:
                lines.append(text)
        elif isinstance(child, CT_Tbl):
            table = Table(child, doc)
            for row in table.rows:
                cell_texts: list[str] = []
                for cell in row.cells:
                    cell_lines = [
                        _format_paragraph(p) for p in cell.paragraphs if _format_paragraph(p)
                    ]
                    if cell_lines:
                        cell_texts.append(" ".join(cell_lines))
                if cell_texts:
                    lines.append(" | ".join(cell_texts))

    return lines


def _chunk_lines(lines: list[str], max_chars_per_chunk: int) -> list[DocxChunk]:
    if not lines:
        return []

    hard_limit = int(max_chars_per_chunk * 1.5)
    chunks: list[DocxChunk] = []
    current_lines: list[str] = []
    current_len = 0
    active_section: str | None = None
    chunk_section: str | None = None

    for line in lines:
        plain = _plain_text(line)
        is_section = bool(_SECTION_HEADING_RE.match(plain))
        is_boundary = bool(_QUESTION_BOUNDARY_RE.match(plain))
        is_sub_item = bool(_SUB_ITEM_RE.match(plain))

        line_len = len(line) + 1
        should_split = False
        if current_lines:
            if current_len + line_len > max_chars_per_chunk and is_boundary and not is_sub_item:
                should_split = True
            elif current_len + line_len > hard_limit and not is_sub_item:
                should_split = True

        if should_split:
            chunks.append(
                DocxChunk(
                    chunk_index=len(chunks) + 1,
                    text="\n".join(current_lines),
                    current_section=chunk_section,
                )
            )
            current_lines = [line]
            current_len = line_len
            chunk_section = plain if is_section else active_section
        else:
            if not current_lines:
                chunk_section = plain if is_section else active_section
            current_lines.append(line)
            current_len += line_len

        if is_section:
            active_section = plain

    if current_lines:
        chunks.append(
            DocxChunk(
                chunk_index=len(chunks) + 1,
                text="\n".join(current_lines),
                current_section=chunk_section,
            )
        )

    return chunks


def parse_docx_bytes(data: bytes, *, max_chars_per_chunk: int = 8000) -> ParsedDocxResult:
    """Trích xuất nội dung tệp .docx kèm metadata [BOLD], [UNDERLINE], [COLOR:#RRGGBB]."""
    doc = Document(io.BytesIO(data))
    lines = _iter_block_lines(doc)
    full_text = "\n".join(lines)
    chunks = _chunk_lines(lines, max_chars_per_chunk=max(max_chars_per_chunk, 500))
    estimated_pages = max(1, (len(full_text) + 2999) // 3000) if full_text else 1
    header_lines = extract_document_header_lines(lines)

    return ParsedDocxResult(
        full_text=full_text,
        chunks=chunks,
        total_pages=estimated_pages,
        document_header_lines=header_lines,
    )
