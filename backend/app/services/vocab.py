"""CEFR level lookups with the CEFR-J Vocabulary Profile (Tono Laboratory, TUFS).

The CSV is downloaded by scripts/fetch_data.py (see README for the citation). If it
is missing, everything still works; words just get no CEFR tag.
"""

from __future__ import annotations

import csv
import re
from functools import lru_cache

from .. import config

ORDER = {"A1": 1, "A2": 2, "B1": 3, "B2": 4, "C1": 5, "C2": 6}
_WORD = re.compile(r"[A-Za-z][A-Za-z'-]*")

_IRREGULAR = {"went": "go", "gone": "go", "was": "be", "were": "be", "is": "be", "are": "be", "am": "be",
              "been": "be", "had": "have", "has": "have", "did": "do", "does": "do", "done": "do",
              "made": "make", "took": "take", "taken": "take", "saw": "see", "seen": "see", "got": "get",
              "came": "come", "said": "say", "told": "tell", "knew": "know", "known": "know", "thought": "think",
              "bought": "buy", "brought": "bring", "felt": "feel", "left": "leave", "met": "meet", "paid": "pay",
              "children": "child", "people": "person", "men": "man", "women": "woman", "better": "good", "best": "good"}


@lru_cache(maxsize=1)
def _table() -> dict[str, str]:
    path = config.settings.cefrj_path
    table: dict[str, str] = {}
    if not path.exists():
        return table
    with path.open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            level = (row.get("CEFR") or "").strip().upper()
            for head in (row.get("headword") or "").split("/"):
                head = head.strip().lower()
                if head and level in ORDER and (head not in table or ORDER[level] < ORDER[table[head]]):
                    table[head] = level
    return table


def available() -> bool:
    return bool(_table())


def _candidates(word: str) -> list[str]:
    w = word.lower().strip("'-")
    c = [w, _IRREGULAR.get(w, "")]
    for suf, rep in (("ies", "y"), ("ied", "y"), ("es", ""), ("s", ""), ("ed", ""), ("ed", "e"), ("ing", ""),
                     ("ing", "e"), ("er", ""), ("est", ""), ("ly", "")):
        if w.endswith(suf) and len(w) > len(suf) + 2:
            c.append(w[: -len(suf)] + rep)
    if len(w) > 4 and w[-1] == w[-2]:  # stopped → stop(p)
        c.append(w[:-1])
    return [x for x in c if x]


def level_of(term: str) -> str:
    table = _table()
    if not table:
        return ""
    key = term.lower().strip()
    if key in table:
        return table[key]
    words = _WORD.findall(key)
    if len(words) == 1:
        for cand in _candidates(words[0]):
            if cand in table:
                return table[cand]
        return ""
    # multi-word phrase: the hardest known word decides
    levels = [level_of(w) for w in words if len(w) > 2]
    levels = [lv for lv in levels if lv]
    return max(levels, key=lambda lv: ORDER[lv]) if levels else ""


def text_profile(text: str, learner_level: str = "B1") -> dict:
    """How hard is a text for this learner? Used by the 'my material' mode."""
    base = ORDER.get(learner_level.rstrip("+")[:2].upper(), 3)
    words = [w.lower() for w in _WORD.findall(text)]
    if not words or not _table():
        return {"available": bool(_table()), "tokens": len(words)}
    counts = {"known_at_or_below": 0, "above": 0, "not_in_list": 0}
    above: dict[str, str] = {}
    for w in words:
        lv = level_of(w)
        if not lv:
            counts["not_in_list"] += 1
        elif ORDER[lv] > base:
            counts["above"] += 1
            above[w] = lv
        else:
            counts["known_at_or_below"] += 1
    n = len(words)
    return {
        "available": True,
        "tokens": n,
        "share_above_level": round(counts["above"] / n, 3),
        "share_not_in_list": round(counts["not_in_list"] / n, 3),
        "above_level_words": sorted(above.items(), key=lambda kv: -ORDER[kv[1]])[:20],
    }
