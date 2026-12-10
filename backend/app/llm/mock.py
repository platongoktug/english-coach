"""A scripted, offline coach.

It lets the app run end-to-end without an API key (demo, tests, CI). It speaks the
same <coach_data> protocol as a real model and catches a handful of classic
Turkish-speaker mistakes with simple rules, so the memory features are visible.
"""

from __future__ import annotations

import json
import re

from .base import ChatMessage

RULES: list[tuple[str, str | callable, str, str]] = [
    (r"\bi am agree\b", "I agree", "TENSE", "agree zaten fiil; önüne am gelmez."),
    (r"\bi have (reservation|question|problem|idea|car|job)\b", lambda m: f"I have a {m.group(1)}", "ARTICLE",
     "Tekil sayılabilir isim tek başına duramaz; 'a' gerekir."),
    (r"\b(two|three|four|five|six|seven|ten|\d+) (night|day|week|year|hour|minute|room|ticket|person)\b",
     lambda m: f"{m.group(1)} {m.group(2)}s", "PLURAL", "Birden fazlası için isim çoğul olur."),
    (r"\b(he|she|it) (work|live|like|want|need|play|speak|go|have|do)\b",
     lambda m: f"{m.group(1)} {_third_person(m.group(2))}", "AGREEMENT", "he / she / it ile fiile -s gelir."),
    (r"\bgood in\b", "good at", "PREPOSITION", "'İyi olmak' için good at kullanılır."),
    (r"\bexplain me\b", "explain to me", "PREPOSITION", "explain kişiyi 'to' ile alır."),
    (r"\bdiscuss about\b", "discuss", "PREPOSITION", "discuss edat almaz."),
    (r"\b(do|did|doing) (a )?mistakes?\b", "make a mistake", "WORD_CHOICE", "mistake ile make kullanılır."),
    (r"\bhe said me\b", "he told me", "WORD_CHOICE", "Kişiyle birlikte tell kullanılır."),
    (r"\bi (live|work|study) (here |in [a-z]+ )?since\b", lambda m: f"I have {_participle(m.group(1))} {m.group(2) or ''}since",
     "TENSE", "Geçmişte başlayıp süren durum için present perfect."),
    (r"\b(where|what|why|how|when) (you|they|we) are\b", lambda m: f"{m.group(1).capitalize()} are {m.group(2)}", "WORD_ORDER",
     "Soruda yardımcı fiil özneden önce gelir."),
    (r"^is (very|so|too) ", lambda m: f"It is {m.group(1)} ", "MISSING_WORD", "İngilizcede özne düşmez; 'It' gerekir."),
    (r"\bgive me\b", "could I have", "REGISTER", "İstekte bulunurken emir kipi kaba duyulur."),
    (r"(^|\s)i(\s|')", lambda m: f"{m.group(1)}I{m.group(2)}", "SPELLING", "'I' her zaman büyük harfle yazılır."),
]

QUESTIONS = {
    "daily": ["Let's practise. What did you do last weekend?", "Now, make a sentence with 'since'.",
              "Translate: 'Burada üç yıldır çalışıyorum.'", "Great. What are your plans for tomorrow?"],
    "roleplay": ["Hello! I have a booking for two nights. Can you help me?", "Hmm, I can't find it in your system?",
                 "What time is breakfast?", "Could you recommend a place for dinner?"],
    "freechat": ["What do you usually do in the evenings?", "Interesting! Why do you like it?",
                 "What would you change about your town?"],
    "writing": ["Paste your text and tell me who will read it.", "Now rewrite the sentences I marked."],
    "grammar": ["Look: 'I have lived here since 2020.' What do you notice about the verb?",
                "Now complete: 'She ___ (work) here for two years.'"],
    "material": ["Paste a short text: a menu, a job ad or an e-mail.", "What is the main idea of the text?"],
    "pronunciation": ["Read these words aloud: ship / sheep, live / leave.", "Now try: think / sink."],
    "listening": ["Type what you hear:\n<listen>I have been working at the marina since last summer.</listen>",
                  "Next one:\n<listen>Could you tell me where the bank is, please?</listen>"],
    "placement": ["1/6 — Choose: 'She ___ to work every day.' (A) go (B) goes (C) going",
                  "2/6 — Choose: 'I ___ here since 2022.' (A) live (B) lived (C) have lived",
                  "3/6 — What does 'fully booked' mean?", "4/6 — Opposite of 'cheap'?",
                  "5/6 — Tell me about your last holiday in 2–3 sentences.", "6/6 — Why are you learning English?"],
}

