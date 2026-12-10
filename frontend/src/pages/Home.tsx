import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, SKILL_TR, type Progress, type SessionT } from "../api";
import { useApp } from "../context";

function suggest(levels: Record<string, string>, due: number, last?: SessionT): { mode: string; why: string } {
  if (!Object.keys(levels).length) return { mode: "placement", why: "Seviyeni henüz bilmiyoruz; 5 dakikalık bir test planı netleştirir." };
  if (last?.mode === "daily") return { mode: "roleplay", why: "Dün ders yaptık; bugün öğrendiğini konuşarak kullan." };
  if (last?.mode === "roleplay") return { mode: "writing", why: "Konuşmadan sonra yazma, hataları kalıcı düzeltir." };
  if (due > 15) return { mode: "daily", why: "Birikmiş kelimeleri dersin ısınma bölümünde de çalışacağız." };
  return { mode: "daily", why: "15 dakikalık günlük ders: tekrar + yeni konu + mini konuşma." };
}

export default function Home() {
  const { meta, profile } = useApp();
  const nav = useNavigate();
  const [prog, setProg] = useState<Progress | null>(null);
  const [sessions, setSessions] = useState<SessionT[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    api<Progress>("/progress?days=14").then(setProg).catch((e) => setErr(e.message));
    api<SessionT[]>("/sessions?limit=5").then(setSessions).catch(() => {});
  }, []);

  if (!meta || !profile) return null;
  const due = prog?.totals.words_due ?? 0;
  const lastDone = sessions.find((s) => s.ended_at);
  const open = sessions.find((s) => !s.ended_at);
  const s = suggest(profile.levels, due, lastDone);
  const mode = meta.modes.find((m) => m.id === s.mode)!;
  const weak = (prog?.error_trend || []).filter((e) => e.last_14_days > 0).slice(0, 3);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";

  async function start(modeId: string) {
    setBusy(true);
    try {
      const r = await api<SessionT>("/sessions", { body: { mode: modeId } });
      nav(`/session/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <h1>{hello}{profile.display_name ? `, ${profile.display_name}` : ""} 👋</h1>
      <p className="muted">{prog?.streak_days ? `🔥 ${prog.streak_days} gündür üst üste çalışıyorsun.` : "Bugün ilk adımı atalım."}</p>
      {err && <div className="alert">{err}</div>}
      {meta.llm.provider === "mock" && (
        <div className="notice">Demo modundasın: koç hazır cevaplarla çalışıyor. Gerçek koç için <Link to="/settings">Ayarlar</Link>'dan bir model seç.</div>
      )}

      {open && (
        <div className="card">
          <div className="row"><div><h3>Yarım kalan seans</h3><span className="muted small">{meta.modes.find((m) => m.id === open.mode)?.title}</span></div>
            <span className="spacer" /><Link className="btn secondary" to={`/session/${open.id}`}>Devam et</Link></div>
        </div>
      )}

      <div className="card hero" style={{ marginTop: 12 }}>
        <span className="muted small">Bugün için öneri</span>
        <h2 style={{ margin: "4px 0" }}>{mode.icon} {mode.title}</h2>
        <p className="muted" style={{ marginTop: 0 }}>{s.why}</p>
        <button className="btn" disabled={busy} onClick={() => start(s.mode)}>{busy ? "Hazırlanıyor…" : "Başla"}</button>
      </div>

      <div className="grid grid-2" style={{ marginTop: 12 }}>
        <Link to="/review" className="card stat" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="num">{due}</div>
          <div className="lbl">tekrar zamanı gelen kelime {due > 0 ? "→" : "✓"}</div>
        </Link>
        <Link to="/words" className="card stat" style={{ textDecoration: "none", color: "inherit" }}>
          <div className="num">{prog?.totals.words ?? 0}</div>
          <div className="lbl">kelime kartı</div>
        </Link>
      </div>

      {lastDone?.next_task && (
        <div className="card" style={{ marginTop: 12 }}>
          <h3>📝 Bugünkü mini görev</h3>
          <p style={{ margin: 0 }}>{lastDone.next_task}</p>
        </div>
      )}

      {weak.length > 0 && (
        <>
          <h2>Gözümüz üstünde</h2>
          <div className="card">
            {weak.map((w) => (
              <div key={w.code} className="row" style={{ margin: "6px 0" }}>
                <span>{w.label}</span><span className="spacer" />
                <span className={`tag ${w.last_14_days < w.previous_14_days ? "good" : w.last_14_days > w.previous_14_days ? "bad" : ""}`}>
                  {w.previous_14_days} → {w.last_14_days}
                </span>
              </div>
            ))}
            <p className="muted small" style={{ marginBottom: 0 }}>Son 14 gün, bir önceki 14 günle karşılaştırma. Koç derslerde bunlara odaklanır.</p>
          </div>
        </>
      )}

      {Object.keys(profile.levels).length > 0 && (
        <>
          <h2>Seviyen</h2>
          <div className="levels">
            {Object.entries(profile.levels).map(([k, v]) => (
              <div key={k} className="level-box"><b>{v}</b><span className="small muted">{SKILL_TR[k] || k}</span></div>
            ))}
          </div>
          <p className="muted small">Tahmini seviyedir, resmî bir sınavın yerine geçmez.</p>
        </>
      )}
    </div>
  );
}
