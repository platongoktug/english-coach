import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from "ts-fsrs";
import type { FsrsCardJson, ReviewRow, WordRow } from "./types";

// Spaced repetition with FSRS (https://github.com/open-spaced-repetition/ts-fsrs).
const scheduler = fsrs(generatorParameters({ request_retention: 0.9, enable_fuzz: true }));
const GRADES: Record<number, Grade> = { 1: Rating.Again, 2: Rating.Hard, 3: Rating.Good, 4: Rating.Easy };

function toJson(c: Card): FsrsCardJson {
  return {
    due: c.due.toISOString(), stability: c.stability, difficulty: c.difficulty, elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days, reps: c.reps, lapses: c.lapses, learning_steps: c.learning_steps,
    state: c.state, last_review: c.last_review ? c.last_review.toISOString() : undefined,
  };
}

function fromJson(j: FsrsCardJson | undefined): Card {
  if (!j || typeof j.difficulty !== "number" || !j.due) return createEmptyCard(new Date());
  return {
    ...createEmptyCard(new Date(j.due)),
    ...j,
    due: new Date(j.due),
    last_review: j.last_review ? new Date(j.last_review) : undefined,
    learning_steps: j.learning_steps ?? 0,
  } as Card;
}

export function newCard(now = new Date()): Pick<WordRow, "fsrs" | "due"> {
  const c = createEmptyCard(now);
  return { fsrs: toJson(c), due: c.due.getTime() };
}

export function review(word: WordRow, rating: number, now = new Date()): { patch: Partial<WordRow>; log: ReviewRow } {
  const g = GRADES[rating];
  if (!g) throw new Error("rating must be 1-4");
  const { card } = scheduler.next(fromJson(word.fsrs), now, g);
  return {
    patch: { fsrs: toJson(card), due: card.due.getTime() },
    log: { word_id: word.id!, rating, reviewed_at: now.toISOString() },
  };
}

/** Days until the next review for each button. */
export function previewIntervals(word: WordRow, now = new Date()): Record<string, number> {
  const base = fromJson(word.fsrs);
  const out: Record<string, number> = {};
  for (const r of [1, 2, 3, 4]) {
    const { card } = scheduler.next({ ...base }, now, GRADES[r]);
    out[String(r)] = Math.round(((card.due.getTime() - now.getTime()) / 86400000) * 1000) / 1000;
  }
  return out;
}

export const isDue = (w: WordRow, now = Date.now()) => !w.suspended && w.due <= now;
