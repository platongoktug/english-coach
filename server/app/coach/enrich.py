"""Automatic [APP] CONTEXT added to a learner message, depending on the mode."""

from __future__ import annotations

import json
import re

from ..services import grammar, pronunciation, vocab


def context_for(mode: str, text: str, levels: dict | None, pron_target: str | None = None,
                low_confidence: list[str] | None = None) -> list[str]:
    ctx: list[str] = []
    words = re.findall(r"[A-Za-z']+", text)

    if mode == "writing" and grammar.available() and len(words) >= 5:
        try:
            ctx.append(grammar.as_context(grammar.check(text)))
        except grammar.GrammarUnavailable:
            pass

    if mode == "material" and len(words) >= 40:
        level = (levels or {}).get("reading") or (levels or {}).get("vocabulary") or "B1"
        prof = vocab.text_profile(text, level)
        if prof.get("available"):
            ctx.append("text_profile " + json.dumps(prof, ensure_ascii=False))

    if mode == "pronunciation" and pronunciation.available():
        # dictionary IPA for short word lists the learner asks about
        if 0 < len(words) <= 6 and not pron_target:
            found = [pronunciation.lookup(w) for w in words]
            found = [f for f in found if f]
            if found:
                compact = [{"word": f["word"], "ipa": f["variants"][0]["ipa"], "tr": f["variants"][0]["tr_approx"]} for f in found]
                ctx.append("pronunciation dictionary " + json.dumps(compact, ensure_ascii=False))

    if pron_target:
        res = pronunciation.check(pron_target, text, low_confidence)
        flagged = [w for w in res["words"] if w["status"] != "ok"]
        ctx.append("pron_check " + json.dumps({"target": pron_target, "heard": text, "score": res["score"],
                                               "flagged": flagged}, ensure_ascii=False))
    elif low_confidence:
        ctx.append("speech_recognizer low-confidence words (possible pronunciation issues): " + ", ".join(low_confidence[:10]))
    return ctx
