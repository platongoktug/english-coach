import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getProfile } from "./core/service";
import { getSettings, type AppSettings } from "./core/settings";
import { progress } from "./core/service";
import type { Profile } from "./core/types";

type Ctx = {
  profile: Profile | null;
  settings: AppSettings | null;
  due: number;
  streak: number;
  reload: () => Promise<void>;
};
const AppCtx = createContext<Ctx>({ profile: null, settings: null, due: 0, streak: 0, reload: async () => {} });

export function AppProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [due, setDue] = useState(0);
  const [streak, setStreak] = useState(0);
  const reload = useCallback(async () => {
    const [p, s, prog] = await Promise.all([getProfile(), getSettings(), progress(7)]);
    setProfile(p);
    setSettings(s);
    setDue(prog.totals.words_due);
    setStreak(prog.streak_days);
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return <AppCtx.Provider value={{ profile, settings, due, streak, reload }}>{children}</AppCtx.Provider>;
}

export const useApp = () => useContext(AppCtx);
