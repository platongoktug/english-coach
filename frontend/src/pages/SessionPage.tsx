import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ERROR_LABEL, MODES, scenario as findScenario } from "../core/content";
import { endSession, getVisibleSession, sendMessage } from "../core/engine";
import { contextFor } from "../core/enrich";
import { getLearner } from "../core/state";
import type { Message, SessionT } from "../core/types";
import { canRecord, englishParts, speak, startRecording, stopSpeaking } from "../speech";
import { useApp } from "../store";

function ListenBlock({ text }: { text: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="listen">
      <div className="row">
        <button className="btn quiet" onClick={() => speak(text)}>▶ Dinle</button>
        <button className="btn text" onClick={() => speak(text, { rate: 0.7 })}>Yavaş dinle</button>
        <span className="spacer" />
        <button className="btn text" onClick={() => setShow((s) => !s)}>{show ? "Metni gizle" : "Metni göster"}</button>
      </div>
      <div className={show ? "" : "hidden-text"} aria-hidden={!show} style={{ marginTop: 8 }}>{text}</div>
    </div>
  );
}

function CoachText({ content }: { content: string }) {
  return (
    <>
      {content.split(/(<listen>[\s\S]*?<\/listen>)/g).filter(Boolean).map((p, i) => {
        const m = p.match(/^<listen>([\s\S]*?)<\/listen>$/);
        if (m) return <ListenBlock key={i} text={m[1].trim()} />;
        // keep the coach's single line breaks (feedback lines) instead of merging them into one paragraph
        const md = p.replace(/([^\n|])\n(?=[^\n|\-*\d])/g, "$1  \n");
        return <ReactMarkdown key={i} remarkPlugins={[remarkGfm]}>{md}</ReactMarkdown>;
      })}
    </>
  );
}

