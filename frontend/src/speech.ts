// ---------- text to speech ----------

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis?.getVoices() || [];
  return (
    voices.find((v) => v.lang === "en-US" && /natural|google|samantha|aria|jenny/i.test(v.name)) ||
    voices.find((v) => v.lang === "en-US") ||
    voices.find((v) => v.lang.startsWith("en"))
  );
}

export async function speak(text: string, opts: { rate?: number } = {}) {
  stopSpeaking();
  const clean = text.replace(/[*_`#>]/g, "").trim();
  if (!clean || !("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = "en-US";
  u.rate = opts.rate || 0.95;
  const v = pickVoice();
  if (v) u.voice = v;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

const TR_CHARS = /[ğüşıöçĞÜŞİÖÇ]/;
const TR_WORDS = /\b(ve|bir|bu|için|ile|ne|nasıl|cümle|kelime|evet|hayır|şimdi|sonra|dene|doğru|yanlış)\b/i;

/** The English parts of a coach message: quoted lines and lines without Turkish. */
export function englishParts(markdown: string): string {
  const text = markdown.replace(/<listen>[\s\S]*?<\/listen>/g, "");
  const quoted = [...text.matchAll(/["“]([^"”\n]{3,})["”]/g)].map((m) => m[1]).filter((q) => !TR_CHARS.test(q));
  const lines = text
    .split("\n")
    .map((l) => l.replace(/^[\s>*\-\d.)]+/, "").replace(/\*\*/g, "").trim())
    .filter((l) => l.length > 2 && /[a-z]/i.test(l) && !TR_CHARS.test(l) && !TR_WORDS.test(l) && !/^[🔧✅💬]/u.test(l));
  const parts = lines.length ? lines : quoted;
  return [...new Set(parts)].join(" ");
}

// ---------- speech to text ----------

export type Transcript = { text: string; lowConfidence: string[] };

type SR = {
  lang: string; interimResults: boolean; maxAlternatives: number; continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void;
};

function browserRecognizer(): SR | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  const C = w.SpeechRecognition || w.webkitSpeechRecognition;
  return C ? new C() : null;
}

export function canRecord(): boolean {
  return !!browserRecognizer();
}

/** Starts listening; call the returned stop() to finish. */
export async function startRecording(onDone: (t: Transcript) => void, onError: (msg: string) => void): Promise<() => void> {
  const sr = browserRecognizer();
  if (!sr) throw new Error("Bu tarayıcı konuşma tanımayı desteklemiyor (Chrome ya da Edge dene).");
  sr.lang = "en-US";
  sr.interimResults = false;
  sr.maxAlternatives = 1;
  sr.continuous = true;
  const parts: string[] = [];
  const low: string[] = [];
  sr.onresult = (e) => {
    for (let i = 0; i < e.results.length; i++) {
      const alt = e.results[i][0];
      if (!parts[i]) {
        parts[i] = alt.transcript.trim();
        if (alt.confidence > 0 && alt.confidence < 0.6) low.push(...alt.transcript.toLowerCase().split(/\s+/));
      }
    }
  };
  sr.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") onError(`Mikrofon hatası: ${e.error}`); };
  sr.onend = () => onDone({ text: parts.join(" ").trim(), lowConfidence: low });
  sr.start();
  return () => sr.stop();
}
