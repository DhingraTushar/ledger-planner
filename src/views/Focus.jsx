import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Play, Pause, Square, SkipForward, Plus, Timer, Maximize2, Minimize2, BellOff, Check, Hourglass, Watch } from 'lucide-react';
import { useKind, useSettings, saveSettings } from '../data/hooks.js';
import { store } from '../data/store.js';
import { Section, Pills, Field, LedgerBar } from '../components/ui.jsx';
import * as focus from '../lib/focus.js';
import * as act from '../data/actions.js';
import { occurrencesOn, getInstance, occActual, occurrencesBetween } from '../lib/recurrence.js';
import { todayStr, fmtMinutes, fmtClock, relDay, weekStartOf, addDays, addDaysStr } from '../lib/date.js';

const useFocus = () => useSyncExternalStore(focus.subscribe, focus.getState);
const useFocusTick = () => { useSyncExternalStore(focus.subscribe, () => (focus.getState()?.running ? Math.floor(Date.now() / 1000) : 0)); };

const MODES = [
  { value: 'pomodoro', label: 'Pomodoro' },
  { value: 'timer', label: 'Timer' },
  { value: 'stopwatch', label: 'Stopwatch' },
];
const PHASE_LABEL = { focus: 'Focus', short: 'Short break', long: 'Long break', done: "Time's up" };

function platform() {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPad|iPhone/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ipad';
  if (/Windows/.test(ua)) return 'windows';
  if (/Linux|X11/.test(ua)) return 'linux';
  return 'other';
}
const DND_STEPS = {
  windows: ['Windows', 'Press Win + N and click the bell (Do not disturb). Or start a focus session in the Clock app, which turns Do not disturb on for you.'],
  android: ['Android', 'Swipe down twice and tap Do Not Disturb. For more, use Settings → Digital Wellbeing → Focus mode to pause distracting apps.'],
  ipad: ['iPad', 'Swipe down from the top-right corner, tap Focus, then Do Not Disturb.'],
  linux: ['Linux', 'GNOME: click the clock and switch on Do Not Disturb. KDE: click the notifications icon and choose Do not disturb.'],
};

// Tasks worth focusing on: today's open sessions, overdue and the next two weeks' one-off tasks.
function useFocusTargets() {
  const tasks = useKind('task');
  return useMemo(() => {
    const today = todayStr();
    const todays = occurrencesOn(tasks, today).filter((o) => !getInstance(o.item, o.date).completed);
    const ids = new Set(todays.map((o) => o.item.id));
    const later = tasks.filter((t) => !t.recurrence && !t.completed && !ids.has(t.id) && t.date <= addDaysStr(today, 14))
      .sort((a, b) => a.date.localeCompare(b.date)).map((t) => ({ item: t, date: t.date }));
    return [...todays, ...later];
  }, [tasks]);
}