export default function SessionPage() {
  const { id } = useParams();
  const sid = Number(id);
  const { reload } = useApp();
  const [session, setSession] = useState<SessionT | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [recording, setRecording] = useState(false);
  const [voice, setVoice] = useState<string[] | null>(null);
  const [target, setTarget] = useState("");
  const stopRef = useRef<null | (() => void)>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    getVisibleSession(sid).then(setSession);
    return () => stopSpeaking();
  }, [sid]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [session?.messages?.length, busy]);
  useEffect(() => { if (!busy) inputRef.current?.focus(); }, [busy]);

  if (session === undefined) return <div className="center"><div className="spinner" /></div>;
  if (session === null) return <div className="page"><div className="alert">Seans bulunamadı.</div><Link to="/learn">Derslere dön</Link></div>;

  const current = session;
  const mode = MODES.find((m) => m.id === current.mode);
  const sc = findScenario(current.scenario_id);
  const ended = !!current.ended_at;
  const messages = current.messages || [];
  const corrections = messages.flatMap((m) => m.data?.corrections || []);
  const words = messages.flatMap((m) => m.data?.new_words || []);
  const end = [...messages].reverse().find((m) => m.data?.session_end)?.data?.session_end;

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setErr("");
    const optimistic: Message = { id: -Date.now(), session_id: sid, role: "user", content: t, data: null, via_voice: !!voice, created_at: new Date().toISOString() };
    setSession({ ...current, messages: [...messages, optimistic] });
    setText("");
    try {
      const levels = (await getLearner()).levels;
      const ctx = await contextFor(current.mode, t, levels, target.trim() || null, voice || []);
      const r = await sendMessage(sid, t, { viaVoice: !!voice, context: ctx });
      setSession(r.session);
      setVoice(null);
      if (r.reply.data?.level_updates.length || r.reply.data?.added_words?.length || r.session.ended_at) reload();
    } catch (e) {
      setErr((e as Error).message);
      setSession({ ...current, messages });
      setText(t);
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    setErr("");
    try {
      setSession(await endSession(sid));
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleMic() {
    if (recording) { stopRef.current?.(); setRecording(false); return; }
    setErr("");
    try {
      stopRef.current = await startRecording(
        (t) => { setRecording(false); if (t.text) { setText((c) => (c ? c + " " : "") + t.text); setVoice(t.lowConfidence); } },
        (msg) => { setRecording(false); setErr(msg); }
      );
      setRecording(true);
    } catch (e) {
      setErr((e as Error).message || "Mikrofona erişilemedi.");
    }
  }

  return (
    <div className="session">
      <section className="chat-col" aria-label="Seans">
        <header className="chat-head">
          <Link to="/learn" className="btn text" aria-label="Derslere dön">‹</Link>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ fontSize: "1.25rem", margin: 0 }}>{mode?.icon} {mode?.title}</h1>
            {sc && <span className="muted small">{sc.title}</span>}
          </div>
          {!ended && <button className="btn quiet" disabled={busy} onClick={finish}>Seansı bitir</button>}
          {ended && <span className="tag good">Tamamlandı</span>}
        </header>

        <div className="chat">
          {messages.map((m) =>
            m.role === "assistant" ? (
              <div key={m.id} className="msg coach">
                <CoachText content={m.content} />
                <div className="msg-tools">
                  {englishParts(m.content) && <button onClick={() => speak(englishParts(m.content))}>🔊 İngilizce kısmı dinle</button>}
                  {current.mode === "pronunciation" && englishParts(m.content) && <button onClick={() => setTarget(englishParts(m.content))}>🎯 Bunu okuyacağım</button>}
                </div>
              </div>
            ) : (
              <div key={m.id} className="msg me">{m.via_voice ? "🎙️ " : ""}{m.content}</div>
            )
          )}
          {busy && <div className="msg coach"><span className="typing" aria-label="Koç yazıyor"><i /><i /><i /></span></div>}
          {ended && (
            <div className="wrap">
              <h2 style={{ marginTop: 0 }}>Seans tamamlandı{current.score ? `: ${current.score}/5` : ""}</h2>
              {(end?.summary || current.summary).length > 0 && <ul>{(end?.summary || current.summary).map((x, i) => <li key={i}>{x}</li>)}</ul>}
              {current.next_task && <p><b>Yarın için:</b> {current.next_task}</p>}
              <div className="row">
                <Link className="btn" to="/review">Kelimeleri tekrar et</Link>
                <Link className="btn quiet" to="/">Bugün ekranına dön</Link>
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {!ended && (
          <div className="composer">
            {err && <div className="alert">{err}</div>}
            {(current.mode === "pronunciation" || target) && (
              <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
                <input type="text" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Okumaya çalıştığın cümle (telaffuz kontrolü için)" />
                {target && <button className="btn text" onClick={() => setTarget("")}>Temizle</button>}
              </div>
            )}
            <div className="composer-box">
              {canRecord() && (
                <button className={`mic ${recording ? "rec" : ""}`} onClick={toggleMic} aria-label={recording ? "Kaydı durdur" : "Mikrofonla İngilizce konuş"} title="Mikrofonla konuş (deneysel)">
                  {recording ? "■" : "🎙️"}
                </button>
              )}
              <textarea
                ref={inputRef}
                rows={2}
                value={text}
                aria-label="Cevabın"
                placeholder={recording ? "Dinliyorum… bitince ■ düğmesine bas" : "Cevabını yaz"}
                onChange={(e) => { setText(e.target.value); if (!e.target.value) setVoice(null); }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              />
              <button className="btn" style={{ minHeight: 52 }} disabled={busy || !text.trim()} onClick={send}>Gönder</button>
            </div>
            <div className="hint"><kbd>Enter</kbd> gönderir, <kbd>Shift</kbd> + <kbd>Enter</kbd> yeni satır açar.</div>
          </div>
        )}
      </section>

      <aside className="session-side" aria-label="Bu seans">
        {sc && (
          <div>
            <h3>Senin rolün</h3>
            <div className="role-card">
              <p style={{ margin: 0 }}>{sc.learner_role}</p>
              <p className="muted small" style={{ margin: "8px 0 0" }}>Hedef: {sc.goal}</p>
              <ul className="phrases small">{sc.phrases.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          </div>
        )}
        <div>
          <h3>Düzeltmeler</h3>
          {corrections.length ? (
            <div className="markup">
              {corrections.map((c, i) => (
                <div key={i} className="mark">
                  <del>{c.wrong}</del><ins>{c.right}</ins>
                  <span className="why">{c.why ? `${c.why} (${ERROR_LABEL[c.code] || c.code})` : ERROR_LABEL[c.code] || c.code}</span>
                </div>
              ))}
            </div>
          ) : <p className="muted small">Koç bir şey düzelttiğinde burada kırmızı kalemle görünecek.</p>}
        </div>
        <div>
          <h3>Yeni kelimeler</h3>
          {words.length ? (
            <div className="markup">
              {words.map((w, i) => <div key={i}><span className="hl"><b>{w.term}</b></span> <span className="muted">{w.tr}</span></div>)}
              <p className="small muted" style={{ margin: 0 }}>Hepsi tekrar kartlarına eklendi.</p>
            </div>
          ) : <p className="muted small">Bu seansta öğrendiğin kelimeler burada toplanır.</p>}
        </div>
      </aside>
    </div>
  );
}
