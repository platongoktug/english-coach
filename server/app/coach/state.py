"""Builds the learner snapshot that is injected into every coach prompt."""

from __future__ import annotations

from collections import Counter
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import CoachSession, ErrorEvent, Learner, ReviewLog, Word


def get_learner(db: Session) -> Learner:
    learner = db.get(Learner, 1)
    if learner is None:
        learner = Learner(id=1, levels={})
        db.add(learner)
        db.commit()
    return learner


def due_words(db: Session, limit: int = 20) -> list[Word]:
    now = datetime.now(timezone.utc)
    stmt = select(Word).where(Word.suspended.is_(False), Word.due <= now).order_by(Word.due).limit(limit)
    return list(db.scalars(stmt))


def error_counts(db: Session, days: int, offset_days: int = 0) -> Counter:
    now = datetime.now(timezone.utc)
    start = now - timedelta(days=days + offset_days)
    end = now - timedelta(days=offset_days)
    rows = db.execute(
        select(ErrorEvent.code, func.count())
        .where(ErrorEvent.created_at >= start, ErrorEvent.created_at < end)
        .group_by(ErrorEvent.code)
    ).all()
    return Counter({code: n for code, n in rows})


def active_days(db: Session) -> set[date]:
    days: set[date] = set()
    for (dt,) in db.execute(select(CoachSession.started_at)):
        days.add(_local_day(dt))
    for (dt,) in db.execute(select(ReviewLog.reviewed_at)):
        days.add(_local_day(dt))
    return days


def _local_day(dt: datetime) -> date:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone().date()


def streak(db: Session) -> int:
    days = active_days(db)
    today = datetime.now().astimezone().date()
    cur = today if today in days else today - timedelta(days=1)
    n = 0
    while cur in days:
        n += 1
        cur -= timedelta(days=1)
    return n


def build_state(db: Session) -> dict:
    learner = get_learner(db)
    recent = error_counts(db, 14)
    previous = error_counts(db, 14, offset_days=14)
    top = []
    for code, n in recent.most_common(5):
        examples = db.scalars(
            select(ErrorEvent).where(ErrorEvent.code == code).order_by(ErrorEvent.id.desc()).limit(2)
        ).all()
        top.append({
            "code": code,
            "last_14_days": n,
            "previous_14_days": previous.get(code, 0),
            "examples": [f"{e.wrong} → {e.right}" for e in examples],
        })
    sessions = db.scalars(
        select(CoachSession).where(CoachSession.ended_at.is_not(None)).order_by(CoachSession.id.desc()).limit(3)
    ).all()
    recent_words = db.scalars(select(Word.term).order_by(Word.id.desc()).limit(25)).all()
    return {
        "today": datetime.now().astimezone().date().isoformat(),
        "profile": {
            "name": learner.display_name or None,
            "goal": learner.goal or None,
            "daily_minutes": learner.daily_minutes,
            "self_rated_level": learner.self_level or None,
            "interests": learner.interests or None,
            "explanations_in_english": learner.explain_in_english,
        },
        "levels": learner.levels or "unknown — suggest a placement test",
        "streak_days": streak(db),
        "total_words": db.scalar(select(func.count()).select_from(Word)) or 0,
        "recent_words": list(recent_words),
        "top_errors": top,
        "last_sessions": [
            {
                "date": _local_day(s.started_at).isoformat(),
                "mode": s.mode,
                "topic": s.topic or s.scenario_id,
                "summary": s.summary,
                "score": s.score,
                "next_task": s.next_task,
            }
            for s in sessions
        ],
    }
