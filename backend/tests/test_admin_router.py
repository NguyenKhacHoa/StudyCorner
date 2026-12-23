from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.supabase_client import get_supabase_admin_client
from app.main import app


class _FakeAdminQuery:
    def __init__(self, db: dict[str, list[dict[str, Any]]], table: str) -> None:
        self._db = db
        self._table = table
        self._mode = "select"
        self._payload: dict[str, Any] | None = None
        self._eq: list[tuple[str, Any]] = []
        self._in: list[tuple[str, set[Any]]] = []
        self._lt: list[tuple[str, str]] = []
        self._single = False
        self._maybe_single = False

    def select(self, *_args: Any, **_kwargs: Any) -> _FakeAdminQuery:
        return self

    def update(self, payload: dict[str, Any]) -> _FakeAdminQuery:
        self._mode = "update"
        self._payload = payload
        return self

    def delete(self) -> _FakeAdminQuery:
        self._mode = "delete"
        return self

    def eq(self, col: str, val: Any) -> _FakeAdminQuery:
        self._eq.append((col, val))
        return self

    def in_(self, col: str, vals: list[Any]) -> _FakeAdminQuery:
        self._in.append((col, set(vals)))
        return self

    def lt(self, col: str, val: str) -> _FakeAdminQuery:
        self._lt.append((col, val))
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> _FakeAdminQuery:
        return self

    def single(self) -> _FakeAdminQuery:
        self._single = True
        return self

    def maybe_single(self) -> _FakeAdminQuery:
        self._maybe_single = True
        return self

    def _matches(self, row: dict[str, Any]) -> bool:
        for col, val in self._eq:
            if str(row.get(col)) != str(val):
                return False
        for col, vals in self._in:
            if row.get(col) not in vals:
                return False
        for col, val in self._lt:
            if str(row.get(col) or "") >= val:
                return False
        return True

    def execute(self) -> SimpleNamespace:
        rows = self._db.setdefault(self._table, [])
        if self._mode == "update" and self._payload is not None:
            updated = []
            for row in rows:
                if self._matches(row):
                    row.update(self._payload)
                    updated.append(row)
            return SimpleNamespace(data=updated[0] if (self._single and updated) else updated)

        if self._mode == "delete":
            kept = []
            deleted = []
            for row in rows:
                if self._matches(row):
                    deleted.append(row)
                else:
                    kept.append(row)
            self._db[self._table] = kept
            return SimpleNamespace(data=deleted)

        matched = [row for row in rows if self._matches(row)]
        if self._single or self._maybe_single:
            return SimpleNamespace(data=matched[0] if matched else None)
        return SimpleNamespace(data=matched)


class _FakeAdminSupabase:
    def __init__(self, db: dict[str, list[dict[str, Any]]]) -> None:
        self.db = db
        self.removed_paths: list[str] = []
        self.storage = SimpleNamespace(
            from_=lambda _bucket: SimpleNamespace(
                remove=lambda paths: self.removed_paths.extend(paths)
            )
        )
        self.auth = SimpleNamespace(
            admin=SimpleNamespace(
                list_users=lambda: [
                    {"id": p["id"], "email": p.get("email")}
                    for p in self.db.get("profiles", [])
                ]
            )
        )

    def table(self, name: str) -> _FakeAdminQuery:
        return _FakeAdminQuery(self.db, name)


def _seed_db(
    admin_id: str,
    regular_id: str,
    failed_job_id: str,
    quiz_id: str,
) -> dict[str, list[dict[str, Any]]]:
    now = datetime.now(timezone.utc)
    old_ts = (now - timedelta(hours=36)).isoformat()
    now_iso = now.isoformat()
    return {
        "profiles": [
            {
                "id": admin_id,
                "email": "admin@studycorner.vn",
                "display_name": "Quản Trị Viên",
                "avatar_url": None,
                "role": "admin",
                "daily_extraction_limit": 50,
                "daily_extractions_used": 2,
                "daily_pages_limit": 500,
                "daily_pages_used": 20,
                "quota_reset_date": "2026-12-22",
                "created_at": now_iso,
            },
            {
                "id": regular_id,
                "email": "student@studycorner.vn",
                "display_name": "Nguyễn Văn An",
                "avatar_url": None,
                "role": "user",
                "daily_extraction_limit": 5,
                "daily_extractions_used": 3,
                "daily_pages_limit": 100,
                "daily_pages_used": 45,
                "quota_reset_date": "2026-12-22",
                "created_at": now_iso,
            },
        ],
        "quizzes": [
            {
                "id": quiz_id,
                "title": "Đề Giải tích 12",
                "subject_tag": "Toán học",
                "owner_id": regular_id,
                "is_public": False,
                "questions": [{"id": str(uuid4())}, {"id": str(uuid4())}],
                "created_at": now_iso,
                "updated_at": now_iso,
            },
            {
                "id": str(uuid4()),
                "title": "Đề Vật lý cơ bản",
                "subject_tag": "Vật lý",
                "owner_id": admin_id,
                "is_public": True,
                "questions": [{"id": str(uuid4())}],
                "created_at": now_iso,
                "updated_at": now_iso,
            },
        ],
        "attempts": [{"id": str(uuid4())}, {"id": str(uuid4())}, {"id": str(uuid4())}],
        "extraction_jobs": [
            {
                "id": str(uuid4()),
                "user_id": regular_id,
                "file_name": "de-toan.pdf",
                "storage_path": f"{regular_id}/jobs/j1/de-toan.pdf",
                "source_file_type": "pdf",
                "status": "review_ready",
                "total_pages": 10,
                "processed_pages": 10,
                "progress_percent": 100,
                "current_step": "Hoàn tất",
                "total_tokens": 3500,
                "error_code": None,
                "error_message": None,
                "created_at": now_iso,
                "updated_at": now_iso,
            },
            {
                "id": failed_job_id,
                "user_id": regular_id,
                "file_name": "file-loi.pdf",
                "storage_path": f"{regular_id}/jobs/j2/file-loi.pdf",
                "source_file_type": "pdf",
                "status": "failed",
                "total_pages": 5,
                "processed_pages": 0,
                "progress_percent": 0,
                "current_step": "Thất bại",
                "total_tokens": 200,
                "error_code": "INVALID_MIME",
                "error_message": "Sai định dạng",
                "created_at": old_ts,
                "updated_at": old_ts,
            },
        ],
    }


