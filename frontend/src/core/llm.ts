// Model providers, called straight from the browser with the learner's own API key.
export type ChatMessage = { role: "user" | "assistant"; content: string };
export class LLMError extends Error {}

export type ProviderId = "mock" | "gemini" | "anthropic" | "openai";
export const PROVIDERS: Record<ProviderId, { label: string; defaultModel: string; keyUrl?: string; needsKey: boolean }> = {
  gemini: { label: "Google Gemini", defaultModel: "gemini-3.5-flash-lite", keyUrl: "https://aistudio.google.com/apikey", needsKey: true },
  anthropic: { label: "Anthropic Claude", defaultModel: "claude-haiku-5-5", keyUrl: "https://console.anthropic.com/settings/keys", needsKey: true },
  openai: { label: "OpenAI uyumlu (OpenAI, OpenRouter, Ollama…)", defaultModel: "gpt-5-mini", needsKey: false },
  mock: { label: "Demo (anahtarsız, hazır cevaplar)", defaultModel: "mock", needsKey: false },
};

export type LLMConfig = { provider: ProviderId; model: string; apiKey: string; baseUrl: string; maxTokens: number };

export function mergeConsecutive(messages: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of messages) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += "\n\n" + m.content;
    else out.push({ ...m });
  }
  if (out.length && out[0].role !== "user") out.unshift({ role: "user", content: "[APP] START" });
  return out;
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  let r: Response;
  try {
    r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  } catch {
    throw new LLMError("Model sağlayıcısına ulaşılamadı. İnternet bağlantını ya da adres ayarını kontrol et.");
  }
  if (!r.ok) {
    let detail = "";
    try { const j = await r.json(); detail = j?.error?.message || JSON.stringify(j).slice(0, 200); } catch { detail = r.statusText; }
    if (r.status === 401 || r.status === 403) throw new LLMError(`API anahtarı kabul edilmedi (${r.status}). Ayarlar'dan anahtarını kontrol et.`);
    if (r.status === 429) throw new LLMError("Modelin kullanım kotası doldu (429). Biraz bekleyip tekrar dene.");
    throw new LLMError(`Model sağlayıcısı hata döndürdü (${r.status}): ${detail}`);
  }
  return r.json();
}

