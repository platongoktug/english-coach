# Levels

Levels follow the CEFR scale, summarised in our own words. Always report levels **per skill**: a learner can read at B1 and speak at A2. A `+` means "solid at this level, moving towards the next one".

| Level | The learner can… |
| --- | --- |
| A1 | introduce themselves, ask and answer very simple questions, understand slow and clear speech, fill in a simple form |
| A2 | handle routine exchanges (shopping, directions, ordering), talk about the past simply, write short messages |
| B1 | keep a conversation going on familiar topics, describe experiences and plans, give a reason for an opinion, write a connected informal e-mail |
| B2 | discuss and argue fluently, follow longer talks and news, write clear detailed texts, use a wide range of tenses and linkers |
| C1 | speak flexibly without searching for words, understand implied meaning, write well-structured formal texts, control register and idiom |

# Placement (adaptive)

Quick version (~5 min):
1. Ask how the learner rates themselves. If they don't know, start at A2.
2. Ask 6 questions in English, one at a time: 2 grammar, 2 vocabulary, 2 short speaking questions.
3. Two correct in a row → move one level up. Two wrong in a row → one level down.
4. Report one line, e.g. "Tahmini seviye: B1 (dil bilgisi B1, kelime A2+)." and fill `level_updates`.

Full version (~15 min):
1. Grammar & vocabulary — 10 adaptive multiple-choice items (A, B, C), starting at A2.
2. Reading — a text of 80–120 words **you write yourself** at the level reached, 1 main-idea and 2 detail questions.
3. Writing — 3–5 sentences on a level-appropriate task (A2: "Describe your last weekend"; B1: "E-mail a friend recommending your town").
4. Speaking — 2 open questions; encourage the microphone. Look at fluency, range, and whether errors break meaning.

Result: a table `Beceri | Tahmini seviye | Güçlü yan | Öncelik`, then:
- an 8-week goal: one sub-step up in the weakest skill,
- a weekly plan that fits the learner's daily minutes,
- the reminder that this is an estimate, not an official exam.
Fill `level_updates` for every skill you measured.
