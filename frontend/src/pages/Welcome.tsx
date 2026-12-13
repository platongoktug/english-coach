import { useState } from "react";
import { useNavigate } from "react-router-dom";
import ModelSetup from "../components/ModelSetup";
import { startSession } from "../core/engine";
import { saveProfile } from "../core/service";
import { saveSettings } from "../core/settings";
import { useApp } from "../store";

const GOALS = ["İş ve mülakat", "Günlük konuşma", "Turizm ve misafir ağırlama", "Okul ve Erasmus", "Sınav", "Seyahat"];
const LEVELS = ["Bilmiyorum", "A1", "A2", "B1", "B2", "C1"];

export default function Welcome() {
  const { profile, settings, reload } = useApp();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(profile?.display_name || "");
  const [goals, setGoals] = useState<string[]>([]);
  const [goalText, setGoalText] = useState("");
  const [minutes, setMinutes] = useState(15);
  const [level, setLevel] = useState("Bilmiyorum");
  const [interests, setInterests] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const goal = [...goals, goalText.trim()].filter(Boolean).join(", ");

  async function finish(placement: boolean) {
    setBusy(true);
    setErr("");
    try {
      await saveProfile({ display_name: name.trim(), goal, daily_minutes: minutes, self_level: level === "Bilmiyorum" ? "" : level, interests: interests.trim() });
      await reload();
      if (placement) {
        const s = await startSession("placement", null, "quick");
        nav(`/session/${s.id}`);
      } else nav("/");
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="welcome">
      <div className="steps" aria-label={`Adım ${step + 1} / 3`}>{[0, 1, 2].map((i) => <i key={i} className={i <= step ? "on" : ""} />)}</div>

      {step === 0 && (
        <>
          <h1>Seni hatırlayan bir İngilizce koçu</h1>
          <p className="lede">Her derste seviyeni, öğrendiğin kelimeleri ve sık yaptığın hataları hatırlar; bir sonraki dersi ona göre kurar. Önce ne için çalıştığını öğrenelim.</p>
          <label className="field"><span>Sana nasıl hitap edelim?</span>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Takma ad da olur" /></label>
          <div className="field"><span>İngilizceyi ne için istiyorsun?</span>
            <div className="choices">
              {GOALS.map((g) => <button key={g} className={`choice ${goals.includes(g) ? "on" : ""}`} onClick={() => setGoals((xs) => (xs.includes(g) ? xs.filter((x) => x !== g) : [...xs, g]))}>{g}</button>)}
            </div>
          </div>
          <label className="field"><span>Daha somut bir hedefin var mı?</span>
            <input type="text" value={goalText} onChange={(e) => setGoalText(e.target.value)} maxLength={120} placeholder="ör. finans stajı mülakatı, otelde misafir karşılama" /></label>
          <button className="btn big" disabled={!goal} onClick={() => setStep(1)}>Devam et</button>
        </>
      )}

      {step === 1 && (
        <>
          <h1>Ne kadar zamanın var?</h1>
          <p className="lede">Dersleri bu süreye göre bölüyoruz. İstediğin zaman Ayarlar'dan değiştirebilirsin.</p>
          <div className="field"><span>Günde {minutes} dakika</span>
            <div className="choices">{[10, 15, 20, 30, 45].map((m) => <button key={m} className={`choice ${minutes === m ? "on" : ""}`} onClick={() => setMinutes(m)}>{m} dk</button>)}</div>
          </div>
          <div className="field"><span>Kendini hangi seviyede görüyorsun?</span>
            <div className="choices">{LEVELS.map((l) => <button key={l} className={`choice ${level === l ? "on" : ""}`} onClick={() => setLevel(l)}>{l}</button>)}</div>
            <small>Emin değilsen sorun değil; birazdan kısa bir seviye testi yapacağız.</small>
          </div>
          <label className="field"><span>İlgi alanların</span>
            <input type="text" value={interests} onChange={(e) => setInterests(e.target.value)} maxLength={300} placeholder="ör. finans, futbol, teknoloji, denizcilik" />
            <small>Örnek cümleler ve konuşma konuları bunlardan seçilir.</small></label>
          <div className="row"><button className="btn quiet" onClick={() => setStep(0)}>Geri</button><button className="btn big" onClick={() => setStep(2)}>Devam et</button></div>
        </>
      )}

      {step === 2 && settings && (
        <>
          <h1>Koçunu bağla</h1>
          <p className="lede">Koç bir yapay zekâ modeliyle çalışır. Kendi anahtarını bir kez girersin; ders sırasında konuşmalar doğrudan bu modele gider.</p>
          <div className="panel">
            <ModelSetup settings={settings} onSaved={() => reload()} />
          </div>
          {err && <div className="alert">{err}</div>}
          <div className="row" style={{ marginTop: 20 }}>
            <button className="btn quiet" onClick={() => setStep(1)}>Geri</button>
            <span className="spacer" />
            {settings.provider === "mock" ? (
              <button className="btn text" disabled={busy} onClick={async () => { await saveSettings({ provider: "mock" }); finish(false); }}>Şimdilik demo ile dene</button>
            ) : (
              <>
                <button className="btn quiet" disabled={busy} onClick={() => finish(false)}>Ana sayfaya geç</button>
                <button className="btn big" disabled={busy} onClick={() => finish(true)}>{busy ? "Koç hazırlanıyor…" : "Seviye testine başla"}</button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
