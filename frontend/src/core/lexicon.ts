// Open word data, downloaded on first use from /data (see scripts/fetch_data.py):
// - CMU Pronouncing Dictionary (BSD-style licence): IPA, stress, approximate Turkish reading
// - CEFR-J Wordlist 1.5 (Tono Laboratory, TUFS): CEFR level of a word, text difficulty
import { PRONUNCIATION_PACK } from "./content";
import type { Pron } from "./types";

let cmu: Map<string, string[][]> | null = null;
let cefr: Map<string, string> | null = null;
let loading: Promise<void> | null = null;

const dataUrl = (name: string) => `${import.meta.env.BASE_URL ?? "/"}data/${name}`;

export function setCmudict(text: string) {
  const m = new Map<string, string[][]>();
  for (const raw of text.split("\n")) {
    if (!raw.trim() || raw.startsWith(";;;")) continue;
    const [word, ...phones] = raw.split("#")[0].trim().split(/\s+/);
    const key = word.replace(/\(\d+\)$/, "").toLowerCase();
    const list = m.get(key);
    if (list) list.push(phones); else m.set(key, [phones]);
  }
  cmu = m;
}

export function setCefr(csv: string) {
  const m = new Map<string, string>();
  const [header, ...rows] = csv.split(/\r?\n/);
  const cols = header.split(",");
  const hi = cols.indexOf("headword"), ci = cols.indexOf("CEFR");
  for (const row of rows) {
    const cells = row.split(",");
    const level = (cells[ci] || "").trim().toUpperCase();
    if (!ORDER[level]) continue;
    for (const h of (cells[hi] || "").split("/")) {
      const k = h.trim().toLowerCase();
      if (k && (!m.has(k) || ORDER[level] < ORDER[m.get(k)!])) m.set(k, level);
    }
  }
  cefr = m;
}

/** Load both datasets once; failures leave the features off without breaking the app. */
export function loadLexicon(): Promise<void> {
  if (cmu && cefr) return Promise.resolve();
  loading ??= (async () => {
    const get = async (n: string) => { try { const r = await fetch(dataUrl(n)); return r.ok ? r.text() : ""; } catch { return ""; } };
    const [a, b] = await Promise.all([get("cmudict.dict"), get("cefrj-vocabulary-profile-1.5.csv")]);
    if (a) setCmudict(a);
    if (b) setCefr(b);
  })();
  return loading;
}

export const lexiconStatus = () => ({ pronunciation: !!cmu?.size, cefr: !!cefr?.size });

