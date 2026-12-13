# English Coach

**An AI English coach for Turkish speakers that remembers you.** Runs entirely in the browser — no install, no server.

**▶ Open the app: [platongoktug.github.io/english-coach](https://platongoktug.github.io/english-coach/)**

Most "AI tutor" prompts forget everything when the chat ends. English Coach keeps a real learner memory — levels per skill, vocabulary cards on a spaced-repetition schedule, every correction tagged by error type, and what happened in each session — and feeds it back into every lesson. The coach explains in Turkish, practises in English, and focuses on the mistakes *you* keep making.

🇹🇷 [Türkçe README](README.tr.md)

![Today, a role-play session, review and progress screens](docs/screens.png)

## Features

| | |
| --- | --- |
| 🎯 **Placement** | Adaptive 5- or 15-minute test, levels reported per skill (CEFR) |
| 📘 **Daily lesson** | Warm-up with due words → discover a rule → practice → mini conversation |
| 🎭 **Role-play** | 12 realistic scenarios: finance internship interview, bank branch, hotel front desk, marina arrival, customer complaint, IT support… |
| ✍️ **Writing clinic** | Errors marked with codes, you rewrite, scored on 4 criteria |
| 🎧 **Listening & dictation** | Hidden-text audio players (browser speech), mini stories |
| 🗣️ **Pronunciation** | IPA and stress from CMUdict, approximate Turkish reading, minimal pairs |
| 📄 **Lesson from my text** | Paste a job ad, menu or e-mail; the app measures how much of it is above your level (CEFR-J) |
| 🔁 **Review** | FSRS spaced repetition, keyboard-driven (Space, 1–4) |
| 📈 **Progress** | Streak, activity, error types this fortnight vs. the last, level history |

Desktop first, works on phones too. Install it like an app: Chrome/Edge → *Install* in the address bar; iPhone → Safari → Share → *Add to Home Screen*. No App Store needed.

## How it works

```
browser ──► coach prompt = teaching flow + English pack + LEARNER STATE (IndexedDB)
                 │
                 ▼  (your own API key, straight to the provider)
           LLM reply  +  hidden <coach_data>{corrections, new_words, level_updates, session_end}
                 │
visible text ◄───┴───► parsed & validated ──► errors · words (FSRS) · levels · sessions  (IndexedDB)
```

Every reply ends with a small JSON block the learner never sees. The app validates it (unknown error codes, bad levels and broken JSON are tolerated) and stores it in the browser's IndexedDB. The next prompt includes the learner's top error types with a 14-day trend, the words due today, recent sessions and the task they were given.

- **Your data stays on your device.** Nothing is sent anywhere except the conversation itself, which goes directly to the model provider you chose. Back up and restore from *Settings* (a JSON file you can also move to another device).
- **Bring your own key.** Google Gemini (get a key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey)), Anthropic Claude, or any OpenAI-compatible endpoint (OpenAI, OpenRouter, local Ollama). A demo mode works with no key at all.

## Develop

```bash
python scripts/fetch_data.py        # CMUdict + CEFR-J word list into ./data (optional features)
cd frontend
npm ci
npm run dev                         # http://localhost:5173
npm test                            # core logic: protocol, FSRS, memory, providers, lexicon
npm run build                       # static site in frontend/dist
```

Every push to `main` runs the tests and deploys to GitHub Pages (`.github/workflows/pages.yml`).

## Project layout

```
content/          the teaching material, shared by both runtimes: modes, feedback format, levels,
                  English pack (error codes, curriculum, typical mistakes, scenarios)
frontend/
  src/core/       IndexedDB memory, FSRS, prompt + <coach_data> protocol, session engine, providers, lexicon
  src/pages/      Today, Lessons, Session, Review, My words, Progress, Settings, Welcome
server/           optional self-hosted mode: FastAPI + SQLite API and an MCP server (see below)
scripts/          dataset download
```

The coach's behaviour lives in `content/` as Markdown and JSON, so improving the teaching is a content change, not a code change. To add a scenario, append to `content/packs/en/scenarios.json`.

## Optional: server mode and MCP

`server/` contains the original Python implementation of the same engine (FastAPI + SQLite) with an **MCP server**, so Claude Desktop, Gemini CLI or any MCP client can read and write a learner memory (`get_coach_guide`, `record_turn`, `review_word`, `progress_report`…). Pair it with the chat skill in [`skill/english-coach`](skill/english-coach/SKILL.md). It is not needed for the web app; see `server/` and the `Dockerfile` if you want it. Its backups can be imported into the web app.

## Credits

- Spaced repetition: [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) / [py-fsrs](https://github.com/open-spaced-repetition/py-fsrs) (MIT)
- Pronunciation: [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) (BSD-style)
- Word levels: *The CEFR-J Wordlist Version 1.5.* Compiled by Yukio Tono, Tokyo University of Foreign Studies ([Open Language Profiles](https://github.com/openlanguageprofiles/olp-en-cefrj))
- Fonts: Atkinson Hyperlegible (Braille Institute, OFL), Caveat (OFL)

Datasets are downloaded at build time, not stored in this repository. The idea of a skill-based language coach was inspired by an AI workshop; all teaching content here was written from scratch.

## License

MIT — see [LICENSE](LICENSE).
