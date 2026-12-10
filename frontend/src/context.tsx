import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type Meta, type Profile } from "./api";

type Ctx = {
  meta: Meta | null;
  profile: Profile | null;
  error: string;
  reload: () => Promise<void>;
  setProfile: (p: Profile) => void;
};
const AppCtx = createContext<Ctx>({ meta: null, profile: null, error: "", reload: async () => {}, setProfile: () => {} });

export function AppProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      const [m, p] = await Promise.all([api<Meta>("/meta"), api<Profile>("/profile")]);
      setMeta(m);
      setProfile(p);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return <AppCtx.Provider value={{ meta, profile, error, reload, setProfile }}>{children}</AppCtx.Provider>;
}

export const useApp = () => useContext(AppCtx);
