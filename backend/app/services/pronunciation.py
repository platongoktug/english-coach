"""Pronunciation helpers built on the CMU Pronouncing Dictionary (BSD-style licence).

- IPA with stress marks
- syllables with the stressed one in CAPITALS (phoTOgrapher style)
- an *approximate* Turkish reading
- comparing what the learner meant to say with what the speech recogniser heard
"""

from __future__ import annotations

import difflib
import re
from functools import lru_cache

from .. import config
from ..coach import content

VOWELS = {"AA", "AE", "AH", "AO", "AW", "AY", "EH", "ER", "EY", "IH", "IY", "OW", "OY", "UH", "UW"}

IPA = {
    "AA": "ɑ", "AE": "æ", "AH": "ʌ", "AO": "ɔ", "AW": "aʊ", "AY": "aɪ", "EH": "ɛ", "ER": "ɜr", "EY": "eɪ",
    "IH": "ɪ", "IY": "i", "OW": "oʊ", "OY": "ɔɪ", "UH": "ʊ", "UW": "u",
    "B": "b", "CH": "tʃ", "D": "d", "DH": "ð", "F": "f", "G": "ɡ", "HH": "h", "JH": "dʒ", "K": "k", "L": "l",
    "M": "m", "N": "n", "NG": "ŋ", "P": "p", "R": "r", "S": "s", "SH": "ʃ", "T": "t", "TH": "θ", "V": "v",
    "W": "w", "Y": "j", "Z": "z", "ZH": "ʒ",
}
TR = {
    "AA": "a", "AE": "e", "AH": "a", "AO": "o", "AW": "av", "AY": "ay", "EH": "e", "ER": "ör", "EY": "ey",
    "IH": "i", "IY": "i:", "OW": "ou", "OY": "oy", "UH": "u", "UW": "u:",
    "B": "b", "CH": "ç", "D": "d", "DH": "d'", "F": "f", "G": "g", "HH": "h", "JH": "c", "K": "k", "L": "l",
    "M": "m", "N": "n", "NG": "ng", "P": "p", "R": "r", "S": "s", "SH": "ş", "T": "t", "TH": "t'", "V": "v",
    "W": "w", "Y": "y", "Z": "z", "ZH": "j",
}
TR_LEGEND = "t' / d' = dil ucu dişlerin arasında · w = dudaklar yuvarlak · i: / u: = uzun ünlü · okunuş yaklaşıktır"

# onsets English allows; used for a simple maximal-onset syllabification
_ONSETS = {
    ("P", "R"), ("P", "L"), ("B", "R"), ("B", "L"), ("T", "R"), ("D", "R"), ("K", "R"), ("K", "L"), ("G", "R"),
    ("G", "L"), ("F", "R"), ("F", "L"), ("TH", "R"), ("SH", "R"), ("S", "P"), ("S", "T"), ("S", "K"), ("S", "M"),
    ("S", "N"), ("S", "L"), ("S", "W"), ("T", "W"), ("K", "W"), ("D", "W"), ("P", "Y"), ("B", "Y"), ("K", "Y"),
    ("F", "Y"), ("M", "Y"), ("HH", "Y"), ("S", "P", "R"), ("S", "T", "R"), ("S", "K", "R"), ("S", "P", "L"),
    ("S", "K", "W"), ("V", "Y"), ("N", "Y"), ("L", "Y"), ("S", "Y"), ("T", "Y"), ("D", "Y"),
}


@lru_cache(maxsize=1)
def _dict() -> dict[str, list[list[str]]]:
    path = config.settings.cmudict_path
    table: dict[str, list[list[str]]] = {}
    if not path.exists():
        return table
    with path.open(encoding="latin-1") as f:
        for line in f:
            if not line.strip() or line.startswith(";;;"):
                continue
            line = line.split("#", 1)[0].strip()
            word, *phones = line.split()
            word = re.sub(r"\(\d+\)$", "", word).lower()
            table.setdefault(word, []).append(phones)
    return table


def available() -> bool:
    return bool(_dict())