WORDS = {
    "daily": [("since", "-den beri", "I have lived here since 2020.")],
    "roleplay": [("fully booked", "tamamen dolu", "Sorry, we are fully booked tonight."),
                 ("check in", "giriş yapmak", "You can check in after 2 p.m.")],
    "freechat": [("look forward to", "dört gözle beklemek", "I look forward to the weekend.")],
    "listening": [("marina", "marina, yat limanı", "I work at the marina.")],
    "grammar": [("for (süre)", "-dır (süre)", "I have worked here for two years.")],
}


def _third_person(v: str) -> str:
    return {"have": "has", "do": "does", "go": "goes"}.get(v, v + "s")


def _participle(v: str) -> str:
    return {"live": "lived", "work": "worked", "study": "studied"}[v]


def detect(text: str) -> list[dict]:
    found: list[dict] = []
    lowered = text.strip()
    for pattern, fix, code, why in RULES:
        flags = 0 if code == "SPELLING" else re.IGNORECASE
        m = re.search(pattern, lowered, flags=flags)
        if not m:
            continue
        right = fix(m) if callable(fix) else fix
        found.append({"wrong": m.group(0).strip(), "right": right.strip(), "code": code, "why": why})
        if len(found) == 3:
            break
    return found


def _block(data: dict) -> str:
    return "\n\n<coach_data>\n" + json.dumps(data, ensure_ascii=False) + "\n</coach_data>"


class MockProvider:
    name = "mock"
    model = "mock"

    def complete(self, system: str, messages: list[ChatMessage], max_tokens: int) -> str:
        mode_m = re.search(r"^MODE: (\w+)", system, flags=re.MULTILINE)
        mode = mode_m.group(1) if mode_m else "freechat"
        due = re.findall(r'"term": "([^"]+)"', system.split("DUE_WORDS", 1)[-1].split("\n", 1)[0]) if "DUE_WORDS" in system else []
        last = messages[-1].content if messages else "[APP] START"
        learner_turns = [m for m in messages if m.role == "user" and not m.content.startswith("[APP]")]
        data: dict = {"corrections": [], "new_words": [], "level_updates": [], "session_end": None}

        if last.startswith("[APP] END"):
            data["session_end"] = {
                "summary": ["Bugün kısa bir pratik yaptık.", f"{len(learner_turns)} cevap verdin.",
                            "Hatalarını kaydettim, bir dahaki derste tekrar edeceğiz."],
                "score": 4 if len(learner_turns) >= 3 else 3,
                "next_task": "Yarın için: 'since' ile kendi hayatından 3 cümle yaz.",
            }
            if mode == "placement":
                data["level_updates"] = [{"skill": "grammar", "level": "B1"}, {"skill": "vocabulary", "level": "A2+"},
                                         {"skill": "speaking", "level": "B1"}]
            return ("Harika iş çıkardın! 👏\n\n**Özet**\n- " + "\n- ".join(data["session_end"]["summary"])
                    + f"\n\n**Yarın için:** {data['session_end']['next_task']}\n\n_(Demo modu: gerçek koç için ayarlardan bir model seç.)_"
                    + _block(data))

        qs = QUESTIONS.get(mode, QUESTIONS["freechat"])
        if last.startswith("[APP] START"):
            intro = "Merhaba! 👋 Ben senin İngilizce koçunum (demo modu)."
            if due and mode in ("daily", "freechat"):
                return f"{intro}\n\nÖnce kısa bir tekrar: **{due[0]}** ne demekti? Bir cümlede kullan." + _block(data)
            for term, tr, ex in WORDS.get(mode, [])[:1]:
                data["new_words"].append({"term": term, "tr": tr, "example": ex})
            return f"{intro}\n\n{qs[0]}" + _block(data)

        if last.startswith("[APP]"):
            return "Not aldım. Devam edelim." + _block(data)

        corrections = detect(last)
        data["corrections"] = corrections
        lines = []
        if corrections:
            lines.append("✅ **İyi:** Fikrini net anlattın.")
            for c in corrections:
                lines.append(f"🔧 **Düzelt:** {c['wrong']} → {c['right']} · {c['why']} *({c['code']})*")
        else:
            lines.append("✅ **İyi:** Hatasız bir cümle, tebrikler!")
        idx = len(learner_turns) % len(qs)
        words = WORDS.get(mode, [])
        if len(learner_turns) == 2 and len(words) > 1:
            term, tr, ex = words[1]
            data["new_words"].append({"term": term, "tr": tr, "example": ex})
            lines.append(f"\nYeni ifade: **{term}** — {tr}\n\"{ex}\"")
        if mode == "placement" and len(learner_turns) >= 6:
            data["level_updates"] = [{"skill": "grammar", "level": "B1"}, {"skill": "vocabulary", "level": "A2+"}]
            lines.append("\nTahmini seviye: **B1** (dil bilgisi B1, kelime A2+). Bu bir tahmindir, resmî sınav yerine geçmez.")
        else:
            lines.append("\n" + qs[idx])
        return "\n".join(lines) + _block(data)
