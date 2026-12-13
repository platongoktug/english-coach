// Everything the screens need, backed by the browser database.
import { ERROR_LABEL, LEVELS, MODES, SKILLS } from "./content";
import { db, nowIso } from "./db";
import { levelOf, loadLexicon } from "./lexicon";
import { isDue, newCard, previewIntervals, review } from "./srs";
import { activeDays, DAY, dueWords, errorCounts, getLearner, localDay, streak } from "./state";
import type { ErrorEvent, Learner, Profile, Progress, SessionT, Word, WordRow } from "./types";

export class UserError extends Error {}

// ---------- profile ----------
export const toProfile = (l: Learner): Profile => {
  const { id: _id, created_at: _c, ...rest } = l;
  return { ...rest, onboarded: !!l.goal };
};

export async function getProfile(): Promise<Profile> {
  return toProfile(await getLearner());
}

export async function saveProfile(patch: Partial<Profile>): Promise<Profile> {
  const l = await getLearner();
  const { levels, onboarded: _o, ...rest } = patch;
  const next: Learner = { ...l, ...rest };
  if (levels) {
    const clean = Object.fromEntries(Object.entries(levels).filter(([k, v]) => SKILLS.includes(k) && LEVELS.includes(v)));
    for (const [k, v] of Object.entries(clean)) if (l.levels[k] !== v) await db.levels.add({ skill: k, level: v, session_id: null, created_at: nowIso() });
    next.levels = { ...l.levels, ...clean };
  }
  await db.learner.put(next);
  return toProfile(next);
}

// ---------- sessions ----------
export async function listSessions(limit = 30): Promise<SessionT[]> {
  return (await db.sessions.reverse().limit(limit).toArray()) as SessionT[];
}

export async function deleteSession(id: number) {
  await db.transaction("rw", [db.sessions, db.messages, db.errors, db.words, db.levels], async () => {
    await db.messages.where("session_id").equals(id).delete();
    await db.errors.where("session_id").equals(id).modify({ session_id: null });
    await db.words.where("session_id").equals(id).modify({ session_id: null });
    await db.sessions.delete(id);
  });
}

// ---------- words ----------
export function wordOut(w: WordRow, intervals = false): Word {
  return {
    id: w.id!, term: w.term, meaning_tr: w.meaning_tr, example: w.example, cefr: w.cefr, due: new Date(w.due).toISOString(),
    state: w.fsrs?.state ?? 0, stability: w.fsrs?.reps ? w.fsrs.stability : null, reps: w.fsrs?.reps ?? 0, lapses: w.fsrs?.lapses ?? 0,
    suspended: !!w.suspended, created_at: w.created_at, is_due: isDue(w), session_id: w.session_id,
    ...(intervals ? { intervals: previewIntervals(w) } : {}),
  };
}

export async function listWords(q = "", filter = "all"): Promise<Word[]> {
  const needle = q.toLowerCase().trim();
  let rows = await db.words.reverse().toArray();
  if (needle) rows = rows.filter((w) => w.term_lc.includes(needle) || w.meaning_tr.toLowerCase().includes(needle));
  if (filter === "due") rows = rows.filter((w) => isDue(w));
  if (filter === "learning") rows = rows.filter((w) => [0, 1, 3].includes(w.fsrs?.state ?? 0));
  if (filter === "mature") rows = rows.filter((w) => (w.fsrs?.stability ?? 0) >= 21 && (w.fsrs?.reps ?? 0) > 0);
  return rows.map((w) => wordOut(w));
}

export async function addWord(term: string, meaning = "", example = ""): Promise<Word> {
  const t = term.trim();
  if (!t) throw new UserError("Kelime boş olamaz.");
  if (await db.words.where("term_lc").equals(t.toLowerCase()).count()) throw new UserError("Bu kelime zaten kartlarında var.");
  await loadLexicon();
  const id = await db.words.add({ term: t, term_lc: t.toLowerCase(), meaning_tr: meaning.trim(), example: example.trim(), cefr: levelOf(t),
    session_id: null, suspended: 0, created_at: nowIso(), ...newCard() });
  return wordOut((await db.words.get(id))!);
}

export async function updateWord(id: number, patch: { term?: string; meaning_tr?: string; example?: string; suspended?: boolean }) {
  const w = await db.words.get(id);
  if (!w) throw new UserError("Kelime bulunamadı.");
  const next: Partial<WordRow> = {};
  if (patch.term !== undefined && patch.term.trim()) {
    const t = patch.term.trim();
    const other = await db.words.where("term_lc").equals(t.toLowerCase()).first();
    if (other && other.id !== id) throw new UserError("Bu kelime zaten kartlarında var.");
    await loadLexicon();
    Object.assign(next, { term: t, term_lc: t.toLowerCase(), cefr: levelOf(t) });
  }
  if (patch.meaning_tr !== undefined) next.meaning_tr = patch.meaning_tr.trim();
  if (patch.example !== undefined) next.example = patch.example.trim();
  if (patch.suspended !== undefined) next.suspended = patch.suspended ? 1 : 0;
  await db.words.update(id, next);
  return wordOut((await db.words.get(id))!);
}

