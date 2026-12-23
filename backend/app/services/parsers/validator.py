from __future__ import annotations

import io
import zipfile
from datetime import date
from typing import Any

import fitz
from pydantic import BaseModel, ConfigDict, Field

from app.core.config import settings
from app.schemas.quiz import SourceFileType

PDF_MAGIC = b"%PDF-"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
JPEG_MAGIC = b"\xff\xd8\xff"
ZIP_MAGICS = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
MAX_DOCX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024  # 100 MB chống Zip Bomb
MAX_DOCX_ENTRIES = 1000


class FileValidationError(Exception):
    """Lỗi kiểm tra đầu vào tài liệu (MIME, dung lượng, số trang, quota ngày)."""

    def __init__(self, code: str, message: str, *, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


class ValidatedDocument(BaseModel):
    """Metadata đã xác thực từ magic bytes và giới hạn hệ thống."""

    model_config = ConfigDict(extra="forbid")

    mime_type: str
    source_file_type: SourceFileType
    file_size_bytes: int = Field(..., ge=1)
    page_count: int = Field(..., ge=1)


def detect_real_mime(data: bytes) -> tuple[str, SourceFileType]:
    """Xác thực MIME type thật dựa trên magic bytes, không tin phần mở rộng tên file."""
    if not data:
        raise FileValidationError("INVALID_MIME", "Tệp tải lên bị rỗng.")

    if data.startswith(PDF_MAGIC):
        return "application/pdf", "pdf"

    if data.startswith(PNG_MAGIC):
        return "image/png", "image"

    if data.startswith(JPEG_MAGIC):
        return "image/jpeg", "image"

    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", "image"

    if data.startswith(ZIP_MAGICS):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                infos = archive.infolist()
                if len(infos) > MAX_DOCX_ENTRIES:
                    raise FileValidationError(
                        "FILE_TOO_LARGE",
                        "Tệp DOCX chứa quá nhiều thành phần bên trong (nghi ngờ Zip bomb).",
                        status_code=413,
                    )
                total_uncompressed = sum(info.file_size for info in infos)
                if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES:
                    raise FileValidationError(
                        "FILE_TOO_LARGE",
                        "Kích thước giải nén của tệp DOCX vượt quá giới hạn an toàn 100 MB.",
                        status_code=413,
                    )
                names = {info.filename for info in infos}
                if "word/document.xml" in names:
                    return DOCX_MIME, "docx"
        except zipfile.BadZipFile as exc:
            raise FileValidationError(
                "INVALID_MIME",
                "Tệp ZIP/DOCX bị hỏng hoặc không hợp lệ.",
            ) from exc

    raise FileValidationError(
        "INVALID_MIME",
        "Định dạng tệp không được hỗ trợ. Chỉ chấp nhận PDF, DOCX, PNG, JPG hoặc WEBP.",
    )


def validate_file_size(file_size_bytes: int, max_size_mb: int | None = None) -> None:
    """Kiểm tra dung lượng tệp không vượt quá ngưỡng cấu hình."""
    limit_mb = max_size_mb if max_size_mb is not None else settings.max_file_size_mb
    if file_size_bytes <= 0:
        raise FileValidationError("FILE_TOO_LARGE", "Tệp tải lên có dung lượng không hợp lệ.")

    max_bytes = limit_mb * 1024 * 1024
    if file_size_bytes > max_bytes:
        raise FileValidationError(
            "FILE_TOO_LARGE",
            f"Dung lượng tệp vượt quá giới hạn tối đa {limit_mb} MB.",
            status_code=413,
        )


def validate_page_count(page_count: int, max_pages: int | None = None) -> None:
    """Kiểm tra số trang không vượt quá ngưỡng MAX_PDF_PAGES."""
    limit_pages = max_pages if max_pages is not None else settings.max_pdf_pages
    if page_count < 1:
        raise FileValidationError("PAGE_LIMIT_EXCEEDED", "Tài liệu không có trang hợp lệ.")
    if page_count > limit_pages:
        raise FileValidationError(
            "PAGE_LIMIT_EXCEEDED",
            f"Tài liệu có {page_count} trang, vượt quá giới hạn tối đa {limit_pages} trang.",
        )


def _parse_iso_date(value: Any) -> date | None:
    if isinstance(value, date):
        return value
    if isinstance(value, str) and value.strip():
        try:
            return date.fromisoformat(value.strip()[:10])
        except ValueError:
            return None
    return None


def check_daily_quota(
    profile: dict[str, Any],
    *,
    pages_needed: int = 1,
    today: date | None = None,
) -> None:
    """Kiểm tra hạn mức số file và số trang trong ngày của user (miễn giới hạn cho Admin)."""
    if profile.get("role") == "admin":
        return

    current_day = today or date.today()
    reset_date = _parse_iso_date(profile.get("quota_reset_date"))

    files_limit = int(profile.get("daily_extraction_limit", 20))
    pages_limit = int(profile.get("daily_pages_limit", settings.daily_page_quota))

    if reset_date is not None and reset_date < current_day:
        files_used = 0
        pages_used = 0
    else:
        files_used = int(profile.get("daily_extractions_used", 0))
        pages_used = int(profile.get("daily_pages_used", 0))

    if files_used + 1 > files_limit:
        raise FileValidationError(
            "QUOTA_EXCEEDED",
            f"Bạn đã dùng hết hạn mức {files_limit} tệp bóc tách trong hôm nay.",
            status_code=429,
        )

    if pages_used + pages_needed > pages_limit:
        remaining = max(pages_limit - pages_used, 0)
        raise FileValidationError(
            "QUOTA_EXCEEDED",
            f"Tài liệu cần {pages_needed} trang nhưng bạn chỉ còn {remaining}/{pages_limit} trang hôm nay.",
            status_code=429,
        )


def _count_pdf_pages(data: bytes) -> int:
    try:
        with fitz.open(stream=data, filetype="pdf") as doc:
            return doc.page_count
    except Exception as exc:
        raise FileValidationError(
            "INVALID_MIME",
            "Không thể đọc cấu trúc tệp PDF. Tệp có thể bị hỏng hoặc đặt mật khẩu.",
        ) from exc


def validate_document_bytes(
    data: bytes,
    *,
    max_size_mb: int | None = None,
    max_pages: int | None = None,
    profile: dict[str, Any] | None = None,
    today: date | None = None,
) -> ValidatedDocument:
    """Chạy toàn bộ chuỗi kiểm tra trước khi đưa vào parser và Gemini."""
    validate_file_size(len(data), max_size_mb=max_size_mb)
    mime_type, source_file_type = detect_real_mime(data)

    page_count = _count_pdf_pages(data) if source_file_type == "pdf" else 1
    validate_page_count(page_count, max_pages=max_pages)

    if profile is not None:
        check_daily_quota(profile, pages_needed=page_count, today=today)

    return ValidatedDocument(
        mime_type=mime_type,
        source_file_type=source_file_type,
        file_size_bytes=len(data),
        page_count=page_count,
    )
