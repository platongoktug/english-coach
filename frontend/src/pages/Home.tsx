import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { MODES, SKILLS, SKILL_TR } from "../core/content";
import { startSession } from "../core/engine";
import { listSessions, progress } from "../core/service";
import { localDay } from "../core/state";
import type { Progress, SessionT } from "../core/types";
import { useApp } from "../store";

function suggest(levels: Record<string, string>, last?: SessionT) {
  if (!Object.keys(levels).length) return { mode: "placement", why: "Seviyeni henüz bilmiyoruz. Beş dakikalık test, derslerin zorluğunu ayarlar." };
  if (last?.mode === "daily") return { mode: "roleplay", why: "Son derste öğrendiklerini bu kez konuşarak kullan." };
  if (last?.mode === "roleplay") return { mode: "writing", why: "Konuşmadan sonra yazmak, düzeltilen hataları kalıcı yapar." };
  return { mode: "daily", why: "Kelime tekrarı, yeni bir konu, alıştırma ve kısa bir konuşma." };
}

export default function Home() {
  const { profile, settings, reload } = useApp();
  const nav = useNavigate();
  const [prog, setProg] = useState<Progress | null>(null);
  const [sessions, setSessions] = useState<SessionT[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    progress(14).then(setProg);
    listSessions(10).then(setSessions);
  }, []);
  if (!profile || !prog) return null;

  const today = localDay(new Date().toISOString());
  const lastDone = sessions.find((s) => s.ended_at);
  const open = sessions.find((s) => !s.ended_at);
  const lessonToday = sessions.some((s) => s.ended_at && localDay(s.started_at) === today);
  const reviewedToday = (prog.activity.at(-1)?.reviews ?? 0) > 0;
  const due = prog.totals.words_due;
  const s = suggest(profile.levels, lastDone);
  const mode = MODES.find((m) => m.id === s.mode)!;
  const weak = prog.error_trend.filter((e) => e.last_14_days > 0).slice(0, 4);
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";

  async function start(id: string) {
    setBusy(true);
    setErr("");
    try {
      const r = await startSession(id);
      await reload();
      nav(`/session/${r.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <h1>{hello}{profile.display_name ? `, ${profile.display_name}` : ""}</h1>
      <p className="lede">{prog.streak_days > 1 ? `${prog.streak_days} gündür aralıksız çalışıyorsun. Bugünkü planın aşağıda.` : `Bugün için ${profile.daily_minutes} dakikalık bir plan hazırladım.`}</p>
      {settings?.provider === "mock" && (
        <div className="notice">Şu an demo modundasın: koç hazır cevaplarla çalışıyor. Gerçek ders için <Link to="/settings">Ayarlar</Link>'dan bir model bağla.</div>
      )}
      {err && <div className="alert">{err}</div>}

      <div className="home-grid">
        <section aria-labelledby="plan-h">
          <h2 id="plan-h" style={{ marginTop: 0 }}>Bugünün planı</h2>
          <ol className="plan">
            {open && (
              <li className="main">
                <div><h3>Yarım kalan seansa dön</h3><span className="muted small">{MODES.find((m) => m.id === open.mode)?.title}</span></div>
                <Link className="btn" to={`/session/${open.id}`}>Devam et</Link>
              </li>
            )}
            <li className={due === 0 && reviewedToday ? "done" : ""}>
              <div>
                <h3>Kelime tekrarı</h3>
                <span className="muted small">{due ? `${due} kelime unutulmak üzere.` : reviewedToday ? "Bugünün tekrarı bitti." : "Şu an tekrar bekleyen kelime yok."}</span>
              </div>
              {due > 0 && <Link className="btn quiet" to="/review">Tekrar et</Link>}
            </li>
            <li className={lessonToday ? "done" : open ? "" : "main"}>
              <div>
                <h3>{mode.icon} {mode.title}</h3>
                <span className="muted small">{s.why}</span>
              </div>
              <button className={`btn ${open ? "quiet" : ""}`} disabled={busy} onClick={() => start(s.mode)}>{busy ? "Hazırlanıyor…" : "Başla"}</button>
            </li>
            {lastDone?.next_task && (
              <li>
                <div><h3>Mini görev</h3><span className="muted small">{lastDone.next_task}</span></div>
              </li>
            )}
          </ol>
          <p className="small muted" style={{ marginTop: 12 }}>Başka bir şey mi çalışmak istiyorsun? <Link to="/learn">Tüm dersler</Link></p>
        </section>

        <aside>
          <div className="side-block">
            <h2 style={{ marginTop: 0 }}>Seviyen</h2>
            {Object.keys(profile.levels).length ? (
              <>
                <div className="levels">
                  {SKILLS.filter((k) => profile.levels[k]).map((k) => <div key={k} className="level"><b>{profile.levels[k]}</b><span>{SKILL_TR[k]}</span></div>)}
                </div>
                <p className="small muted" style={{ marginTop: 8 }}>Tahminidir, resmî bir sınavın yerine geçmez.</p>
              </>
            ) : <p className="muted">Seviye testinden sonra burada görünecek.</p>}
          </div>
          <div className="side-block">
            <h2>Gözümüz üstünde</h2>
            {weak.length ? (
              <div className="watch">
                {weak.map((w) => {
                  const better = w.last_14_days < w.previous_14_days;
                  return (
                    <div key={w.code} className="watch-row">
                      <span>{w.label}</span>
                      <span className={`tag ${better ? "good" : w.last_14_days > w.previous_14_days ? "red" : ""}`} title="Önceki 14 gün → son 14 gün">{w.previous_14_days} → {w.last_14_days}</span>
                    </div>
                  );
                })}
                <p className="small muted">Koç bu hata türlerini derslerde özellikle çalıştırır.</p>
              </div>
            ) : <p className="muted">Konuştukça en sık yaptığın hata türleri burada listelenecek.</p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
