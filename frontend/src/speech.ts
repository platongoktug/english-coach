import { api } from "./api";

// ---------- text to speech ----------

let audioEl: HTMLAudioElement | null = null;

function pickVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis?.getVoices() || [];
  return (
    voices.find((v) => v.lang === "en-US" && /natural|google|samantha|aria|jenny/i.test(v.name)) ||
    voices.find((v) => v.lang === "en-US") ||
    voices.find((v) => v.lang.startsWith("en"))
  );
}

export async function speak(text: string, opts: { server: boolean; rate?: number } = { server: false }) {
  stopSpeaking();
  const clean = text.replace(/[*_`#>]/g, "").trim();
  if (!clean) return;
  if (opts.server) {
    try {
      const blob = await api<Blob>("/speech/tts", { body: { text: clean } });
      audioEl = new Audio(URL.createObjectURL(blob));
      audioEl.playbackRate = opts.rate || 1;
      await audioEl.play();
      return;
    } catch { /* fall back to the browser voice */ }
  }
  if (!("speechSynthesis" in window)) return;
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = "en-US";
  u.rate = opts.rate || 0.95;
  const v = pickVoice();
  if (v) u.voice = v;
  window.speechSynthesis.speak(u);
}

export function stopSpeaking() {
  audioEl?.pause();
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

export function canRecord(server: boolean): boolean {
  if (server) return !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  return !!browserRecognizer();
}

/** Starts listening; call the returned stop() to finish. */
export async function startRecording(server: boolean, onDone: (t: Transcript) => void, onError: (msg: string) => void): Promise<() => void> {
  if (server) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
      const ext = (rec.mimeType || "audio/webm").includes("mp4") ? "mp4" : "webm";
      const form = new FormData();
      form.append("file", blob, `speech.${ext}`);
      try {
        const r = await api<{ text: string; low_confidence: string[] }>("/speech/transcribe", { form });
        onDone({ text: r.text, lowConfidence: r.low_confidence });
      } catch (e) {
        onError((e as Error).message);
      }
    };
    rec.start();
    return () => rec.state !== "inactive" && rec.stop();
  }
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
