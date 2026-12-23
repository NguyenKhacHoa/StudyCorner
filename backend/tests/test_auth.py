from __future__ import annotations

from types import SimpleNamespace
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.core.supabase_client import get_supabase_admin_client
from app.main import app


class _StubSupabaseAuth:
    def __init__(self, valid_token: str, user_id: str, email: str) -> None:
        self._valid_token = valid_token
        self._user_id = user_id
        self._email = email
        self.received_tokens: list[str] = []

    def get_user(self, token: str) -> Any:
        self.received_tokens.append(token)
        if token == self._valid_token:
            return SimpleNamespace(
                user=SimpleNamespace(id=self._user_id, email=self._email)
            )
        raise RuntimeError("Invalid JWT signature or expired session")


class _StubSupabaseClient:
    def __init__(self, auth_stub: _StubSupabaseAuth, role: str = "admin") -> None:
        self.auth = auth_stub
        self._role = role

    def table(self, name: str) -> Any:
        role = self._role

        class _Query:
            def select(self, *_args: Any, **_kwargs: Any) -> _Query:
                return self

            def eq(self, *_args: Any, **_kwargs: Any) -> _Query:
                return self

            def maybe_single(self) -> _Query:
                return self

            def execute(self) -> SimpleNamespace:
                if name == "profiles":
                    return SimpleNamespace(data={"id": "u", "role": role})
                return SimpleNamespace(data=[])

        return _Query()


def test_get_current_user_accepts_valid_supabase_token() -> None:
    user_id = str(uuid4())
    auth_stub = _StubSupabaseAuth("valid-es256-token", user_id, "admin@studycorner.vn")
    stub_sb = _StubSupabaseClient(auth_stub, role="admin")

    app.dependency_overrides[get_supabase_admin_client] = lambda: stub_sb
    try:
        client = TestClient(app)
        resp = client.get(
            "/api/admin/overview",
            headers={"Authorization": "Bearer valid-es256-token"},
        )
        assert resp.status_code == 200
        assert auth_stub.received_tokens == ["valid-es256-token"]
    finally:
        app.dependency_overrides.clear()


def test_get_current_user_rejects_missing_or_empty_token() -> None:
    auth_stub = _StubSupabaseAuth("valid-token", str(uuid4()), "u@example.com")
    stub_sb = _StubSupabaseClient(auth_stub)

    app.dependency_overrides[get_supabase_admin_client] = lambda: stub_sb
    try:
        client = TestClient(app)

        no_header = client.get("/api/admin/overview")
        assert no_header.status_code == 401
        assert no_header.json()["detail"]["error"]["code"] == "UNAUTHORIZED"

        empty_bearer = client.get(
            "/api/admin/overview",
            headers={"Authorization": "Bearer   "},
        )
        assert empty_bearer.status_code == 401
        assert auth_stub.received_tokens == []
    finally:
        app.dependency_overrides.clear()


def test_get_current_user_rejects_invalid_token_without_logging_raw_secret(
    caplog: pytest.LogCaptureFixture,
) -> None:
    secret_token = "eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.SUPER_SECRET_SIG"
    auth_stub = _StubSupabaseAuth("other-valid-token", str(uuid4()), "u@example.com")
    stub_sb = _StubSupabaseClient(auth_stub)

    app.dependency_overrides[get_supabase_admin_client] = lambda: stub_sb
    try:
        client = TestClient(app)
        with caplog.at_level("WARNING"):
            resp = client.get(
                "/api/admin/overview",
                headers={"Authorization": f"Bearer {secret_token}"},
            )
        assert resp.status_code == 401
        assert "alg=ES256" in caplog.text
        assert secret_token not in caplog.text
        assert "SUPER_SECRET_SIG" not in caplog.text
    finally:
        app.dependency_overrides.clear()
