import re
from urllib.parse import urlsplit, urlunsplit

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


_SUPABASE_SUBPATH_RE = re.compile(
    r"/(?:rest|auth|storage|realtime|functions)/v1/?$",
    re.IGNORECASE,
)


def normalize_supabase_url(raw_url: str) -> str:
    """Chuẩn hóa SUPABASE_URL về origin gốc (bỏ /rest/v1, /auth/v1, dấu / thừa, dấu ngoặc kép)."""
    cleaned = raw_url.strip().strip('"').strip("'").strip()
    if not cleaned:
        return ""
    cleaned = _SUPABASE_SUBPATH_RE.sub("", cleaned).rstrip("/")
    parsed = urlsplit(cleaned)
    if parsed.scheme and parsed.netloc:
        path = _SUPABASE_SUBPATH_RE.sub("", parsed.path).rstrip("/")
        return urlunsplit((parsed.scheme, parsed.netloc, path, "", ""))
    return cleaned


class Settings(BaseSettings):
    """Cấu hình trung tâm đọc từ biến môi trường (không hardcode API key hay model)."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.5-flash-lite", alias="GEMINI_MODEL")

    supabase_url: str = Field(default="", alias="SUPABASE_URL")
    supabase_service_role_key: str = Field(default="", alias="SUPABASE_SERVICE_ROLE_KEY")
    supabase_jwt_secret: str = Field(default="", alias="SUPABASE_JWT_SECRET")

    @field_validator("supabase_url", mode="after")
    @classmethod
    def _clean_supabase_url(cls, value: str) -> str:
        return normalize_supabase_url(value)

    storage_bucket_documents: str = Field(
        default="study-documents", alias="STORAGE_BUCKET_DOCUMENTS"
    )
    storage_bucket_images: str = Field(
        default="question-images", alias="STORAGE_BUCKET_IMAGES"
    )
    signed_url_ttl_seconds: int = Field(default=600, ge=60, alias="SIGNED_URL_TTL_SECONDS")

    max_file_size_mb: int = Field(default=20, ge=1, alias="MAX_FILE_SIZE_MB")
    max_pdf_pages: int = Field(default=50, ge=1, alias="MAX_PDF_PAGES")
    pdf_chunk_size: int = Field(default=5, ge=1, alias="PDF_CHUNK_SIZE")
    daily_page_quota: int = Field(default=100, ge=1, alias="DAILY_PAGE_QUOTA")

    allowed_origins: str = Field(default="http://localhost:3000", alias="ALLOWED_ORIGINS")
    frontend_url: str = Field(default="", alias="FRONTEND_URL")

    @property
    def cors_origins(self) -> list[str]:
        raw_items = [
            *self.allowed_origins.split(","),
            self.frontend_url,
            "http://localhost:3000",
            "http://127.0.0.1:3000",
        ]
        cleaned: list[str] = []
        for item in raw_items:
            normalized = item.strip().rstrip("/")
            # Cấm wildcard '*' khi allow_credentials=True
            if normalized and normalized != "*" and normalized not in cleaned:
                cleaned.append(normalized)
        return cleaned


settings = Settings()
