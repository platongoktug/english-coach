"""Spaced repetition with FSRS (https://github.com/open-spaced-repetition/py-fsrs)."""

from __future__ import annotations

from datetime import datetime, timezone

from fsrs import Card, Rating, Scheduler

from ..models import ReviewLog, Word

# Word cards don't need minute-level learning steps like Anki; one short step keeps
# brand-new words coming back later in the same day, then FSRS takes over.
_scheduler = Scheduler(desired_retention=0.9, enable_fuzzing=True)

RATINGS = {1: Rating.Again, 2: Rating.Hard, 3: Rating.Good, 4: Rating.Easy}


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def init_word(word: Word) -> None:
    card = Card()
    word.fsrs = card.to_dict()
    word.due = card.due
    word.state = int(card.state)


def review(word: Word, rating: int, now: datetime | None = None) -> ReviewLog:
    if rating not in RATINGS:
        raise ValueError("rating must be 1-4")
    card = Card.from_dict(word.fsrs) if word.fsrs else Card()
    now = now or datetime.now(timezone.utc)
    card, _ = _scheduler.review_card(card, RATINGS[rating], review_datetime=now)
    word.fsrs = card.to_dict()
    word.due = card.due
    word.state = int(card.state)
    word.stability = card.stability
    word.reps += 1
    if rating == 1:
        word.lapses += 1
    return ReviewLog(word_id=word.id, rating=rating, reviewed_at=now)


def is_due(word: Word, now: datetime | None = None) -> bool:
    now = now or datetime.now(timezone.utc)
    return not word.suspended and _as_utc(word.due) <= now


def preview_intervals(word: Word, now: datetime | None = None) -> dict[int, float]:
    """Days until next review for each possible rating (shown on the buttons)."""
    now = now or datetime.now(timezone.utc)
    base = Card.from_dict(word.fsrs) if word.fsrs else Card()
    out: dict[int, float] = {}
    for value, rating in RATINGS.items():
        card, _ = _scheduler.review_card(Card.from_dict(base.to_dict()), rating, review_datetime=now)
        out[value] = round((_as_utc(card.due) - now).total_seconds() / 86400, 3)
    return out