export async function deleteWord(id: number) {
  await db.transaction("rw", db.words, db.reviews, async () => {
    await db.reviews.where("word_id").equals(id).delete();
    await db.words.delete(id);
  });
}

export async function wordReviews(id: number) {
  return (await db.reviews.where("word_id").equals(id).reverse().limit(20).toArray()).map((r) => ({ rating: r.rating, at: r.reviewed_at }));
}

export async function reviewQueue(limit = 50): Promise<Word[]> {
  return (await dueWords(limit)).map((w) => wordOut(w, true));
}

export async function rateWord(id: number, rating: number): Promise<Word> {
  const w = await db.words.get(id);
  if (!w) throw new UserError("Kelime bulunamadı.");
  const { patch, log } = review(w, rating);
  await db.transaction("rw", db.words, db.reviews, async () => {
    await db.words.update(id, patch);
    await db.reviews.add(log);
  });
  return wordOut((await db.words.get(id))!, true);
}

// ---------- progress ----------
export async function listErrors(limit = 50, code?: string): Promise<ErrorEvent[]> {
  const c = code ? db.errors.where("code").equals(code).reverse() : db.errors.reverse();
  return (await c.limit(limit).toArray()) as ErrorEvent[];
}

export async function progress(days = 30): Promise<Progress> {
  const since = new Date(Date.now() - days * DAY).toISOString();
  const activity = new Map<string, { sessions: number; reviews: number; errors: number }>();
  const bump = (iso: string, k: "sessions" | "reviews" | "errors") => {
    const d = localDay(iso);
    const v = activity.get(d) || { sessions: 0, reviews: 0, errors: 0 };
    v[k]++;
    activity.set(d, v);
  };
  (await db.sessions.where("started_at").aboveOrEqual(since).toArray()).forEach((s) => bump(s.started_at, "sessions"));
  (await db.reviews.where("reviewed_at").aboveOrEqual(since).toArray()).forEach((r) => bump(r.reviewed_at, "reviews"));
  (await db.errors.where("created_at").aboveOrEqual(since).toArray()).forEach((e) => bump(e.created_at, "errors"));
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = localDay(d.toISOString());
    series.push({ date: key, ...(activity.get(key) || { sessions: 0, reviews: 0, errors: 0 }) });
  }
  const recent = await errorCounts(14), previous = await errorCounts(14, 14);
  const codes = [...new Set([...recent.keys(), ...previous.keys()])].sort((a, b) => (recent.get(b) || 0) - (recent.get(a) || 0));
  const words = await db.words.toArray();
  const learner = await getLearner();
  const sessions = await db.sessions.toArray();
  let minutes = 0;
  for (const s of sessions) if (s.ended_at) minutes += Math.min((Date.parse(s.ended_at) - Date.parse(s.started_at)) / 60000, 90);
  return {
    levels: learner.levels,
    level_history: (await db.levels.toArray()).map((e) => ({ skill: e.skill, level: e.level, date: localDay(e.created_at) })),
    streak_days: await streak(),
    totals: {
      sessions: sessions.length,
      minutes_estimate: Math.round(minutes),
      words: words.length,
      words_due: words.filter((w) => isDue(w)).length,
      words_mature: words.filter((w) => (w.fsrs?.stability ?? 0) >= 21 && (w.fsrs?.reps ?? 0) > 0).length,
      reviews: await db.reviews.count(),
      errors: await db.errors.count(),
      active_days: (await activeDays()).size,
    },
    activity: series,
    error_trend: codes.map((c) => ({ code: c, label: ERROR_LABEL[c] || c, last_14_days: recent.get(c) || 0, previous_14_days: previous.get(c) || 0 })),
  };
}

// ---------- backup ----------
export async function exportBackup() {
  return {
    format: "english-coach-backup",
    version: 1,
    exported_at: nowIso(),
    profile: await getProfile(),
    words: (await db.words.toArray()).map((w) => ({ ...wordOut(w), fsrs: w.fsrs })),
    reviews: (await db.reviews.toArray()).map((r) => ({ word_id: r.word_id, rating: r.rating, at: r.reviewed_at })),
    errors: (await db.errors.toArray()).map((e) => ({ code: e.code, wrong: e.wrong, right: e.right, why: e.why, source: e.source, session_id: e.session_id, at: e.created_at })),
    levels: (await db.levels.toArray()).map((e) => ({ skill: e.skill, level: e.level, at: e.created_at })),
    sessions: await Promise.all((await db.sessions.toArray()).map(async (s) => ({
      ...s, messages: (await db.messages.where("session_id").equals(s.id!).sortBy("id")).filter((m) => m.role !== "app"),
    }))),
  };
}

