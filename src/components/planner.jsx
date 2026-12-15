import React, { useState } from 'react';
import { Play, Pause, Check, Clock, Trash2, Repeat, Flag, SkipForward, Bell, GraduationCap, Timer } from 'lucide-react';
import * as focus from '../lib/focus.js';
import { getInstance, occActual, describeRecurrence } from '../lib/recurrence.js';
import { fmtMinutes, fmtClock, minutesOf, parseDateTime, timeRemaining, todayStr, DOW_SHORT, DAY_LETTERS, pad, parseDate } from '../lib/date.js';
import { freeIntervals } from '../lib/study.js';
import { shade } from '../lib/colors.js';
import * as act from '../data/actions.js';
import { Pills } from './ui.jsx';
import { useSettings } from '../data/hooks.js';

export function DayTimeline({ date, occurrences, tasks, settings, now, catColor, compact }) {
  const a = settings.dayStartHour, b = settings.dayEndHour;
  const span = (b - a) * 60;
  const timed = occurrences.filter((o) => o.item.time);
  const isToday = date === todayStr();
  const nowMin = new Date(now).getHours() * 60 + new Date(now).getMinutes();
  const free = freeIntervals(tasks, date, a, b, isToday ? nowMin : 0);
  const freeTotal = free.reduce((s, [x, y]) => s + (y - x), 0);
  const pos = (m) => `${Math.min(100, Math.max(0, ((m - a * 60) / span) * 100))}%`;
  return (
    <div className={`timeline ${compact ? 'compact' : ''}`}>
      {!compact && (
        <div className="timeline-head">
          <span className="mono small muted">{pad(a)}:00</span>
          <span className="small"><b>{fmtMinutes(freeTotal)}</b> <span className="muted">{isToday ? 'free for the rest of today' : 'free'}</span></span>
          <span className="mono small muted">{pad(b)}:00</span>
        </div>
      )}
      <div className="timeline-track" aria-label={`Schedule, ${fmtMinutes(freeTotal)} free`}>
        {timed.map((o) => {
          const s = minutesOf(o.item.time), e = s + (Number(o.item.estimatedMinutes) || 30);
          const done = getInstance(o.item, o.date).completed;
          return (
            <div key={`${o.item.id}${o.date}`} className={`timeline-block ${done ? 'done' : ''}`} title={`${fmtClock(o.item.time)} · ${o.item.title}`}
              style={{ left: pos(s), width: `calc(${pos(e)} - ${pos(s)})`, background: shade(catColor[o.item.category] || '#8a8f99') }}>
              {!compact && <span>{o.item.title}</span>}
            </div>
          );
        })}
        {isToday && nowMin >= a * 60 && nowMin <= b * 60 && <div className="timeline-now" style={{ left: pos(nowMin) }} />}
      </div>
    </div>
  );
}

function CategoryPopover({ task, onClose }) {
  const s = useSettings();
  const [name, setName] = useState('');
  const pick = (c) => { act.setCategory('task', task, c); onClose(); };
  return (
    <div className="popover cat-pop" onClick={(e) => e.stopPropagation()}>
      <div className="small muted">Move to category</div>
      <div className="cat-pop-list">
        {s.categories.map((c) => (
          <button key={c.name} className={`cat-pop-item ${c.name === task.category ? 'on' : ''}`} style={{ '--cc': shade(c.color) }} onClick={() => pick(c.name)}><i className="dot" />{c.name}</button>
        ))}
      </div>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); const n = act.addCategory('task', name); if (n) pick(n); }}>
        <input placeholder="New category" value={name} onChange={(e) => setName(e.target.value)} aria-label="New category name" />
        <button className="btn sm">Add</button>
      </form>
    </div>
  );
}

function LogTimePopover({ onLog, onClose }) {
  const [v, setV] = useState('');
  return (
    <div className="popover" onClick={(e) => e.stopPropagation()}>
      <div className="small muted">Add time spent</div>
      <div className="pill-row">{[15, 30, 60].map((m) => <button key={m} className="pill" onClick={() => { onLog(m); onClose(); }}>+{m}m</button>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); const n = Number(v); if (n) { onLog(n); onClose(); } }} className="inline-form">
        <input type="number" inputMode="numeric" placeholder="min" value={v} onChange={(e) => setV(e.target.value)} autoFocus />
        <button className="btn sm primary">Add</button>
      </form>
    </div>
  );
}

