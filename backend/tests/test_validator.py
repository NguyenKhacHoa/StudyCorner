import io
import zipfile
from datetime import date, timedelta

import fitz
import pytest
from PIL import Image

from app.services.parsers.validator import (
    FileValidationError,
    check_daily_quota,
    detect_real_mime,
    validate_document_bytes,
)


def _make_pdf_bytes(pages: int) -> bytes:
    doc = fitz.open()
    for _ in range(pages):
        doc.new_page()
    data = doc.tobytes()
    doc.close()
    return data


def _make_png_bytes() -> bytes:
    img = Image.new("RGB", (64, 64), color=(255, 255, 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _make_fake_zip_bytes() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("hello.txt", "not a docx")
    return buf.getvalue()


def test_detect_real_mime_rejects_spoofed_text_and_plain_zip() -> None:
    with pytest.raises(FileValidationError) as exc_text:
        detect_real_mime(b"This is plain text pretending to be a PDF")
    assert exc_text.value.code == "INVALID_MIME"

    with pytest.raises(FileValidationError) as exc_zip:
        detect_real_mime(_make_fake_zip_bytes())
    assert exc_zip.value.code == "INVALID_MIME"


def test_validate_document_bytes_accepts_png_and_pdf() -> None:
    png_result = validate_document_bytes(_make_png_bytes(), max_size_mb=5, max_pages=10)
    assert png_result.mime_type == "image/png"
    assert png_result.source_file_type == "image"
    assert png_result.page_count == 1

    pdf_result = validate_document_bytes(_make_pdf_bytes(3), max_size_mb=5, max_pages=10)
    assert pdf_result.mime_type == "application/pdf"
    assert pdf_result.source_file_type == "pdf"
    assert pdf_result.page_count == 3


def test_validate_document_bytes_blocks_oversized_file() -> None:
    oversized = b"%PDF-1.4" + (b"0" * (2 * 1024 * 1024))
    with pytest.raises(FileValidationError) as exc:
        validate_document_bytes(oversized, max_size_mb=1)
    assert exc.value.code == "FILE_TOO_LARGE"


def test_validate_document_bytes_blocks_page_limit_exceeded() -> None:
    pdf_bytes = _make_pdf_bytes(6)
    with pytest.raises(FileValidationError) as exc:
        validate_document_bytes(pdf_bytes, max_pages=5)
    assert exc.value.code == "PAGE_LIMIT_EXCEEDED"


def test_check_daily_quota_enforces_limits_and_resets_next_day() -> None:
    today = date(2026, 12, 22)
    yesterday = today - timedelta(days=1)

    exhausted_files_profile = {
        "daily_extraction_limit": 5,
        "daily_extractions_used": 5,
        "daily_pages_limit": 100,
        "daily_pages_used": 10,
        "quota_reset_date": today.isoformat(),
    }
    with pytest.raises(FileValidationError) as exc_files:
        check_daily_quota(exhausted_files_profile, pages_needed=2, today=today)
    assert exc_files.value.code == "QUOTA_EXCEEDED"

    exhausted_pages_profile = {
        "daily_extraction_limit": 5,
        "daily_extractions_used": 1,
        "daily_pages_limit": 20,
        "daily_pages_used": 18,
        "quota_reset_date": today.isoformat(),
    }
    with pytest.raises(FileValidationError) as exc_pages:
        check_daily_quota(exhausted_pages_profile, pages_needed=5, today=today)
    assert exc_pages.value.code == "QUOTA_EXCEEDED"

    # Yesterday's exhausted counters reset cleanly today
    reset_profile = {
        **exhausted_files_profile,
        "quota_reset_date": yesterday.isoformat(),
    }
    check_daily_quota(reset_profile, pages_needed=5, today=today)


def test_check_daily_quota_bypasses_limits_for_admin_and_defaults_to_20_files() -> None:
    today = date(2026, 12, 22)

    # Admin bypasses quota even when usage is far above limits
    admin_profile = {
        "role": "admin",
        "daily_extraction_limit": 20,
        "daily_extractions_used": 999,
        "daily_pages_limit": 100,
        "daily_pages_used": 9999,
        "quota_reset_date": today.isoformat(),
    }
    check_daily_quota(admin_profile, pages_needed=50, today=today)

    # Default file limit for regular user when omitted is 20 (19 used -> allowed, 20 used -> blocked)
    regular_19 = {
        "role": "user",
        "daily_extractions_used": 19,
        "daily_pages_limit": 100,
        "daily_pages_used": 10,
        "quota_reset_date": today.isoformat(),
    }
    check_daily_quota(regular_19, pages_needed=1, today=today)

    regular_20 = {**regular_19, "daily_extractions_used": 20}
    with pytest.raises(FileValidationError) as exc:
        check_daily_quota(regular_20, pages_needed=1, today=today)
    assert exc.value.code == "QUOTA_EXCEEDED"
