import { useEffect, useState } from "react";
import { api, SKILL_TR, type ErrorEvent, type Progress } from "../api";
import { useApp } from "../context";

function ActivityChart({ data }: { data: Progress["activity"] }) {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const W = 400, H = 130, pad = 22;
  const vals = data.map((d) => d.sessions + d.reviews);
  const max = Math.max(4, ...vals);
  const bw = (W - pad) / data.length;
  const ticks = [0, Math.round(max / 2), max];
  return (
    <div style={{ position: "relative" }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label="Son 30 gün, günlük seans ve tekrar sayısı">
        {ticks.map((t) => {
          const y = H - (t / max) * (H - 8);
          return <g key={t}><line className="grid-line" x1={pad} x2={W} y1={y} y2={y} /><text className="axis-text" x={0} y={y + 4}>{t}</text></g>;
        })}
        {data.map((d, i) => {
          const v = vals[i];
          const h = (v / max) * (H - 8);
          const x = pad + i * bw + 1;
          const w = Math.max(2, bw - 2);
          const label = new Date(d.date).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
          return (
            <g key={d.date}>
              {v > 0 && <path d={`M${x},${H} v${-h + 4} q0,-4 4,-4 h${w - 8} q4,0 4,4 v${h - 4} z`} fill="var(--series-1)" />}
              <rect x={x} y={0} width={w} height={H} fill="transparent"
                onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, text: `${label}: ${d.sessions} seans, ${d.reviews} tekrar` })}
                onMouseLeave={() => setTip(null)} />
              {(i % 7 === 0 && x < W - 40) && <text className="axis-text" x={x} y={H + 14}>{label}</text>}
            </g>
          );
        })}
      </svg>
      {tip && <div className="tooltip" style={{ left: tip.x + 10, top: tip.y - 30 }}>{tip.text}</div>}
    </div>
  );
}

function ErrorTrend({ rows }: { rows: Progress["error_trend"] }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.last_14_days, r.previous_14_days]));
  return (
    <div>
      <div className="legend"><span><i style={{ background: "var(--series-1)" }} />Son 14 gün</span><span><i style={{ background: "var(--series-2)" }} />Önceki 14 gün</span></div>
      {rows.slice(0, 8).map((r) => {
        const better = r.last_14_days < r.previous_14_days;
        const worse = r.last_14_days > r.previous_14_days;
        return (
          <div key={r.code} className="bar-row" title={`${r.label}: önceki ${r.previous_14_days}, son ${r.last_14_days}`}>
            <span>{r.label}</span>
            <span className="bar-track">
              <span className="bar" style={{ width: `${(r.last_14_days / max) * 100}%`, background: "var(--series-1)" }} />
              <span className="bar" style={{ width: `${(r.previous_14_days / max) * 100}%`, background: "var(--series-2)" }} />
            </span>
            <span className={`tag ${better ? "good" : worse ? "bad" : ""}`}>{better ? "▼" : worse ? "▲" : "="} {r.last_14_days}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function ProgressPage() {
  const { meta } = useApp();
  const [p, setP] = useState<Progress | null>(null);
  const [errors, setErrors] = useState<ErrorEvent[]>([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    api<Progress>("/progress?days=30").then(setP).catch((e) => setErr(e.message));
    api<ErrorEvent[]>("/errors?limit=15").then(setErrors).catch(() => {});
  }, []);

  if (err) return <div className="alert">{err}</div>;
  if (!p || !meta) return <div className="center-screen"><div className="spinner" /></div>;
  const t = p.totals;
  const labels = Object.fromEntries(meta.error_codes.map((e) => [e.code, e.label]));

  return (
    <div>
      <h1>İlerleme</h1>
      <div className="grid grid-3">
        <div className="card stat"><div className="num">🔥 {p.streak_days}</div><div className="lbl">gün seri</div></div>
        <div className="card stat"><div className="num">{t.sessions}</div><div className="lbl">seans · ~{t.minutes_estimate} dk</div></div>
        <div className="card stat"><div className="num">{t.words}</div><div className="lbl">kelime · {t.words_mature} oturmuş</div></div>
      </div>

      <h2>Seviyeler</h2>
      {Object.keys(p.levels).length ? (
        <div className="levels">
          {meta.skills.map((s) => (
            <div key={s} className="level-box"><b>{p.levels[s] || "—"}</b><span className="small muted">{SKILL_TR[s]}</span></div>
          ))}
        </div>
      ) : <p className="muted">Henüz seviye tespiti yapılmadı.</p>}
      {p.level_history.length > 1 && (
        <p className="muted small">Son değişiklikler: {p.level_history.slice(-4).map((h) => `${SKILL_TR[h.skill]} ${h.level} (${new Date(h.date).toLocaleDateString("tr-TR")})`).join(" · ")}</p>
      )}

      <h2>Son 30 gün</h2>
      <div className="card"><ActivityChart data={p.activity} /></div>

      <h2>Hata türleri</h2>
      <div className="card">
        {p.error_trend.length ? <ErrorTrend rows={p.error_trend} /> : <p className="muted" style={{ margin: 0 }}>Henüz kayıtlı hata yok. Konuştukça burası dolacak.</p>}
      </div>

      {errors.length > 0 && (
        <>
          <h2>Son düzeltmeler</h2>
          <div className="list">
            {errors.map((e) => (
              <div key={e.id} className="list-item" style={{ cursor: "default", display: "block" }}>
                <div><s className="muted">{e.wrong}</s> → <b>{e.right}</b></div>
                <div className="muted small">{labels[e.code] || e.code}{e.why ? ` · ${e.why}` : ""}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