/** Restores a backup from this app or from the self-hosted server. Replaces current data. */
export async function importBackup(data: any): Promise<{ sessions: number; words: number }> {
  if (data?.format !== "english-coach-backup") throw new UserError("Bu bir English Coach yedeği değil.");
  const sessionMap = new Map<number, number>(), wordMap = new Map<number, number>();
  await db.transaction("rw", [db.learner, db.sessions, db.messages, db.errors, db.words, db.reviews, db.levels], async () => {
    await Promise.all([db.sessions.clear(), db.messages.clear(), db.errors.clear(), db.words.clear(), db.reviews.clear(), db.levels.clear()]);
    const l = await getLearner();
    const p = data.profile || {};
    await db.learner.put({ ...l, display_name: p.display_name ?? "", goal: p.goal ?? "", daily_minutes: p.daily_minutes ?? 15,
      self_level: p.self_level ?? "", interests: p.interests ?? "", explain_in_english: !!p.explain_in_english, levels: p.levels || {} });
    for (const s of data.sessions || []) {
      const id = await db.sessions.add({ mode: s.mode, scenario_id: s.scenario_id ?? null, topic: s.topic || "", started_at: s.started_at,
        ended_at: s.ended_at ?? null, summary: s.summary || [], score: s.score ?? null, next_task: s.next_task || "", provider: s.provider || "" });
      sessionMap.set(s.id, id);
      for (const m of s.messages || []) {
        await db.messages.add({ session_id: id, role: m.role, content: m.content, data: m.data ?? null, via_voice: !!m.via_voice, created_at: m.created_at });
      }
    }
    for (const w of data.words || []) {
      const term = String(w.term || "").trim();
      if (!term || (await db.words.where("term_lc").equals(term.toLowerCase()).count())) continue;
      // cards from the Python server use a different FSRS format: keep the due date, restart the card
      const fresh = typeof w.fsrs?.difficulty === "number" && typeof w.fsrs?.elapsed_days === "number";
      const card = fresh ? { fsrs: w.fsrs, due: Date.parse(w.fsrs.due) } : { ...newCard(), due: Date.parse(w.due) || Date.now() };
      const id = await db.words.add({ term, term_lc: term.toLowerCase(), meaning_tr: w.meaning_tr || "", example: w.example || "", cefr: w.cefr || "",
        session_id: sessionMap.get(w.session_id) ?? null, suspended: w.suspended ? 1 : 0, created_at: w.created_at || nowIso(), ...card });
      wordMap.set(w.id, id);
    }
    for (const r of data.reviews || []) if (wordMap.has(r.word_id)) await db.reviews.add({ word_id: wordMap.get(r.word_id)!, rating: r.rating, reviewed_at: r.at });
    for (const e of data.errors || []) {
      await db.errors.add({ code: e.code, wrong: e.wrong || "", right: e.right || "", why: e.why || "", source: e.source || "coach",
        session_id: sessionMap.get(e.session_id) ?? null, created_at: e.at });
    }
    for (const e of data.levels || []) await db.levels.add({ skill: e.skill, level: e.level, session_id: null, created_at: e.at });
  });
  return { sessions: sessionMap.size, words: wordMap.size };
}

export async function exportLogCsv(): Promise<string> {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["date", "mode", "level", "topic", "new_words", "error_codes", "score_1_5", "next_review", "next_task"]];
  const lv = (await getLearner()).levels;
  for (const s of await db.sessions.toArray()) {
    if (!s.ended_at) continue;
    const words = await db.words.where("session_id").equals(s.id!).toArray();
    const codes = [...new Set((await db.errors.where("session_id").equals(s.id!).toArray()).map((e) => e.code))].sort();
    const next = words.length ? localDay(new Date(Math.min(...words.map((w) => w.due))).toISOString()) : "";
    rows.push([localDay(s.started_at), MODES.find((m) => m.id === s.mode)?.title || s.mode, lv.speaking || lv.grammar || "",
      s.topic || s.scenario_id || "", words.map((w) => w.term).join("; "), codes.join("; "), String(s.score ?? ""), next, s.next_task]);
  }
  return "﻿" + rows.map((r) => r.map(esc).join(",")).join("\n");
}

export async function wipeAll() {
  await Promise.all(db.tables.map((t) => t.clear()));
}
