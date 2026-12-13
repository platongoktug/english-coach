from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, or_, select
from sqlalchemy.orm import Session

from .. import config
from ..coach import content, engine
from ..coach.enrich import context_for
from ..coach.protocol import LEVELS, SKILLS
from ..coach.state import due_words, get_learner
from ..db import get_db
from ..llm import factory
from ..llm.base import LLMError
from ..models import AppSetting, CoachSession, ErrorEvent, LevelEvent, Message, ReviewLog, Word
from ..services import examples, grammar, pronunciation, progress, speech, srs, vocab

router = APIRouter(prefix="/api")


# ---------- serializers ----------

def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    return (dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)).isoformat()


def message_out(m: Message) -> dict:
    return {"id": m.id, "role": m.role, "content": m.content, "data": m.data, "via_voice": m.via_voice,
            "created_at": _iso(m.created_at)}


def session_out(s: CoachSession, with_messages: bool = False) -> dict:
    out = {
        "id": s.id, "mode": s.mode, "scenario_id": s.scenario_id, "topic": s.topic,
        "started_at": _iso(s.started_at), "ended_at": _iso(s.ended_at), "summary": s.summary or [],
        "score": s.score, "next_task": s.next_task, "provider": s.provider,
    }
    if with_messages:
        out["messages"] = [message_out(m) for m in s.messages if m.role != "app"]
    return out


def word_out(w: Word, intervals: bool = False) -> dict:
    out = {
        "id": w.id, "term": w.term, "meaning_tr": w.meaning_tr, "example": w.example, "cefr": w.cefr,
        "due": _iso(w.due), "state": w.state, "stability": w.stability, "reps": w.reps, "lapses": w.lapses,
        "suspended": w.suspended, "created_at": _iso(w.created_at), "is_due": srs.is_due(w),
    }
    if intervals:
        out["intervals"] = srs.preview_intervals(w)
    return out


