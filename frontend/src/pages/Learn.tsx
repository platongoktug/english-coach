import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MODES, SCENARIOS, scenario as findScenario } from "../core/content";
import { startSession } from "../core/engine";
import { listSessions } from "../core/service";
import type { Mode, SessionT } from "../core/types";
import { useApp } from "../store";
import { fmtDate } from "../util";

const CATS: Record<string, string> = { all: "Hepsi", interview: "Mülakat", work: "İş", daily: "Günlük", travel: "Seyahat", school: "Okul" };
const TOPIC_HINT: Record<string, string> = {
  daily: "ör. bankacılık, otelcilik", grammar: "ör. present perfect ile past simple farkı", writing: "ör. staj başvurusu e-postası",
  freechat: "ör. Fethiye'de bir hafta sonu", listening: "ör. havalimanı anonsları",
};

export default function Learn() {
  const { reload } = useApp();
  const nav = useNavigate();
  const [picked, setPicked] = useState<Mode | null>(null);
  const [cat, setCat] = useState("all");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [history, setHistory] = useState<SessionT[]>([]);
  useEffect(() => { listSessions(15).then(setHistory); }, []);

  async function start(mode: string, scenarioId: string | null = null) {
    setBusy(true);
    setErr("");
    try {
      const s = await startSession(mode, scenarioId, topic.trim());
      await reload();
      nav(`/session/${s.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  if (picked) {
    const list = SCENARIOS.filter((s) => cat === "all" || s.category === cat);
    return (
      <div className="page">
        <button className="btn text" onClick={() => { setPicked(null); setTopic(""); }}>‹ Tüm dersler</button>
        <h1 style={{ marginTop: 8 }}>{picked.icon} {picked.title}</h1>
        <p className="lede">{picked.desc}</p>
        {err && <div className="alert">{err}</div>}
        {picked.id === "roleplay" ? (
          <>
            <div className="choices" style={{ margin: "20px 0" }}>
              {Object.entries(CATS).map(([k, v]) => <button key={k} className={`choice ${cat === k ? "on" : ""}`} onClick={() => setCat(k)}>{v}</button>)}
            </div>
            <div className="scenario-list">
              {list.map((s) => (
                <button key={s.id} className="mode" style={{ gridTemplateColumns: "1fr" }} disabled={busy} onClick={() => start("roleplay", s.id)}>
                  <div className="row"><h3 style={{ margin: 0 }}>{s.title}</h3><span className="spacer" /><span className="tag">{s.level}</span></div>
                  <p>{s.learner_role}</p>
                </button>
              ))}
              <button className="mode" style={{ gridTemplateColumns: "1fr" }} disabled={busy} onClick={() => start("roleplay")}>
                <h3 style={{ margin: 0 }}>Koç seçsin</h3><p>Hedefine uyan üç senaryo önerir, sen birini seçersin.</p>
              </button>
            </div>
          </>
        ) : (
          <div className="panel" style={{ maxWidth: 560, marginTop: 20 }}>
            {TOPIC_HINT[picked.id] && (
              <label className="field"><span>Konu</span>
                <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} placeholder={TOPIC_HINT[picked.id]} />
                <small>Boş bırakırsan koç seviyene ve hedefine göre seçer.</small>
              </label>
            )}
            <button className="btn big" disabled={busy} onClick={() => start(picked.id)}>{busy ? "Koç hazırlanıyor…" : "Seansı başlat"}</button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <h1>Dersler</h1>
      <p className="lede">Her ders hafızana kaydedilir: hatalar, yeni kelimeler ve ilerlemen bir sonraki derse taşınır.</p>
      {err && <div className="alert">{err}</div>}
      <div className="mode-grid" style={{ marginTop: 24 }}>
        {MODES.map((m) => (
          <button key={m.id} className="mode" disabled={busy} onClick={() => (m.id === "placement" ? start(m.id) : setPicked(m))}>
            <span className="ico" aria-hidden>{m.icon}</span>
            <span><h3>{m.title}</h3><p>{m.desc}</p></span>
          </button>
        ))}
      </div>
      {history.length > 0 && (
        <>
          <h2>Son seanslar</h2>
          <div className="history">
            {history.map((s) => {
              const m = MODES.find((x) => x.id === s.mode);
              return (
                <Link key={s.id} to={`/session/${s.id}`}>
                  <span aria-hidden>{m?.icon}</span>
                  <span>
                    <b>{m?.title}</b>{s.scenario_id && <span className="muted"> · {findScenario(s.scenario_id)?.title}</span>}
                    <div className="small muted">{fmtDate(s.started_at, true)}</div>
                  </span>
                  {s.ended_at ? (s.score ? <span className="tag good">{s.score}/5</span> : <span className="tag">bitti</span>) : <span className="tag warn">yarım</span>}
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
