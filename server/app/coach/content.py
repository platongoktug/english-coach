"""Loads the coach's teaching material from the shared content/ folder."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

from .. import config

MODES = {
    "daily": {"title": "Günlük ders", "desc": "15 dakikalık ders: tekrar, yeni konu, alıştırma, mini konuşma", "icon": "📘"},
    "roleplay": {"title": "Konuşma pratiği", "desc": "Mülakat, otel, marina, banka… gerçek senaryolarla rol yapma", "icon": "🎭"},
    "freechat": {"title": "Serbest sohbet", "desc": "İstediğin konuda konuş, koç arada düzeltsin", "icon": "💬"},
    "writing": {"title": "Yazma kliniği", "desc": "E-posta, ön yazı, CV özeti: işaretle, yeniden yaz, puan al", "icon": "✍️"},
    "listening": {"title": "Dinleme ve dikte", "desc": "Duyduğunu yaz, mini hikâyeleri anla", "icon": "🎧"},
    "pronunciation": {"title": "Telaffuz", "desc": "Vurgu, IPA, minimal çiftler ve mikrofonla kontrol", "icon": "🗣️"},
    "grammar": {"title": "Dil bilgisi", "desc": "Kuralı örneklerden kendin bul, sonra alıştır", "icon": "🧩"},
    "material": {"title": "Kendi metnimden ders", "desc": "Bir ilan, menü, haber ya da e-postadan ders üret", "icon": "📄"},
    "placement": {"title": "Seviye tespiti", "desc": "5 ya da 15 dakikalık uyarlanabilir test", "icon": "🎯"},
}


def _dir() -> Path:
    return config.CONTENT_DIR


@lru_cache
def read(rel: str) -> str:
    return (_dir() / rel).read_text(encoding="utf-8")


@lru_cache
def read_json(rel: str):
    return json.loads(read(rel))


def mode_flow(mode: str) -> str:
    return read(f"coach/modes/{mode}.md")


def error_codes() -> list[dict]:
    return read_json("packs/en/error_codes.json")


def error_code_ids() -> set[str]:
    return {e["code"] for e in error_codes()}


def scenarios() -> list[dict]:
    return read_json("packs/en/scenarios.json")


def scenario(sid: str | None) -> dict | None:
    return next((s for s in scenarios() if s["id"] == sid), None) if sid else None


def curriculum() -> dict:
    return read_json("packs/en/curriculum.json")


def common_errors() -> list[dict]:
    return read_json("packs/en/common_errors.json")


def pronunciation_pack() -> dict:
    return read_json("packs/en/pronunciation.json")
