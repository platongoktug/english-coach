import { readFileSync, existsSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDatabase } from "./db";
import * as engine from "./engine";
import { checkPronunciation, levelOf, pronounce, setCefr, setCmudict, textProfile } from "./lexicon";
import { complete, detect } from "./llm";
import { parseReply } from "./protocol";
import * as svc from "./service";
import { saveSettings } from "./settings";

const DATA = new URL("../../../data/", import.meta.url);
const hasData = existsSync(new URL("cmudict.dict", DATA));
if (hasData) {
  setCmudict(readFileSync(new URL("cmudict.dict", DATA), "latin1"));
  setCefr(readFileSync(new URL("cefrj-vocabulary-profile-1.5.csv", DATA), "utf8"));
}

let n = 0;
beforeEach(() => { useDatabase(`test-${n++}`); });

describe("protocol", () => {
  it("parses and strips the block", () => {
    const { visible, data } = parseReply('Hello!\n<coach_data>{"corrections":[{"wrong":"I am agree","right":"I agree","code":"tense"}],"new_words":[{"term":"upgrade","tr":"yükseltme"}]}</coach_data>');
    expect(visible).toBe("Hello!");
    expect(data.corrections[0].code).toBe("TENSE");
    expect(data.new_words[0].term).toBe("upgrade");
  });
  it("tolerates fences, trailing commas, missing close and bad items", () => {
    const { visible, data } = parseReply('Hi\n<coach_data>```json\n{"new_words":[{"term":"berth",},],"level_updates":[{"skill":"cooking","level":"B1"},{"skill":"speaking","level":"b1"}],"session_end":{"summary":["a"],"score":9}}');
    expect(visible).toBe("Hi");
    expect(data.new_words[0].term).toBe("berth");
    expect(data.level_updates).toEqual([{ skill: "speaking", level: "B1" }]);
    expect(data.session_end?.score).toBe(5);
    expect(parseReply("x <coach_data>nope</coach_data>").data.corrections).toEqual([]);
  });
});

describe("demo coach", () => {
  it("detects classic mistakes", () => {
    const codes = detect("i am agree, she work in a bank for two night").map((c) => c.code);
    expect(codes).toEqual(expect.arrayContaining(["TENSE", "AGREEMENT", "PLURAL"]));
  });
});

describe("learning loop", () => {
  it("remembers errors, words, levels and reviews across sessions", async () => {
    await svc.saveProfile({ goal: "iş mülakatı", daily_minutes: 20 });
    const s = await engine.startSession("roleplay", "hotel-front-desk");
    expect(s.messages![0].role).toBe("assistant");
    expect(s.messages![0].content).not.toContain("<coach_data>");
    const r = await engine.sendMessage(s.id, "i am agree, she work here and I have reservation for two night");
    expect(r.reply.data!.corrections.length).toBeGreaterThan(0);
    await engine.sendMessage(s.id, "Breakfast is at seven.");
    await engine.sendMessage(s.id, "You can try the fish restaurant.");
    const ended = await engine.endSession(s.id);
    expect(ended.ended_at).toBeTruthy();
    expect(ended.summary.length).toBe(3);
    await expect(engine.sendMessage(s.id, "hi")).rejects.toThrow(/bitti/);

    const words = await svc.listWords();
    expect(words.map((w) => w.term)).toContain("fully booked");
    if (hasData) expect(words.find((w) => w.term === "fully booked")!.cefr).toBeTruthy();
    const queue = await svc.reviewQueue();
    expect(Object.keys(queue[0].intervals!)).toEqual(["1", "2", "3", "4"]);
    const rated = await svc.rateWord(queue[0].id, 3);
    expect(rated.reps).toBe(1);

    const p = await svc.progress();
    expect(p.totals.errors).toBeGreaterThan(0);
    expect(p.streak_days).toBe(1);
    expect(p.error_trend[0].last_14_days).toBeGreaterThan(0);

    const next = await engine.startSession("daily");
    expect(next.messages![0].content).toContain("tekrar");
  });

  it("placement sets levels", async () => {
    const s = await engine.startSession("placement");
    for (const t of ["B", "C", "full", "expensive", "I went to Antalya.", "For my career."]) await engine.sendMessage(s.id, t);
    expect((await svc.getProfile()).levels.grammar).toBe("B1");
  });

  it("a failed model call leaves nothing behind", async () => {
    await saveSettings({ provider: "gemini" });
    await expect(engine.startSession("daily")).rejects.toThrow(/anahtar/i);
    expect(await svc.listSessions()).toEqual([]);
  });

  it("backup round-trips, including server backups", async () => {
    const s = await engine.startSession("freechat");
    await engine.sendMessage(s.id, "He said me hello");
    await svc.addWord("berth", "rıhtım yeri");
    await expect(svc.addWord("Berth")).rejects.toThrow(/zaten/);
    const backup = JSON.parse(JSON.stringify(await svc.exportBackup()));
    await svc.wipeAll();
    const res = await svc.importBackup(backup);
    expect(res.words).toBeGreaterThan(0);
    expect((await svc.listWords()).some((w) => w.term === "berth")).toBe(true);
    expect((await svc.listErrors())[0].code).toBe("WORD_CHOICE");
    expect(await svc.exportLogCsv()).toContain("\"date\",\"mode\"");

    const serverBackup = { format: "english-coach-backup", profile: { goal: "x", levels: { grammar: "B1" } }, sessions: [],
      words: [{ id: 7, term: "pontoon", meaning_tr: "iskele", due: "2026-01-01T00:00:00+00:00", created_at: "2026-01-01T00:00:00+00:00",
        fsrs: { card_id: 1, state: 1, step: 0, stability: null, difficulty: null, due: "2026-01-01T00:00:00+00:00", last_review: null } }],
      reviews: [{ word_id: 7, rating: 3, at: "2026-01-01T00:00:00+00:00" }], errors: [], levels: [] };
    await svc.importBackup(serverBackup);
    const q = await svc.reviewQueue();
    expect(q[0].term).toBe("pontoon");
    expect((await svc.rateWord(q[0].id, 4)).reps).toBe(1);
  });
});

