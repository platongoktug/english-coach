"""MCP server: the same learner memory, usable from Claude, Gemini CLI or any MCP client.

Run:  python -m app.mcp_server            (stdio, for desktop clients)
      python -m app.mcp_server --http     (streamable HTTP on :8765)

A chat-based coach (for example the skill in /skill) calls these tools to read the
learner's state before teaching and to write corrections, words and levels after.
"""

from __future__ import annotations

import sys
from datetime import datetime, timezone

from mcp.server import MCPServer
from sqlalchemy import func, select

from .coach import content
from .coach.prompt import build_system_prompt
from .coach.protocol import CoachData, LevelUpdate, NewWord, SessionEnd, Correction
from .coach.state import build_state, due_words
from .coach import engine
from .db import init_db, session_scope
from .models import CoachSession, Word
from .services import pronunciation, progress, srs

mcp = MCPServer(
    name="english-coach",
    instructions=(
        "Long-term memory for a Turkish speaker learning English. Call get_coach_guide at the start of a lesson, "
        "start_session to open it, record_turn after every learner answer you correct, and end_session at the end."
    ),
)


def _db():
    init_db()
    return session_scope()


@mcp.tool()
def get_coach_guide(mode: str = "daily", scenario_id: str | None = None, topic: str = "") -> str:
    """Full teaching instructions for a mode, including the learner's current state from memory.

    mode: one of daily, roleplay, freechat, writing, listening, pronunciation, grammar, material, placement.
    Follow it as your instructions. In a chat client you do not need the <coach_data> block: call
    record_turn instead.
    """
    if mode not in content.MODES:
        return f"Unknown mode. Choose one of: {', '.join(content.MODES)}"
    with _db() as db:
        due = [{"term": w.term, "tr": w.meaning_tr} for w in due_words(db, 8)]
        return build_system_prompt(mode, build_state(db), due, content.scenario(scenario_id), topic)


@mcp.tool()
def get_learner_state() -> dict:
    """Levels, goal, top recurring error types, recent sessions and words due for review."""
    with _db() as db:
        state = build_state(db)
        state["due_words"] = [{"term": w.term, "tr": w.meaning_tr, "example": w.example} for w in due_words(db, 20)]
        return state


@mcp.tool()
def list_scenarios() -> list[dict]:
    """Role-play scenarios (id, title, level, roles, twist)."""
    return content.scenarios()


@mcp.tool()
def start_session(mode: str, scenario_id: str | None = None, topic: str = "") -> dict:
    """Open a session so corrections and words are grouped. Returns session_id."""
    if mode not in content.MODES:
        return {"error": f"unknown mode {mode}"}
    with _db() as db:
        s = CoachSession(mode=mode, scenario_id=scenario_id, topic=topic[:200], provider="mcp")
        db.add(s)
        db.commit()
        return {"session_id": s.id}


@mcp.tool()
def record_turn(session_id: int, corrections: list[dict] | None = None, new_words: list[dict] | None = None,
                level_updates: list[dict] | None = None) -> dict:
    """Save what happened in one turn.

    corrections: [{"wrong", "right", "code", "why"}] — code from the error codes in the guide (TENSE, ARTICLE…)
    new_words:   [{"term", "tr", "example"}] — become spaced-repetition cards
    level_updates: [{"skill": grammar|vocabulary|reading|writing|speaking|listening, "level": A1…C1}]
    """
    data = CoachData(
        corrections=[Correction.model_validate(c) for c in corrections or []],
        new_words=[NewWord.model_validate(w) for w in new_words or [] if w.get("term")],
        level_updates=[LevelUpdate.model_validate(u) for u in level_updates or []],
    )
    with _db() as db:
        s = db.get(CoachSession, session_id)
        if s is None:
            return {"error": "session not found"}
        extra = engine._apply(db, s, data)
        db.commit()
        return {"saved_corrections": len(data.corrections), **extra}


@mcp.tool()
def end_session(session_id: int, summary: list[str], score: int | None = None, next_task: str = "") -> dict:
    """Close a session with a 3-bullet Turkish summary, a 1–5 score and a 5-minute task for tomorrow."""
    with _db() as db:
        s = db.get(CoachSession, session_id)
        if s is None:
            return {"error": "session not found"}
        engine._apply(db, s, CoachData(session_end=SessionEnd(summary=summary, score=score, next_task=next_task)))
        s.ended_at = s.ended_at or datetime.now(timezone.utc)
        db.commit()
        return {"ok": True}


@mcp.tool()
def get_due_words(limit: int = 20) -> list[dict]:
    """Vocabulary cards due for review now (FSRS schedule)."""
    with _db() as db:
        return [{"term": w.term, "tr": w.meaning_tr, "example": w.example, "lapses": w.lapses} for w in due_words(db, limit)]


@mcp.tool()
def review_word(term: str, rating: int) -> dict:
    """Grade a card after quizzing the learner: 1 = forgot, 2 = hard, 3 = good, 4 = easy."""
    with _db() as db:
        w = db.scalar(select(Word).where(func.lower(Word.term) == term.lower().strip()))
        if w is None:
            return {"error": "word not found"}
        db.add(srs.review(w, rating))
        db.commit()
        return {"term": w.term, "next_review": w.due.isoformat()}


@mcp.tool()
def progress_report() -> dict:
    """Streak, totals, levels and error trend (last 14 days vs the 14 before)."""
    with _db() as db:
        r = progress.report(db, 30)
        r.pop("activity", None)
        return r


@mcp.tool()
def pronounce(word: str) -> dict:
    """IPA, stressed syllable and an approximate Turkish reading from the CMU dictionary."""
    return pronunciation.lookup(word) or {"error": "not in dictionary"}


def main() -> None:
    if "--http" in sys.argv:
        mcp.run("streamable-http", port=8765)
    else:
        mcp.run("stdio")


if __name__ == "__main__":
    main()
