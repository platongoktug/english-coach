"""Optional LanguageTool integration (self-hosted, LGPL). Used as a second pair of eyes in writing."""

from __future__ import annotations

import httpx

from .. import config

CATEGORY_TO_CODE = {
    "TYPOS": "SPELLING",
    "CASING": "SPELLING",
    "PUNCTUATION": "PUNCTUATION",
    "TYPOGRAPHY": "PUNCTUATION",
    "GRAMMAR": "AGREEMENT",
    "CONFUSED_WORDS": "WORD_CHOICE",
    "COLLOCATIONS": "WORD_CHOICE",
    "REDUNDANCY": "WORD_CHOICE",
    "STYLE": "REGISTER",
    "SEMANTICS": "WORD_CHOICE",
}


class GrammarUnavailable(RuntimeError):
    pass


def available() -> bool:
    return bool(config.settings.languagetool_url)


def check(text: str, language: str = "en-US") -> list[dict]:
    base = config.settings.languagetool_url
    if not base:
        raise GrammarUnavailable("LanguageTool yapılandırılmamış (LANGUAGETOOL_URL).")
    try:
        r = httpx.post(f"{base.rstrip('/')}/v2/check", data={"text": text, "language": language}, timeout=20)
        r.raise_for_status()
    except httpx.HTTPError as e:
        raise GrammarUnavailable(f"LanguageTool'a ulaşılamadı: {e.__class__.__name__}") from e
    out = []
    for m in r.json().get("matches", []):
        start, length = m.get("offset", 0), m.get("length", 0)
        cat = (m.get("rule", {}).get("category", {}) or {}).get("id", "")
        out.append({
            "message": m.get("message", ""),
            "text": text[start : start + length],
            "offset": start,
            "length": length,
            "replacements": [x["value"] for x in m.get("replacements", [])[:3]],
            "rule": m.get("rule", {}).get("id", ""),
            "category": cat,
            "code": CATEGORY_TO_CODE.get(cat, "WORD_CHOICE"),
        })
    return out


def as_context(matches: list[dict]) -> str:
    if not matches:
        return "grammar_checker: no issues found"
    lines = [f"- '{m['text']}': {m['message']} (suggest: {', '.join(m['replacements']) or '-'})" for m in matches[:12]]
    return "grammar_checker findings (automatic, may contain false alarms):\n" + "\n".join(lines)
