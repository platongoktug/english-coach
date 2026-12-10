import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, type Scenario, type SessionT } from "../api";
import { useApp } from "../context";

const CATS: Record<string, string> = { all: "Hepsi", interview: "Mülakat", work: "İş", daily: "Günlük", travel: "Seyahat", school: "Okul" };

export default function Learn() {
  const { meta } = useApp();
  const nav = useNavigate();
  const [picking, setPicking] = useState<string | null>(null);
  const [cat, setCat] = useState("all");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [history, setHistory] = useState<SessionT[]>([]);

  useEffect(() => { api<SessionT[]>("/sessions?limit=20").then(setHistory).catch(() => {}); }, []);
  if (!meta) return null;

  async function start(mode: string, scenario?: Scenario) {
    setBusy(true);
    setErr("");
    try {
      const s = await api<SessionT>("/sessions", { body: { mode, scenario_id: scenario?.id, topic: topic.trim() } });
      nav(`/session/${s.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const mode = picking ? meta.modes.find((m) => m.id === picking) : null;
  const scenarios = meta.scenarios.filter((s) => cat === "all" || s.category === cat);

  return (
    <div>
      <h1>Öğren</h1>
      {err && <div className="alert">{err}</div>}
      {!mode && (
        <div className="grid">
          {meta.modes.map((m) => (
            <button key={m.id} className="card mode-card" onClick={() => (m.id === "placement" ? start(m.id) : setPicking(m.id))} disabled={busy}>
              <span className="ico">{m.icon}</span>
              <span><h3>{m.title}</h3><span className="muted small">{m.desc}</span></span>
            </button>
          ))}
        </div>
      )}

      {mode && (
        <div>
          <button className="btn ghost" onClick={() => setPicking(null)}>← Modlar</button>
          <h2>{mode.icon} {mode.title}</h2>
          {mode.id === "roleplay" ? (
            <>
              <div className="chips" style={{ marginBottom: 12 }}>
                {Object.entries(CATS).map(([k, v]) => <button key={k} className={`chip ${cat === k ? "on" : ""}`} onClick={() => setCat(k)}>{v}</button>)}
              </div>
              <div className="grid">
                {scenarios.map((s) => (
                  <button key={s.id} className="card mode-card" disabled={busy} onClick={() => start("roleplay", s)}>
                    <span style={{ flex: 1 }}>
                      <span className="row"><h3 style={{ margin: 0 }}>{s.title}</h3><span className="spacer" /><span className="tag">{s.level}</span></span>
                      <span className="muted small">{s.learner_role}</span>
                    </span>
                  </button>
                ))}
                <button className="card mode-card" disabled={busy} onClick={() => start("roleplay")}>
                  <span><h3>🎲 Koç seçsin</h3><span className="muted small">Hedefine göre 3 senaryo önerir.</span></span>
                </button>
              </div>
            </>
          ) : (
            <div className="card">
              <p className="muted" style={{ marginTop: 0 }}>{mode.desc}</p>
              {["daily", "grammar", "freechat", "listening", "writing"].includes(mode.id) && (
                <label className="field"><span>Konu (isteğe bağlı)</span>
                  <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200}
                    placeholder={mode.id === "grammar" ? "ör. present perfect vs past simple" : mode.id === "writing" ? "ör. staj başvurusu e-postası" : "ör. bankacılık, turizm"} />
                </label>
              )}
              <button className="btn block" disabled={busy} onClick={() => start(mode.id)}>{busy ? "Koç hazırlanıyor…" : "Seansı başlat"}</button>
            </div>
          )}
        </div>
      )}

      {!mode && history.length > 0 && (
        <>
          <h2>Geçmiş seanslar</h2>
          <div className="list">
            {history.map((s) => (
              <Link key={s.id} to={`/session/${s.id}`} className="list-item" style={{ textDecoration: "none" }}>
                <span>{meta.modes.find((m) => m.id === s.mode)?.icon}</span>
                <span style={{ flex: 1 }}>
                  <b>{meta.modes.find((m) => m.id === s.mode)?.title}</b>
                  {s.scenario_id && <span className="muted small"> · {meta.scenarios.find((x) => x.id === s.scenario_id)?.title}</span>}
                  <div className="muted small">{new Date(s.started_at).toLocaleString("tr-TR", { dateStyle: "medium", timeStyle: "short" })}</div>
                </span>
                {s.ended_at ? (s.score ? <span className="tag good">{s.score}/5</span> : <span className="tag">bitti</span>) : <span className="tag warn">açık</span>}
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