function Ring({ fraction, size = 260, children, tone }) {
  const r = size / 2 - 10, c = 2 * Math.PI * r;
  return (
    <div className="focus-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
        {fraction != null && <circle cx={size / 2} cy={size / 2} r={r} className={`ring-fill ${tone}`} strokeDasharray={c} strokeDashoffset={c * (1 - fraction)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}

function Clock({ st, size }) {
  useFocusTick();
  const rem = focus.remaining(st), el = focus.elapsed(st);
  const fraction = st.phaseMs ? el / st.phaseMs : null;
  const task = store.get('task', st.taskId);
  return (
    <Ring fraction={fraction} size={size} tone={st.phase === 'focus' ? 'focus' : 'rest'}>
      <div className="focus-phase">{st.mode === 'stopwatch' ? 'Stopwatch' : PHASE_LABEL[st.phase]}{!st.running && st.phase !== 'done' ? ' · paused' : ''}</div>
      <div className="focus-time mono" role="timer" aria-live="off">{focus.fmtClockMs(st.phaseMs ? rem : el)}</div>
      <div className="focus-task">{task?.title || 'Focus session'}</div>
      {st.mode === 'pomodoro' && (
        <div className="pomo-dots" aria-label={`${st.cycle} pomodoros done`}>
          {Array.from({ length: st.cfg.longEvery || 4 }, (_, i) => <i key={i} className={i < st.cycle % (st.cfg.longEvery || 4) || (st.cycle > 0 && st.cycle % (st.cfg.longEvery || 4) === 0 && st.phase === 'long') ? 'on' : ''} />)}
        </div>
      )}
    </Ring>
  );
}

function Controls({ st }) {
  return (
    <div className="focus-controls">
      {st.phase === 'done' ? (
        <>
          <button className="btn" onClick={() => focus.addMinutes(5)}><Plus size={15} />5 min more</button>
          <button className="btn primary" onClick={focus.stop}><Check size={15} />Finish</button>
        </>
      ) : (
        <>
          {st.running
            ? <button className="btn big" onClick={focus.pause}><Pause size={18} />Pause</button>
            : <button className="btn primary big" onClick={focus.resume}><Play size={18} />{st.mode === 'pomodoro' && st.phase === 'focus' && st.elapsedBefore === 0 && st.cycle > 0 ? 'Start next pomodoro' : 'Resume'}</button>}
          {st.phase !== 'focus' && <button className="btn" onClick={focus.skipBreak}><SkipForward size={15} />Skip break</button>}
          {st.mode === 'timer' && <button className="btn ghost" onClick={() => focus.addMinutes(5)}><Plus size={15} />5 min</button>}
          <button className="btn ghost" onClick={focus.stop}><Square size={15} />Stop &amp; log</button>
        </>
      )}
    </div>
  );
}

function SessionMeta({ st }) {
  useFocusTick();
  const live = st.running && st.phase === 'focus' ? Date.now() - st.loggedUntil : 0;
  const logged = st.loggedMs + Math.max(0, live);
  return (
    <p className="small muted center">
      {fmtMinutes(Math.floor(logged / 60000))} logged this session{st.mode === 'pomodoro' ? ` · ${st.cycle} pomodoro${st.cycle === 1 ? '' : 's'} done` : ''}
      {st.distractions > 0 ? ` · switched away ${st.distractions}×` : ''}
      {st.capped ? ' · paused after 4 hours' : ''}
    </p>
  );
}

// ---------- full-screen focus view + floating mini timer (mounted once in the shell) ----------
export function FocusLayer({ go, view }) {
  const st = useFocus();
  useFocusTick();
  useEffect(() => {
    const base = 'Ledger';
    if (!st) { document.title = base; return; }
    const t = st.phaseMs ? focus.remaining(st) : focus.elapsed(st);
    document.title = `${focus.fmtClockMs(t)} · ${st.mode === 'stopwatch' ? 'Stopwatch' : PHASE_LABEL[st.phase]} – ${base}`;
  });
  useEffect(() => {
    if (!st?.view) return;
    const onKey = (e) => { if (e.key === 'Escape') focus.setView(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [st?.view]);
  if (!st) return null;
  if (st.view) {
    return (
      <div className={`focus-overlay ${st.phase === 'focus' ? '' : 'resting'}`} role="dialog" aria-label="Focus view">
        <button className="focus-exit" onClick={() => focus.setView(false)}><Minimize2 size={16} />Exit focus view</button>
        <Clock st={st} size={Math.min(340, window.innerWidth - 48)} />
        <Controls st={st} />
        <SessionMeta st={st} />
        {st.focusMode && st.phase === 'focus' && <p className="focus-quiet small"><BellOff size={13} /> Ledger alerts are held until this focus block ends</p>}
      </div>
    );
  }
  if (view === 'focus') return null;
  const t = st.phaseMs ? focus.remaining(st) : focus.elapsed(st);
  return (
    <button className={`focus-pill no-print ${st.phase !== 'focus' ? 'resting' : ''} ${st.running ? '' : 'paused'}`} onClick={() => go('focus')} aria-label="Open focus timer">
      <Timer size={15} /><span className="mono">{focus.fmtClockMs(t)}</span><span className="small">{st.mode === 'stopwatch' ? 'Stopwatch' : PHASE_LABEL[st.phase]}{st.running ? '' : ' · paused'}</span>
    </button>
  );
}

// ---------- the Focus page ----------
export default function FocusView({ now }) {
  const st = useFocus();
  const s = useSettings();
  const summary = useSyncExternalStore(focus.subscribe, focus.getSummary);
  const targets = useFocusTargets();
  const cfg = { ...{ focus: 25, short: 5, long: 15, longEvery: 4 }, ...(s.focus || {}) };
  const [mode, setMode] = useState(() => localStorage.getItem('ledger-focus-mode') || 'pomodoro');
  const prepared = focus.peekPrepared();
  const [target, setTarget] = useState(() => (prepared ? `${prepared.taskId}|${prepared.date}` : ''));
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(s.categories[0]?.name);
  const [minutes, setMinutes] = useState(45);
  const [focusMode, setFocusMode] = useState(() => localStorage.getItem('ledger-focus-dnd') !== '0');
  const [sound, setSound] = useState(() => localStorage.getItem('ledger-focus-sound') !== '0');
  const plat = platform();
  useEffect(() => { focus.takePrepared(); }, []);
  useEffect(() => { localStorage.setItem('ledger-focus-mode', mode); }, [mode]);
  const setCfg = (k, v) => saveSettings((cur) => ({ focus: { ...cfg, ...(cur.focus || {}), [k]: Math.max(1, Math.min(180, Number(v) || 1)) } }));

  const begin = () => {
    const [taskId, date] = target ? target.split('|') : [null, null];
    localStorage.setItem('ledger-focus-dnd', focusMode ? '1' : '0');
    localStorage.setItem('ledger-focus-sound', sound ? '1' : '0');
    focus.start({ mode, taskId, date, newTask: taskId ? null : { title, category }, minutes: Number(minutes) || 25, cfg, focusMode, sound });
  };

  // Progress bars: the task's time against its estimate, and its category's week.
  const tasks = useKind('task');
  const activeTask = st ? tasks.find((t) => t.id === st.taskId) : summary ? tasks.find((t) => t.id === summary.taskId) : null;
  const activeDate = st?.date || summary?.date;
  const weekMin = useMemo(() => {
    if (!activeTask) return 0;
    const ws = weekStartOf(new Date(now));
    return occurrencesBetween(tasks.filter((t) => t.category === activeTask.category), ws, addDays(ws, 7)).reduce((a, o) => a + occActual(o.item, o.date, now), 0);
  }, [tasks, activeTask, now]);
  const cat = activeTask && s.categories.find((c) => c.name === activeTask.category);

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Focus</h1><p className="page-sub">Pomodoro, timer or stopwatch. Focus time is logged to the task automatically.</p></div>
      </header>

      {st ? (
        <section className="card focus-card">
          <Clock st={st} size={260} />
          <Controls st={st} />
          <SessionMeta st={st} />
          {!st.view && <button className="btn ghost sm" onClick={() => focus.setView(true)}><Maximize2 size={14} />Focus view</button>}
        </section>
      ) : (
        <>
          {summary && (
            <div className="banner good focus-summary">
              <Check size={16} /> Session finished: <b>{fmtMinutes(Math.round(summary.loggedMs / 60000))}</b> logged to “{store.get('task', summary.taskId)?.title || 'your task'}”
              {summary.mode === 'pomodoro' && summary.cycles > 0 ? ` · ${summary.cycles} pomodoro${summary.cycles === 1 ? '' : 's'}` : ''}
              {activeTask && !getInstance(activeTask, activeDate).completed && <button className="btn sm" onClick={() => { act.toggleOccurrence('task', activeTask, activeDate); }}>Mark task done</button>}
              <button className="link-btn" onClick={focus.clearSummary}>Dismiss</button>
            </div>
          )}
          <section className="card focus-setup">
            <Field label="Type"><Pills options={MODES} value={mode} onChange={setMode} /></Field>
            <Field label="Working on">
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Something new (creates a task for today)</option>
                {targets.map((o) => (
                  <option key={`${o.item.id}|${o.date}`} value={`${o.item.id}|${o.date}`}>
                    {o.item.title} · {relDay(o.date)}{o.item.time ? ` ${fmtClock(o.item.time)}` : ''} · {o.item.category}
                  </option>
                ))}
              </select>
            </Field>
            {!target && (
              <div className="grid-2">
                <Field label="What"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Revise MA109 chapter 3" /></Field>
                <Field label="Category"><select value={category} onChange={(e) => setCategory(e.target.value)}>{s.categories.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
              </div>
            )}
            {mode === 'pomodoro' && (
              <div className="inline-fields">
                <label className="mini">Focus <input type="number" min="1" max="180" value={cfg.focus} onChange={(e) => setCfg('focus', e.target.value)} /> min</label>
                <label className="mini">Short break <input type="number" min="1" max="60" value={cfg.short} onChange={(e) => setCfg('short', e.target.value)} /> min</label>
                <label className="mini">Long break <input type="number" min="1" max="60" value={cfg.long} onChange={(e) => setCfg('long', e.target.value)} /> min</label>
                <label className="mini">Long break every <input type="number" min="2" max="10" value={cfg.longEvery} onChange={(e) => setCfg('longEvery', e.target.value)} /> pomodoros</label>
              </div>
            )}
            {mode === 'timer' && (
              <Field label="Duration">
                <div className="pill-row">
                  {[15, 25, 30, 45, 60, 90].map((m) => <button type="button" key={m} className={`pill ${Number(minutes) === m ? 'active' : ''}`} onClick={() => setMinutes(m)}>{m} min</button>)}
                  <input className="pill-input" type="number" min="1" max="600" value={minutes} onChange={(e) => setMinutes(e.target.value)} aria-label="Minutes" />
                </div>
              </Field>
            )}
            {mode === 'stopwatch' && <p className="small muted">Counts up until you stop it. Everything is logged to the task.</p>}
            <label className="check-line"><input type="checkbox" checked={focusMode} onChange={(e) => setFocusMode(e.target.checked)} /> <BellOff size={14} /> Focus mode: full screen, screen stays on, Ledger's alerts are held</label>
            <label className="check-line"><input type="checkbox" checked={sound} onChange={(e) => setSound(e.target.checked)} /> Play a chime when time's up</label>
            <button className="btn primary big" onClick={begin} disabled={!target && !category}>
              {mode === 'stopwatch' ? <Watch size={18} /> : mode === 'timer' ? <Hourglass size={18} /> : <Timer size={18} />}Start {MODES.find((m) => m.value === mode).label.toLowerCase()}
            </button>
          </section>
        </>
      )}

      {activeTask && (
        <Section title="Progress">
          <LedgerBar label={`${activeTask.title} (against its estimate)`} color={cat?.color} ideal={activeTask.estimatedMinutes || 0} actual={occActual(activeTask, activeDate, now)} />
          {cat && <LedgerBar label={`${cat.name} this week`} color={cat.color} ideal={cat.weeklyMinutes || 0} actual={weekMin} />}
        </Section>
      )}

      <Section title="Silence your device too" icon={BellOff}>
        <p className="small muted">A website can't switch on your device's Do Not Disturb, so do this once at the start of a session. Focus mode above covers Ledger itself.</p>
        {DND_STEPS[plat] && <p><b>{DND_STEPS[plat][0]}:</b> {DND_STEPS[plat][1]}</p>}
        <details>
          <summary className="small">Other devices</summary>
          {Object.entries(DND_STEPS).filter(([k]) => k !== plat).map(([k, [name, text]]) => <p key={k} className="small"><b>{name}:</b> {text}</p>)}
        </details>
      </Section>
    </div>
  );
}
