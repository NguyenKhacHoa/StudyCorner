import fitz

from app.services.parsers.pdf_parser import parse_pdf_bytes


def _create_text_pdf(num_pages: int) -> bytes:
    doc = fitz.open()
    for page_num in range(1, num_pages + 1):
        page = doc.new_page()
        page.insert_text(
            (72, 72),
            f"Cau {page_num}: Day la noi dung de thi trang {page_num} voi day du van ban de trich xuat truc tiep.",
        )
    data = doc.tobytes()
    doc.close()
    return data


def _create_mixed_pdf() -> bytes:
    doc = fitz.open()
    # Page 1: text-rich
    p1 = doc.new_page()
    p1.insert_text(
        (72, 72),
        "Cau 1: Tinh dao ham cua ham so f(x) = x^3 + 2x^2 - 5x + 1 tren tap so thuc R.",
    )
    # Page 2: blank/scanned page (no selectable text)
    doc.new_page()
    data = doc.tobytes()
    doc.close()
    return data


def test_pdf_parser_chunks_pages_by_five_default() -> None:
    pdf_bytes = _create_text_pdf(12)
    result = parse_pdf_bytes(pdf_bytes)

    assert result.total_pages == 12
    assert len(result.chunks) == 3
    assert (result.chunks[0].start_page, result.chunks[0].end_page) == (1, 5)
    assert (result.chunks[1].start_page, result.chunks[1].end_page) == (6, 10)
    assert (result.chunks[2].start_page, result.chunks[2].end_page) == (11, 12)
    assert all(page.mode == "text" for page in result.pages)


def test_pdf_parser_renders_scanned_page_to_png_image() -> None:
    pdf_bytes = _create_mixed_pdf()
    result = parse_pdf_bytes(pdf_bytes, chunk_size=5)

    assert result.total_pages == 2
    assert result.pages[0].mode == "text"
    assert result.pages[0].text is not None
    assert "Cau 1" in result.pages[0].text

    assert result.pages[1].mode == "image"
    assert result.pages[1].image_mime_type == "image/png"
    assert result.pages[1].image_bytes is not None
    assert result.pages[1].image_bytes.startswith(b"\x89PNG\r\n\x1a\n")
