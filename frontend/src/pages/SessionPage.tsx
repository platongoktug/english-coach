import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, type Message, type SessionT } from "../api";
import { useApp } from "../context";
import { canRecord, englishParts, speak, startRecording, stopSpeaking } from "../speech";

function ListenBlock({ text, server }: { text: string; server: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="listen">
      <div className="row">
        <button className="btn secondary" onClick={() => speak(text, { server })}>▶︎ Dinle</button>
        <button className="btn ghost" onClick={() => speak(text, { server, rate: 0.7 })}>🐢 Yavaş</button>
        <span className="spacer" />
        <button className="btn ghost" onClick={() => setShow((s) => !s)}>{show ? "Gizle" : "Metni göster"}</button>
      </div>
      <div className={show ? "" : "hidden-text"} aria-hidden={!show} style={{ marginTop: 6 }}>{text}</div>
    </div>
  );
}

function CoachContent({ content, server }: { content: string; server: boolean }) {
  const parts = content.split(/(<listen>[\s\S]*?<\/listen>)/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) => {
        const m = p.match(/^<listen>([\s\S]*?)<\/listen>$/);
        if (m) return <ListenBlock key={i} text={m[1].trim()} server={server} />;
        // keep the coach's single line breaks (feedback lines) instead of joining them into one paragraph
        const md = p.replace(/([^\n|])\n(?=[^\n|\-*\d])/g, "$1  \n");
        return <ReactMarkdown key={i} remarkPlugins={[remarkGfm]}>{md}</ReactMarkdown>;
      })}
    </>
  );
}

function CoachBubble({ m, server, onUse }: { m: Message; server: boolean; onUse?: (t: string) => void }) {
  const en = englishParts(m.content);
  const d = m.data;
  return (
    <div className="bubble coach">
      <CoachContent content={m.content} server={server} />
      {d && d.corrections.length > 0 && !m.content.includes("🔧") && (
        <div className="corrections">
          {d.corrections.map((c, i) => (
            <div key={i} className="correction"><s>{c.wrong}</s> → <b>{c.right}</b> · {c.why} <span className="tag">{c.code}</span></div>
          ))}
        </div>
      )}
      <div className="bubble-tools">
        {en && <button onClick={() => speak(en, { server })} title="İngilizce kısımları seslendir">🔊 Dinle</button>}
        {en && onUse && <button onClick={() => onUse(en)} title="Bu cümleyi okuma hedefi yap">🎯 Bunu okuyacağım</button>}
        {d?.added_words && d.added_words.length > 0 && <span className="tag good">＋ {d.added_words.join(", ")} kartlara eklendi</span>}
        {d?.level_updates && d.level_updates.length > 0 && <span className="tag good">Seviye güncellendi</span>}
      </div>
    </div>
  );
}

