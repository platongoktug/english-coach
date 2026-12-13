// Assembles the system prompt: identity + feedback + mode flow + English pack + learner state + protocol.
import { COMMON_ERRORS, CURRICULUM, ERROR_CODES, PRONUNCIATION_PACK, content } from "./content";
import type { Scenario } from "./types";

function packDigest(mode: string): string {
  const parts: string[] = [];
  parts.push("## Error codes (use exactly these IDs)\n" + ERROR_CODES.map((e) => `- ${e.code}: ${e.label} (ör. ${e.example})`).join("\n"));
  parts.push("## Typical mistakes of Turkish speakers\n" + COMMON_ERRORS.map((e) => `- ${e.wrong} → ${e.right} · ${e.why} (${e.code})`).join("\n"));
  if (["daily", "grammar", "placement", "writing"].includes(mode)) {
    parts.push("## Curriculum\n" + Object.entries(CURRICULUM)
      .map(([lv, b]) => `- ${lv}: grammar — ${b.grammar.join("; ")}. Tasks — ${b.tasks.join("; ")}.`).join("\n"));
  }
  if (["pronunciation", "listening"].includes(mode)) {
    const sounds = PRONUNCIATION_PACK.trouble_sounds.map((s) => `- ${s.topic}: ${s.examples.join(", ")} — ${s.tip}`).join("\n");
    parts.push(`## Trouble sounds\n${sounds}\n\nMinimal pairs: ${PRONUNCIATION_PACK.minimal_pairs.map((p) => p.join("/")).join(", ")}`);
  }
  return parts.join("\n\n");
}

export function buildSystemPrompt(mode: string, state: object, due: { term: string; tr: string }[], scenario: Scenario | null, topic: string): string {
  const sections = [
    `MODE: ${mode}`,
    content.identity,
    content.feedback,
    mode === "placement" ? content.levels : "",
    "# Current mode flow\n" + content.flow(mode),
    scenario ? "# SCENARIO\n" + JSON.stringify(scenario, null, 1) : "",
    topic ? `# Requested topic\n${topic}` : "",
    "# English pack\n" + packDigest(mode),
    "# LEARNER STATE (from the app's memory)\n" + JSON.stringify(state, null, 1) + "\nDUE_WORDS: " + JSON.stringify(due),
    content.protocol,
  ];
  return sections.filter(Boolean).join("\n\n");
}
