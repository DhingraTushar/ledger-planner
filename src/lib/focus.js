// Focus timers: Pomodoro, a countdown timer and a stopwatch.
// Time spent in a focus phase is logged onto a task (so it fills the weekly
// category progress bars). Session state lives in localStorage, per device, so a
// reload or a sleeping laptop doesn't lose it; all maths uses timestamps.
import { store } from '../data/store.js';
import { withInstance, getInstance } from './recurrence.js';
import { todayStr, uid } from './date.js';
import { showAlert } from './notify.js';

const KEY = 'ledger-focus';
const STOPWATCH_CAP = 4 * 3600000; // a forgotten stopwatch pauses itself after 4 hours
const FLUSH_EVERY = 60000; // log running focus time at least once a minute

let state = load();
let summary = null; // last finished session, for the "nice work" card
let prepared = null; // task picked from a task row's Focus button
const subs = new Set();

function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } }
function save(next) {
  state = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY);
  emit();
}
function emit() { subs.forEach((f) => f()); }
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const getState = () => state;
export const getSummary = () => summary;
export const clearSummary = () => { summary = null; emit(); };
export const prepare = (taskId, date) => { prepared = { taskId, date }; emit(); };
export const takePrepared = () => { const p = prepared; prepared = null; return p; };
export const peekPrepared = () => prepared;

// Another tab on this device changed the session.
window.addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); emit(); } });

export const elapsed = (s = state, now = Date.now()) => {
  if (!s) return 0;
  const e = s.elapsedBefore + (s.running ? now - s.runStart : 0);
  return s.phaseMs ? Math.min(e, s.phaseMs) : e;
};
export const remaining = (s = state, now = Date.now()) => (s?.phaseMs ? Math.max(0, s.phaseMs - elapsed(s, now)) : null);
// Ledger's own alerts are held while a focus phase runs in focus mode.
export const isQuiet = () => !!(state && state.running && state.phase === 'focus' && state.focusMode);

const phaseLen = (cfg, phase) => (phase === 'focus' ? cfg.focus : phase === 'short' ? cfg.short : cfg.long) * 60000;

function logToTask(taskId, date, ms) {
  const t = store.get('task', taskId);
  if (!t || ms <= 0) return;
  const i = getInstance(t, date);
  store.put('task', withInstance(t, date, { actualMinutes: (i.actualMinutes || 0) + ms / 60000 }));
}

// Log focus time since the last log, up to `until`.
function flush(s, until = Date.now()) {
  if (!s || !s.running || s.phase !== 'focus') return s;
  // Another tab may have logged part of this already: continue from what is saved.
  const saved = load();
  if (saved && saved.startedAt === s.startedAt && saved.loggedUntil > s.loggedUntil) s = { ...s, loggedUntil: saved.loggedUntil, loggedMs: saved.loggedMs };
  const end = s.phaseMs ? Math.min(until, s.runStart + (s.phaseMs - s.elapsedBefore)) : until;
  const delta = end - s.loggedUntil;
  if (delta <= 0) return s;
  logToTask(s.taskId, s.date, delta);
  return { ...s, loggedUntil: end, loggedMs: s.loggedMs + delta };
}

function stopRowTimers() {
  const now = Date.now();
  store.all('task').forEach((t) => {
    if (!t.recurrence) { if (t.timerStart) store.put('task', { ...t, actualMinutes: (t.actualMinutes || 0) + (now - t.timerStart) / 60000, timerStart: null }); return; }
    const running = Object.entries(t.instances || {}).filter(([, i]) => i.timerStart);
    if (!running.length) return;
    const inst = { ...t.instances };
    running.forEach(([d, i]) => { inst[d] = { ...i, actualMinutes: (i.actualMinutes || 0) + (now - i.timerStart) / 60000, timerStart: null }; });
    store.put('task', { ...t, instances: inst });
  });
}

// ---------- sound ----------
let audio = null;
const unlockAudio = () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch { /* no audio */ } };
export function chime() {
  if (!audio || state?.sound === false) return;
  const t0 = audio.currentTime;
  [660, 880, 990].forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + i * 0.22);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.22 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.22 + 0.6);
    o.connect(g).connect(audio.destination); o.start(t0 + i * 0.22); o.stop(t0 + i * 0.22 + 0.65);
  });
}

// ---------- wake lock & full screen ----------
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
export function enterFullscreen() {
  const el = document.documentElement;
  const req = el.requestFullscreen || el.webkitRequestFullscreen;
  if (req && !document.fullscreenElement && !document.webkitFullscreenElement) { try { const p = req.call(el); if (p?.catch) p.catch(() => {}); } catch { /* not allowed */ } }
}
export function exitFullscreen() {
  const ex = document.exitFullscreen || document.webkitExitFullscreen;
  if (ex && (document.fullscreenElement || document.webkitFullscreenElement)) { try { const p = ex.call(document); if (p?.catch) p.catch(() => {}); } catch { /* ignore */ } }
}

