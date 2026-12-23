from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

import jwt
from fastapi import Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict

from app.core.supabase_client import get_supabase_admin_client

logger = logging.getLogger(__name__)


class AuthenticatedUser(BaseModel):
    """Thông tin user đã xác thực từ Supabase Auth."""

    model_config = ConfigDict(extra="forbid")

    user_id: UUID
    email: str | None = None


def _unauthorized(message: str) -> HTTPException:
    return HTTPException(
        status_code=401,
        detail={
            "error": {
                "code": "UNAUTHORIZED",
                "message": message,
                "details": {},
            }
        },
    )


def _safe_token_header_info(token: str) -> str:
    """Đọc header alg/kid không xác thực chỉ để ghi log chẩn đoán (KHÔNG in raw token)."""
    try:
        header = jwt.get_unverified_header(token)
        alg = header.get("alg", "unknown")
        kid = header.get("kid", "none")
        return f"alg={alg} kid={kid}"
    except Exception:
        return "malformed_jwt_header"


def verify_supabase_token(
    token: str,
    supabase: Any | None = None,
) -> AuthenticatedUser:
    """
    Xác thực Bearer token trực tiếp qua Supabase Auth (`auth.get_user(token)`),
    hỗ trợ đầy đủ cả ES256/RS256/HS256 và kiểm tra phiên bị thu hồi.
    """
    token_meta = _safe_token_header_info(token)
    try:
        client = supabase if supabase is not None else get_supabase_admin_client()
    except Exception as exc:
        logger.error(
            "Supabase admin client initialization failed during auth (%s): %s",
            token_meta,
            exc,
        )
        raise _unauthorized(
            "Máy chủ chưa cấu hình kết nối xác thực Supabase hợp lệ."
        ) from exc

    try:
        user_response = client.auth.get_user(token)
        user = getattr(user_response, "user", None)
        user_id = getattr(user, "id", None) if user is not None else None
        if not user_id:
            logger.warning(
                "Supabase auth.get_user returned no user (%s)",
                token_meta,
            )
            raise _unauthorized("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.")

        email = getattr(user, "email", None)
        return AuthenticatedUser(
            user_id=UUID(str(user_id)),
            email=str(email) if isinstance(email, str) else None,
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning(
            "Supabase auth.get_user verification failed (%s, error_type=%s): %s",
            token_meta,
            type(exc).__name__,
            exc,
        )
        raise _unauthorized("Phiên đăng nhập không hợp lệ hoặc đã hết hạn.") from exc


def get_current_user(
    authorization: str | None = Header(default=None, alias="Authorization"),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AuthenticatedUser:
    """FastAPI dependency duy nhất xác thực header Authorization: Bearer <jwt>."""
    if not authorization or not authorization.lower().startswith("bearer "):
        logger.warning("Auth rejected: missing or non-Bearer Authorization header")
        raise _unauthorized("Thiếu token xác thực Bearer trong header Authorization.")

    token = authorization[7:].strip()
    if not token:
        logger.warning("Auth rejected: empty Bearer token")
        raise _unauthorized("Token xác thực bị rỗng.")

    return verify_supabase_token(token, supabase=supabase)


def require_admin(
    current_user: AuthenticatedUser = Depends(get_current_user),
    supabase: Any = Depends(get_supabase_admin_client),
) -> AuthenticatedUser:
    """FastAPI dependency xác thực user có role == 'admin' trong bảng profiles."""
    try:
        resp = (
            supabase.table("profiles")
            .select("role")
            .eq("id", str(current_user.user_id))
            .maybe_single()
            .execute()
        )
        profile = getattr(resp, "data", None)
    except Exception as exc:
        logger.exception("Failed to verify admin role [user_id=%s]", current_user.user_id)
        raise HTTPException(
            status_code=500,
            detail={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": "Không thể kiểm tra quyền quản trị của tài khoản.",
                    "details": {},
                }
            },
        ) from exc

    if not profile or profile.get("role") != "admin":
        raise HTTPException(
            status_code=403,
            detail={
                "error": {
                    "code": "FORBIDDEN",
                    "message": "Bạn không có quyền quản trị (Admin) để truy cập tài nguyên này.",
                    "details": {},
                }
            },
        )

    return current_user
