from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException


class SlidingWindowRateLimiter:
    """Rate limiter nhẹ theo sliding window trong bộ nhớ (thread-safe) theo user_id / scope."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(
        self,
        *,
        scope: str,
        key: str,
        max_requests: int,
        window_seconds: float = 60.0,
    ) -> None:
        now = time.monotonic()
        bucket_key = f"{scope}:{key}"
        cutoff = now - window_seconds

        with self._lock:
            q = self._buckets[bucket_key]
            while q and q[0] <= cutoff:
                q.popleft()
            if len(q) >= max_requests:
                raise HTTPException(
                    status_code=429,
                    detail={
                        "error": {
                            "code": "RATE_LIMITED",
                            "message": (
                                f"Bạn đã gửi quá nhiều yêu cầu ({max_requests} lần/{int(window_seconds)} giây). "
                                "Vui lòng chờ một lát rồi thử lại."
                            ),
                            "details": {"scope": scope, "limit": max_requests},
                        }
                    },
                )
            q.append(now)

    def reset(self) -> None:
        """Xóa trạng thái bộ đếm (dùng cho unit test)."""
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()
