import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { rateWord, reviewQueue } from "../core/service";
import type { Word } from "../core/types";
import { speak } from "../speech";
import { useApp } from "../store";
import { dueLabel } from "../util";

const BUTTONS = [
  { r: 1, label: "Bilemedim" },
  { r: 2, label: "Zorlandım" },
  { r: 3, label: "Bildim" },
  { r: 4, label: "Çok kolay" },
];

export default function Review() {
  const { reload } = useApp();
  const [queue, setQueue] = useState<Word[] | null>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [done, setDone] = useState(0);

  const load = useCallback(() => { setI(0); setShown(false); reviewQueue(100).then(setQueue); }, []);
  useEffect(load, [load]);

  const rate = useCallback(async (r: number) => {
    if (!queue || i >= queue.length) return;
    const updated = await rateWord(queue[i].id, r);
    setDone((d) => d + 1);
    // a card that comes back within 20 minutes goes to the end of today's pile
    if (Date.parse(updated.due) - Date.now() < 20 * 60 * 1000) setQueue((q) => (q ? [...q, updated] : q));
    setI((x) => x + 1);
    setShown(false);
    reload();
  }, [queue, i, reload]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === " ") { e.preventDefault(); setShown(true); }
      if (shown && ["1", "2", "3", "4"].includes(e.key)) rate(Number(e.key));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, rate]);

  if (!queue) return <div className="center"><div className="spinner" /></div>;

  if (i >= queue.length) {
    return (
      <div className="page narrow">
        <h1>Tekrar</h1>
        <div className="panel" style={{ marginTop: 20, textAlign: "center", padding: 40 }}>
          <h2 style={{ marginTop: 0 }}>{done ? `${done} kartı tekrar ettin` : "Şu an tekrar bekleyen kart yok"}</h2>
          <p className="muted">Kartlar FSRS algoritmasıyla, tam unutmak üzereyken geri gelir. Yeni kelimeler derslerde eklenir.</p>
          <div className="row" style={{ justifyContent: "center" }}>
            <Link className="btn" to="/learn">Derse geç</Link>
            <Link className="btn quiet" to="/words">Kelimelerime bak</Link>
          </div>
        </div>
      </div>
    );
  }

  const w = queue[i];
  return (
    <div className="page narrow">
      <div className="row">
        <h1 style={{ margin: 0 }}>Tekrar</h1>
        <span className="spacer" />
        <span className="muted">{i + 1} / {queue.length}</span>
        <button className={`choice ${reverse ? "on" : ""}`} onClick={() => { setReverse((r) => !r); setShown(false); }}>Türkçeden sor</button>
      </div>

      <div className="flash" style={{ marginTop: 20 }}>
        <div>
          <div className="term">{reverse ? w.meaning_tr || w.term : w.term}</div>
          {!reverse && <button className="btn text" onClick={() => speak(w.term)}>🔊 Dinle</button>}
          {shown ? (
            <div style={{ marginTop: 16 }}>
              <div className="meaning">{reverse ? w.term : w.meaning_tr || "Türkçesi eklenmemiş"}</div>
              {w.example && <p className="muted" style={{ marginTop: 8 }}>“{w.example}”</p>}
              <div className="row" style={{ justifyContent: "center" }}>
                {w.cefr && <span className="tag">{w.cefr}</span>}
                {w.lapses > 0 && <span className="tag warn">{w.lapses} kez unutuldu</span>}
              </div>
            </div>
          ) : (
            <div style={{ marginTop: 20 }}>
              <p className="muted">Önce aklından cevabı söyle, sonra kontrol et.</p>
              <button className="btn" onClick={() => setShown(true)}>Cevabı göster</button>
              <div className="hint"><kbd>Boşluk</kbd> da açar</div>
            </div>
          )}
        </div>
      </div>

      {shown && (
        <>
          <div className="ratings">
            {BUTTONS.map((b) => (
              <button key={b.r} className={`r${b.r}`} onClick={() => rate(b.r)}>
                {b.label}
                {w.intervals && <small>{dueLabel(w.intervals[String(b.r)])} sonra</small>}
              </button>
            ))}
          </div>
          <div className="hint" style={{ textAlign: "center" }}>Klavyeden <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd> ile de seçebilirsin.</div>
        </>
      )}
    </div>
  );
}
