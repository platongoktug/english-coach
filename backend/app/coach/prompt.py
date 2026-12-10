"""Assembles the system prompt: identity + protocol + mode flow + English pack + learner state."""

from __future__ import annotations

import json

from . import content


def _pack_digest(mode: str, level: str | None) -> str:
    parts: list[str] = []
    codes = "\n".join(f"- {e['code']}: {e['label']} (ör. {e['example']})" for e in content.error_codes())
    parts.append("## Error codes (use exactly these IDs)\n" + codes)

    errs = "\n".join(f"- {e['wrong']} → {e['right']} · {e['why']} ({e['code']})" for e in content.common_errors())
    parts.append("## Typical mistakes of Turkish speakers\n" + errs)

    cur = content.curriculum()
    if mode in ("daily", "grammar", "placement", "writing"):
        lines = []
        for lvl, block in cur.items():
            lines.append(f"- {lvl}: grammar — {'; '.join(block['grammar'])}. Tasks — {'; '.join(block['tasks'])}.")
        parts.append("## Curriculum\n" + "\n".join(lines))
    if mode in ("pronunciation", "listening"):
        pron = content.pronunciation_pack()
        sounds = "\n".join(f"- {s['topic']}: {', '.join(s['examples'])} — {s['tip']}" for s in pron["trouble_sounds"])
        pairs = ", ".join("/".join(p) for p in pron["minimal_pairs"])
        parts.append(f"## Trouble sounds\n{sounds}\n\nMinimal pairs: {pairs}")
    return "\n\n".join(parts)


def build_system_prompt(mode: str, state: dict, due: list[dict], scenario: dict | None = None, topic: str = "") -> str:
    level = None
    if isinstance(state.get("levels"), dict):
        level = state["levels"].get("grammar") or state["levels"].get("speaking")
    sections = [
        f"MODE: {mode}",
        content.read("coach/identity.md"),
        content.read("coach/feedback.md"),
        content.read("coach/levels.md") if mode == "placement" else "",
        "# Current mode flow\n" + content.mode_flow(mode),
    ]
    if scenario:
        sections.append("# SCENARIO\n" + json.dumps(scenario, ensure_ascii=False, indent=1))
    if topic:
        sections.append(f"# Requested topic\n{topic}")
    sections.append("# English pack\n" + _pack_digest(mode, level))
    sections.append(
        "# LEARNER STATE (from the app's memory)\n"
        + json.dumps(state, ensure_ascii=False, indent=1)
        + "\nDUE_WORDS: "
        + json.dumps(due, ensure_ascii=False)
    )
    sections.append(content.read("coach/protocol.md"))
    return "\n\n".join(s for s in sections if s)