def test_require_admin_blocks_regular_user_with_403() -> None:
    admin_id = str(uuid4())
    regular_id = str(uuid4())
    fake_sb = _FakeAdminSupabase(
        _seed_db(admin_id, regular_id, str(uuid4()), str(uuid4()))
    )

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=regular_id
    )
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    try:
        client = TestClient(app)
        assert client.get("/api/admin/overview").status_code == 403
        assert client.get("/api/admin/users").status_code == 403
        assert client.get("/api/admin/jobs").status_code == 403
        assert client.get("/api/admin/quizzes").status_code == 403
    finally:
        app.dependency_overrides.clear()


def test_admin_endpoints_full_workflow(monkeypatch: Any) -> None:
    admin_id = str(uuid4())
    regular_id = str(uuid4())
    failed_job_id = str(uuid4())
    quiz_id = str(uuid4())
    fake_sb = _FakeAdminSupabase(_seed_db(admin_id, regular_id, failed_job_id, quiz_id))

    # Avoid running real background extraction during retry unit test
    retried_calls: list[tuple[str, str]] = []
    monkeypatch.setattr(
        "app.routers.admin.run_extraction_job",
        lambda jid, uid: retried_calls.append((str(jid), str(uid))),
    )

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=admin_id
    )
    app.dependency_overrides[get_supabase_admin_client] = lambda: fake_sb
    try:
        client = TestClient(app)

        # 1. Overview (including total_attempts & jobs_review_ready)
        ov = client.get("/api/admin/overview")
        assert ov.status_code == 200
        ov_data = ov.json()
        assert ov_data["total_users"] == 2
        assert ov_data["total_quizzes"] == 2
        assert ov_data["total_attempts"] == 3
        assert ov_data["jobs_review_ready"] == 1
        assert ov_data["jobs_failed"] == 1
        assert ov_data["total_tokens_used"] == 3700

        # 2. List users with role filter & search
        users_resp = client.get("/api/admin/users?role=user&search=student")
        assert users_resp.status_code == 200
        assert users_resp.json()["total"] == 1
        assert users_resp.json()["items"][0]["email"] == "student@studycorner.vn"

        # 3. Patch user: update quota, reset daily usage, upgrade role
        patch_resp = client.patch(
            f"/api/admin/users/{regular_id}",
            json={
                "daily_page_quota": 250,
                "reset_daily_usage": True,
                "role": "admin",
            },
        )
        assert patch_resp.status_code == 200
        patched = patch_resp.json()
        assert patched["daily_pages_limit"] == 250
        assert patched["daily_pages_used"] == 0
        assert patched["daily_extractions_used"] == 0
        assert patched["role"] == "admin"

        # Block admin self-demotion
        self_demote = client.patch(
            f"/api/admin/users/{admin_id}",
            json={"role": "user"},
        )
        assert self_demote.status_code == 400

        # 4. Retry failed job
        retry_resp = client.post(f"/api/admin/jobs/{failed_job_id}/retry")
        assert retry_resp.status_code == 202
        assert retry_resp.json()["status"] == "pending"
        assert retried_calls == [(failed_job_id, regular_id)]

        # 5. Cleanup stale jobs (the retried job is now pending & older than 24h)
        cleanup_resp = client.post(
            "/api/admin/jobs/cleanup",
            json={"older_than_hours": 24, "dry_run": False},
        )
        assert cleanup_resp.status_code == 200
        assert cleanup_resp.json()["cleaned"] == 1

        # 6. List quizzes with author/title search & delete violating quiz
        quizzes_resp = client.get("/api/admin/quizzes?search=Giải tích")
        assert quizzes_resp.status_code == 200
        q_data = quizzes_resp.json()
        assert q_data["total"] == 1
        assert q_data["items"][0]["owner_name"] == "Nguyễn Văn An"
        assert q_data["items"][0]["question_count"] == 2

        del_resp = client.delete(f"/api/admin/quizzes/{quiz_id}")
        assert del_resp.status_code == 200
        assert del_resp.json()["deleted"] is True
        assert client.get("/api/admin/quizzes?search=Giải tích").json()["total"] == 0
    finally:
        app.dependency_overrides.clear()


def test_admin_cors_preflight_headers() -> None:
    client = TestClient(app)
    resp = client.options(
        "/api/admin/overview",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        },
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert resp.headers.get("access-control-allow-credentials") == "true"
