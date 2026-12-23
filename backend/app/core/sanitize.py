from __future__ import annotations

import re

MAX_SEARCH_KEYWORD_LENGTH = 100

# PostgREST filter syntax & SQL wildcard/comment control characters:
# comma, parentheses, dot, quotes, backslash, LIKE/PostgREST wildcards (% _ *), semicolon, SQL comments
_SQL_COMMENT_RE = re.compile(r"(--|/\*|\*/)")
_POSTGREST_CONTROL_CHARS_RE = re.compile(r"[,().\"'\\%_*;]+")
_WHITESPACE_RE = re.compile(r"\s+")


def sanitize_postgrest_search(
    keyword: str | None,
    *,
    max_length: int = MAX_SEARCH_KEYWORD_LENGTH,
) -> str:
    """
    Làm sạch từ khóa tìm kiếm trước khi đưa vào PostgREST `.or()` / `.ilike()` / `.filter()`
    hoặc truy vấn lọc tìm kiếm:
    - Cắt tối đa `max_length` ký tự (mặc định 100).
    - Loại bỏ ký tự điều khiển cú pháp PostgREST (`,`, `(`, `)`, `.`, `"`, `'`, `\\`, `%`, `_`, `*`, `;`)
      và chuỗi comment SQL (`--`, `/*`, `*/`).
    - Gom khoảng trắng thừa và trim.
    """
    if not keyword:
        return ""

    cleaned = keyword.strip()
    cleaned = _SQL_COMMENT_RE.sub(" ", cleaned)
    cleaned = _POSTGREST_CONTROL_CHARS_RE.sub("", cleaned)
    cleaned = _WHITESPACE_RE.sub(" ", cleaned).strip()

    if len(cleaned) > max_length:
        cleaned = cleaned[:max_length].strip()

    return cleaned
