import io

from docx import Document
from docx.shared import RGBColor

from app.services.parsers.docx_parser import parse_docx_bytes


def _build_sample_docx() -> bytes:
    doc = Document()
    p1 = doc.add_paragraph()
    p1.add_run("Câu 1: Thủ đô của Việt Nam là gì?")

    p2 = doc.add_paragraph()
    r_correct = p2.add_run("A. Hà Nội")
    r_correct.bold = True
    r_correct.underline = True
    r_correct.font.color.rgb = RGBColor(0xFF, 0x00, 0x00)

    p3 = doc.add_paragraph()
    p3.add_run("B. Đà Nẵng")

    table = doc.add_table(rows=1, cols=2)
    cell_p = table.cell(0, 0).paragraphs[0]
    cell_run = cell_p.add_run("Đáp án bảng")
    cell_run.bold = True
    table.cell(0, 1).text = "1-A"

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def test_docx_parser_extracts_bold_underline_and_color_metadata() -> None:
    data = _build_sample_docx()
    parsed = parse_docx_bytes(data)

    assert "Câu 1: Thủ đô của Việt Nam là gì?" in parsed.full_text
    assert "[BOLD][UNDERLINE][COLOR:#FF0000]A. Hà Nội[/COLOR][/UNDERLINE][/BOLD]" in parsed.full_text
    assert "B. Đà Nẵng" in parsed.full_text
    assert "[BOLD]Đáp án bảng[/BOLD] | 1-A" in parsed.full_text
    assert len(parsed.chunks) == 1
    assert parsed.total_pages >= 1


def test_docx_parser_chunks_long_documents() -> None:
    doc = Document()
    for idx in range(1, 35):
        doc.add_paragraph(f"Câu {idx}: " + ("Nội dung câu hỏi mẫu rất dài. " * 4))

    buf = io.BytesIO()
    doc.save(buf)

    parsed = parse_docx_bytes(buf.getvalue(), max_chars_per_chunk=600)
    assert len(parsed.chunks) > 1
    assert [c.chunk_index for c in parsed.chunks] == list(range(1, len(parsed.chunks) + 1))
    assert "Câu 1:" in parsed.chunks[0].text
    assert "Câu 34:" in parsed.chunks[-1].text