export function TaskRow({ occ, now, catColor, onEdit, showDate }) {
  const { item: t, date } = occ;
  const inst = getInstance(t, date);
  const actual = occActual(t, date, now);
  const running = !!inst.timerStart;
  const [logOpen, setLogOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const deadline = !t.recurrence && !inst.completed && t.time ? timeRemaining(parseDateTime(date, t.time), now) : null;
  const overdueDay = !t.recurrence && !inst.completed && date < todayStr();
  return (
    <div className={`task-row ${inst.completed ? 'done' : ''} ${running ? 'running' : ''}`} style={{ '--cc': shade(catColor[t.category] || '#8a8f99') }}>
      <button className={`check ${inst.completed ? 'on' : ''}`} aria-label={inst.completed ? 'Mark not done' : 'Mark done'} onClick={() => act.toggleOccurrence('task', t, date)}>{inst.completed && <Check size={14} />}</button>
      <div className="task-main" onClick={() => onEdit(t)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onEdit(t); }}>
        <div className="task-title">
          {t.priority === 'High' && <Flag size={12} className="pr-high" aria-label="High priority" />}
          {t.examId && <GraduationCap size={12} aria-label="Study block" />}
          {t.title}
        </div>
        <div className="task-meta">
          <span className="pop-anchor left" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <button type="button" className="cat-chip as-btn" title="Change category" aria-label={`Category: ${t.category}. Change category`} onClick={() => setCatOpen((o) => !o)}><i className="dot" />{t.category}</button>
            {catOpen && <><div className="pop-backdrop" onClick={() => setCatOpen(false)} /><CategoryPopover task={t} onClose={() => setCatOpen(false)} /></>}
          </span>
          {showDate && <span>{parseDate(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>}
          {t.time && <span className="mono">{fmtClock(t.time)}</span>}
          {t.recurrence && <span title={describeRecurrence(t.recurrence)}><Repeat size={11} /></span>}
          {(t.estimatedMinutes > 0 || actual > 0) && <span className="mono">{fmtMinutes(actual)}{t.estimatedMinutes ? ` / ${fmtMinutes(t.estimatedMinutes)}` : ''}</span>}
          {deadline && <span className={`mono ${deadline.overdue ? 'danger' : deadline.urgent ? 'urgent' : ''}`}>{deadline.str}</span>}
          {overdueDay && !deadline && <span className="danger">overdue</span>}
        </div>
      </div>
      <div className="row-actions">
        {!inst.completed && (running
          ? <button className="icon-btn active" aria-label="Pause timer" onClick={() => act.stopTimer(t, date)}><Pause size={16} /></button>
          : <button className="icon-btn" aria-label="Start timer" onClick={() => act.startTimer(t, date)}><Play size={16} /></button>)}
        {!inst.completed && <button className="icon-btn" aria-label="Focus timer for this task" title="Focus timer (Pomodoro / timer)" onClick={() => { focus.prepare(t.id, date); location.hash = 'focus'; }}><Timer size={16} /></button>}
        <div className="pop-anchor">
          <button className="icon-btn" aria-label="Log time" onClick={() => setLogOpen((o) => !o)}><Clock size={16} /></button>
          {logOpen && <><div className="pop-backdrop" onClick={() => setLogOpen(false)} /><LogTimePopover onLog={(m) => act.logMinutes(t, date, m)} onClose={() => setLogOpen(false)} /></>}
        </div>
        {t.recurrence
          ? <button className="icon-btn" aria-label="Skip this session" title="Skip this session" onClick={() => act.skipOccurrence('task', t, date)}><SkipForward size={16} /></button>
          : <button className="icon-btn" aria-label="Delete task" onClick={() => act.deleteItem('task', t)}><Trash2 size={16} /></button>}
      </div>
    </div>
  );
}

export function ReminderRow({ occ, onEdit, showDate = true }) {
  const { item: r, date } = occ;
  const inst = getInstance(r, date);
  return (
    <div className={`task-row reminder ${inst.completed ? 'done' : ''}`}>
      <button className={`check ${inst.completed ? 'on' : ''}`} aria-label={inst.completed ? 'Mark not done' : 'Mark done'} onClick={() => act.toggleOccurrence('reminder', r, date)}>{inst.completed && <Check size={14} />}</button>
      <div className="task-main" onClick={() => onEdit(r)} role="button" tabIndex={0}>
        <div className="task-title"><Bell size={12} />{r.title}</div>
        <div className="task-meta">
          {showDate && <span>{parseDate(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</span>}
          {r.time && <span className="mono">{fmtClock(r.time)}</span>}
          {r.recurrence && <span title={describeRecurrence(r.recurrence)}><Repeat size={11} /></span>}
          {r.note && <span className="muted ellipsis">{r.note}</span>}
        </div>
      </div>
      <div className="row-actions">
        {r.recurrence
          ? <button className="icon-btn" aria-label="Skip" onClick={() => act.skipOccurrence('reminder', r, date)}><SkipForward size={16} /></button>
          : <button className="icon-btn" aria-label="Delete reminder" onClick={() => act.deleteItem('reminder', r)}><Trash2 size={16} /></button>}
      </div>
    </div>
  );
}

const PRIORITY_ORDER = { High: 0, Medium: 1, Low: 2 };
export const sortOccurrences = (list) => [...list].sort((a, b) => {
  const da = getInstance(a.item, a.date).completed, db = getInstance(b.item, b.date).completed;
  if (da !== db) return da ? 1 : -1;
  if (a.date !== b.date) return a.date.localeCompare(b.date);
  if (!!a.item.time !== !!b.item.time) return a.item.time ? -1 : 1;
  if (a.item.time && b.item.time && a.item.time !== b.item.time) return a.item.time.localeCompare(b.item.time);
  return (PRIORITY_ORDER[a.item.priority] ?? 1) - (PRIORITY_ORDER[b.item.priority] ?? 1);
});

export function RecurrenceEditor({ value, onChange, startDate }) {
  const r = value;
  const mode = r ? r.freq || 'weekly' : 'none';
  const setMode = (m) => {
    if (m === 'none') return onChange(null);
    const dow = (startDate ? (parseDate(startDate).getDay() + 6) % 7 : (new Date().getDay() + 6) % 7);
    onChange({ freq: m, interval: r?.interval || 1, days: r?.days?.length ? r.days : [dow], until: r?.until || null });
  };
  return (
    <div className="recur">
      <Pills options={[{ value: 'none', label: 'One-time' }, { value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }]} value={mode} onChange={setMode} />
      {r && (
        <div className="recur-detail">
          {r.freq === 'weekly' && (
            <div className="dow-row" role="group" aria-label="Repeat on">
              {DAY_LETTERS.map((l, i) => (
                <button type="button" key={i} title={DOW_SHORT[i]} aria-label={DOW_SHORT[i]} aria-pressed={r.days.includes(i)} className={`dow ${r.days.includes(i) ? 'on' : ''}`}
                  onClick={() => onChange({ ...r, days: r.days.includes(i) ? r.days.filter((d) => d !== i) : [...r.days, i].sort() })}>{l}</button>
              ))}
            </div>
          )}
          <div className="inline-fields">
            <label className="mini">Every <input type="number" min="1" max="12" value={r.interval || 1} onChange={(e) => onChange({ ...r, interval: Math.max(1, Number(e.target.value) || 1) })} /> {r.freq === 'daily' ? 'day(s)' : r.freq === 'weekly' ? 'week(s)' : 'month(s)'}</label>
            <label className="mini">Until <input type="date" value={r.until || ''} onChange={(e) => onChange({ ...r, until: e.target.value || null })} /></label>
          </div>
          {r.freq === 'monthly' && <div className="small muted">Repeats on day {parseDate(startDate).getDate()} of the month (last day in shorter months).</div>}
        </div>
      )}
    </div>
  );
}

