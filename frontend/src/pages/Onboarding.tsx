import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Profile } from "../api";
import { useApp } from "../context";

const GOALS = ["İş ve mülakat", "Günlük konuşma", "Turizm ve misafir ağırlama", "Okul / Erasmus", "Sınav", "Seyahat"];
const LEVELS = ["Bilmiyorum", "A1", "A2", "B1", "B2", "C1"];

export default function Onboarding() {
  const { profile, setProfile } = useApp();
  const nav = useNavigate();
  const [name, setName] = useState(profile?.display_name || "");
  const [goals, setGoals] = useState<string[]>([]);
  const [goalText, setGoalText] = useState("");
  const [minutes, setMinutes] = useState(15);
  const [level, setLevel] = useState("Bilmiyorum");
  const [interests, setInterests] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const toggle = (g: string) => setGoals((xs) => (xs.includes(g) ? xs.filter((x) => x !== g) : [...xs, g]));

  async function save(thenPlacement: boolean) {
    const goal = [...goals, goalText.trim()].filter(Boolean).join(", ");
    if (!goal) { setErr("En az bir hedef seç ya da yaz."); return; }
    setBusy(true);
    try {
      const p = await api<Profile>("/profile", {
        method: "PUT",
        body: { display_name: name.trim(), goal, daily_minutes: minutes, self_level: level === "Bilmiyorum" ? "" : level, interests: interests.trim() },
      });
      setProfile(p);
      if (thenPlacement) {
        const s = await api<{ id: number }>("/sessions", { body: { mode: "placement" } });
        nav(`/session/${s.id}`);
      } else nav("/");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1>Hoş geldin 👋</h1>
      <p className="muted">Koçun her derste seni hatırlar: seviyeni, kelimelerini, sık yaptığın hataları. Önce seni biraz tanıyalım.</p>
      <div className="card">
        <label className="field"><span>Sana nasıl hitap edelim? (isteğe bağlı, takma ad olabilir)</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
        <div className="field"><span className="muted small">İngilizceyi ne için istiyorsun?</span>
          <div className="chips" style={{ marginTop: 6 }}>
            {GOALS.map((g) => <button key={g} className={`chip ${goals.includes(g) ? "on" : ""}`} onClick={() => toggle(g)}>{g}</button>)}
          </div>
          <input type="text" style={{ marginTop: 8 }} placeholder="Başka bir şey… (ör. finans stajı mülakatı)" value={goalText} onChange={(e) => setGoalText(e.target.value)} maxLength={120} />
        </div>
        <label className="field"><span>Günde kaç dakika ayırabilirsin? <b>{minutes} dk</b></span>
          <input type="range" min={5} max={60} step={5} value={minutes} onChange={(e) => setMinutes(+e.target.value)} style={{ width: "100%" }} /></label>
        <div className="field"><span className="muted small">Kendini hangi seviyede görüyorsun?</span>
          <div className="chips" style={{ marginTop: 6 }}>
            {LEVELS.map((l) => <button key={l} className={`chip ${level === l ? "on" : ""}`} onClick={() => setLevel(l)}>{l}</button>)}
          </div>
        </div>
        <label className="field"><span>İlgi alanların (örnek cümleler bunlardan seçilir)</span>
          <input type="text" placeholder="ör. finans, futbol, teknoloji, denizcilik" value={interests} onChange={(e) => setInterests(e.target.value)} maxLength={300} /></label>
        <p className="muted small">Ad-soyad, telefon, adres gibi kişisel bilgileri yazmana gerek yok.</p>
        {err && <div className="alert">{err}</div>}
        <div className="grid grid-2" style={{ marginTop: 12 }}>
          <button className="btn" disabled={busy} onClick={() => save(true)}>Seviye tespitiyle başla</button>
          <button className="btn secondary" disabled={busy} onClick={() => save(false)}>Şimdilik atla</button>
        </div>
      </div>
    </div>
  );
}
