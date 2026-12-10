"""Runs coaching sessions and turns the coach's hidden data into long-term memory."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import config
from ..llm.base import ChatMessage, LLMError
from ..llm.factory import get_provider, resolve
from ..models import AppSetting, CoachSession, ErrorEvent, LevelEvent, Message, Word
from ..services import srs, vocab
from . import content
from .prompt import build_system_prompt
from .protocol import CoachData, parse_reply
from .state import build_state, due_words, get_learner

HISTORY_LIMIT = 40


class SessionError(ValueError):
    pass


def current_llm(db: Session) -> tuple[str, str]:
    prov = db.get(AppSetting, "llm_provider")
    model = db.get(AppSetting, "llm_model")
    return resolve(prov.value if prov and prov.value else None, model.value if model and model.value else None)


def _system_prompt(db: Session, session: CoachSession) -> str:
    state = build_state(db)
    due = [{"term": w.term, "tr": w.meaning_tr} for w in due_words(db, limit=8)]
    return build_system_prompt(session.mode, state, due, content.scenario(session.scenario_id), session.topic)


def _history(session: CoachSession, pending: list[Message]) -> list[ChatMessage]:
    msgs = list(session.messages) + pending
    msgs = msgs[-HISTORY_LIMIT:]
    return [ChatMessage("assistant" if m.role == "assistant" else "user", m.content) for m in msgs]


def _call(db: Session, session: CoachSession, pending: list[Message]) -> tuple[str, CoachData]:
    provider_name, model = current_llm(db)
    provider = get_provider(provider_name, model)
    raw = provider.complete(_system_prompt(db, session), _history(session, pending), config.settings.llm_max_tokens)
    visible, data = parse_reply(raw)
    if not visible:
        raise LLMError("Model boş bir cevap verdi, tekrar dene.")
    return visible, data


def _apply(db: Session, session: CoachSession, data: CoachData) -> dict:
    learner = get_learner(db)
    added_words: list[str] = []
    for c in data.corrections:
        db.add(ErrorEvent(session_id=session.id, code=c.code, wrong=c.wrong, right=c.right, why=c.why))
    for w in data.new_words:
        term = w.term.strip()[:120]
        exists = db.scalar(select(Word).where(func.lower(Word.term) == term.lower()))
        if exists:
            continue
        word = Word(term=term, meaning_tr=w.tr[:300], example=w.example, session_id=session.id,
                    cefr=vocab.level_of(term))
        srs.init_word(word)
        db.add(word)
        added_words.append(term)
    if data.level_updates:
        levels = dict(learner.levels or {})
        for lu in data.level_updates:
            levels[lu.skill] = lu.level
            db.add(LevelEvent(skill=lu.skill, level=lu.level, session_id=session.id))
        learner.levels = levels
    if data.session_end is not None:
        session.summary = data.session_end.summary
        session.score = data.session_end.score
        session.next_task = data.session_end.next_task
        session.ended_at = session.ended_at or datetime.now(timezone.utc)
    return {"added_words": added_words}


def _assistant_message(visible: str, data: CoachData, extra: dict) -> Message:
    payload = data.model_dump()
    payload.update(extra)
    return Message(role="assistant", content=visible, data=payload)


def start(db: Session, mode: str, scenario_id: str | None = None, topic: str = "") -> CoachSession:
    if mode not in content.MODES:
        raise SessionError(f"Bilinmeyen mod: {mode}")
    if scenario_id and not content.scenario(scenario_id):
        raise SessionError(f"Bilinmeyen senaryo: {scenario_id}")
    provider_name, model = current_llm(db)
    session = CoachSession(mode=mode, scenario_id=scenario_id, topic=topic[:200], provider=f"{provider_name}:{model}")
    db.add(session)
    db.flush()
    opening = Message(role="app", content="[APP] START" + (f" topic: {topic}" if topic else ""))
    try:
        visible, data = _call(db, session, [opening])
    except Exception:
        db.rollback()
        raise
    session.messages.append(opening)
    extra = _apply(db, session, data)
    session.messages.append(_assistant_message(visible, data, extra))
    db.commit()
    return session


def send(db: Session, session_id: int, text: str, via_voice: bool = False, context: list[str] | None = None) -> Message:
    session = db.get(CoachSession, session_id)
    if session is None:
        raise SessionError("Seans bulunamadı.")
    if session.ended_at is not None:
        raise SessionError("Bu seans bitti; yeni bir seans başlat.")
    text = text.strip()
    if not text:
        raise SessionError("Boş mesaj gönderilemez.")
    pending = [Message(role="user", content=text[:8000], via_voice=via_voice)]
    for c in context or []:
        pending.append(Message(role="app", content=f"[APP] CONTEXT {c}"[:6000]))
    visible, data = _call(db, session, pending)
    for m in pending:
        session.messages.append(m)
    extra = _apply(db, session, data)
    reply = _assistant_message(visible, data, extra)
    session.messages.append(reply)
    db.commit()
    return reply


def end(db: Session, session_id: int) -> CoachSession:
    session = db.get(CoachSession, session_id)
    if session is None:
        raise SessionError("Seans bulunamadı.")
    if session.ended_at is not None:
        return session
    learner_turns = [m for m in session.messages if m.role == "user"]
    if not learner_turns:
        # nothing happened: close silently, no LLM call
        session.ended_at = datetime.now(timezone.utc)
        db.commit()
        return session
    closing = Message(role="app", content="[APP] END")
    visible, data = _call(db, session, [closing])
    session.messages.append(closing)
    extra = _apply(db, session, data)
    session.messages.append(_assistant_message(visible, data, extra))
    session.ended_at = session.ended_at or datetime.now(timezone.utc)
    db.commit()
    return session
