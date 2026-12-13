// Parses the hidden <coach_data> block the model appends to every reply. Never throws.
import { ERROR_CODE_IDS, LEVELS, SKILLS } from "./content";
import type { CoachData, Correction, LevelUpdate, NewWord, SessionEnd } from "./types";

const BLOCK = /<coach_data>\s*([\s\S]*?)\s*(?:<\/coach_data>|$)/gi;

export const emptyData = (): CoachData => ({ corrections: [], new_words: [], level_updates: [], session_end: null });

function looseJson(raw: string): unknown {
  let s = raw.trim().replace(/^```(?:json)?|```$/gm, "").trim();
  try {
    return JSON.parse(s);
  } catch {
    const a = s.indexOf("{"), b = s.lastIndexOf("}");
    if (a === -1 || b === -1) return {};
    s = s.slice(a, b + 1).replace(/,\s*([}\]])/g, "$1");
    try { return JSON.parse(s); } catch { return {}; }
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

function correction(o: Record<string, unknown>): Correction {
  const code = str(o.code).trim().toUpperCase().replace(/ /g, "_");
  return { wrong: str(o.wrong), right: str(o.right), why: str(o.why), code: ERROR_CODE_IDS.has(code) ? code : "WORD_CHOICE" };
}

function level(o: Record<string, unknown>): LevelUpdate | null {
  const skill = str(o.skill).trim().toLowerCase();
  const lv = str(o.level).trim().toUpperCase();
  return SKILLS.includes(skill) && LEVELS.includes(lv) ? { skill, level: lv } : null;
}

function sessionEnd(v: unknown): SessionEnd | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const n = Number(o.score);
  return {
    summary: Array.isArray(o.summary) ? o.summary.map(str) : [],
    score: Number.isFinite(n) && o.score !== null && o.score !== undefined ? Math.max(1, Math.min(5, Math.round(n))) : null,
    next_task: str(o.next_task),
  };
}

export function parseReply(text: string): { visible: string; data: CoachData } {
  const src = text || "";
  const matches = [...src.matchAll(BLOCK)];
  if (!matches.length) return { visible: src.trim(), data: emptyData() };
  const last = matches[matches.length - 1];
  const visible = src.replace(BLOCK, "").trim();
  const raw = looseJson(last[1]);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { visible, data: emptyData() };
  const r = raw as Record<string, unknown>;
  return {
    visible,
    data: {
      corrections: list(r.corrections).map(correction),
      new_words: list(r.new_words)
        .map((w) => ({ term: str(w.term).trim(), tr: str(w.tr), example: str(w.example) }) as NewWord)
        .filter((w) => w.term),
      level_updates: list(r.level_updates).map(level).filter((x): x is LevelUpdate => !!x),
      session_end: sessionEnd(r.session_end),
    },
  };
}
