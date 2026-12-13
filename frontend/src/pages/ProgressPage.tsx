import { useEffect, useState } from "react";
import { ERROR_LABEL, SKILLS, SKILL_TR } from "../core/content";
import { listErrors, progress } from "../core/service";
import type { ErrorEvent, Progress } from "../core/types";
import { fmtDate } from "../util";

function ActivityChart({ data }: { data: Progress["activity"] }) {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const W = 720, H = 150, pad = 26;
  const vals = data.map((d) => d.sessions + d.reviews);
  const max = Math.max(4, ...vals);
  const bw = (W - pad) / data.length;
  return (
    <div style={{ position: "relative" }}>
      <svg className="chart" viewBox={`0 0 ${W} ${H + 20}`} role="img" aria-label="Son 30 günde her gün yapılan seans ve kelime tekrarı sayısı">
        {[0, Math.round(max / 2), max].map((t) => {
          const y = H - (t / max) * (H - 8);
          return <g key={t}><line className="grid-line" x1={pad} x2={W} y1={y} y2={y} /><text className="axis" x={0} y={y + 4}>{t}</text></g>;
        })}
        {data.map((d, i) => {
          const v = vals[i], h = (v / max) * (H - 8), x = pad + i * bw + 2, w = Math.max(3, bw - 4);
          const label = new Date(d.date).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
          return (
            <g key={d.date}>
              {v > 0 && <path d={`M${x},${H} v${-h + 4} q0,-4 4,-4 h${w - 8} q4,0 4,4 v${h - 4} z`} fill="var(--series-1)" />}
              <rect x={x - 2} y={0} width={bw} height={H} fill="transparent"
                onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, text: `${label}: ${d.sessions} seans, ${d.reviews} tekrar` })}
                onMouseLeave={() => setTip(null)} />
              {i % 7 === 0 && <text className="axis" x={x} y={H + 16}>{label}</text>}
            </g>
          );
        })}
      </svg>
      {tip && <div className="tooltip" style={{ left: tip.x + 12, top: tip.y - 32 }}>{tip.text}</div>}
    </div>
  );
}

export default function ProgressPage() {
  const [p, setP] = useState<Progress | null>(null);
  const [errors, setErrors] = useState<ErrorEvent[]>([]);
  useEffect(() => { progress(30).then(setP); listErrors(12).then(setErrors); }, []);
  if (!p) return <div className="center"><div className="spinner" /></div>;
  const t = p.totals;
  const max = Math.max(1, ...p.error_trend.flatMap((r) => [r.last_14_days, r.previous_14_days]));

  return (
    <div className="page">
      <h1>İlerleme</h1>
      <p className="lede">Hafızandaki her şey bu tarayıcıda duruyor. Ayarlar'dan yedeğini indirebilirsin.</p>

      <div className="stats" style={{ marginTop: 24 }}>
        <div className="stat"><b>{p.streak_days}</b><span>gün üst üste çalıştın</span></div>
        <div className="stat"><b>{t.sessions}</b><span>seans, yaklaşık {t.minutes_estimate} dakika</span></div>
        <div className="stat"><b>{t.words}</b><span>kelime kartı, {t.words_mature} tanesi oturdu</span></div>
        <div className="stat"><b>{t.reviews}</b><span>kelime tekrarı</span></div>
      </div>

      <h2>Son 30 gün</h2>
      <div className="panel"><ActivityChart data={p.activity} /></div>

      <div className="two-col">
        <section>
          <h2>Hata türleri</h2>
          {p.error_trend.length ? (
            <div className="panel">
              <div className="legend"><span><i style={{ background: "var(--series-1)" }} />Son 14 gün</span><span><i style={{ background: "var(--series-2)" }} />Önceki 14 gün</span></div>
              {p.error_trend.slice(0, 8).map((r) => {
                const better = r.last_14_days < r.previous_14_days, worse = r.last_14_days > r.previous_14_days;
                return (
                  <div key={r.code} className="bar-row" title={`${r.label}: önceki 14 gün ${r.previous_14_days}, son 14 gün ${r.last_14_days}`}>
                    <span>{r.label}</span>
                    <span className="bars">
                      <span className="bar" style={{ width: `${(r.last_14_days / max) * 100}%`, background: "var(--series-1)" }} />
                      <span className="bar" style={{ width: `${(r.previous_14_days / max) * 100}%`, background: "var(--series-2)" }} />
                    </span>
                    <span className={`tag ${better ? "good" : worse ? "red" : ""}`}>{better ? "azaldı" : worse ? "arttı" : "aynı"}</span>
                  </div>
                );
              })}
            </div>
          ) : <p className="muted">Henüz kayıtlı hata yok. Konuştukça burası dolacak.</p>}

          <h2>Seviyeler</h2>
          {Object.keys(p.levels).length ? (
            <div className="levels">{SKILLS.map((s) => <div key={s} className="level"><b>{p.levels[s] || "—"}</b><span>{SKILL_TR[s]}</span></div>)}</div>
          ) : <p className="muted">Seviye testinden sonra burada görünecek.</p>}
          {p.level_history.length > 0 && (
            <p className="small muted" style={{ marginTop: 10 }}>
              Son değişiklikler: {p.level_history.slice(-4).reverse().map((h) => `${SKILL_TR[h.skill]} ${h.level} (${fmtDate(h.date)})`).join(", ")}
            </p>
          )}
        </section>

        <section>
          <h2>Son düzeltmeler</h2>
          {errors.length ? (
            <div className="panel markup">
              {errors.map((e) => (
                <div key={e.id} className="mark">
                  <del>{e.wrong}</del><ins>{e.right}</ins>
                  <span className="why">{ERROR_LABEL[e.code] || e.code}, {fmtDate(e.created_at)}</span>
                </div>
              ))}
            </div>
          ) : <p className="muted">Koçun düzelttiği cümleler burada birikir.</p>}
        </section>
      </div>
    </div>
  );
}