def _llm_call(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except engine.SessionError as e:
        raise HTTPException(400, str(e)) from e
    except LLMError as e:
        raise HTTPException(502, str(e)) from e


# ---------- meta ----------

@router.get("/health")
def health():
    return {"ok": True}


@router.get("/meta")
def meta(db: Session = Depends(get_db)):
    provider, model = engine.current_llm(db)
    return {
        "modes": [{"id": k, **v} for k, v in content.MODES.items()],
        "scenarios": content.scenarios(),
        "error_codes": content.error_codes(),
        "levels": LEVELS,
        "skills": SKILLS,
        "llm": {"provider": provider, "model": model, "available": factory.available(),
                "defaults": config.DEFAULT_MODELS},
        "features": {
            "server_stt": speech.stt_available(),
            "server_tts": speech.tts_available(),
            "grammar_checker": grammar.available(),
            "pronunciation_dict": pronunciation.available(),
            "cefr_wordlist": vocab.available(),
            "example_sentences": examples.available(),
        },
    }


class SettingsIn(BaseModel):
    llm_provider: str | None = None
    llm_model: str | None = None


@router.put("/settings")
def put_settings(body: SettingsIn, db: Session = Depends(get_db)):
    if body.llm_provider is not None:
        if body.llm_provider not in factory.PROVIDERS:
            raise HTTPException(400, "Bilinmeyen sağlayıcı")
        db.merge(AppSetting(key="llm_provider", value=body.llm_provider))
        if body.llm_model is None:
            db.merge(AppSetting(key="llm_model", value=""))
    if body.llm_model is not None:
        db.merge(AppSetting(key="llm_model", value=body.llm_model.strip()))
    db.commit()
    provider, model = engine.current_llm(db)
    return {"provider": provider, "model": model}


# ---------- profile ----------

class ProfileIn(BaseModel):
    display_name: str | None = Field(None, max_length=80)
    goal: str | None = Field(None, max_length=200)
    daily_minutes: int | None = Field(None, ge=5, le=180)
    self_level: str | None = None
    interests: str | None = Field(None, max_length=300)
    explain_in_english: bool | None = None
    levels: dict[str, str] | None = None


def profile_out(db: Session) -> dict:
    l = get_learner(db)
    return {"display_name": l.display_name, "goal": l.goal, "daily_minutes": l.daily_minutes,
            "self_level": l.self_level, "interests": l.interests, "explain_in_english": l.explain_in_english,
            "levels": l.levels or {}, "onboarded": bool(l.goal)}


@router.get("/profile")
def get_profile(db: Session = Depends(get_db)):
    return profile_out(db)


@router.put("/profile")
def put_profile(body: ProfileIn, db: Session = Depends(get_db)):
    l = get_learner(db)
    data = body.model_dump(exclude_none=True)
    levels = data.pop("levels", None)
    for k, v in data.items():
        setattr(l, k, v)
    if levels is not None:
        clean = {k: v for k, v in levels.items() if k in SKILLS and v in LEVELS}
        for k, v in clean.items():
            if (l.levels or {}).get(k) != v:
                db.add(LevelEvent(skill=k, level=v))
        l.levels = {**(l.levels or {}), **clean}
    db.commit()
    return profile_out(db)


# ---------- sessions ----------

class StartIn(BaseModel):
    mode: str
    scenario_id: str | None = None
    topic: str = ""


class SendIn(BaseModel):
    text: str = Field(..., max_length=8000)
    via_voice: bool = False
    pron_target: str | None = Field(None, max_length=400)
    low_confidence: list[str] | None = None


@router.post("/sessions")
def start_session(body: StartIn, db: Session = Depends(get_db)):
    s = _llm_call(engine.start, db, body.mode, body.scenario_id, body.topic)
    return session_out(s, with_messages=True)


@router.get("/sessions")
def list_sessions(limit: int = Query(30, le=200), db: Session = Depends(get_db)):
    rows = db.scalars(select(CoachSession).order_by(CoachSession.id.desc()).limit(limit))
    return [session_out(s) for s in rows]


@router.get("/sessions/{sid}")
def get_session(sid: int, db: Session = Depends(get_db)):
    s = db.get(CoachSession, sid)
    if not s:
        raise HTTPException(404, "Seans bulunamadı")
    return session_out(s, with_messages=True)


@router.post("/sessions/{sid}/messages")
def send_message(sid: int, body: SendIn, db: Session = Depends(get_db)):
    s = db.get(CoachSession, sid)
    if not s:
        raise HTTPException(404, "Seans bulunamadı")
    ctx = context_for(s.mode, body.text, get_learner(db).levels, body.pron_target, body.low_confidence)
    reply = _llm_call(engine.send, db, sid, body.text, body.via_voice, ctx)
    return {"reply": message_out(reply), "session": session_out(db.get(CoachSession, sid))}


@router.post("/sessions/{sid}/end")
def end_session(sid: int, db: Session = Depends(get_db)):
    s = _llm_call(engine.end, db, sid)
    return session_out(s, with_messages=True)


@router.delete("/sessions/{sid}")
def delete_session(sid: int, db: Session = Depends(get_db)):
    s = db.get(CoachSession, sid)
    if s:
        db.delete(s)
        db.commit()
    return {"ok": True}


# ---------- words & review ----------

class WordIn(BaseModel):
    term: str = Field(..., min_length=1, max_length=120)
    meaning_tr: str = Field("", max_length=300)
    example: str = Field("", max_length=1000)


class WordPatch(BaseModel):
    term: str | None = Field(None, min_length=1, max_length=120)
    meaning_tr: str | None = Field(None, max_length=300)
    example: str | None = Field(None, max_length=1000)
    suspended: bool | None = None


@router.get("/words")
def list_words(q: str = "", filter: str = "all", db: Session = Depends(get_db)):
    stmt = select(Word)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(or_(func.lower(Word.term).like(like), func.lower(Word.meaning_tr).like(like)))
    if filter == "due":
        stmt = stmt.where(Word.suspended.is_(False), Word.due <= datetime.now(timezone.utc))
    elif filter == "learning":
        stmt = stmt.where(Word.state.in_([1, 3]))
    elif filter == "mature":
        stmt = stmt.where(Word.stability >= 21)
    return [word_out(w) for w in db.scalars(stmt.order_by(Word.id.desc()).limit(1000))]


@router.post("/words")
def add_word(body: WordIn, db: Session = Depends(get_db)):
    term = body.term.strip()
    if db.scalar(select(Word).where(func.lower(Word.term) == term.lower())):
        raise HTTPException(409, "Bu kelime zaten kartlarında var.")
    w = Word(term=term, meaning_tr=body.meaning_tr.strip(), example=body.example.strip(), cefr=vocab.level_of(term))
    srs.init_word(w)
    db.add(w)
    db.commit()
    return word_out(w)


@router.patch("/words/{wid}")
def patch_word(wid: int, body: WordPatch, db: Session = Depends(get_db)):
    w = db.get(Word, wid)
    if not w:
        raise HTTPException(404, "Kelime bulunamadı")
    for k, v in body.model_dump(exclude_none=True).items():
        setattr(w, k, v.strip() if isinstance(v, str) else v)
    if body.term:
        w.cefr = vocab.level_of(w.term)
    db.commit()
    return word_out(w)


@router.delete("/words/{wid}")
def delete_word(wid: int, db: Session = Depends(get_db)):
    w = db.get(Word, wid)
    if w:
        db.delete(w)
        db.commit()
    return {"ok": True}


@router.get("/words/{wid}/details")
def word_details(wid: int, db: Session = Depends(get_db)):
    w = db.get(Word, wid)
    if not w:
        raise HTTPException(404, "Kelime bulunamadı")
    first = w.term.split()[0] if w.term.split() else w.term
    return {
        "word": word_out(w),
        "pronunciation": pronunciation.lookup(w.term) or pronunciation.lookup(first),
        "examples": examples.find(w.term),
        "reviews": [{"rating": r.rating, "at": _iso(r.reviewed_at)} for r in
                    db.scalars(select(ReviewLog).where(ReviewLog.word_id == wid).order_by(ReviewLog.id.desc()).limit(20))],
    }


@router.get("/review/queue")
def review_queue(limit: int = Query(30, le=200), db: Session = Depends(get_db)):
    return [word_out(w, intervals=True) for w in due_words(db, limit)]


class RatingIn(BaseModel):
    rating: int = Field(..., ge=1, le=4)


@router.post("/review/{wid}")
def review_word(wid: int, body: RatingIn, db: Session = Depends(get_db)):
    w = db.get(Word, wid)
    if not w:
        raise HTTPException(404, "Kelime bulunamadı")
    db.add(srs.review(w, body.rating))
    db.commit()
    return word_out(w)


# ---------- progress & errors ----------

@router.get("/progress")
def get_progress(days: int = Query(30, ge=7, le=365), db: Session = Depends(get_db)):
    return progress.report(db, days)


@router.get("/errors")
def list_errors(code: str | None = None, limit: int = Query(50, le=500), db: Session = Depends(get_db)):
    stmt = select(ErrorEvent).order_by(ErrorEvent.id.desc()).limit(limit)
    if code:
        stmt = stmt.where(ErrorEvent.code == code)
    return [{"id": e.id, "code": e.code, "wrong": e.wrong, "right": e.right, "why": e.why, "source": e.source,
             "session_id": e.session_id, "created_at": _iso(e.created_at)} for e in db.scalars(stmt)]


# ---------- language tools ----------

@router.get("/pronounce/{word}")
def pronounce(word: str):
    res = pronunciation.lookup(word)
    if res is None:
        raise HTTPException(404, "Sözlükte bulunamadı" if pronunciation.available() else "Telaffuz sözlüğü yüklü değil")
    return res


class PronCheckIn(BaseModel):
    target: str = Field(..., max_length=400)
    heard: str = Field(..., max_length=400)
    low_confidence: list[str] | None = None


@router.post("/pronounce/check")
def pronounce_check(body: PronCheckIn):
    return pronunciation.check(body.target, body.heard, body.low_confidence)


@router.get("/minimal-pairs")
def minimal_pairs():
    return content.pronunciation_pack()


class TextIn(BaseModel):
    text: str = Field(..., max_length=8000)


@router.post("/grammar/check")
def grammar_check(body: TextIn):
    try:
        return {"matches": grammar.check(body.text)}
    except grammar.GrammarUnavailable as e:
        raise HTTPException(503, str(e)) from e


@router.post("/text/profile")
def text_profile(body: TextIn, db: Session = Depends(get_db)):
    lv = get_learner(db).levels or {}
    return vocab.text_profile(body.text, lv.get("reading") or lv.get("vocabulary") or "B1")


@router.post("/speech/transcribe")
async def transcribe(file: UploadFile = File(...)):
    audio = await file.read()
    if len(audio) > 15 * 1024 * 1024:
        raise HTTPException(413, "Ses kaydı çok büyük")
    suffix = "." + (file.filename or "a.webm").rsplit(".", 1)[-1][:5]
    try:
        return speech.transcribe(audio, suffix)
    except speech.SpeechUnavailable as e:
        raise HTTPException(503, str(e)) from e


@router.post("/speech/tts")
def tts(body: TextIn):
    try:
        return Response(speech.synthesize(body.text), media_type="audio/wav")
    except speech.SpeechUnavailable as e:
        raise HTTPException(503, str(e)) from e


# ---------- backup ----------

@router.get("/export")
def export_json(db: Session = Depends(get_db)):
    data = {
        "format": "english-coach-backup",
        "version": 1,
        "exported_at": datetime.now(timezone.utc).isoformat(),
        "profile": profile_out(db),
        "words": [{**word_out(w), "fsrs": w.fsrs} for w in db.scalars(select(Word))],
        "reviews": [{"word_id": r.word_id, "rating": r.rating, "at": _iso(r.reviewed_at)} for r in db.scalars(select(ReviewLog))],
        "errors": [{"code": e.code, "wrong": e.wrong, "right": e.right, "why": e.why, "source": e.source,
                    "session_id": e.session_id, "at": _iso(e.created_at)} for e in db.scalars(select(ErrorEvent))],
        "levels": [{"skill": e.skill, "level": e.level, "at": _iso(e.created_at)} for e in db.scalars(select(LevelEvent))],
        "sessions": [session_out(s, with_messages=True) for s in db.scalars(select(CoachSession))],
    }
    return Response(json.dumps(data, ensure_ascii=False, indent=1), media_type="application/json",
                    headers={"Content-Disposition": "attachment; filename=english-coach-backup.json"})


@router.get("/export/log.csv")
def export_csv(db: Session = Depends(get_db)):
    """One row per finished session, in the familiar 'learning log' shape."""
    buf = io.StringIO()
    buf.write("﻿")
    w = csv.writer(buf)
    w.writerow(["date", "mode", "level", "topic", "new_words", "error_codes", "score_1_5", "next_review", "next_task"])
    lv = get_learner(db).levels or {}
    for s in db.scalars(select(CoachSession).where(CoachSession.ended_at.is_not(None)).order_by(CoachSession.id)):
        words = db.scalars(select(Word.term).where(Word.session_id == s.id)).all()
        codes = sorted({c for (c,) in db.execute(select(ErrorEvent.code).where(ErrorEvent.session_id == s.id))})
        nxt = db.scalar(select(func.min(Word.due)).where(Word.session_id == s.id))
        w.writerow([s.started_at.date().isoformat(), content.MODES.get(s.mode, {}).get("title", s.mode),
                    lv.get("speaking") or lv.get("grammar") or "", s.topic or s.scenario_id or "",
                    "; ".join(words), "; ".join(codes), s.score or "", nxt.date().isoformat() if nxt else "",
                    s.next_task])
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": "attachment; filename=learning-log.csv"})


@router.post("/import")
async def import_json(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Restore a backup made with /api/export. Replaces the current data."""
    try:
        data = json.loads(await file.read())
    except json.JSONDecodeError as e:
        raise HTTPException(400, "Geçersiz yedek dosyası") from e
    if data.get("format") != "english-coach-backup":
        raise HTTPException(400, "Bu bir English Coach yedeği değil")

    def dt(v):
        return datetime.fromisoformat(v) if v else None

    for model in (ReviewLog, ErrorEvent, LevelEvent, Message, Word, CoachSession):
        db.execute(delete(model))
    p = data.get("profile", {})
    l = get_learner(db)
    for k in ("display_name", "goal", "daily_minutes", "self_level", "interests", "explain_in_english", "levels"):
        if k in p:
            setattr(l, k, p[k])
    id_map: dict[int, int] = {}
    for s in data.get("sessions", []):
        cs = CoachSession(mode=s["mode"], scenario_id=s.get("scenario_id"), topic=s.get("topic", ""),
                          started_at=dt(s["started_at"]), ended_at=dt(s.get("ended_at")), summary=s.get("summary", []),
                          score=s.get("score"), next_task=s.get("next_task", ""), provider=s.get("provider", ""))
        for m in s.get("messages", []):
            cs.messages.append(Message(role=m["role"], content=m["content"], data=m.get("data"),
                                       via_voice=m.get("via_voice", False), created_at=dt(m["created_at"])))
        db.add(cs)
        db.flush()
        id_map[s["id"]] = cs.id
    word_map: dict[int, int] = {}
    for wd in data.get("words", []):
        w = Word(term=wd["term"], meaning_tr=wd.get("meaning_tr", ""), example=wd.get("example", ""),
                 cefr=wd.get("cefr", ""), session_id=id_map.get(wd.get("session_id")), fsrs=wd.get("fsrs") or {},
                 due=dt(wd["due"]), state=wd.get("state", 1), stability=wd.get("stability"), reps=wd.get("reps", 0),
                 lapses=wd.get("lapses", 0), suspended=wd.get("suspended", False), created_at=dt(wd["created_at"]))
        if not w.fsrs:
            srs.init_word(w)
        db.add(w)
        db.flush()
        word_map[wd["id"]] = w.id
    for r in data.get("reviews", []):
        if r["word_id"] in word_map:
            db.add(ReviewLog(word_id=word_map[r["word_id"]], rating=r["rating"], reviewed_at=dt(r["at"])))
    for e in data.get("errors", []):
        db.add(ErrorEvent(code=e["code"], wrong=e.get("wrong", ""), right=e.get("right", ""), why=e.get("why", ""),
                          source=e.get("source", "coach"), session_id=id_map.get(e.get("session_id")),
                          created_at=dt(e["at"])))
    for e in data.get("levels", []):
        db.add(LevelEvent(skill=e["skill"], level=e["level"], created_at=dt(e["at"])))
    db.commit()
    return {"ok": True, "sessions": len(id_map), "words": len(word_map)}