// ---------- actions ----------
// opts: { mode: 'pomodoro'|'timer'|'stopwatch', taskId?, date?, newTask?: {title, category}, minutes?, cfg, focusMode, sound }
export function start(opts) {
  unlockAudio();
  stopRowTimers();
  let { taskId, date } = opts;
  const today = todayStr();
  if (!taskId) {
    taskId = uid();
    date = today;
    store.put('task', {
      id: taskId, title: opts.newTask?.title?.trim() || 'Focus session', category: opts.newTask?.category, priority: 'Medium', date: today, time: '',
      estimatedMinutes: opts.mode === 'timer' ? opts.minutes : opts.mode === 'pomodoro' ? opts.cfg.focus : 0,
      recurrence: null, instances: {}, completed: false, actualMinutes: 0, timerStart: null, notes: '',
    });
  }
  const t = store.get('task', taskId);
  if (!date) date = t?.recurrence ? today : t?.date || today;
  const now = Date.now();
  const cfg = opts.cfg;
  summary = null;
  save({
    mode: opts.mode, taskId, date, cfg, focusMode: opts.focusMode !== false, sound: opts.sound !== false,
    phase: 'focus', phaseMs: opts.mode === 'timer' ? opts.minutes * 60000 : opts.mode === 'pomodoro' ? phaseLen(cfg, 'focus') : null,
    running: true, runStart: now, elapsedBefore: 0, loggedUntil: now, loggedMs: 0, cycle: 0, distractions: 0, startedAt: now, view: opts.focusMode !== false,
  });
  if (state.focusMode) { enterFullscreen(); keepAwake(true); }
}
export function pause() {
  if (!state?.running) return;
  const now = Date.now();
  const s = flush(state, now);
  save({ ...s, elapsedBefore: elapsed(s, now), running: false });
  keepAwake(false);
}
export function resume() {
  if (!state || state.running) return;
  unlockAudio();
  const now = Date.now();
  save({ ...state, running: true, runStart: now, loggedUntil: now });
  if (state.focusMode) keepAwake(true);
}
export function stop() {
  if (!state) return;
  const s = flush(state, Date.now());
  summary = { taskId: s.taskId, date: s.date, loggedMs: s.loggedMs, cycles: s.cycle, mode: s.mode };
  save(null);
  keepAwake(false); exitFullscreen();
}
export function addMinutes(m) {
  if (!state?.phaseMs) return;
  const wasDone = state.phase === 'done';
  if (wasDone) { const now = Date.now(); save({ ...state, phase: 'focus', phaseMs: m * 60000, elapsedBefore: 0, running: true, runStart: now, loggedUntil: now }); return; }
  save({ ...state, phaseMs: state.phaseMs + m * 60000 });
}
export function skipBreak() {
  if (!state || state.phase === 'focus') return;
  const now = Date.now();
  save({ ...state, phase: 'focus', phaseMs: phaseLen(state.cfg, 'focus'), elapsedBefore: 0, running: true, runStart: now, loggedUntil: now });
  if (state.focusMode) keepAwake(true);
}
export function setView(on) {
  if (!state) return;
  save({ ...state, view: on });
  if (on && state.focusMode) enterFullscreen(); else if (!on) exitFullscreen();
}

// ---------- engine ----------
function phaseEnd(s) {
  const endAt = s.runStart + (s.phaseMs - s.elapsedBefore);
  s = flush(s, endAt);
  const task = store.get('task', s.taskId);
  if (s.mode === 'timer') {
    save({ ...s, phase: 'done', running: false, elapsedBefore: s.phaseMs });
    keepAwake(false);
    chime();
    showAlert("Time's up", `${task?.title || 'Focus session'}: ${Math.round(s.phaseMs / 60000)} min done and logged.`, 'focus-end');
    return;
  }
  if (s.phase === 'focus') {
    const cycle = s.cycle + 1;
    const next = cycle % (s.cfg.longEvery || 4) === 0 ? 'long' : 'short';
    // Breaks start by themselves; the next focus waits for you.
    save({ ...s, cycle, phase: next, phaseMs: phaseLen(s.cfg, next), running: true, runStart: endAt, elapsedBefore: 0, loggedUntil: endAt });
    keepAwake(false);
    chime();
    showAlert('Focus done, take a break', `${next === 'long' ? s.cfg.long : s.cfg.short} min break. Pomodoro ${cycle} logged to “${task?.title || 'your task'}”.`, 'focus-end');
  } else {
    save({ ...s, phase: 'focus', phaseMs: phaseLen(s.cfg, 'focus'), running: false, elapsedBefore: 0 });
    chime();
    showAlert('Break over', 'Ready for the next pomodoro? Press Start when you are.', 'focus-end');
  }
}

function tick() {
  // Re-read the saved session each second, so several open tabs act as one timer.
  const saved = load();
  if (JSON.stringify(saved) !== JSON.stringify(state)) { state = saved; emit(); }
  if (!state) return;
  const now = Date.now();
  if (state.running && state.phaseMs && elapsed(state, now) >= state.phaseMs) { phaseEnd(state); return; }
  if (state.running && !state.phaseMs && elapsed(state, now) >= STOPWATCH_CAP) {
    const s = flush(state, state.runStart + (STOPWATCH_CAP - state.elapsedBefore));
    save({ ...s, running: false, elapsedBefore: STOPWATCH_CAP, capped: true });
    keepAwake(false);
    return;
  }
  if (state.running && state.phase === 'focus' && now - state.loggedUntil >= FLUSH_EVERY) { save(flush(state, now)); return; }
  if (state.running) emit(); // redraw the clock
}
setInterval(tick, 1000);

document.addEventListener('visibilitychange', () => {
  if (!state) return;
  if (document.visibilityState === 'hidden' && state.running && state.phase === 'focus') save({ ...state, distractions: (state.distractions || 0) + 1 });
  if (document.visibilityState === 'visible') { tick(); if (state?.running && state.phase === 'focus' && state.focusMode) keepAwake(true); }
});
// A task row's own play button pauses the focus timer, so time is never counted twice.
window.addEventListener('ledger-row-timer', () => pause());
// Re-acquire the wake lock / fullscreen state if the page was restored with a running session.
if (state?.running && state.focusMode) keepAwake(true);

export const fmtClockMs = (ms) => {
  const t = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
