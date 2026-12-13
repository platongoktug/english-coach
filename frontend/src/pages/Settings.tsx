import { useEffect, useRef, useState } from "react";
import ModelSetup from "../components/ModelSetup";
import { LEVELS, SKILLS, SKILL_TR } from "../core/content";
import { exportBackup, exportLogCsv, importBackup, saveProfile, wipeAll } from "../core/service";
import type { Profile } from "../core/types";
import { useApp } from "../store";
import { download } from "../util";

export default function Settings() {
  const { profile, settings, reload } = useApp();
  const [p, setP] = useState<Profile | null>(profile);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setP(profile), [profile]);

  const flash = (m: string) => { setMsg(m); setErr(""); setTimeout(() => setMsg(""), 3000); };
  const stamp = new Date().toISOString().slice(0, 10);

  async function restore(f: File) {
    if (!confirm("Yedek geri yüklensin mi? Bu tarayıcıdaki mevcut veriler yedektekilerle değiştirilir.")) return;
    try {
      const r = await importBackup(JSON.parse(await f.text()));
      await reload();
      flash(`Geri yüklendi: ${r.sessions} seans, ${r.words} kelime.`);
    } catch (e) { setErr((e as Error).message); }
  }

  return (
    <div className="page narrow">
      <h1>Ayarlar</h1>
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="alert">{err}</div>}

      <h2>Koçun modeli</h2>
      <div className="panel">{settings && <ModelSetup compact settings={settings} onSaved={() => reload()} />}</div>

      {p && (
        <>
          <h2>Profil</h2>
          <form className="panel" onSubmit={async (e) => { e.preventDefault(); await saveProfile(p); await reload(); flash("Profil kaydedildi."); }}>
            <label className="field"><span>Hitap</span><input type="text" value={p.display_name} onChange={(e) => setP({ ...p, display_name: e.target.value })} /></label>
            <label className="field"><span>Hedef</span><input type="text" value={p.goal} onChange={(e) => setP({ ...p, goal: e.target.value })} /></label>
            <label className="field"><span>İlgi alanları</span><input type="text" value={p.interests} onChange={(e) => setP({ ...p, interests: e.target.value })} /></label>
            <div className="field"><span>Günlük süre</span>
              <div className="choices">{[10, 15, 20, 30, 45].map((m) => <button type="button" key={m} className={`choice ${p.daily_minutes === m ? "on" : ""}`} onClick={() => setP({ ...p, daily_minutes: m })}>{m} dk</button>)}</div>
            </div>
            <label className="row field"><input type="checkbox" checked={p.explain_in_english} onChange={(e) => setP({ ...p, explain_in_english: e.target.checked })} /> Açıklamaları da İngilizce yap</label>
            <div className="field"><span>Seviyeler</span>
              <small style={{ marginTop: 0, marginBottom: 8 }}>Koç derslerde günceller. Yanlış bulursan buradan düzeltebilirsin.</small>
              <div className="levels">
                {SKILLS.map((s) => (
                  <label key={s} className="small">{SKILL_TR[s]}
                    <select value={p.levels[s] || ""} onChange={(e) => setP({ ...p, levels: { ...p.levels, [s]: e.target.value } })}>
                      <option value="">Bilinmiyor</option>{LEVELS.map((l) => <option key={l}>{l}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </div>
            <button className="btn">Profili kaydet</button>
          </form>
        </>
      )}

      <h2>Yedek</h2>
      <div className="panel">
        <p className="muted" style={{ marginTop: 0 }}>Hafızan yalnızca bu tarayıcıda duruyor. Tarayıcı verilerini temizlersen silinir; düzenli yedek almanı öneririm. Yedeği başka bir bilgisayara ya da telefona da yükleyebilirsin.</p>
        <div className="row">
          <button className="btn" onClick={async () => download(`english-coach-${stamp}.json`, JSON.stringify(await exportBackup(), null, 1), "application/json")}>Yedeği indir</button>
          <button className="btn quiet" onClick={() => fileRef.current?.click()}>Yedekten geri yükle</button>
          <button className="btn quiet" onClick={async () => download(`ogrenme-gunlugu-${stamp}.csv`, await exportLogCsv(), "text/csv")}>Öğrenme günlüğü (CSV)</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = ""; }} />
        </div>
      </div>

      <h2>Sıfırla</h2>
      <div className="panel">
        <p className="muted" style={{ marginTop: 0 }}>Bu tarayıcıdaki tüm seansları, kelimeleri, hataları ve ayarları siler. Geri alınamaz.</p>
        <button className="btn danger" onClick={async () => {
          if (!confirm("Bu tarayıcıdaki tüm veriler silinsin mi? Bu işlem geri alınamaz.")) return;
          await wipeAll(); await reload(); location.hash = "#/welcome";
        }}>Tüm verileri sil</button>
      </div>

      <p className="small muted" style={{ marginTop: 32 }}>
        English Coach açık kaynaklıdır: <a href="https://github.com/platongoktug/english-coach" target="_blank" rel="noreferrer">GitHub</a>. Telaffuz: CMU Pronouncing Dictionary. Seviye listesi: CEFR-J Wordlist 1.5 (Tono Laboratory, TUFS). Aralıklı tekrar: FSRS.
      </p>
    </div>
  );
}