export default function SessionPage() {
  const { id } = useParams();
  const { meta, reload } = useApp();
  const nav = useNavigate();
  const [session, setSession] = useState<SessionT | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [recording, setRecording] = useState(false);
  const [voice, setVoice] = useState<{ low: string[] } | null>(null);
  const [target, setTarget] = useState("");
  const stopRef = useRef<null | (() => void)>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const server = !!meta?.features.server_stt;
  const serverTts = !!meta?.features.server_tts;

  useEffect(() => {
    api<SessionT>(`/sessions/${id}`).then(setSession).catch((e) => setErr(e.message));
    return () => stopSpeaking();
  }, [id]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [session?.messages?.length, busy]);

  if (!meta) return null;
  if (!session) return <div className="center-screen">{err ? <div className="alert">{err}</div> : <div className="spinner" />}</div>;

  const mode = meta.modes.find((m) => m.id === session.mode);
  const scenario = meta.scenarios.find((s) => s.id === session.scenario_id);
  const ended = !!session.ended_at;

  async function send() {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setErr("");
    const optimistic: Message = { id: -Date.now(), role: "user", content: t, data: null, via_voice: !!voice, created_at: new Date().toISOString() };
    setSession((s) => s && { ...s, messages: [...(s.messages || []), optimistic] });
    setText("");
    try {
      const r = await api<{ reply: Message; session: SessionT }>(`/sessions/${id}/messages`, {
        body: { text: t, via_voice: !!voice, low_confidence: voice?.low || [], pron_target: target.trim() || null },
      });
      setSession((s) => s && { ...r.session, messages: [...(s.messages || []), r.reply] });
      setVoice(null);
      if (r.reply.data?.level_updates?.length || r.session.ended_at) reload();
    } catch (e) {
      setErr((e as Error).message);
      setSession((s) => s && { ...s, messages: (s.messages || []).filter((m) => m.id !== optimistic.id) });
      setText(t);
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    setBusy(true);
    setErr("");
    try {
      setSession(await api<SessionT>(`/sessions/${id}/end`, { method: "POST" }));
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleMic() {
    if (recording) {
      stopRef.current?.();
      setRecording(false);
      return;
    }
    setErr("");
    try {
      stopRef.current = await startRecording(
        server,
        (t) => {
          setRecording(false);
          if (t.text) {
            setText((cur) => (cur ? cur + " " : "") + t.text);
            setVoice({ low: t.lowConfidence });
          }
        },
        (msg) => { setRecording(false); setErr(msg); }
      );
      setRecording(true);
    } catch (e) {
      setErr((e as Error).message || "Mikrofona erişilemedi.");
    }
  }

  const messages = session.messages || [];
  const last = [...messages].reverse().find((m) => m.role === "assistant");
  const end = last?.data?.session_end;

  return (
    <>
      <div className="session-head">
        <button className="btn ghost" onClick={() => nav(-1)} aria-label="Geri">←</button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{mode?.icon} {mode?.title}</b>
          {scenario && <div className="muted small" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{scenario.title}</div>}
        </div>
        {!ended && <button className="btn secondary" disabled={busy} onClick={finish}>Bitir</button>}
      </div>

      <div className="chat">
        {messages.map((m) =>
          m.role === "assistant" ? (
            <CoachBubble key={m.id} m={m} server={serverTts} onUse={session.mode === "pronunciation" ? (t) => setTarget(t) : undefined} />
          ) : (
            <div key={m.id} className="bubble me">{m.via_voice ? "🎙️ " : ""}{m.content}</div>
          )
        )}
        {busy && <div className="bubble coach"><span className="typing"><i /><i /><i /></span></div>}
        {ended && (
          <div className="card">
            <h3>Seans tamamlandı {session.score ? `· ${session.score}/5` : ""}</h3>
            {(end?.summary || session.summary).length > 0 && <ul>{(end?.summary || session.summary).map((s, i) => <li key={i}>{s}</li>)}</ul>}
            {session.next_task && <p><b>Yarın için:</b> {session.next_task}</p>}
            <div className="row">
              <Link className="btn" to="/review">Kelimeleri tekrar et</Link>
              <Link className="btn secondary" to="/">Ana sayfa</Link>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {!ended && (
        <div className="composer">
          {err && <div className="alert">{err}</div>}
          {(session.mode === "pronunciation" || target) && (
            <div className="row" style={{ marginBottom: 8, flexWrap: "nowrap" }}>
              <input type="text" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="🎯 Okumaya çalıştığın cümle (telaffuz kontrolü için)" />
              {target && <button className="btn ghost" onClick={() => setTarget("")}>✕</button>}
            </div>
          )}
          <div className="row">
            {canRecord(server) && (
              <button className={`mic ${recording ? "rec" : ""}`} onClick={toggleMic} aria-label={recording ? "Kaydı durdur" : "Mikrofonla konuş"} title="İngilizce konuş">
                {recording ? "■" : "🎙️"}
              </button>
            )}
            <textarea
              rows={1}
              value={text}
              placeholder={recording ? "Dinliyorum… bitince ■'ye bas" : "Cevabını yaz ya da mikrofona konuş"}
              onChange={(e) => { setText(e.target.value); if (!e.target.value) setVoice(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            />
            <button className="btn send" disabled={busy || !text.trim()} onClick={send}>Gönder</button>
          </div>
        </div>
      )}
    </>
  );
}
