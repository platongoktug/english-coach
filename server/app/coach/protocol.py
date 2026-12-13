"""Parses the hidden <coach_data> block the model appends to every reply."""

from __future__ import annotations

import json
import re
from typing import Any

from pydantic import BaseModel, Field, ValidationError, field_validator

from .content import error_code_ids

LEVELS = ("A1", "A2", "A2+", "B1", "B1+", "B2", "B2+", "C1", "C1+", "C2")
SKILLS = ("grammar", "vocabulary", "reading", "writing", "speaking", "listening")

_BLOCK = re.compile(r"<coach_data>\s*(.*?)\s*(?:</coach_data>|$)", re.DOTALL | re.IGNORECASE)


class Correction(BaseModel):
    wrong: str = ""
    right: str = ""
    code: str = "WORD_CHOICE"
    why: str = ""

    @field_validator("code")
    @classmethod
    def _code(cls, v: str) -> str:
        v = (v or "").strip().upper().replace(" ", "_")
        return v if v in error_code_ids() else "WORD_CHOICE"


class NewWord(BaseModel):
    term: str
    tr: str = ""
    example: str = ""


class LevelUpdate(BaseModel):
    skill: str
    level: str

    @field_validator("skill")
    @classmethod
    def _skill(cls, v: str) -> str:
        v = v.strip().lower()
        if v not in SKILLS:
            raise ValueError("unknown skill")
        return v

    @field_validator("level")
    @classmethod
    def _level(cls, v: str) -> str:
        v = v.strip().upper()
        if v not in LEVELS:
            raise ValueError("unknown level")
        return v


class SessionEnd(BaseModel):
    summary: list[str] = Field(default_factory=list)
    score: int | None = None
    next_task: str = ""

    @field_validator("score")
    @classmethod
    def _score(cls, v: int | None) -> int | None:
        return None if v is None else max(1, min(5, int(v)))


class CoachData(BaseModel):
    corrections: list[Correction] = Field(default_factory=list)
    new_words: list[NewWord] = Field(default_factory=list)
    level_updates: list[LevelUpdate] = Field(default_factory=list)
    session_end: SessionEnd | None = None


def _loose_json(raw: str) -> Any:
    raw = raw.strip()
    raw = re.sub(r"^```(?:json)?|```$", "", raw, flags=re.MULTILINE).strip()
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        # cut to the outermost braces and drop trailing commas
        start, end = raw.find("{"), raw.rfind("}")
        if start == -1 or end == -1:
            return {}
        candidate = re.sub(r",\s*([}\]])", r"\1", raw[start : end + 1])
        try:
            return json.loads(candidate)
        except json.JSONDecodeError:
            return {}


def _items(model: type[BaseModel], values: Any) -> list:
    out = []
    for v in values if isinstance(values, list) else []:
        try:
            out.append(model.model_validate(v))
        except ValidationError:
            continue
    return out


def parse_reply(text: str) -> tuple[str, CoachData]:
    """Split a model reply into (visible text, structured data). Never raises."""
    matches = list(_BLOCK.finditer(text or ""))
    if not matches:
        return (text or "").strip(), CoachData()
    last = matches[-1]
    visible = (text[: matches[0].start()] + text[last.end():]).strip()
    # also strip any earlier blocks the model may have repeated
    visible = _BLOCK.sub("", visible).strip()
    raw = _loose_json(last.group(1))
    if not isinstance(raw, dict):
        return visible, CoachData()
    se = raw.get("session_end")
    session_end = None
    if isinstance(se, dict):
        try:
            session_end = SessionEnd.model_validate(se)
        except ValidationError:
            session_end = SessionEnd()
    data = CoachData(
        corrections=_items(Correction, raw.get("corrections")),
        new_words=[w for w in _items(NewWord, raw.get("new_words")) if w.term.strip()],
        level_updates=_items(LevelUpdate, raw.get("level_updates")),
        session_end=session_end,
    )
    return visible, data
