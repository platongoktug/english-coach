export type Mode = { id: string; title: string; desc: string; icon: string };
export type Scenario = {
  id: string; category: string; title: string; level: string; learner_role: string;
  coach_role: string; goal: string; twist: string; phrases: string[];
};
export type ErrorCode = { code: string; label: string; example: string };
export type Correction = { wrong: string; right: string; code: string; why: string };
export type NewWord = { term: string; tr: string; example: string };
export type LevelUpdate = { skill: string; level: string };
export type SessionEnd = { summary: string[]; score: number | null; next_task: string };
export type CoachData = {
  corrections: Correction[];
  new_words: NewWord[];
  level_updates: LevelUpdate[];
  session_end: SessionEnd | null;
  added_words?: string[];
};

export type Learner = {
  id: 1;
  display_name: string;
  goal: string;
  daily_minutes: number;
  self_level: string;
  levels: Record<string, string>;
  interests: string;
  explain_in_english: boolean;
  created_at: string;
};
export type Profile = Omit<Learner, "id" | "created_at"> & { onboarded: boolean };

export type SessionRow = {
  id?: number;
  mode: string;
  scenario_id: string | null;
  topic: string;
  started_at: string;
  ended_at: string | null;
  summary: string[];
  score: number | null;
  next_task: string;
  provider: string;
};
export type MessageRow = {
  id?: number;
  session_id: number;
  role: "user" | "assistant" | "app";
  content: string;
  data: CoachData | null;
  via_voice: boolean;
  created_at: string;
};
export type Message = MessageRow & { id: number };
export type SessionT = SessionRow & { id: number; messages?: Message[] };

export type ErrorRow = {
  id?: number;
  session_id: number | null;
  code: string;
  wrong: string;
  right: string;
  why: string;
  source: string;
  created_at: string;
};
export type ErrorEvent = ErrorRow & { id: number };

export type FsrsCardJson = {
  due: string; stability: number; difficulty: number; elapsed_days: number; scheduled_days: number;
  reps: number; lapses: number; learning_steps?: number; state: number; last_review?: string;
};
export type WordRow = {
  id?: number;
  term: string;
  term_lc: string;
  meaning_tr: string;
  example: string;
  cefr: string;
  session_id: number | null;
  fsrs: FsrsCardJson;
  due: number; // epoch ms, indexed
  suspended: 0 | 1;
  created_at: string;
};
export type Word = {
  id: number; term: string; meaning_tr: string; example: string; cefr: string; due: string; state: number;
  stability: number | null; reps: number; lapses: number; suspended: boolean; created_at: string; is_due: boolean;
  session_id: number | null; intervals?: Record<string, number>;
};
export type ReviewRow = { id?: number; word_id: number; rating: number; reviewed_at: string };
export type LevelRow = { id?: number; skill: string; level: string; session_id: number | null; created_at: string };
export type SettingRow = { key: string; value: string };

export type Progress = {
  levels: Record<string, string>;
  level_history: { skill: string; level: string; date: string }[];
  streak_days: number;
  totals: Record<string, number>;
  activity: { date: string; sessions: number; reviews: number; errors: number }[];
  error_trend: { code: string; label: string; last_14_days: number; previous_14_days: number }[];
};
export type PronVariant = { arpabet: string; ipa: string; tr_approx: string; syllables: number; stressed_syllable: number | null };
export type Pron = { word: string; variants: PronVariant[]; legend: string; source: string };