def _split(phones: list[str]) -> list[list[str]]:
    """Group ARPAbet phones into syllables (maximal onset)."""
    nuclei = [i for i, p in enumerate(phones) if p.rstrip("012") in VOWELS]
    if not nuclei:
        return [phones]
    bounds = [0]
    for a, b in zip(nuclei, nuclei[1:]):
        cons = [p for p in phones[a + 1 : b]]
        k = 0  # consonants that go to the next syllable
        for size in range(len(cons), 0, -1):
            onset = tuple(c for c in cons[len(cons) - size :])
            if size == 1 or onset in _ONSETS:
                k = size
                break
        bounds.append(b - k)
    bounds.append(len(phones))
    return [phones[s:e] for s, e in zip(bounds, bounds[1:]) if phones[s:e]]


def _stress(syl: list[str]) -> int:
    for p in syl:
        if p[-1].isdigit() and p.rstrip("012") in VOWELS:
            return int(p[-1])
    return 0


def _render(syl: list[str], table: dict[str, str], unstressed_ah: str) -> str:
    out = []
    for p in syl:
        base = p.rstrip("012")
        if base == "AH" and p.endswith("0"):
            out.append(unstressed_ah)
        elif base == "ER" and p.endswith("0") and table is TR:
            out.append("ır")
        elif base == "ER" and p.endswith("0"):
            out.append("ər")
        else:
            out.append(table[base])
    return "".join(out)


def lookup(word: str) -> dict | None:
    key = word.lower().strip()
    entries = _dict().get(key)
    if not entries:
        return None
    variants = []
    for phones in entries[:3]:
        syls = _split(phones)
        ipa_parts, tr_parts, spelled = [], [], []
        for syl in syls:
            st = _stress(syl)
            mark = "ˈ" if st == 1 else "ˌ" if st == 2 else ""
            ipa_parts.append(mark + _render(syl, IPA, "ə"))
            tr = _render(syl, TR, "ı")
            tr_parts.append(tr.upper() if st == 1 and len(syls) > 1 else tr)
        stressed = next((i for i, s in enumerate(syls) if _stress(s) == 1), None)
        variants.append({
            "arpabet": " ".join(phones),
            "ipa": "/" + "".join(ipa_parts) + "/",
            "syllables": len(syls),
            "stressed_syllable": None if stressed is None else stressed + 1,
            "tr_approx": "-".join(tr_parts),
        })
    return {"word": key, "variants": variants, "legend": TR_LEGEND, "source": "CMU Pronouncing Dictionary"}


_TOKEN = re.compile(r"[a-z']+")


def _tokens(text: str) -> list[str]:
    return _TOKEN.findall(text.lower().replace("’", "'"))


def check(target: str, heard: str, low_confidence: list[str] | None = None) -> dict:
    """Compare the sentence the learner tried to say with the recogniser's transcript."""
    want, got = _tokens(target), _tokens(heard)
    sm = difflib.SequenceMatcher(a=want, b=got, autojunk=False)
    pairs = {tuple(p) for p in content.pronunciation_pack()["minimal_pairs"]}
    pairs |= {(b, a) for a, b in pairs}
    words: list[dict] = []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal":
            words += [{"word": w, "status": "ok"} for w in want[i1:i2]]
        elif op == "replace":
            heard_seg = got[j1:j2]
            for k, w in enumerate(want[i1:i2]):
                h = heard_seg[k] if k < len(heard_seg) else ""
                item = {"word": w, "status": "different", "heard": h}
                if (w, h) in pairs:
                    item["minimal_pair"] = True
                words.append(item)
        elif op == "delete":
            words += [{"word": w, "status": "missing"} for w in want[i1:i2]]
        elif op == "insert":
            words += [{"word": w, "status": "extra"} for w in got[j1:j2]]
    low = {w.lower() for w in (low_confidence or [])}
    for item in words:
        if item["status"] == "ok" and item["word"] in low:
            item["status"] = "unclear"
    matched = sum(1 for w in words if w["status"] == "ok")
    score = round(100 * matched / max(len(want), 1))
    return {
        "score": score,
        "words": words,
        "note": "Konuşma tanıma da hata yapabilir; işaretli kelimeler *olası* telaffuz sorunlarıdır.",
    }
