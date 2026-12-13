// Automatic [APP] CONTEXT added to a learner message, depending on the mode.
import { checkPronunciation, lexiconStatus, loadLexicon, pronounce, textProfile } from "./lexicon";

export async function contextFor(mode: string, text: string, levels: Record<string, string>, pronTarget?: string | null, lowConfidence?: string[]) {
  const ctx: string[] = [];
  const words = text.match(/[A-Za-z']+/g) || [];
  if (mode === "material" && words.length >= 40) {
    await loadLexicon();
    const prof = textProfile(text, levels.reading || levels.vocabulary || "B1");
    if (prof.available) ctx.push("text_profile " + JSON.stringify(prof));
  }
  if (mode === "pronunciation" && words.length > 0 && words.length <= 6 && !pronTarget) {
    await loadLexicon();
    if (lexiconStatus().pronunciation) {
      const found = words.map(pronounce).filter((x) => !!x).map((f) => ({ word: f!.word, ipa: f!.variants[0].ipa, tr: f!.variants[0].tr_approx }));
      if (found.length) ctx.push("pronunciation dictionary " + JSON.stringify(found));
    }
  }
  if (pronTarget) {
    const res = checkPronunciation(pronTarget, text, lowConfidence);
    ctx.push("pron_check " + JSON.stringify({ target: pronTarget, heard: text, score: res.score, flagged: res.words.filter((w) => w.status !== "ok") }));
  } else if (lowConfidence?.length) {
    ctx.push("speech_recognizer low-confidence words (possible pronunciation issues): " + lowConfidence.slice(0, 10).join(", "));
  }
  return ctx;
}
