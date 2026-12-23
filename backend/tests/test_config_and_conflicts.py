from __future__ import annotations

from app.core.config import Settings, normalize_supabase_url


def test_normalize_supabase_url_strips_subpaths_quotes_and_trailing_slashes() -> None:
    assert (
        normalize_supabase_url("https://abc.supabase.co/rest/v1/")
        == "https://abc.supabase.co"
    )
    assert (
        normalize_supabase_url("https://abc.supabase.co/auth/v1")
        == "https://abc.supabase.co"
    )
    assert (
        normalize_supabase_url('  "https://abc.supabase.co/storage/v1/"  ')
        == "https://abc.supabase.co"
    )
    assert (
        normalize_supabase_url("https://abc.supabase.co/")
        == "https://abc.supabase.co"
    )
    assert normalize_supabase_url("") == ""


def test_settings_normalizes_supabase_url_and_merges_cors_origins() -> None:
    cfg = Settings(
        SUPABASE_URL="https://demo.supabase.co/rest/v1/",
        FRONTEND_URL="https://studycorner.app/",
        ALLOWED_ORIGINS="http://localhost:3000/, https://studycorner.app",
    )
    assert cfg.supabase_url == "https://demo.supabase.co"
    assert "https://studycorner.app" in cfg.cors_origins
    assert "http://localhost:3000" in cfg.cors_origins
    # No duplicate entries or trailing slashes
    assert len(cfg.cors_origins) == len(set(cfg.cors_origins))
    assert all(not origin.endswith("/") for origin in cfg.cors_origins)
