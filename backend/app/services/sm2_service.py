from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Literal

FlashcardRating = Literal["again", "hard", "good", "easy"]

MIN_EASE_FACTOR = 1.30
DEFAULT_EASE_FACTOR = 2.50
AGAIN_DELAY_MINUTES = 10


@dataclass(frozen=True)
class SM2Result:
    ease_factor: float
    interval_days: int
    repetitions: int
    next_review_at: datetime
    last_reviewed_at: datetime


def compute_sm2_review(
    *,
    rating: FlashcardRating,
    ease_factor: float = DEFAULT_EASE_FACTOR,
    interval_days: int = 0,
    repetitions: int = 0,
    now: datetime | None = None,
) -> SM2Result:
    """
    Thuật toán lặp lại ngắt quãng SM-2 chuẩn cho 4 mức đánh giá:
    - again: reset repetitions = 0, interval_days = 0 (ôn lại sau 10 phút), giảm EF 0.20 (min 1.30).
    - hard: interval tăng nhẹ (1 ngày hoặc x1.2), giảm EF 0.15 (min 1.30).
    - good: 1 ngày -> 6 ngày -> interval * EF, giữ EF.
    - easy: 4 ngày (nếu mới) hoặc interval * EF * 1.3, tăng EF 0.15.
    """
    current_time = now or datetime.now(timezone.utc)
    ef = max(MIN_EASE_FACTOR, float(ease_factor))
    interval = max(0, int(interval_days))
    reps = max(0, int(repetitions))

    if rating == "again":
        new_ef = max(MIN_EASE_FACTOR, round(ef - 0.20, 2))
        return SM2Result(
            ease_factor=new_ef,
            interval_days=0,
            repetitions=0,
            next_review_at=current_time + timedelta(minutes=AGAIN_DELAY_MINUTES),
            last_reviewed_at=current_time,
        )

    if rating == "hard":
        new_ef = max(MIN_EASE_FACTOR, round(ef - 0.15, 2))
        new_reps = reps + 1 if reps > 0 else 1
        new_interval = 1 if reps == 0 or interval == 0 else max(1, round(interval * 1.2))
        return SM2Result(
            ease_factor=new_ef,
            interval_days=new_interval,
            repetitions=new_reps,
            next_review_at=current_time + timedelta(days=new_interval),
            last_reviewed_at=current_time,
        )

    if rating == "good":
        new_ef = max(MIN_EASE_FACTOR, round(ef, 2))
        if reps == 0:
            new_interval = 1
        elif reps == 1:
            new_interval = 6
        else:
            new_interval = max(1, round(interval * new_ef))
        return SM2Result(
            ease_factor=new_ef,
            interval_days=new_interval,
            repetitions=reps + 1,
            next_review_at=current_time + timedelta(days=new_interval),
            last_reviewed_at=current_time,
        )

    # rating == "easy"
    new_ef = max(MIN_EASE_FACTOR, round(ef + 0.15, 2))
    if reps == 0:
        new_interval = 4
    else:
        new_interval = max(2, round(max(interval, 1) * new_ef * 1.3))
    return SM2Result(
        ease_factor=new_ef,
        interval_days=new_interval,
        repetitions=reps + 1,
        next_review_at=current_time + timedelta(days=new_interval),
        last_reviewed_at=current_time,
    )


def format_interval_label(result: SM2Result) -> str:
    if result.interval_days <= 0:
        return f"{AGAIN_DELAY_MINUTES} phút"
    if result.interval_days == 1:
        return "1 ngày"
    return f"{result.interval_days} ngày"


def preview_rating_intervals(
    *,
    ease_factor: float = DEFAULT_EASE_FACTOR,
    interval_days: int = 0,
    repetitions: int = 0,
    now: datetime | None = None,
) -> dict[FlashcardRating, str]:
    ratings: tuple[FlashcardRating, ...] = ("again", "hard", "good", "easy")
    return {
        r: format_interval_label(
            compute_sm2_review(
                rating=r,
                ease_factor=ease_factor,
                interval_days=interval_days,
                repetitions=repetitions,
                now=now,
            )
        )
        for r in ratings
    }