// ---------------- CEFR ----------------
export const ORDER: Record<string, number> = { A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6 };
const IRREGULAR: Record<string, string> = {
  went: "go", gone: "go", was: "be", were: "be", is: "be", are: "be", am: "be", been: "be", had: "have", has: "have",
  did: "do", does: "do", done: "do", made: "make", took: "take", taken: "take", saw: "see", seen: "see", got: "get",
  came: "come", said: "say", told: "tell", knew: "know", known: "know", thought: "think", bought: "buy", brought: "bring",
  felt: "feel", left: "leave", met: "meet", paid: "pay", children: "child", people: "person", men: "man", women: "woman",
  better: "good", best: "good",
};
const WORD = /[A-Za-z][A-Za-z'-]*/g;

function candidates(word: string): string[] {
  const w = word.toLowerCase().replace(/^['-]+|['-]+$/g, "");
  const c = [w, IRREGULAR[w] || ""];
  for (const [suf, rep] of [["ies", "y"], ["ied", "y"], ["es", ""], ["s", ""], ["ed", ""], ["ed", "e"], ["ing", ""], ["ing", "e"], ["er", ""], ["est", ""], ["ly", ""]]) {
    if (w.endsWith(suf) && w.length > suf.length + 2) c.push(w.slice(0, -suf.length) + rep);
  }
  if (w.length > 4 && w.at(-1) === w.at(-2)) c.push(w.slice(0, -1));
  return c.filter(Boolean);
}

export function levelOf(term: string): string {
  if (!cefr?.size) return "";
  const key = term.toLowerCase().trim();
  if (cefr.has(key)) return cefr.get(key)!;
  const words = key.match(WORD) || [];
  if (words.length === 1) return candidates(words[0]).map((c) => cefr!.get(c)).find(Boolean) || "";
  const lv = words.filter((w) => w.length > 2).map(levelOf).filter(Boolean);
  return lv.length ? lv.reduce((a, b) => (ORDER[b] > ORDER[a] ? b : a)) : "";
}

export function textProfile(text: string, learnerLevel = "B1") {
  const base = ORDER[learnerLevel.replace("+", "").slice(0, 2).toUpperCase()] || 3;
  const words = (text.match(WORD) || []).map((w) => w.toLowerCase());
  if (!words.length || !cefr?.size) return { available: !!cefr?.size, tokens: words.length };
  let above = 0, notIn = 0;
  const hard = new Map<string, string>();
  for (const w of words) {
    const lv = levelOf(w);
    if (!lv) notIn++;
    else if (ORDER[lv] > base) { above++; hard.set(w, lv); }
  }
  return {
    available: true,
    tokens: words.length,
    share_above_level: Math.round((above / words.length) * 1000) / 1000,
    share_not_in_list: Math.round((notIn / words.length) * 1000) / 1000,
    above_level_words: [...hard.entries()].sort((a, b) => ORDER[b[1]] - ORDER[a[1]]).slice(0, 20),
  };
}

// ---------------- Pronunciation ----------------
const VOWELS = new Set(["AA", "AE", "AH", "AO", "AW", "AY", "EH", "ER", "EY", "IH", "IY", "OW", "OY", "UH", "UW"]);
const IPA: Record<string, string> = {
  AA: "ɑ", AE: "æ", AH: "ʌ", AO: "ɔ", AW: "aʊ", AY: "aɪ", EH: "ɛ", ER: "ɜr", EY: "eɪ", IH: "ɪ", IY: "i", OW: "oʊ", OY: "ɔɪ", UH: "ʊ", UW: "u",
  B: "b", CH: "tʃ", D: "d", DH: "ð", F: "f", G: "ɡ", HH: "h", JH: "dʒ", K: "k", L: "l", M: "m", N: "n", NG: "ŋ", P: "p", R: "r",
  S: "s", SH: "ʃ", T: "t", TH: "θ", V: "v", W: "w", Y: "j", Z: "z", ZH: "ʒ",
};
const TR: Record<string, string> = {
  AA: "a", AE: "e", AH: "a", AO: "o", AW: "av", AY: "ay", EH: "e", ER: "ör", EY: "ey", IH: "i", IY: "i:", OW: "ou", OY: "oy", UH: "u", UW: "u:",
  B: "b", CH: "ç", D: "d", DH: "d'", F: "f", G: "g", HH: "h", JH: "c", K: "k", L: "l", M: "m", N: "n", NG: "ng", P: "p", R: "r",
  S: "s", SH: "ş", T: "t", TH: "t'", V: "v", W: "w", Y: "y", Z: "z", ZH: "j",
};
export const TR_LEGEND = "t' / d' = dil ucu dişlerin arasında · w = dudaklar yuvarlak · i: / u: = uzun ünlü · okunuş yaklaşıktır";
const ONSETS = new Set(
  ["P R", "P L", "B R", "B L", "T R", "D R", "K R", "K L", "G R", "G L", "F R", "F L", "TH R", "SH R", "S P", "S T", "S K", "S M", "S N", "S L",
   "S W", "T W", "K W", "D W", "P Y", "B Y", "K Y", "F Y", "M Y", "HH Y", "S P R", "S T R", "S K R", "S P L", "S K W", "V Y", "N Y", "L Y", "S Y", "T Y", "D Y"]
);
const base = (p: string) => p.replace(/[012]$/, "");

function syllables(phones: string[]): string[][] {
  const nuclei = phones.map((p, i) => (VOWELS.has(base(p)) ? i : -1)).filter((i) => i >= 0);
  if (!nuclei.length) return [phones];
  const bounds = [0];
  for (let n = 0; n < nuclei.length - 1; n++) {
    const cons = phones.slice(nuclei[n] + 1, nuclei[n + 1]);
    let k = 0;
    for (let size = cons.length; size > 0; size--) {
      if (size === 1 || ONSETS.has(cons.slice(cons.length - size).join(" "))) { k = size; break; }
    }
    bounds.push(nuclei[n + 1] - k);
  }
  bounds.push(phones.length);
  return bounds.slice(0, -1).map((s, i) => phones.slice(s, bounds[i + 1])).filter((s) => s.length);
}

const stressOf = (syl: string[]) => {
  const v = syl.find((p) => /[012]$/.test(p) && VOWELS.has(base(p)));
  return v ? Number(v.at(-1)) : 0;
};

function render(syl: string[], table: Record<string, string>, tr: boolean): string {
  return syl.map((p) => {
    const b = base(p);
    if (b === "AH" && p.endsWith("0")) return tr ? "ı" : "ə";
    if (b === "ER" && p.endsWith("0")) return tr ? "ır" : "ər";
    return table[b] ?? "";
  }).join("");
}

export function pronounce(word: string): Pron | null {
  const key = word.toLowerCase().trim();
  const entries = cmu?.get(key);
  if (!entries) return null;
  return {
    word: key,
    legend: TR_LEGEND,
    source: "CMU Pronouncing Dictionary",
    variants: entries.slice(0, 3).map((phones) => {
      const syls = syllables(phones);
      const stressed = syls.findIndex((s) => stressOf(s) === 1);
      return {
        arpabet: phones.join(" "),
        ipa: "/" + syls.map((s) => (stressOf(s) === 1 ? "ˈ" : stressOf(s) === 2 ? "ˌ" : "") + render(s, IPA, false)).join("") + "/",
        syllables: syls.length,
        stressed_syllable: stressed >= 0 ? stressed + 1 : null,
        tr_approx: syls.map((s) => { const t = render(s, TR, true); return stressOf(s) === 1 && syls.length > 1 ? t.toLocaleUpperCase("tr") : t; }).join("-"),
      };
    }),
  };
}

const tokens = (t: string) => t.toLowerCase().replace(/’/g, "'").match(/[a-z']+/g) || [];

/** Compare the sentence the learner tried to say with what was heard (LCS alignment). */
export function checkPronunciation(target: string, heard: string, lowConfidence: string[] = []) {
  const a = tokens(target), b = tokens(heard);
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs = new Set(PRONUNCIATION_PACK.minimal_pairs.flatMap(([x, y]) => [`${x}|${y}`, `${y}|${x}`]));
  const low = new Set(lowConfidence.map((w) => w.toLowerCase()));
  const words: { word: string; status: string; heard?: string; minimal_pair?: boolean }[] = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { words.push({ word: a[i], status: low.has(a[i]) ? "unclear" : "ok" }); i++; j++; }
    else if (i < a.length && j < b.length && dp[i + 1][j + 1] === dp[i][j]) {
      words.push({ word: a[i], status: "different", heard: b[j], ...(pairs.has(`${a[i]}|${b[j]}`) ? { minimal_pair: true } : {}) }); i++; j++;
    } else if (j < b.length && (i >= a.length || dp[i][j + 1] >= dp[i + 1][j])) { words.push({ word: b[j], status: "extra" }); j++; }
    else { words.push({ word: a[i], status: "missing" }); i++; }
  }
  const ok = words.filter((w) => w.status === "ok").length;
  return { score: Math.round((100 * ok) / Math.max(a.length, 1)), words, note: "Konuşma tanıma da hata yapabilir; işaretli kelimeler olası telaffuz sorunlarıdır." };
}