export async function complete(cfg: LLMConfig, system: string, messages: ChatMessage[]): Promise<string> {
  const msgs = mergeConsecutive(messages);
  if (cfg.provider === "mock") return mockComplete(system, messages);
  if (PROVIDERS[cfg.provider].needsKey && !cfg.apiKey) throw new LLMError("API anahtarı girilmemiş. Ayarlar'dan ekleyebilirsin.");

  if (cfg.provider === "gemini") {
    const data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`,
      { "x-goog-api-key": cfg.apiKey },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: msgs.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: cfg.maxTokens, temperature: 0.7 },
      }
    );
    const parts = data?.candidates?.[0]?.content?.parts;
    if (!parts) throw new LLMError(`Gemini boş cevap döndürdü (${data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason || "bilinmiyor"}).`);
    return parts.filter((p: any) => !p.thought).map((p: any) => p.text || "").join("");
  }
  if (cfg.provider === "anthropic") {
    const data = await post(
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": cfg.apiKey, "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true" },
      { model: cfg.model, max_tokens: cfg.maxTokens, system, messages: msgs }
    );
    return (data?.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  }
  const base = (cfg.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const data = await post(`${base}/chat/completions`, cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}, {
    model: cfg.model, max_tokens: cfg.maxTokens, messages: [{ role: "system", content: system }, ...msgs],
  });
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string") throw new LLMError("Model boş cevap döndürdü.");
  return text;
}

// ---------------------------------------------------------------------------
// Demo coach: speaks the same <coach_data> protocol and catches a few classic
// Turkish-speaker mistakes with rules, so the app works without a key.
// ---------------------------------------------------------------------------

type Rule = [RegExp, string | ((m: RegExpMatchArray) => string), string, string];
const third = (v: string) => ({ have: "has", do: "does", go: "goes" } as Record<string, string>)[v] || v + "s";
const part = (v: string) => ({ live: "lived", work: "worked", study: "studied" } as Record<string, string>)[v];

const RULES: Rule[] = [
  [/\bi am agree\b/i, "I agree", "TENSE", "agree zaten fiil; önüne am gelmez."],
  [/\bi have (reservation|question|problem|idea|car|job)\b/i, (m) => `I have a ${m[1]}`, "ARTICLE", "Tekil sayılabilir isim tek başına duramaz; 'a' gerekir."],
  [/\b(two|three|four|five|six|seven|ten|\d+) (night|day|week|year|hour|minute|room|ticket|person)\b/i, (m) => `${m[1]} ${m[2]}s`, "PLURAL", "Birden fazlası için isim çoğul olur."],
  [/\b(he|she|it) (work|live|like|want|need|play|speak|go|have|do)\b/i, (m) => `${m[1]} ${third(m[2].toLowerCase())}`, "AGREEMENT", "he / she / it ile fiile -s gelir."],
  [/\bgood in\b/i, "good at", "PREPOSITION", "'İyi olmak' için good at kullanılır."],
  [/\bexplain me\b/i, "explain to me", "PREPOSITION", "explain kişiyi 'to' ile alır."],
  [/\bdiscuss about\b/i, "discuss", "PREPOSITION", "discuss edat almaz."],
  [/\b(do|did|doing) (a )?mistakes?\b/i, "make a mistake", "WORD_CHOICE", "mistake ile make kullanılır."],
  [/\bhe said me\b/i, "he told me", "WORD_CHOICE", "Kişiyle birlikte tell kullanılır."],
  [/\bi (live|work|study) (here |in [a-z]+ )?since\b/i, (m) => `I have ${part(m[1].toLowerCase())} ${m[2] || ""}since`, "TENSE", "Geçmişte başlayıp süren durum için present perfect."],
  [/\b(where|what|why|how|when) (you|they|we) are\b/i, (m) => `${m[1]} are ${m[2]}`, "WORD_ORDER", "Soruda yardımcı fiil özneden önce gelir."],
  [/^is (very|so|too) /i, (m) => `It is ${m[1]} `, "MISSING_WORD", "İngilizcede özne düşmez; 'It' gerekir."],
  [/\bgive me\b/i, "could I have", "REGISTER", "İstekte bulunurken emir kipi kaba duyulur."],
  [/(^|\s)i(\s|')/, (m) => `${m[1]}I${m[2]}`, "SPELLING", "'I' her zaman büyük harfle yazılır."],
];

export function detect(text: string) {
  const out: { wrong: string; right: string; code: string; why: string }[] = [];
  for (const [re, fix, code, why] of RULES) {
    const m = text.trim().match(re);
    if (!m) continue;
    out.push({ wrong: m[0].trim(), right: (typeof fix === "string" ? fix : fix(m)).trim(), code, why });
    if (out.length === 3) break;
  }
  return out;
}

const QUESTIONS: Record<string, string[]> = {
  daily: ["Let's practise. What did you do last weekend?", "Now, make a sentence with 'since'.", "Translate: 'Burada üç yıldır çalışıyorum.'", "Great. What are your plans for tomorrow?"],
  roleplay: ["Hello! I have a booking for two nights. Can you help me?", "Hmm, I can't find it in your system?", "What time is breakfast?", "Could you recommend a place for dinner?"],
  freechat: ["What do you usually do in the evenings?", "Interesting! Why do you like it?", "What would you change about your town?"],
  writing: ["Paste your text and tell me who will read it.", "Now rewrite the sentences I marked."],
  grammar: ["Look: 'I have lived here since 2020.' What do you notice about the verb?", "Now complete: 'She ___ (work) here for two years.'"],
  material: ["Paste a short text: a menu, a job ad or an e-mail.", "What is the main idea of the text?"],
  pronunciation: ["Read these words aloud: ship / sheep, live / leave.", "Now try: think / sink."],
  listening: ["Type what you hear:\n<listen>I have been working at the marina since last summer.</listen>", "Next one:\n<listen>Could you tell me where the bank is, please?</listen>"],
  placement: ["1/6 — Choose: 'She ___ to work every day.' (A) go (B) goes (C) going", "2/6 — Choose: 'I ___ here since 2022.' (A) live (B) lived (C) have lived", "3/6 — What does 'fully booked' mean?", "4/6 — Opposite of 'cheap'?", "5/6 — Tell me about your last holiday in 2–3 sentences.", "6/6 — Why are you learning English?"],
};
const WORDS: Record<string, [string, string, string][]> = {
  daily: [["since", "-den beri", "I have lived here since 2020."]],
  roleplay: [["fully booked", "tamamen dolu", "Sorry, we are fully booked tonight."], ["check in", "giriş yapmak", "You can check in after 2 p.m."]],
  freechat: [["look forward to", "dört gözle beklemek", "I look forward to the weekend."]],
  listening: [["marina", "marina, yat limanı", "I work at the marina."]],
  grammar: [["for (süre)", "-dır (süre)", "I have worked here for two years."]],
};

const block = (d: object) => "\n\n<coach_data>\n" + JSON.stringify(d) + "\n</coach_data>";

export function mockComplete(system: string, messages: ChatMessage[]): string {
  const mode = system.match(/^MODE: (\w+)/m)?.[1] || "freechat";
  const dueLine = system.split("DUE_WORDS: ")[1]?.split("\n")[0] || "[]";
  let due: { term: string }[] = [];
  try { due = JSON.parse(dueLine); } catch { /* ignore */ }
  const last = messages[messages.length - 1]?.content || "[APP] START";
  const turns = messages.filter((m) => m.role === "user" && !m.content.startsWith("[APP]"));
  const data: any = { corrections: [], new_words: [], level_updates: [], session_end: null };

  if (last.startsWith("[APP] END")) {
    data.session_end = {
      summary: ["Bugün kısa bir pratik yaptık.", `${turns.length} cevap verdin.`, "Hatalarını kaydettim, bir dahaki derste tekrar edeceğiz."],
      score: turns.length >= 3 ? 4 : 3,
      next_task: "Yarın için: 'since' ile kendi hayatından 3 cümle yaz.",
    };
    if (mode === "placement") data.level_updates = [{ skill: "grammar", level: "B1" }, { skill: "vocabulary", level: "A2+" }, { skill: "speaking", level: "B1" }];
    return "Güzel bir seanstı. 👏\n\n**Özet**\n- " + data.session_end.summary.join("\n- ") + `\n\n**Yarın için:** ${data.session_end.next_task}\n\n_(Demo modu: gerçek koç için Ayarlar'dan bir model seç.)_` + block(data);
  }
  const qs = QUESTIONS[mode] || QUESTIONS.freechat;
  if (last.startsWith("[APP] START")) {
    const intro = "Merhaba! 👋 Ben senin İngilizce koçunum (demo modu).";
    if (due.length && (mode === "daily" || mode === "freechat")) return `${intro}\n\nÖnce kısa bir tekrar: **${due[0].term}** ne demekti? Bir cümlede kullan.` + block(data);
    for (const [term, tr, example] of (WORDS[mode] || []).slice(0, 1)) data.new_words.push({ term, tr, example });
    return `${intro}\n\n${qs[0]}` + block(data);
  }
  if (last.startsWith("[APP]")) return "Not aldım. Devam edelim." + block(data);

  const corr = detect(last);
  data.corrections = corr;
  const lines = corr.length
    ? ["✅ **İyi:** Fikrini net anlattın.", ...corr.map((c) => `🔧 **Düzelt:** ${c.wrong} → ${c.right} · ${c.why} *(${c.code})*`)]
    : ["✅ **İyi:** Hatasız bir cümle, tebrikler!"];
  const words = WORDS[mode] || [];
  if (turns.length === 2 && words.length > 1) {
    const [term, tr, example] = words[1];
    data.new_words.push({ term, tr, example });
    lines.push(`\nYeni ifade: **${term}** — ${tr}\n"${example}"`);
  }
  if (mode === "placement" && turns.length >= 6) {
    data.level_updates = [{ skill: "grammar", level: "B1" }, { skill: "vocabulary", level: "A2+" }];
    lines.push("\nTahmini seviye: **B1** (dil bilgisi B1, kelime A2+). Bu bir tahmindir, resmî sınav yerine geçmez.");
  } else lines.push("\n" + qs[turns.length % qs.length]);
  return lines.join("\n") + block(data);
}
