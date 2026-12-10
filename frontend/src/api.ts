export type Mode = { id: string; title: string; desc: string; icon: string };
export type Scenario = {
  id: string; category: string; title: string; level: string; learner_role: string;
  coach_role: string; goal: string; twist: string; phrases: string[];
};
export type ErrorCode = { code: string; label: string; example: string };
export type Meta = {
  modes: Mode[];
  scenarios: Scenario[];
  error_codes: ErrorCode[];
  levels: string[];
  skills: string[];
  llm: { provider: string; model: string; available: Record<string, boolean>; defaults: Record<string, string> };
  features: Record<string, boolean>;
};
export type Correction = { wrong: string; right: string; code: string; why: string };
export type CoachData = {
  corrections: Correction[];
  new_words: { term: string; tr: string; example: string }[];
  level_updates: { skill: string; level: string }[];
  session_end: { summary: string[]; score: number | null; next_task: string } | null;
  added_words?: string[];
};
export type Message = { id: number; role: string; content: string; data: CoachData | null; via_voice: boolean; created_at: string };
export type SessionT = {
  id: number; mode: string; scenario_id: string | null; topic: string; started_at: string; ended_at: string | null;
  summary: string[]; score: number | null; next_task: string; provider: string; messages?: Message[];
};
export type Word = {
  id: number; term: string; meaning_tr: string; example: string; cefr: string; due: string; state: number;
  stability: number | null; reps: number; lapses: number; suspended: boolean; created_at: string; is_due: boolean;
  intervals?: Record<string, number>;
};
export type Profile = {
  display_name: string; goal: string; daily_minutes: number; self_level: string; interests: string;
  explain_in_english: boolean; levels: Record<string, string>; onboarded: boolean;
};
export type Progress = {
  levels: Record<string, string>;
  level_history: { skill: string; level: string; date: string }[];
  streak_days: number;
  totals: Record<string, number>;
  activity: { date: string; sessions: number; reviews: number; errors: number }[];
  error_trend: { code: string; label: string; last_14_days: number; previous_14_days: number }[];
};
export type ErrorEvent = { id: number; code: string; wrong: string; right: string; why: string; created_at: string };
export type PronVariant = { ipa: string; tr_approx: string; syllables: number; stressed_syllable: number | null };
export type Pron = { word: string; variants: PronVariant[]; legend: string };

const TOKEN_KEY = "coach_token";

export function getToken(): string {
  try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; }
}
export function setToken(t: string) {
  try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* storage unavailable */ }
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(opts.body); }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method: opts.method || (body ? "POST" : "GET"), headers, body });
  } catch {
    throw new ApiError(0, "Sunucuya ulaşılamadı. İnternet bağlantını ya da sunucuyu kontrol et.");
  }
  if (!res.ok) {
    let msg = res.statusText;
    try { const j = await res.json(); msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail); } catch { /* not json */ }
    throw new ApiError(res.status, msg);
  }
  const ct = res.headers.get("content-type") || "";
  return (ct.includes("application/json") ? res.json() : res.blob()) as Promise<T>;
}

export function dueLabel(days: number): string {
  if (days < 1 / 24) return `${Math.max(1, Math.round(days * 1440))} dk`;
  if (days < 1) return `${Math.round(days * 24)} sa`;
  if (days < 30) return `${Math.round(days)} gün`;
  if (days < 365) return `${Math.round(days / 30)} ay`;
  return `${(days / 365).toFixed(1)} yıl`;
}

export const SKILL_TR: Record<string, string> = {
  grammar: "Dil bilgisi", vocabulary: "Kelime", reading: "Okuma", writing: "Yazma", speaking: "Konuşma", listening: "Dinleme",
};
