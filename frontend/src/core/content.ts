// The coach's teaching material lives in /content at the repo root (shared with the optional Python server).
import identity from "../../../content/coach/identity.md?raw";
import protocol from "../../../content/coach/protocol.md?raw";
import feedback from "../../../content/coach/feedback.md?raw";
import levels from "../../../content/coach/levels.md?raw";
import errorCodes from "../../../content/packs/en/error_codes.json";
import curriculumJson from "../../../content/packs/en/curriculum.json";
import commonErrors from "../../../content/packs/en/common_errors.json";
import pronunciationJson from "../../../content/packs/en/pronunciation.json";
import scenariosJson from "../../../content/packs/en/scenarios.json";
import type { ErrorCode, Mode, Scenario } from "./types";

const flows = import.meta.glob("../../../content/coach/modes/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

export const MODES: Mode[] = [
  { id: "daily", title: "Günlük ders", desc: "Tekrar, yeni konu, alıştırma ve kısa bir konuşma. Yaklaşık 15 dakika.", icon: "📘" },
  { id: "roleplay", title: "Konuşma pratiği", desc: "Mülakat, otel, marina, banka gibi gerçek durumlarda rol yap.", icon: "🎭" },
  { id: "writing", title: "Yazma kliniği", desc: "E-posta, ön yazı ya da CV özeti yaz; koç işaretlesin, sen düzelt.", icon: "✍️" },
  { id: "freechat", title: "Serbest sohbet", desc: "İstediğin konuda konuş; koç arada önemli hataları düzeltsin.", icon: "💬" },
  { id: "grammar", title: "Dil bilgisi", desc: "Kuralı örneklerden kendin bul, sonra beş soruyla pekiştir.", icon: "🧩" },
  { id: "material", title: "Kendi metnimden ders", desc: "Bir ilan, menü ya da e-postayı yapıştır; ondan ders çıkaralım.", icon: "📄" },
  { id: "listening", title: "Dinleme ve dikte", desc: "Duyduğunu yaz, kısa hikâyeleri dinleyip anla.", icon: "🎧" },
  { id: "pronunciation", title: "Telaffuz", desc: "Vurgu, IPA ve birbirine karışan sesler.", icon: "🗣️" },
  { id: "placement", title: "Seviye tespiti", desc: "5 ya da 15 dakikalık uyarlanabilir test.", icon: "🎯" },
];
export const MODE_IDS = new Set(MODES.map((m) => m.id));

export const content = {
  identity, protocol, feedback, levels,
  flow(mode: string): string {
    const key = Object.keys(flows).find((k) => k.endsWith(`/${mode}.md`));
    return key ? flows[key] : "";
  },
};

export const ERROR_CODES = errorCodes as ErrorCode[];
export const ERROR_CODE_IDS = new Set(ERROR_CODES.map((e) => e.code));
export const ERROR_LABEL: Record<string, string> = Object.fromEntries(ERROR_CODES.map((e) => [e.code, e.label]));
export const CURRICULUM = curriculumJson as Record<string, { grammar: string[]; tasks: string[]; themes: string[] }>;
export const COMMON_ERRORS = commonErrors as { wrong: string; right: string; why: string; code: string }[];
export const PRONUNCIATION_PACK = pronunciationJson as { trouble_sounds: { topic: string; examples: string[]; tip: string }[]; minimal_pairs: string[][] };
export const SCENARIOS = scenariosJson as Scenario[];
export const scenario = (id: string | null | undefined) => (id ? SCENARIOS.find((s) => s.id === id) ?? null : null);

export const LEVELS = ["A1", "A2", "A2+", "B1", "B1+", "B2", "B2+", "C1", "C1+", "C2"];
export const SKILLS = ["grammar", "vocabulary", "reading", "writing", "speaking", "listening"];
export const SKILL_TR: Record<string, string> = {
  grammar: "Dil bilgisi", vocabulary: "Kelime", reading: "Okuma", writing: "Yazma", speaking: "Konuşma", listening: "Dinleme",
};
