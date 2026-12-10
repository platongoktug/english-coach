import { useEffect, useState } from "react";
import { api, type Pron, type Word } from "../api";
import { useApp } from "../context";
import { speak } from "../speech";

type Details = { word: Word; pronunciation: Pron | null; examples: { en: string; tr: string; source: string }[]; reviews: { rating: number; at: string }[] };
const FILTERS: Record<string, string> = { all: "Hepsi", due: "Tekrar zamanı", learning: "Öğreniliyor", mature: "Oturmuş" };

function WordModal({ id, onClose, onChanged }: { id: number; onClose: () => void; onChanged: () => void }) {
  const { meta } = useApp();
  const [d, setD] = useState<Details | null>(null);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ term: "", meaning_tr: "", example: "" });
  const [err, setErr] = useState("");

  useEffect(() => {
    api<Details>(`/words/${id}/details`).then((x) => {
      setD(x);
      setForm({ term: x.word.term, meaning_tr: x.word.meaning_tr, example: x.word.example });
    }).catch((e) => setErr(e.message));
  }, [id]);

  async function save() {
    try {
      await api(`/words/${id}`, { method: "PATCH", body: form });
      onChanged();
      onClose();
    } catch (e) { setErr((e as Error).message); }
  }
  async function toggleSuspend() {
    await api(`/words/${id}`, { method: "PATCH", body: { suspended: !d?.word.suspended } });
    onChanged();
    onClose();
  }
  async function remove() {
    if (!confirm(`"${d?.word.term}" kartı silinsin mi? Tekrar geçmişi de silinir.`)) return;
    await api(`/words/${id}`, { method: "DELETE" });
    onChanged();
    onClose();
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {err && <div className="alert">{err}</div>}
        {!d ? <div className="spinner" /> : edit ? (
          <>
            <h2 style={{ marginTop: 0 }}>Kartı düzenle</h2>
            <label className="field"><span>İngilizce</span><input type="text" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} /></label>
            <label className="field"><span>Türkçe</span><input type="text" value={form.meaning_tr} onChange={(e) => setForm({ ...form, meaning_tr: e.target.value })} /></label>
            <label className="field"><span>Örnek cümle</span><textarea rows={2} value={form.example} onChange={(e) => setForm({ ...form, example: e.target.value })} /></label>
            <div className="row"><button className="btn" onClick={save}>Kaydet</button><button className="btn secondary" onClick={() => setEdit(false)}>Vazgeç</button></div>
          </>
        ) : (
          <>
            <div className="row">
              <h2 style={{ margin: 0 }}>{d.word.term}</h2>
              <button className="btn ghost" onClick={() => speak(d.word.term, { server: !!meta?.features.server_tts })}>🔊</button>
              <span className="spacer" />
              {d.word.cefr && <span className="tag">{d.word.cefr}</span>}
            </div>
            <p style={{ fontSize: 18 }}>{d.word.meaning_tr || <span className="muted">Türkçesi yok</span>}</p>
            {d.word.example && <p className="muted">“{d.word.example}”</p>}
            {d.pronunciation && (
              <div className="card">
                <h3>Telaffuz</h3>
                {d.pronunciation.variants.slice(0, 2).map((v, i) => (
                  <div key={i} className="row"><b>{v.ipa}</b><span className="muted">≈ {v.tr_approx}</span></div>
                ))}
                <p className="muted small" style={{ marginBottom: 0 }}>{d.pronunciation.legend}</p>
              </div>
            )}
            {d.examples.length > 0 && (
              <div className="card">
                <h3>Örnek cümleler <span className="muted small">(Tatoeba)</span></h3>
                {d.examples.map((x, i) => (
                  <p key={i} style={{ margin: "6px 0" }}>{x.en}<br /><span className="muted small">{x.tr} · <a href={x.source} target="_blank" rel="noreferrer">kaynak</a></span></p>
                ))}
              </div>
            )}
            <p className="muted small">
              {d.word.reps} tekrar · {d.word.lapses} kez unutuldu · sıradaki tekrar {new Date(d.word.due).toLocaleDateString("tr-TR")}
              {d.word.stability ? ` · hafıza dayanıklılığı ≈ ${Math.round(d.word.stability)} gün` : ""}
            </p>
            <div className="row">
              <button className="btn secondary" onClick={() => setEdit(true)}>Düzenle</button>
              <button className="btn secondary" onClick={toggleSuspend}>{d.word.suspended ? "Tekrara geri al" : "Tekrardan çıkar"}</button>
              <span className="spacer" />
              <button className="btn danger" onClick={remove}>Sil</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Words() {
  const [words, setWords] = useState<Word[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ term: "", meaning_tr: "", example: "" });
  const [err, setErr] = useState("");

  const load = () => api<Word[]>(`/words?filter=${filter}&q=${encodeURIComponent(q)}`).then(setWords).catch((e) => setErr(e.message));
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [q, filter]); // eslint-disable-line

  async function add() {
    setErr("");
    try {
      await api("/words", { body: form });
      setForm({ term: "", meaning_tr: "", example: "" });
      setAdding(false);
      load();
    } catch (e) { setErr((e as Error).message); }
  }

  return (
    <div>
      <div className="row"><h1 style={{ margin: 0 }}>Kelimeler</h1><span className="spacer" /><button className="btn" onClick={() => setAdding((a) => !a)}>＋ Ekle</button></div>
      <p className="muted small">Koçun derslerde öğrettiği kelimeler buraya kendiliğinden eklenir.</p>
      {err && <div className="alert">{err}</div>}
      {adding && (
        <div className="card">
          <label className="field"><span>İngilizce kelime ya da kalıp</span><input type="text" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} /></label>
          <label className="field"><span>Türkçesi</span><input type="text" value={form.meaning_tr} onChange={(e) => setForm({ ...form, meaning_tr: e.target.value })} /></label>
          <label className="field"><span>Örnek cümle (isteğe bağlı)</span><input type="text" value={form.example} onChange={(e) => setForm({ ...form, example: e.target.value })} /></label>
          <button className="btn" disabled={!form.term.trim()} onClick={add}>Kartı ekle</button>
        </div>
      )}
      <input type="text" placeholder="Ara…" value={q} onChange={(e) => setQ(e.target.value)} style={{ margin: "12px 0 8px" }} />
      <div className="chips" style={{ marginBottom: 12 }}>
        {Object.entries(FILTERS).map(([k, v]) => <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{v}</button>)}
      </div>
      {!words ? <div className="spinner" /> : words.length === 0 ? (
        <p className="muted">Burada henüz kart yok. Bir ders yaptığında koçun öğrettiği kelimeler kendiliğinden gelir.</p>
      ) : (
        <div className="list">
          {words.map((w) => (
            <button key={w.id} className="list-item" onClick={() => setOpen(w.id)} style={{ opacity: w.suspended ? 0.5 : 1 }}>
              <span style={{ flex: 1 }}><b>{w.term}</b><div className="muted small">{w.meaning_tr}</div></span>
              {w.cefr && <span className="tag">{w.cefr}</span>}
              {w.is_due && !w.suspended && <span className="tag warn">tekrar</span>}
              {(w.stability ?? 0) >= 21 && <span className="tag good">oturdu</span>}
            </button>
          ))}
        </div>
      )}
      {open !== null && <WordModal id={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}
