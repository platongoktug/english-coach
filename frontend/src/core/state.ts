// Builds the learner snapshot that is injected into every coach prompt.
import { db } from "./db";
import type { Learner, WordRow } from "./types";

export const DAY = 86400000;

export async function getLearner(): Promise<Learner> {
  let l = await db.learner.get(1);
  if (!l) {
    l = { id: 1, display_name: "", goal: "", daily_minutes: 15, self_level: "", levels: {}, interests: "", explain_in_english: false, created_at: new Date().toISOString() };
    await db.learner.put(l);
  }
  return l;
}

export async function dueWords(limit = 20): Promise<WordRow[]> {
  const now = Date.now();
  const rows = await db.words.where("due").belowOrEqual(now).limit(limit * 3).toArray();
  return rows.filter((w) => !w.suspended).slice(0, limit);
}

export async function errorCounts(days: number, offsetDays = 0): Promise<Map<string, number>> {
  const end = new Date(Date.now() - offsetDays * DAY).toISOString();
  const start = new Date(Date.now() - (days + offsetDays) * DAY).toISOString();
  const rows = await db.errors.where("created_at").between(start, end, true, false).toArray();
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.code, (m.get(r.code) || 0) + 1);
  return m;
}

export const localDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export async function activeDays(): Promise<Set<string>> {
  const days = new Set<string>();
  await db.sessions.each((s) => { days.add(localDay(s.started_at)); });
  await db.reviews.each((r) => { days.add(localDay(r.reviewed_at)); });
  return days;
}

export async function streak(): Promise<number> {
  const days = await activeDays();
  const cur = new Date();
  if (!days.has(localDay(cur.toISOString()))) cur.setDate(cur.getDate() - 1);
  let n = 0;
  while (days.has(localDay(cur.toISOString()))) { n++; cur.setDate(cur.getDate() - 1); }
  return n;
}

export async function buildState() {
  const l = await getLearner();
  const recent = await errorCounts(14);
  const previous = await errorCounts(14, 14);
  const top = [...recent.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topErrors = [];
  for (const [code, n] of top) {
    const ex = (await db.errors.where("code").equals(code).reverse().limit(2).toArray()).map((e) => `${e.wrong} → ${e.right}`);
    topErrors.push({ code, last_14_days: n, previous_14_days: previous.get(code) || 0, examples: ex });
  }
  const sessions = (await db.sessions.reverse().filter((s) => !!s.ended_at).limit(3).toArray());
  const recentWords = (await db.words.reverse().limit(25).toArray()).map((w) => w.term);
  return {
    today: localDay(new Date().toISOString()),
    profile: {
      name: l.display_name || null, goal: l.goal || null, daily_minutes: l.daily_minutes,
      self_rated_level: l.self_level || null, interests: l.interests || null, explanations_in_english: l.explain_in_english,
    },
    levels: Object.keys(l.levels || {}).length ? l.levels : "unknown — suggest a placement test",
    streak_days: await streak(),
    total_words: await db.words.count(),
    recent_words: recentWords,
    top_errors: topErrors,
    last_sessions: sessions.map((s) => ({
      date: localDay(s.started_at), mode: s.mode, topic: s.topic || s.scenario_id, summary: s.summary, score: s.score, next_task: s.next_task,
    })),
  };
}
