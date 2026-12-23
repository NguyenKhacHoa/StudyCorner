from __future__ import annotations

from functools import lru_cache

from supabase import Client, create_client

from app.core.config import settings


@lru_cache(maxsize=1)
def get_supabase_admin_client() -> Client:
    """Khởi tạo Supabase client với service_role key cho các tác vụ server/worker."""
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise RuntimeError(
            "Thiếu SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trong biến môi trường Backend."
        )
    return create_client(settings.supabase_url, settings.supabase_service_role_key)
