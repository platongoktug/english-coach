import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, dueLabel, type Word } from "../api";
import { useApp } from "../context";
import { speak } from "../speech";

const BUTTONS = [
  { r: 1, label: "Bilemedim" },
  { r: 2, label: "Zorlandım" },
  { r: 3, label: "Bildim" },
  { r: 4, label: "Çok kolay" },
];

export default function Review() {
  const { meta } = useApp();
  const [queue, setQueue] = useState<Word[] | null>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [done, setDone] = useState(0);
  const [err, setErr] = useState("");

  const load = () => {
    setI(0);
    setShown(false);
    api<Word[]>("/review/queue?limit=50").then(setQueue).catch((e) => setErr(e.message));
  };
  useEffect(load, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!queue || i >= queue.length) return;
      if (e.key === " ") { e.preventDefault(); setShown(true); }
      if (shown && ["1", "2", "3", "4"].includes(e.key)) rate(+e.key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function rate(r: number) {
    if (!queue) return;
    const w = queue[i];
    try {
      const updated = await api<Word>(`/review/${w.id}`, { body: { rating: r } });
      setDone((d) => d + 1);
      // "Again" words that come back within the session go to the end of the queue
      const soon = new Date(updated.due).getTime() - Date.now() < 20 * 60 * 1000;
      setQueue((q) => (q && soon ? [...q, updated] : q));
      setI((x) => x + 1);
      setShown(false);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  if (err) return <div className="alert">{err}</div>;
  if (!queue) return <div className="center-screen"><div className="spinner" /></div>;

  if (i >= queue.length) {
    return (
      <div className="center-screen">
        <div style={{ fontSize: 48 }}>🎉</div>
        <h2>{done ? `${done} kart tekrar edildi` : "Şu an tekrar edilecek kart yok"}</h2>
        <p className="muted">Kartlar FSRS algoritmasıyla, unutmak üzereyken geri gelir.</p>
        <div className="row">
          <button className="btn secondary" onClick={load}>Yenile</button>
          <Link className="btn" to="/learn">Derse geç</Link>
        </div>
      </div>
    );
  }

  const w = queue[i];
  const front = reverse ? w.meaning_tr || w.term : w.term;
  return (
    <div>
      <div className="row">
        <h1 style={{ margin: 0 }}>Tekrar</h1>
        <span className="spacer" />
        <span className="muted small">{i + 1} / {queue.length}</span>
        <button className={`chip ${reverse ? "on" : ""}`} onClick={() => { setReverse((r) => !r); setShown(false); }}>TR → EN</button>
      </div>
      <div className="card flash" style={{ marginTop: 12 }} onClick={() => setShown(true)}>
        <div className="term">{front}</div>
        {!reverse && <button className="btn ghost" onClick={(e) => { e.stopPropagation(); speak(w.term, { server: !!meta?.features.server_tts }); }}>🔊</button>}
        {!shown && (
          <>
            <span className="muted small">Önce kendin hatırlamaya çalış.</span>
            <button className="btn reveal" onClick={(e) => { e.stopPropagation(); setShown(true); }}>Cevabı göster</button>
          </>
        )}
        {shown && (
          <>
            <div style={{ fontSize: 20 }}>{reverse ? w.term : w.meaning_tr || "—"}</div>
            {w.example && <div className="muted">“{w.example}”</div>}
            <div className="row" style={{ justifyContent: "center" }}>
              {w.cefr && <span className="tag">{w.cefr}</span>}
              {w.lapses > 0 && <span className="tag warn">{w.lapses} kez unutuldu</span>}
            </div>
          </>
        )}
      </div>
      {shown && (
        <div className="ratings">
          {BUTTONS.map((b) => (
            <button key={b.r} className={`r${b.r}`} onClick={() => rate(b.r)}>
              {b.label}
              {w.intervals && <small>{dueLabel(w.intervals[String(b.r)])}</small>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
