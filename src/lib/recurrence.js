// Occurrence model shared by tasks and reminders.
//
// recurrence: null | { freq: 'daily'|'weekly'|'monthly', interval?: number, days?: number[] (weekly, 0=Mon), until?: 'YYYY-MM-DD' }
// Legacy records ({ days, until } with no freq) are treated as weekly.
// One-off items keep completion state on the record itself; recurring items keep
// per-date state in `instances[date]`.
import { parseDate, toDateStr, addDays, dowOf, daysBetween, parseDateTime } from './date.js';

export const normRecurrence = (r) => (r ? { freq: r.freq || 'weekly', interval: Math.max(1, r.interval || 1), days: r.days || [], until: r.until || null } : null);

const blank = () => ({ completed: false, actualMinutes: 0, timerStart: null, skipped: false });
export const getInstance = (item, date) => {
  if (!item.recurrence) return { completed: !!item.completed, actualMinutes: item.actualMinutes || 0, timerStart: item.timerStart || null, skipped: false };
  return { ...blank(), ...(item.instances?.[date] || {}) };
};
export const occActual = (item, date, now) => {
  const i = getInstance(item, date);
  return i.actualMinutes + (i.timerStart ? Math.max(0, now - i.timerStart) / 60000 : 0);
};
export const withInstance = (item, date, patch) => {
  if (!item.recurrence) return { ...item, ...patch };
  const cur = getInstance(item, date);
  return { ...item, instances: { ...(item.instances || {}), [date]: { ...cur, ...patch } } };
};

export function occursOn(item, d, ds = toDateStr(d)) {
  if (!item.recurrence) return item.date === ds;
  const r = normRecurrence(item.recurrence);
  if (ds < item.date) return false;
  if (r.until && ds > r.until) return false;
  const start = parseDate(item.date);
  if (r.freq === 'daily') return daysBetween(item.date, ds) % r.interval === 0;
  if (r.freq === 'weekly') {
    if (!r.days.includes(dowOf(d))) return false;
    if (r.interval === 1) return true;
    const weeks = Math.floor((daysBetween(item.date, ds) + dowOf(start)) / 7);
    return weeks % r.interval === 0;
  }
  if (r.freq === 'monthly') {
    const months = (d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth();
    if (months % r.interval !== 0) return false;
    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getDate() === Math.min(start.getDate(), lastDay); // 31st → last day of short months
  }
  return false;
}

// All non-skipped occurrences in [start, end) as { item, date }.
export function occurrencesBetween(items, start, end) {
  const out = [];
  for (const item of items) {
    if (!item.recurrence) {
      const d = parseDate(item.date);
      if (d >= start && d < end) out.push({ item, date: item.date });
      continue;
    }
    let c = new Date(Math.max(start.getTime(), parseDate(item.date).getTime()));
    while (c < end) {
      const ds = toDateStr(c);
      if (occursOn(item, c, ds) && !item.instances?.[ds]?.skipped) out.push({ item, date: ds });
      c = addDays(c, 1);
    }
  }
  return out;
}

export function occurrencesOn(items, ds) {
  const d = parseDate(ds);
  return occurrencesBetween(items, d, addDays(d, 1));
}

export function nextOccurrence(item, fromStr) {
  if (!item.recurrence) return item.date >= fromStr ? item.date : null;
  let c = parseDate(fromStr > item.date ? fromStr : item.date);
  for (let i = 0; i < 800; i++) {
    const ds = toDateStr(c);
    if (item.recurrence.until && ds > item.recurrence.until) return null;
    if (occursOn(item, c, ds) && !item.instances?.[ds]?.skipped) return ds;
    c = addDays(c, 1);
  }
  return null;
}

export const sortByWhen = (a, b) => parseDateTime(a.date, a.item.time) - parseDateTime(b.date, b.item.time);

export function describeRecurrence(r) {
  if (!r) return 'One-time';
  const n = normRecurrence(r);
  const every = n.interval > 1 ? `Every ${n.interval} ` : 'Every ';
  let s;
  if (n.freq === 'daily') s = n.interval > 1 ? `${every}days` : 'Daily';
  else if (n.freq === 'monthly') s = n.interval > 1 ? `${every}months` : 'Monthly';
  else {
    const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const days = [...n.days].sort().map((d) => names[d]).join(', ');
    s = (n.interval > 1 ? `${every}weeks · ` : 'Weekly · ') + days;
  }
  return n.until ? `${s} until ${parseDate(n.until).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : s;
}
