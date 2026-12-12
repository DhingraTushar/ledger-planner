import React, { useEffect, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { fmtMinutes, parseDate } from '../lib/date.js';
import { shade } from '../lib/colors.js';

export function Modal({ title, onClose, children, footer, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.activeElement;
    return () => { window.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [onClose]);
  return (
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-actions">{footer}</div>}
      </div>
    </div>
  );
}

export const Field = ({ label, hint, children, row }) => (
  <label className={`field ${row ? 'row' : ''}`}>
    <span className="field-label">{label}{hint && <em> {hint}</em>}</span>
    {children}
  </label>
);

export function Pills({ options, value, onChange, colorOf, multi }) {
  const isOn = (v) => (multi ? value.includes(v) : value === v);
  return (
    <div className="pill-row" role={multi ? 'group' : 'radiogroup'}>
      {options.map((o) => {
        const v = typeof o === 'object' ? o.value : o, label = typeof o === 'object' ? o.label : o;
        return (
          <button type="button" key={v} className={`pill ${isOn(v) ? 'active' : ''}`} aria-pressed={isOn(v)}
            style={colorOf ? { '--pc': shade(colorOf(v)) } : undefined}
            onClick={() => onChange(multi ? (isOn(v) ? value.filter((x) => x !== v) : [...value, v]) : v)}>
            {colorOf && <i className="dot" />}{label}
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({ label, onPrev, onNext, onToday }) {
  return (
    <div className="stepper">
      <button className="icon-btn" aria-label="Previous" onClick={onPrev}><ChevronLeft size={18} /></button>
      <span className="stepper-label">{label}</span>
      <button className="icon-btn" aria-label="Next" onClick={onNext}><ChevronRight size={18} /></button>
      {onToday && <button className="btn ghost sm" onClick={onToday}>Today</button>}
    </div>
  );
}

export const Stat = ({ label, value, sub, tone }) => (
  <div className={`stat-card ${tone || ''}`}>
    <div className="stat-label">{label}</div>
    <div className="stat-value">{value}</div>
    {sub && <div className="stat-sub">{sub}</div>}
  </div>
);

export const Empty = ({ icon: Icon, title, children, action }) => (
  <div className="empty">
    {Icon && <Icon size={26} />}
    <div className="empty-title">{title}</div>
    {children && <div className="muted">{children}</div>}
    {action}
  </div>
);

export const Section = ({ title, icon: Icon, right, children }) => (
  <section className="section">
    <div className="section-head"><h2>{Icon && <Icon size={16} />}{title}</h2>{right}</div>
    {children}
  </section>
);

// Ideal-vs-actual bar (the planner's signature element).
export function LedgerBar({ label, ideal, actual, color, fmt = fmtMinutes }) {
  const max = Math.max(ideal, actual, 1) * 1.12;
  const over = ideal > 0 && actual > ideal;
  return (
    <div className="ledgerbar">
      <div className="ledgerbar-head">
        <span className="ledgerbar-label"><i className="dot" style={{ background: shade(color) }} />{label}</span>
        <span className="mono small">{fmt(actual)}<span className="muted"> / {fmt(ideal)}</span></span>
      </div>
      <div className="ledgerbar-track" role="meter" aria-valuemin={0} aria-valuemax={ideal} aria-valuenow={Math.round(actual)} aria-label={label}>
        <div className="ledgerbar-fill" style={{ width: `${(actual / max) * 100}%`, background: shade(color) }} />
        {ideal > 0 && <div className="ledgerbar-ideal" style={{ left: `${(ideal / max) * 100}%` }} />}
      </div>
      {over && <div className="ledgerbar-over">{fmt(actual - ideal)} over</div>}
    </div>
  );
}

// Measure the chart container so SVG text renders at its real size at any width.
function useWidth(fallback = 640) {
  const ref = useRef(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

// Hover tooltip helper for SVG charts: maps pointer x to the nearest index.
function useHoverIndex(count, padL, plotW, width) {
  const [idx, setIdx] = useState(null);
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * width - padL;
    const i = Math.round((x / plotW) * (count - 1));
    setIdx(i < 0 || i > count - 1 ? null : i);
  };
  return { idx, onMove, onLeave: () => setIdx(null) };
}

// Cumulative spend vs ideal line for one month. Single y-axis (money).
export function BurnChart({ cum, dim, budget, elapsed, fmt }) {
  const [wrapRef, W] = useWidth();
  const H = 200, L = 44, R = 12, T = 12, B = 24;
  const pw = W - L - R, ph = H - T - B;
  const maxY = Math.max(budget, cum[Math.max(0, elapsed)] || 0, 1) * 1.08;
  const x = (d) => L + (d / dim) * pw, y = (v) => T + ph - (v / maxY) * ph;
  const pts = []; for (let d = 0; d <= elapsed; d++) pts.push(`${x(d)},${y(cum[d])}`);
  const hover = useHoverIndex(dim + 1, L, pw, W);
  const hi = hover.idx;
  const ticks = [0, 0.5, 1].map((f) => f * maxY);
  return (
    <div className="chart">
      <div className="chart-legend">
        <span><i className="key-line dashed" />Ideal pace</span>
        <span><i className="key-line" style={{ background: 'var(--series-1)' }} />Actual spend</span>
      </div>
      <div className="chart-wrap" ref={wrapRef}>
        <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" onMouseMove={hover.onMove} onMouseLeave={hover.onLeave} role="img" aria-label="Cumulative spending against ideal pace">
          {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 6} y={y(v) + 4} className="axis" textAnchor="end">{fmt(v)}</text></g>)}
          {[1, Math.ceil(dim / 2), dim].map((d) => <text key={d} x={x(d)} y={H - 6} className="axis" textAnchor="middle">{d}</text>)}
          <line x1={x(0)} y1={y(0)} x2={x(dim)} y2={y(budget)} className="ideal-line" />
          {elapsed > 0 && <polyline points={pts.join(' ')} fill="none" stroke="var(--series-1)" strokeWidth="2" strokeLinejoin="round" />}
          {elapsed > 0 && <circle cx={x(elapsed)} cy={y(cum[elapsed])} r="4.5" fill="var(--series-1)" stroke="var(--card)" strokeWidth="2" />}
          {hi != null && hi > 0 && <line x1={x(hi)} x2={x(hi)} y1={T} y2={T + ph} className="crosshair" />}
        </svg>
        {hi != null && hi > 0 && (
          <div className="tooltip" style={{ left: `${(x(hi) / W) * 100}%` }}>
            <b>Day {hi}</b>
            <div>Ideal: {fmt((budget / dim) * hi)}</div>
            {hi <= elapsed && <div>Actual: {fmt(cum[hi])}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

// Multi-series line chart over dates (grade history). series: [{ name, color, points:[{date, value}] }]
export function LineChart({ series, yMin = 0, yMax = 100, fmtY = (v) => `${Math.round(v)}%`, height = 200, refLine }) {
  const [wrapRef, W] = useWidth();
  const H = height, L = 40, R = 90, T = 12, B = 24;
  const pw = W - L - R, ph = H - T - B;
  const [hover, setHover] = useState(null);
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
  if (dates.length === 0) return null;
  const t0 = parseDate(dates[0]).getTime(), t1 = Math.max(parseDate(dates[dates.length - 1]).getTime(), t0 + 86400000);
  const x = (d) => L + ((parseDate(d).getTime() - t0) / (t1 - t0)) * pw, y = (v) => T + ph - ((v - yMin) / (yMax - yMin)) * ph;
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = null; dates.forEach((d) => { const dx = Math.abs(x(d) - px); if (!best || dx < best.dx) best = { d, dx }; });
    setHover(best && best.dx < 40 ? best.d : null);
  };
  // End labels, nudged apart so they don't collide.
  const ends = series.map((s) => ({ s, last: s.points[s.points.length - 1] })).filter((e) => e.last).map((e) => ({ ...e, ly: y(e.last.value) })).sort((a, b) => a.ly - b.ly);
  for (let i = 1; i < ends.length; i++) if (ends[i].ly - ends[i - 1].ly < 13) ends[i].ly = ends[i - 1].ly + 13;
  return (
    <div className="chart">
      {series.length > 1 && <div className="chart-legend">{series.map((s) => <span key={s.name}><i className="key-line" style={{ background: shade(s.color) }} />{s.name}</span>)}</div>}
      <div className="chart-wrap" ref={wrapRef}>
        <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" onMouseMove={onMove} onMouseLeave={() => setHover(null)} role="img" aria-label="Trend over time">
          {[yMin, (yMin + yMax) / 2, yMax].map((v) => <g key={v}><line x1={L} x2={L + pw} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 6} y={y(v) + 4} className="axis" textAnchor="end">{fmtY(v)}</text></g>)}
          {refLine != null && <line x1={L} x2={L + pw} y1={y(refLine.value)} y2={y(refLine.value)} className="ideal-line" />}
          {[dates[0], dates[dates.length - 1]].map((d, i) => <text key={i} x={x(d)} y={H - 6} className="axis" textAnchor={i ? 'end' : 'start'}>{parseDate(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</text>)}
          {series.map((s) => (
            <g key={s.name}>
              <polyline points={s.points.map((p) => `${x(p.date)},${y(p.value)}`).join(' ')} fill="none" stroke={shade(s.color)} strokeWidth="2" strokeLinejoin="round" />
              {s.points.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r="4" fill={shade(s.color)} stroke="var(--card)" strokeWidth="2" />)}
            </g>
          ))}
          {ends.map((e) => <text key={e.s.name} x={L + pw + 8} y={e.ly + 4} className="end-label">{e.s.name.length > 12 ? `${e.s.name.slice(0, 11)}…` : e.s.name}</text>)}
          {hover && <line x1={x(hover)} x2={x(hover)} y1={T} y2={T + ph} className="crosshair" />}
        </svg>
        {hover && (
          <div className="tooltip" style={{ left: `${(x(hover) / W) * 100}%` }}>
            <b>{parseDate(hover).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</b>
            {series.map((s) => { const p = s.points.find((q) => q.date === hover); return p ? <div key={s.name}><i className="dot" style={{ background: shade(s.color) }} />{s.name}: {fmtY(p.value)}</div> : null; })}
          </div>
        )}
      </div>
    </div>
  );
}

// Simple single-series column chart (SPI per semester).
export function ColumnChart({ data, max = 10, fmt = (v) => v.toFixed(2) }) {
  const [hi, setHi] = useState(null);
  return (
    <div className="columns" role="img" aria-label="Values per semester">
      {data.map((d, i) => (
        <div key={d.label} className="col" onMouseEnter={() => setHi(i)} onMouseLeave={() => setHi(null)} onFocus={() => setHi(i)} tabIndex={0}>
          <div className="col-val mono">{d.value != null ? fmt(d.value) : '—'}</div>
          <div className="col-track"><div className={`col-fill ${d.muted ? 'muted-fill' : ''}`} style={{ height: `${((d.value || 0) / max) * 100}%` }} /></div>
          <div className="col-label">{d.label}</div>
          {hi === i && d.tip && <div className="tooltip col-tip">{d.tip}</div>}
        </div>
      ))}
    </div>
  );
}

export function RatingRow({ value, onChange, labels, ariaLabel }) {
  return (
    <div className="rating-row" role="radiogroup" aria-label={ariaLabel}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" className={`rating ${value === n ? 'active' : ''}`} aria-pressed={value === n} title={labels?.[n - 1]} onClick={() => onChange(n)}>{n}</button>
      ))}
    </div>
  );
}

export function useNow(interval = 15000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), interval); return () => clearInterval(t); }, [interval]);
  return now;
}
