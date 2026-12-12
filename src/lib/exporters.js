// CSV export, JSON backup/restore and import from the first Ledger version.
import { store } from '../data/store.js';
import { uid } from './date.js';
import { migrateColor } from './colors.js';
import { coursePercent } from './grades.js';

const csvCell = (v) => {
  if (v == null) return '';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows, cols) => [cols.map((c) => c.label).join(','), ...rows.map((r) => cols.map((c) => csvCell(c.get(r))).join(','))].join('\n');

export function download(filename, text, type = 'text/csv') {
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const stamp = () => new Date().toISOString().slice(0, 10);

export function exportCsv(kind) {
  const all = (k) => store.all(k);
  if (kind === 'expenses') {
    download(`ledger-expenses-${stamp()}.csv`, toCsv(all('expense').sort((a, b) => a.date.localeCompare(b.date)), [
      { label: 'Date', get: (e) => e.date }, { label: 'Category', get: (e) => e.category }, { label: 'Amount', get: (e) => e.amount }, { label: 'Note', get: (e) => e.note },
    ]));
  } else if (kind === 'tasks') {
    download(`ledger-tasks-${stamp()}.csv`, toCsv(all('task'), [
      { label: 'Title', get: (t) => t.title }, { label: 'Category', get: (t) => t.category }, { label: 'Priority', get: (t) => t.priority },
      { label: 'Date', get: (t) => t.date }, { label: 'Time', get: (t) => t.time }, { label: 'Estimated min', get: (t) => t.estimatedMinutes },
      { label: 'Repeats', get: (t) => (t.recurrence ? t.recurrence.freq || 'weekly' : '') }, { label: 'Completed', get: (t) => (t.recurrence ? Object.values(t.instances || {}).filter((i) => i.completed).length + ' sessions' : t.completed ? 'yes' : 'no') },
      { label: 'Actual min', get: (t) => Math.round(t.recurrence ? Object.values(t.instances || {}).reduce((s, i) => s + (i.actualMinutes || 0), 0) : t.actualMinutes || 0) },
    ]));
  } else if (kind === 'grades') {
    const rows = [];
    all('course').forEach((c) => (c.assignments || []).forEach((a) => rows.push({ c, a })));
    download(`ledger-grades-${stamp()}.csv`, toCsv(rows, [
      { label: 'Semester', get: (r) => r.c.semester }, { label: 'Course', get: (r) => r.c.name }, { label: 'Credits', get: (r) => r.c.credits },
      { label: 'Assessment', get: (r) => r.a.title }, { label: 'Date', get: (r) => r.a.date }, { label: 'Score', get: (r) => r.a.score }, { label: 'Max', get: (r) => r.a.maxScore },
      { label: 'Weight %', get: (r) => r.a.weight }, { label: 'Course % so far', get: (r) => { const p = coursePercent(r.c); return p == null ? '' : p.toFixed(1); } }, { label: 'Final grade', get: (r) => r.c.finalGrade },
    ]));
  } else if (kind === 'wellbeing') {
    const days = {};
    const row = (d) => (days[d] = days[d] || { date: d });
    all('sleep').forEach((s) => Object.assign(row(s.date), { sleepMin: s.durationMinutes, sleepQuality: s.quality }));
    all('checkin').forEach((c) => Object.assign(row(c.date), { mood: c.mood, energy: c.energy }));
    all('workout').forEach((w) => { const r = row(w.date); r.workoutMin = (r.workoutMin || 0) + (Number(w.durationMinutes) || 0); });
    download(`ledger-wellbeing-${stamp()}.csv`, toCsv(Object.values(days).sort((a, b) => a.date.localeCompare(b.date)), [
      { label: 'Date', get: (r) => r.date }, { label: 'Mood', get: (r) => r.mood }, { label: 'Energy', get: (r) => r.energy },
      { label: 'Sleep min', get: (r) => r.sleepMin }, { label: 'Sleep quality', get: (r) => r.sleepQuality }, { label: 'Workout min', get: (r) => r.workoutMin },
    ]));
  }
}

export function exportBackup() {
  download(`ledger-backup-${stamp()}.json`, JSON.stringify({ app: 'ledger', version: 2, exportedAt: new Date().toISOString(), records: store.dump() }, null, 1), 'application/json');
}

// Accepts: a v2 backup, the first Ledger's planner-sync.json (keys → JSON strings),
// or an object of those keys already parsed. Returns the number of records imported.
export function importFile(text) {
  const json = JSON.parse(text);
  if (json && json.app === 'ledger' && Array.isArray(json.records)) {
    store.importRecords(json.records);
    return json.records.length;
  }
  const recs = legacyToRecords(json);
  if (!recs.length) throw new Error("This file doesn't look like a Ledger backup.");
  store.importRecords(recs);
  return recs.length;
}

function legacyToRecords(src) {
  const get = (k) => { const v = src?.[k]; if (!v) return null; return typeof v === 'string' ? JSON.parse(v) : v; };
  const p = get('planner-data-v2'), b = get('budget-data-v1'), a = get('academic-data-v1'), w = get('wellbeing-data-v1'), r = get('reminders-data-v1');
  const out = [];
  const add = (kind, data) => out.push({ kind, data: { ...data, id: String(data.id ?? uid()) } });
  const settings = {};
  if (p) {
    (p.tasks || []).forEach((t) => add('task', { ...t, recurrence: t.recurrence ? { freq: 'weekly', interval: 1, ...t.recurrence } : null }));
    if (p.categories?.length) settings.categories = p.categories.map((c) => ({ name: c.name, color: migrateColor(c.color), weeklyMinutes: p.budgets?.[c.name] ?? 120 }));
    if (p.longestStreak) settings.longestStreak = p.longestStreak;
  }
  if (b) {
    (b.expenses || []).forEach((e) => add('expense', e));
    (b.debts || []).forEach((d) => add('debt', d));
    if (b.expenseCategories?.length) settings.expenseCategories = b.expenseCategories.map((c) => ({ name: c.name, color: migrateColor(c.color), cap: b.categoryBudgets?.[c.name] || 0 }));
    if (b.monthlyBudget != null) settings.monthlyBudget = b.monthlyBudget;
    if (b.currencySymbol) settings.currencySymbol = b.currencySymbol;
  }
  if (a) (a.courses || []).forEach((c) => add('course', { id: c.id, name: c.name, credits: c.creditWeight ?? c.credits ?? 3, targetGrade: c.targetGrade, linkedCategory: c.linkedCategory || null, semester: c.semester || 'Current', assignments: c.assignments || [], finalGrade: c.finalGrade || null }));
  if (w) {
    (w.workouts || []).forEach((x) => add('workout', x));
    (w.sleepLogs || []).forEach((x) => add('sleep', x));
    (w.checkins || []).forEach((x) => add('checkin', { ...x, id: x.date }));
    (w.habits || []).forEach((x) => add('habit', { ...x, color: migrateColor(x.color) }));
    (w.habitEntries || []).forEach((x) => add('habitEntry', { ...x, id: `${x.habitId}_${x.date}` }));
    (w.reflections || []).forEach((x) => add('reflection', { ...x, id: x.weekStart }));
    if (w.fitnessGoalMinutes) settings.fitnessGoalMinutes = w.fitnessGoalMinutes;
    if (w.sleepGoalHours) settings.sleepGoalHours = w.sleepGoalHours;
  }
  if (r) (r.reminders || []).forEach((x) => add('reminder', { ...x, recurrence: x.recurrence ? { freq: 'weekly', interval: 1, ...x.recurrence } : null }));
  if (Object.keys(settings).length) {
    const cur = store.get('settings', 'main') || {};
    out.push({ kind: 'settings', data: { ...cur, ...settings, id: 'main', onboarded: true } });
  }
  return out;
}
