import Dexie, { type Table } from "dexie";
import type { ErrorRow, LevelRow, Learner, MessageRow, ReviewRow, SessionRow, SettingRow, WordRow } from "./types";

/** The learner's memory, stored in this browser (IndexedDB). */
export class CoachDB extends Dexie {
  learner!: Table<Learner, number>;
  settings!: Table<SettingRow, string>;
  sessions!: Table<SessionRow, number>;
  messages!: Table<MessageRow, number>;
  errors!: Table<ErrorRow, number>;
  words!: Table<WordRow, number>;
  reviews!: Table<ReviewRow, number>;
  levels!: Table<LevelRow, number>;

  constructor(name = "english-coach") {
    super(name);
    this.version(1).stores({
      learner: "id",
      settings: "key",
      sessions: "++id, started_at, ended_at",
      messages: "++id, session_id",
      errors: "++id, session_id, code, created_at",
      words: "++id, &term_lc, due, session_id",
      reviews: "++id, word_id, reviewed_at",
      levels: "++id, created_at",
    });
  }
}

export let db = new CoachDB();

/** Tests use a fresh database per case. */
export function useDatabase(name: string) {
  db.close();
  db = new CoachDB(name);
  return db;
}

export const nowIso = () => new Date().toISOString();
