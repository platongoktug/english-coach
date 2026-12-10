# English Coach

**An AI English coach for Turkish speakers that remembers you.**

Most "AI tutor" prompts forget everything when the chat ends. English Coach keeps a real learner memory — levels per skill, vocabulary cards on a spaced-repetition schedule, every correction tagged by error type, and what happened in each session — and feeds it back into every lesson. The coach explains in Turkish, practises in English, and focuses on the mistakes *you* keep making.

🇹🇷 [Türkçe README](README.tr.md)

![Home, role-play, review and progress screens](docs/screens.png)

## Features

| | |
| --- | --- |
| 🎯 **Placement** | Adaptive 5- or 15-minute test, levels reported per skill (CEFR) |
| 📘 **Daily lesson** | Warm-up with due words → discover a rule → practice → mini conversation |
| 🎭 **Role-play** | 12 realistic scenarios: finance internship interview, bank branch, hotel front desk, marina arrival, customer complaint, IT support… |
| ✍️ **Writing clinic** | Errors marked with codes, you rewrite, scored on 4 criteria; optional LanguageTool second opinion |
| 🎧 **Listening & dictation** | Hidden-text audio players, mini stories |
| 🗣️ **Pronunciation** | IPA and stress from CMUdict, approximate Turkish reading, minimal pairs, mic check against what the recogniser heard |
| 📄 **Lesson from my text** | Paste a job ad, menu or e-mail; the app measures how much of it is above your level (CEFR-J) |
| 🔁 **Review** | FSRS spaced repetition: cards come back right before you would forget them |
| 📈 **Progress** | Streak, activity, error types this fortnight vs. the last, level history |
| 🔌 **MCP server** | The same memory from Claude, Gemini CLI or any MCP client |

It is a PWA: open it on your phone and "Add to Home Screen".

## How the memory works

```
learner ──► web app ──► coach prompt = teaching flow + English pack + LEARNER STATE (from SQLite)
                              │
                              ▼
                        LLM reply  +  hidden <coach_data>{corrections, new_words, level_updates, session_end}
                              │
             visible text ◄───┴───► parsed & validated ──► error_event · word (FSRS) · level_event · session
```

Every reply ends with a small JSON block the learner never sees. The backend validates it (unknown error codes, bad levels and broken JSON are tolerated and cleaned up) and writes it to the database. The next prompt includes the learner's top error types with a 14-day trend, the words due today, recent sessions and the task they were given — so the coach can say *"last week you had 4 preposition mistakes, today 1"* and mean it.

## Quick start

### Docker

```bash
cp .env.example .env          # pick LLM_PROVIDER and add a key (or keep "mock" to try it)
docker compose up -d --build
# open http://localhost:8000
```

Optional extras:

```bash
docker compose --profile grammar up -d           # + LanguageTool; set LANGUAGETOOL_URL=http://languagetool:8010
WITH_SPEECH=1 docker compose up -d --build        # + faster-whisper & Piper in the image; set WHISPER_MODEL=base.en
```

### Without Docker

```bash
python scripts/fetch_data.py                      # CMUdict + CEFR-J word list into ./data
cd frontend && npm ci && npm run build && cd ..   # builds into backend/static
cd backend && pip install -r requirements.txt
LLM_PROVIDER=gemini GEMINI_API_KEY=... uvicorn app.main:app --port 8000
```

For frontend development run `npm run dev` in `frontend/` (proxies `/api` to port 8000).

## Choosing a model

| `LLM_PROVIDER` | Notes |
| --- | --- |
| `mock` | No key. Scripted coach that still catches a few classic mistakes — for demos and tests. |
| `gemini` | `GEMINI_API_KEY`. Default model `gemini-3.5-flash-lite`. |
| `anthropic` | `ANTHROPIC_API_KEY`. Default model `claude-haiku-5-5`. |
| `openai` | Any OpenAI-compatible `/chat/completions`: OpenAI, **Ollama** (free, local), LM Studio, OpenRouter. Set `OPENAI_BASE_URL`. |

Keys are only read from the server environment, never stored in the database or sent to the browser. Provider and model can be switched in **Settings**. Set `APP_TOKEN` before exposing the app beyond your own machine.

## Use it from Claude / Gemini CLI (MCP)

```json
{
  "mcpServers": {
    "english-coach": {
      "command": "python",
      "args": ["-m", "app.mcp_server"],
      "cwd": "/path/to/english-coach/backend",
      "env": { "DATA_DIR": "/path/to/english-coach/data" }
    }
  }
}
```

Tools: `get_coach_guide`, `get_learner_state`, `list_scenarios`, `start_session`, `record_turn`, `end_session`, `get_due_words`, `review_word`, `progress_report`, `pronounce`. Pair it with the skill in [`skill/english-coach`](skill/english-coach/SKILL.md) and the chat coach writes to the same memory as the web app.

## Project layout

```
backend/
  app/
    coach/       prompt assembly, <coach_data> protocol, learner state, session engine
    llm/         Gemini, Anthropic, OpenAI-compatible and mock providers (plain HTTP, no SDKs)
    services/    FSRS, CMUdict pronunciation, CEFR-J levels, LanguageTool, Whisper/Piper, Tatoeba, progress
    routers/     REST API
    mcp_server.py
  content/       the teaching material (modes, feedback format, levels, English pack, scenarios)
  tests/
frontend/        React + Vite PWA
skill/           chat skill that uses the MCP server
scripts/         dataset download
```

The coach's behaviour lives in `backend/content/` as Markdown and JSON, so improving the teaching is a content change, not a code change. To add a scenario, append to `packs/en/scenarios.json`.

## API

Interactive docs at `/docs` when the server runs. Main endpoints: `POST /api/sessions`, `POST /api/sessions/{id}/messages`, `POST /api/sessions/{id}/end`, `GET /api/review/queue`, `POST /api/review/{id}`, `GET /api/progress`, `GET /api/export` (full backup), `GET /api/export/log.csv`, `POST /api/import`.

## Tests

```bash
cd backend && pip install -r requirements-dev.txt && pytest
```

The suite runs the whole learning loop against the mock provider (no network): onboarding, sessions, error and word capture, placement levels, FSRS reviews, progress, backup round-trip, provider request shapes, MCP tools and the access token.

## Status & roadmap

Working: everything in the feature table with the mock provider and the HTTP providers' request formats (covered by tests). Not yet verified end-to-end: the Docker image build, server-side Whisper/Piper and the Tatoeba importer — they are optional and off by default.

Ideas: streaming replies, accounts for several learners, Gemini/OpenAI realtime voice mode, more language packs (German, Spanish) — the teaching flow is language-independent, only `packs/en` is English-specific.

## Credits

- Spaced repetition: [FSRS](https://github.com/open-spaced-repetition/py-fsrs) (MIT)
- Pronunciation: [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) (BSD-style)
- Word levels: *The CEFR-J Wordlist Version 1.5.* Compiled by Yukio Tono, Tokyo University of Foreign Studies ([Open Language Profiles](https://github.com/openlanguageprofiles/olp-en-cefrj))
- Example sentences: [Tatoeba](https://tatoeba.org) (CC BY 2.0 FR)
- Optional: [LanguageTool](https://languagetool.org) (LGPL), [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (MIT), [Piper](https://github.com/OHF-Voice/piper1-gpl) (GPL-3.0, separate process)

Datasets are downloaded at build time, not vendored in this repository. The idea of a skill-based language coach was inspired by an AI workshop; all teaching content here was written from scratch.

## License

MIT — see [LICENSE](LICENSE).
