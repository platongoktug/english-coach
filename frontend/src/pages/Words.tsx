import { useEffect, useState } from "react";
import { loadLexicon, pronounce } from "../core/lexicon";
import { addWord, deleteWord, listWords, updateWord, wordReviews } from "../core/service";
import type { Pron, Word } from "../core/types";
import { speak } from "../speech";
import { useApp } from "../store";
import { fmtDate } from "../util";

const FILTERS: Record<string, string> = { all: "Hepsi", due: "Tekrar zamanı gelen", learning: "Yeni öğrenilen", mature: "Oturmuş" };

function WordDrawer({ word, onClose, onChanged }: { word: Word; onClose: () => void; onChanged: () => void }) {
  const [pron, setPron] = useState<Pron | null>(null);
  const [reviews, setReviews] = useState<{ rating: number; at: string }[]>([]);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ term: word.term, meaning_tr: word.meaning_tr, example: word.example });
  const [err, setErr] = useState("");

  useEffect(() => {
    loadLexicon().then(() => setPron(pronounce(word.term) || pronounce(word.term.split(" ")[0])));
    wordReviews(word.id).then(setReviews);
  }, [word]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save() {
    try { await updateWord(word.id, form); onChanged(); onClose(); } catch (e) { setErr((e as Error).message); }
  }

  return (
    <div className="drawer-back" onClick={onClose}>
      <div className="drawer" role="dialog" aria-label={word.term} onClick={(e) => e.stopPropagation()}>
        <div className="row"><span className="spacer" /><button className="btn text" onClick={onClose}>Kapat</button></div>
        {err && <div className="alert">{err}</div>}
        {edit ? (
          <>
            <h2 style={{ marginTop: 0 }}>Kartı düzenle</h2>
            <label className="field"><span>İngilizce</span><input type="text" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} /></label>
            <label className="field"><span>Türkçesi</span><input type="text" value={form.meaning_tr} onChange={(e) => setForm({ ...form, meaning_tr: e.target.value })} /></label>
            <label className="field"><span>Örnek cümle</span><textarea rows={3} value={form.example} onChange={(e) => setForm({ ...form, example: e.target.value })} /></label>
            <div className="row"><button className="btn" onClick={save}>Kaydet</button><button className="btn quiet" onClick={() => setEdit(false)}>Vazgeç</button></div>
          </>
        ) : (
          <>
            <h1 style={{ marginBottom: 4 }}><span className="hl">{word.term}</span></h1>
            <div className="row">
              <button className="btn text" style={{ paddingLeft: 0 }} onClick={() => speak(word.term)}>🔊 Dinle</button>
              {word.cefr && <span className="tag">{word.cefr}</span>}
            </div>
            <p style={{ fontSize: "1.2rem", marginTop: 12 }}>{word.meaning_tr || <span className="muted">Türkçesi eklenmemiş</span>}</p>
            {word.example && <p className="muted">“{word.example}”</p>}
            {pron && (
              <div className="panel" style={{ margin: "20px 0" }}>
                <h3>Telaffuz</h3>
                {pron.variants.slice(0, 2).map((v, i) => (
                  <p key={i} style={{ margin: "4px 0" }}><b>{v.ipa}</b> <span className="muted">yaklaşık okunuş: {v.tr_approx}</span></p>
                ))}
                <p className="small muted" style={{ margin: "8px 0 0" }}>{pron.legend}</p>
              </div>
            )}
            <h3>Hafıza</h3>
            <p className="muted small">
              {word.reps ? `${word.reps} kez tekrar edildi, ${word.lapses} kez unutuldu. ` : "Henüz tekrar edilmedi. "}
              Sıradaki tekrar {fmtDate(word.due)}.
              {word.stability ? ` Hafızada kalma süresi yaklaşık ${Math.round(word.stability)} gün.` : ""}
            </p>
            {reviews.length > 0 && <p className="small muted">Son cevaplar: {reviews.slice(0, 8).map((r) => ["", "✗", "~", "✓", "✓✓"][r.rating]).join(" ")}</p>}
            <div className="row" style={{ marginTop: 24 }}>
              <button className="btn quiet" onClick={() => setEdit(true)}>Düzenle</button>
              <button className="btn quiet" onClick={async () => { await updateWord(word.id, { suspended: !word.suspended }); onChanged(); onClose(); }}>
                {word.suspended ? "Tekrara geri al" : "Tekrardan çıkar"}
              </button>
              <span className="spacer" />
              <button className="btn danger" onClick={async () => {
                if (!confirm(`"${word.term}" kartı ve tekrar geçmişi silinsin mi?`)) return;
                await deleteWord(word.id); onChanged(); onClose();
              }}>Sil</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Words() {
  const { reload } = useApp();
  const [words, setWords] = useState<Word[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState<Word | null>(null);
  const [form, setForm] = useState({ term: "", meaning_tr: "", example: "" });
  const [err, setErr] = useState("");

  const load = () => listWords(q, filter).then(setWords);
  useEffect(() => { const t = setTimeout(load, 150); return () => clearTimeout(t); }, [q, filter]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    try {
      await addWord(form.term, form.meaning_tr, form.example);
      setForm({ term: "", meaning_tr: "", example: "" });
      load();
      reload();
    } catch (e) { setErr((e as Error).message); }
  }

  return (
    <div className="page">
      <h1>Kelimelerim</h1>
      <p className="lede">Koçun derslerde öğrettiği kelimeler buraya kendiliğinden gelir. Kendin de ekleyebilirsin.</p>

      <form className="panel" onSubmit={add} style={{ margin: "20px 0" }}>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <label className="field" style={{ flex: "1 1 180px", margin: 0 }}><span>İngilizce</span>
            <input type="text" value={form.term} onChange={(e) => setForm({ ...form, term: e.target.value })} placeholder="ör. fully booked" /></label>
          <label className="field" style={{ flex: "1 1 180px", margin: 0 }}><span>Türkçesi</span>
            <input type="text" value={form.meaning_tr} onChange={(e) => setForm({ ...form, meaning_tr: e.target.value })} placeholder="tamamen dolu" /></label>
          <label className="field" style={{ flex: "2 1 240px", margin: 0 }}><span>Örnek cümle</span>
            <input type="text" value={form.example} onChange={(e) => setForm({ ...form, example: e.target.value })} placeholder="İsteğe bağlı" /></label>
          <button className="btn" disabled={!form.term.trim()}>Kart ekle</button>
        </div>
        {err && <div className="alert">{err}</div>}
      </form>

      <div className="row" style={{ marginBottom: 12 }}>
        <input type="text" style={{ maxWidth: 280 }} placeholder="Kelimelerde ara" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Kelimelerde ara" />
        <div className="choices">
          {Object.entries(FILTERS).map(([k, v]) => <button key={k} className={`choice ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>{v}</button>)}
        </div>
      </div>

      {!words ? <div className="spinner" /> : words.length === 0 ? (
        <p className="muted" style={{ marginTop: 24 }}>{q || filter !== "all" ? "Bu aramaya uyan kart yok." : "Henüz kartın yok. İlk dersten sonra koçun öğrettiği kelimeler burada olacak."}</p>
      ) : (
        <table className="word-table">
          <thead><tr><th>Kelime</th><th>Türkçesi</th><th className="hide-sm">Seviye</th><th className="hide-sm">Sıradaki tekrar</th></tr></thead>
          <tbody>
            {words.map((w) => (
              <tr key={w.id} onClick={() => setOpen(w)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(w)} style={{ opacity: w.suspended ? 0.5 : 1 }}>
                <td><b>{w.term}</b></td>
                <td>{w.meaning_tr}</td>
                <td className="hide-sm">{w.cefr && <span className="tag">{w.cefr}</span>}</td>
                <td className="hide-sm">{w.suspended ? <span className="muted">Tekrardan çıkarıldı</span> : w.is_due ? <span className="tag red">Şimdi</span> : fmtDate(w.due)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && <WordDrawer word={open} onClose={() => setOpen(null)} onChanged={() => { load(); reload(); }} />}
    </div>
  );
}
