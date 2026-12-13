// Runs coaching sessions and turns the coach's hidden data into long-term memory.
import { MODE_IDS, scenario as findScenario } from "./content";
import { db, nowIso } from "./db";
import { loadLexicon, levelOf } from "./lexicon";
import { complete, LLMError, type ChatMessage } from "./llm";
import { buildSystemPrompt } from "./prompt";
import { parseReply } from "./protocol";
import { llmConfig } from "./settings";
import { newCard } from "./srs";
import { buildState, dueWords, getLearner } from "./state";
import type { CoachData, Message, MessageRow, SessionRow, SessionT } from "./types";

const HISTORY_LIMIT = 40;
export class SessionError extends Error {}

async function call(session: SessionT, history: MessageRow[]): Promise<{ visible: string; data: CoachData }> {
  const cfg = await llmConfig();
  const state = await buildState();
  const due = (await dueWords(8)).map((w) => ({ term: w.term, tr: w.meaning_tr }));
  const system = buildSystemPrompt(session.mode, state, due, findScenario(session.scenario_id), session.topic);
  const msgs: ChatMessage[] = history.slice(-HISTORY_LIMIT).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
  const raw = await complete(cfg, system, msgs);
  const out = parseReply(raw);
  if (!out.visible) throw new LLMError("Model boş bir cevap verdi, tekrar dene.");
  return out;
}

/** Writes corrections, new words, level changes and the session wrap-up. */
export async function applyData(sessionId: number, data: CoachData): Promise<{ added_words: string[] }> {
  const added: string[] = [];
  if (data.new_words.length) await loadLexicon();
  await db.transaction("rw", [db.errors, db.words, db.levels, db.learner, db.sessions], async () => {
    for (const c of data.corrections) {
      await db.errors.add({ session_id: sessionId, code: c.code, wrong: c.wrong, right: c.right, why: c.why, source: "coach", created_at: nowIso() });
    }
    for (const w of data.new_words) {
      const term = w.term.trim().slice(0, 120);
      if (!term || (await db.words.where("term_lc").equals(term.toLowerCase()).count())) continue;
      await db.words.add({ term, term_lc: term.toLowerCase(), meaning_tr: w.tr.slice(0, 300), example: w.example, cefr: levelOf(term),
        session_id: sessionId, suspended: 0, created_at: nowIso(), ...newCard() });
      added.push(term);
    }
    if (data.level_updates.length) {
      const l = await getLearner();
      const levels = { ...l.levels };
      for (const u of data.level_updates) {
        levels[u.skill] = u.level;
        await db.levels.add({ skill: u.skill, level: u.level, session_id: sessionId, created_at: nowIso() });
      }
      await db.learner.update(1, { levels });
    }
    if (data.session_end) {
      const s = await db.sessions.get(sessionId);
      await db.sessions.update(sessionId, {
        summary: data.session_end.summary, score: data.session_end.score, next_task: data.session_end.next_task,
        ended_at: s?.ended_at || nowIso(),
      });
    }
  });
  return { added_words: added };
}

export async function getSession(id: number): Promise<SessionT | null> {
  const s = await db.sessions.get(id);
  if (!s) return null;
  const messages = (await db.messages.where("session_id").equals(id).sortBy("id")) as Message[];
  return { ...(s as SessionT), messages };
}

const visibleOnly = (s: SessionT): SessionT => ({ ...s, messages: (s.messages || []).filter((m) => m.role !== "app") });

export async function startSession(mode: string, scenarioId: string | null = null, topic = ""): Promise<SessionT> {
  if (!MODE_IDS.has(mode)) throw new SessionError(`Bilinmeyen mod: ${mode}`);
  if (scenarioId && !findScenario(scenarioId)) throw new SessionError(`Bilinmeyen senaryo: ${scenarioId}`);
  const cfg = await llmConfig();
  const row: SessionRow = { mode, scenario_id: scenarioId, topic: topic.slice(0, 200), started_at: nowIso(), ended_at: null,
    summary: [], score: null, next_task: "", provider: `${cfg.provider}:${cfg.model}` };
  const opening: MessageRow = { session_id: 0, role: "app", content: "[APP] START" + (topic ? ` topic: ${topic}` : ""), data: null, via_voice: false, created_at: nowIso() };
  // ask the model first, so a failed call leaves no half-made session behind
  const { visible, data } = await call({ ...row, id: 0 }, [opening]);
  const id = await db.sessions.add(row);
  await db.messages.add({ ...opening, session_id: id });
  const extra = await applyData(id, data);
  await db.messages.add({ session_id: id, role: "assistant", content: visible, data: { ...data, ...extra }, via_voice: false, created_at: nowIso() });
  return visibleOnly((await getSession(id))!);
}

export async function sendMessage(id: number, text: string, opts: { viaVoice?: boolean; context?: string[] } = {}) {
  const s = await getSession(id);
  if (!s) throw new SessionError("Seans bulunamadı.");
  if (s.ended_at) throw new SessionError("Bu seans bitti; yeni bir seans başlat.");
  const t = text.trim();
  if (!t) throw new SessionError("Boş mesaj gönderilemez.");
  const pending: MessageRow[] = [{ session_id: id, role: "user", content: t.slice(0, 8000), data: null, via_voice: !!opts.viaVoice, created_at: nowIso() }];
  for (const c of opts.context || []) pending.push({ session_id: id, role: "app", content: `[APP] CONTEXT ${c}`.slice(0, 6000), data: null, via_voice: false, created_at: nowIso() });
  const { visible, data } = await call(s, [...(s.messages || []), ...pending]);
  for (const m of pending) await db.messages.add(m);
  const extra = await applyData(id, data);
  const replyId = await db.messages.add({ session_id: id, role: "assistant", content: visible, data: { ...data, ...extra }, via_voice: false, created_at: nowIso() });
  const reply = (await db.messages.get(replyId)) as Message;
  return { reply, session: visibleOnly((await getSession(id))!) };
}

export async function endSession(id: number): Promise<SessionT> {
  const s = await getSession(id);
  if (!s) throw new SessionError("Seans bulunamadı.");
  if (s.ended_at) return visibleOnly(s);
  if (!(s.messages || []).some((m) => m.role === "user")) {
    await db.sessions.update(id, { ended_at: nowIso() });
    return visibleOnly((await getSession(id))!);
  }
  const closing: MessageRow = { session_id: id, role: "app", content: "[APP] END", data: null, via_voice: false, created_at: nowIso() };
  const { visible, data } = await call(s, [...(s.messages || []), closing]);
  await db.messages.add(closing);
  const extra = await applyData(id, data);
  await db.messages.add({ session_id: id, role: "assistant", content: visible, data: { ...data, ...extra }, via_voice: false, created_at: nowIso() });
  const after = await db.sessions.get(id);
  if (!after?.ended_at) await db.sessions.update(id, { ended_at: nowIso() });
  return visibleOnly((await getSession(id))!);
}

export async function getVisibleSession(id: number) {
  const s = await getSession(id);
  return s ? visibleOnly(s) : null;
}