describe("providers", () => {
  it("send the right request shapes", async () => {
    const reply = 'Hi<coach_data>{"corrections":[]}</coach_data>';
    const calls: any[] = [];
    vi.stubGlobal("fetch", async (url: string, init: any) => {
      calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      const body = url.includes("googleapis") ? { candidates: [{ content: { parts: [{ text: reply }] } }] }
        : url.includes("anthropic") ? { content: [{ type: "text", text: reply }] } : { choices: [{ message: { content: reply } }] };
      return new Response(JSON.stringify(body), { status: 200 });
    });
    const msgs = [{ role: "user" as const, content: "[APP] START" }, { role: "assistant" as const, content: "Hello" },
      { role: "user" as const, content: "hi" }, { role: "user" as const, content: "[APP] CONTEXT x" }];
    const base = { maxTokens: 100, baseUrl: "https://api.openai.com/v1" };
    expect(await complete({ ...base, provider: "gemini", model: "g", apiKey: "k" }, "SYS", msgs)).toBe(reply);
    expect(calls[0].body.contents.map((c: any) => c.role)).toEqual(["user", "model", "user"]);
    expect(calls[0].headers["x-goog-api-key"]).toBe("k");
    await complete({ ...base, provider: "anthropic", model: "c", apiKey: "k" }, "SYS", msgs);
    expect(calls[1].headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
    expect(calls[1].body.system).toBe("SYS");
    await complete({ ...base, provider: "openai", model: "o", apiKey: "" }, "SYS", msgs);
    expect(calls[2].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(calls[2].body.messages[0]).toEqual({ role: "system", content: "SYS" });
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401 }));
    await expect(complete({ ...base, provider: "anthropic", model: "c", apiKey: "bad" }, "S", msgs)).rejects.toThrow(/anahtar/);
    vi.unstubAllGlobals();
  });
});

describe.runIf(hasData)("lexicon", () => {
  it("pronunciation, CEFR and text difficulty", () => {
    expect(pronounce("photographer")!.variants[0].tr_approx).toContain("TA");
    expect(pronounce("interview")!.variants[0].ipa).toBe("/ˈɪntərˌvju/");
    expect(levelOf("went")).toBe("A1");
    const chk = checkPronunciation("I think the ship is leaving", "I sink the sheep is leaving");
    expect(chk.words.filter((w) => w.status === "different").map((w) => w.heard)).toEqual(["sink", "sheep"]);
    expect(chk.words.find((w) => w.heard === "sheep")!.minimal_pair).toBe(true);
    expect((textProfile("The complimentary breakfast is served on the terrace overlooking the lagoon.", "A2") as any).share_above_level).toBeGreaterThan(0);
  });
});
