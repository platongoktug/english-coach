"""Numbers for the progress screen and the MCP 'progress report' tool."""

from __future__ import annotations

from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..coach import content
from ..coach.state import _local_day, due_words, error_counts, get_learner, streak
from ..models import CoachSession, ErrorEvent, LevelEvent, ReviewLog, Word


def report(db: Session, days: int = 30) -> dict:
    now = datetime.now(timezone.utc)
    since = now - timedelta(days=days)
    learner = get_learner(db)

    activity: dict[str, dict] = defaultdict(lambda: {"sessions": 0, "reviews": 0, "errors": 0})
    for (dt,) in db.execute(select(CoachSession.started_at).where(CoachSession.started_at >= since)):
        activity[_local_day(dt).isoformat()]["sessions"] += 1
    for (dt,) in db.execute(select(ReviewLog.reviewed_at).where(ReviewLog.reviewed_at >= since)):
        activity[_local_day(dt).isoformat()]["reviews"] += 1
    for (dt,) in db.execute(select(ErrorEvent.created_at).where(ErrorEvent.created_at >= since)):
        activity[_local_day(dt).isoformat()]["errors"] += 1
    today = datetime.now().astimezone().date()
    series = []
    for i in range(days - 1, -1, -1):
        d = (today - timedelta(days=i)).isoformat()
        series.append({"date": d, **activity.get(d, {"sessions": 0, "reviews": 0, "errors": 0})})

    weekly: dict[str, Counter] = defaultdict(Counter)
    for code, dt in db.execute(select(ErrorEvent.code, ErrorEvent.created_at).where(ErrorEvent.created_at >= now - timedelta(weeks=8))):
        d = _local_day(dt)
        week = (d - timedelta(days=d.weekday())).isoformat()
        weekly[week][code] += 1

    labels = {e["code"]: e["label"] for e in content.error_codes()}
    recent, previous = error_counts(db, 14), error_counts(db, 14, offset_days=14)
    error_trend = [
        {"code": c, "label": labels.get(c, c), "last_14_days": recent.get(c, 0), "previous_14_days": previous.get(c, 0)}
        for c in sorted(set(recent) | set(previous), key=lambda c: -recent.get(c, 0))
    ]

    state_counts = Counter(dict(db.execute(select(Word.state, func.count()).group_by(Word.state)).all()))
    total_words = sum(state_counts.values())
    mature = db.scalar(select(func.count()).select_from(Word).where(Word.stability >= 21)) or 0

    levels_hist = [
        {"skill": e.skill, "level": e.level, "date": _local_day(e.created_at).isoformat()}
        for e in db.scalars(select(LevelEvent).order_by(LevelEvent.id))
    ]

    return {
        "levels": learner.levels or {},
        "level_history": levels_hist,
        "streak_days": streak(db),
        "totals": {
            "sessions": db.scalar(select(func.count()).select_from(CoachSession)) or 0,
            "minutes_estimate": _minutes(db),
            "words": total_words,
            "words_due": len(due_words(db, limit=1000)),
            "words_learning": state_counts.get(1, 0) + state_counts.get(3, 0),
            "words_review": state_counts.get(2, 0),
            "words_mature": mature,
            "reviews": db.scalar(select(func.count()).select_from(ReviewLog)) or 0,
            "errors": db.scalar(select(func.count()).select_from(ErrorEvent)) or 0,
        },
        "activity": series,
        "error_trend": error_trend,
        "errors_by_week": [{"week": w, "counts": dict(c)} for w, c in sorted(weekly.items())],
    }


def _minutes(db: Session) -> int:
    total = 0.0
    for start, end in db.execute(select(CoachSession.started_at, CoachSession.ended_at).where(CoachSession.ended_at.is_not(None))):
        if start.tzinfo is None:
            start = start.replace(tzinfo=timezone.utc)
        if end.tzinfo is None:
            end = end.replace(tzinfo=timezone.utc)
        total += min((end - start).total_seconds() / 60, 90)
    return round(total)
