from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

# Cho phép chạy trực tiếp `python scripts/cleanup_stale_jobs.py` từ thư mục backend/
BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.services.cleanup_service import (  # noqa: E402
    CLEANED_MARKER,
    STALE_STATUSES,
    CleanupSummary,
    cleanup_stale_jobs,
)

logger = logging.getLogger(__name__)

__all__ = [
    "CLEANED_MARKER",
    "STALE_STATUSES",
    "CleanupSummary",
    "cleanup_stale_jobs",
    "main",
]


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s - %(message)s",
    )
    parser = argparse.ArgumentParser(
        description="Dọn dẹp extraction_jobs trạng thái failed/pending quá hạn và xóa tệp trên Supabase Storage."
    )
    parser.add_argument(
        "--hours",
        type=int,
        default=24,
        help="Ngưỡng quá hạn tính theo giờ (mặc định: 24).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Chỉ liệt kê job quá hạn mà không xóa tệp hay cập nhật DB.",
    )
    args = parser.parse_args(argv)

    summary = cleanup_stale_jobs(
        older_than_hours=args.hours,
        dry_run=args.dry_run,
    )
    logger.info("Cleanup finished: %s", summary.model_dump_json())
    return 0 if summary.failed_deletes == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
