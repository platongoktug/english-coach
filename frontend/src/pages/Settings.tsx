import { useEffect, useRef, useState } from "react";
import { api, getToken, setToken, SKILL_TR, type Profile } from "../api";
import { useApp } from "../context";

const PROVIDERS: Record<string, string> = {
  mock: "Demo (anahtarsız, hazır cevaplar)",
  gemini: "Google Gemini",
  anthropic: "Anthropic Claude",
  openai: "OpenAI uyumlu (Ollama, LM Studio…)",
};
const FEATURES: Record<string, string> = {
  pronunciation_dict: "Telaffuz sözlüğü (CMUdict)",
  cefr_wordlist: "CEFR kelime listesi (CEFR-J)",
  example_sentences: "Örnek cümleler (Tatoeba)",
  grammar_checker: "Dil bilgisi denetimi (LanguageTool)",
  server_stt: "Sunucuda konuşma tanıma (faster-whisper)",
  server_tts: "Sunucuda seslendirme (Piper)",
};

export default function Settings() {
  const { meta, profile, reload, setProfile } = useApp();
  const [p, setP] = useState<Profile | null>(profile);
  const [provider, setProvider] = useState(meta?.llm.provider || "mock");
  const [model, setModel] = useState(meta?.llm.model || "");
  const [token, setTok] = useState(getToken());
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setP(profile); }, [profile]);
  useEffect(() => { if (meta) { setProvider(meta.llm.provider); setModel(meta.llm.model); } }, [meta]);

  const flash = (m: string) => { setMsg(m); setErr(""); setTimeout(() => setMsg(""), 2500); };

  async function saveProfile() {
    if (!p) return;
    try {
      const r = await api<Profile>("/profile", { method: "PUT", body: p });
      setProfile(r);
      flash("Profil kaydedildi.");
    } catch (e) { setErr((e as Error).message); }
  }
  async function saveModel() {
    try {
      await api("/settings", { method: "PUT", body: { llm_provider: provider, llm_model: model.trim() || null } });
      await reload();
      flash("Model ayarı kaydedildi.");
    } catch (e) { setErr((e as Error).message); }
  }
  async function download(path: string, name: string) {
    try {
      const blob = await api<Blob>(path);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob instanceof Blob ? blob : new Blob([JSON.stringify(blob)]));
      a.download = name;
      a.click();
    } catch (e) { setErr((e as Error).message); }
  }
  async function restore(f: File) {
    if (!confirm("Yedek geri yüklensin mi? Şu anki tüm veriler yedektekiyle değiştirilir.")) return;
    const form = new FormData();
    form.append("file", f);
    try {
      const r = await api<{ sessions: number; words: number }>("/import", { form });
      await reload();
      flash(`Geri yüklendi: ${r.sessions} seans, ${r.words} kelime.`);
    } catch (e) { setErr((e as Error).message); }
  }

  return (
    <div>
      <h1>Ayarlar</h1>
      {msg && <div className="notice">{msg}</div>}
      {err && <div className="alert">{err}</div>}

      {meta && (
        <>
          <h2>Koçun modeli</h2>
          <div className="card">
            <label className="field"><span>Sağlayıcı</span>
              <select value={provider} onChange={(e) => { setProvider(e.target.value); setModel(meta.llm.defaults[e.target.value] || ""); }}>
                {Object.entries(PROVIDERS).map(([k, v]) => (
                  <option key={k} value={k}>{v}{k !== "mock" && !meta.llm.available[k] ? " — anahtar yok" : ""}</option>
                ))}
              </select>
            </label>
            {provider !== "mock" && (
              <label className="field"><span>Model adı</span>
                <input type="text" value={model} onChange={(e) => setModel(e.target.value)} placeholder={meta.llm.defaults[provider]} /></label>
            )}
            {provider !== "mock" && !meta.llm.available[provider] && (
              <p className="muted small">API anahtarları güvenlik için yalnızca sunucudaki <code>.env</code> dosyasından okunur (ör. <code>GEMINI_API_KEY</code>). Anahtarı ekleyip sunucuyu yeniden başlat.</p>
            )}
            <button className="btn" onClick={saveModel}>Kaydet</button>
          </div>
        </>
      )}

      {p && (
        <>
          <h2>Profil</h2>
          <div className="card">
            <label className="field"><span>Hitap</span><input type="text" value={p.display_name} onChange={(e) => setP({ ...p, display_name: e.target.value })} /></label>
            <label className="field"><span>Hedef</span><input type="text" value={p.goal} onChange={(e) => setP({ ...p, goal: e.target.value })} /></label>
            <label className="field"><span>İlgi alanları</span><input type="text" value={p.interests} onChange={(e) => setP({ ...p, interests: e.target.value })} /></label>
            <label className="field"><span>Günlük süre: {p.daily_minutes} dk</span>
              <input type="range" min={5} max={60} step={5} value={p.daily_minutes} onChange={(e) => setP({ ...p, daily_minutes: +e.target.value })} style={{ width: "100%" }} /></label>
            <label className="row" style={{ margin: "12px 0" }}>
              <input type="checkbox" checked={p.explain_in_english} onChange={(e) => setP({ ...p, explain_in_english: e.target.checked })} />
              Açıklamaları da İngilizce yap
            </label>
            {meta && (
              <div className="field"><span className="muted small">Seviyeler (koç günceller; istersen elle düzelt)</span>
                <div className="grid grid-3" style={{ marginTop: 6 }}>
                  {meta.skills.map((s) => (
                    <label key={s} className="small">{SKILL_TR[s]}
                      <select value={p.levels[s] || ""} onChange={(e) => setP({ ...p, levels: { ...p.levels, [s]: e.target.value } })}>
                        <option value="">—</option>
                        {meta.levels.map((l) => <option key={l}>{l}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <button className="btn" onClick={saveProfile}>Profili kaydet</button>
          </div>
        </>
      )}

      {meta && (
        <>
          <h2>Ek özellikler</h2>
          <div className="card">
            {Object.entries(FEATURES).map(([k, v]) => (
              <div key={k} className="row" style={{ margin: "6px 0" }}>
                <span>{v}</span><span className="spacer" />
                <span className={`tag ${meta.features[k] ? "good" : ""}`}>{meta.features[k] ? "açık" : "kapalı"}</span>
              </div>
            ))}
            <p className="muted small" style={{ marginBottom: 0 }}>Kapalı olanlar README'deki adımlarla açılır. Sunucu konuşma tanıma kapalıysa tarayıcının kendi tanıması kullanılır.</p>
          </div>
        </>
      )}

      <h2>Yedek</h2>
      <div className="card">
        <p className="muted small" style={{ marginTop: 0 }}>Tüm hafıza (seanslar, kelimeler, hatalar, seviyeler) tek dosyada.</p>
        <div className="row">
          <button className="btn secondary" onClick={() => download("/export", "english-coach-backup.json")}>Yedeği indir</button>
          <button className="btn secondary" onClick={() => download("/export/log.csv", "learning-log.csv")}>Öğrenme günlüğü (CSV)</button>
          <button className="btn secondary" onClick={() => fileRef.current?.click()}>Yedekten geri yükle</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
        </div>
      </div>

      <h2>Erişim anahtarı</h2>
      <div className="card">
        <p className="muted small" style={{ marginTop: 0 }}>Sunucuda <code>APP_TOKEN</code> tanımlıysa buraya gir. Bu cihazda saklanır.</p>
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <input type="password" value={token} onChange={(e) => setTok(e.target.value)} />
          <button className="btn" onClick={() => { setToken(token.trim()); reload(); flash("Anahtar kaydedildi."); }}>Kaydet</button>
        </div>
      </div>
      <p className="muted small" style={{ marginTop: 24 }}>
        English Coach · açık kaynak. Telaffuz: CMU Pronouncing Dictionary. Seviye listesi: CEFR-J Wordlist 1.5 (Tono Lab, TUFS). Örnek cümleler: Tatoeba (CC BY 2.0 FR). Aralıklı tekrar: FSRS.
      </p>
    </div>
  );
}
