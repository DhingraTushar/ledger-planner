// Pure computations over the user's data (no React).
import { toDateStr, parseDate, addDays, daysInMonth, parseDateTime, MONTHS } from './date.js';
import { occurrencesBetween, getInstance, occActual } from './recurrence.js';
import { coursePercent } from './grades.js';

export const LEVELS = [
  { level: 1, xp: 0, title: 'Fresher' }, { level: 2, xp: 100, title: 'Apprentice' }, { level: 3, xp: 250, title: 'Scholar' },
  { level: 4, xp: 500, title: 'Adept' }, { level: 5, xp: 900, title: 'Distinguished Scholar' }, { level: 6, xp: 1400, title: 'Scholar Laureate' },
  { level: 7, xp: 2000, title: 'Magister' }, { level: 8, xp: 2800, title: 'Archivist Supreme' }, { level: 9, xp: 3800, title: 'Luminary' },
  { level: 10, xp: 5000, title: 'Legend of the Ledger' },
];
export const levelInfo = (xp) => {
  let i = 0; LEVELS.forEach((l, j) => { if (xp >= l.xp) i = j; });
  const cur = LEVELS[i], next = LEVELS[i + 1];
  return { ...cur, next, pct: next ? ((xp - cur.xp) / (next.xp - cur.xp)) * 100 : 100 };
};
export const PRIORITY_XP = { High: 30, Medium: 20, Low: 10 };

// date -> [{ item, date }] for every occurrence in [start, end).
export function indexByDate(tasks, start, end) {
  const map = new Map();
  occurrencesBetween(tasks, start, end).forEach((o) => { if (!map.has(o.date)) map.set(o.date, []); map.get(o.date).push(o); });
  return map;
}
const isDone = (o) => getInstance(o.item, o.date).completed;

export function earliestDate(items, fallback) {
  let min = fallback;
  items.forEach((t) => { if (t.date && t.date < min) min = t.date; });
  return min;
}

// History index (from the first task, at most ~3 years back) to today inclusive.
export function historyIndex(tasks, today) {
  const startStr = earliestDate(tasks, today);
  const start = new Date(Math.max(parseDate(startStr).getTime(), addDays(parseDate(today), -1100).getTime()));
  return indexByDate(tasks, start, addDays(parseDate(today), 1));
}

export function streaks(hist, today) {
  // Current: consecutive fully-completed days ending today (today may still be in progress).
  let current = 0;
  let d = parseDate(today);
  const first = [...hist.keys()].sort()[0];
  for (let i = 0; i < 1100; i++) {
    const ds = toDateStr(d);
    const occ = hist.get(ds);
    if (!occ || occ.length === 0) { if (!first || ds < first) break; d = addDays(d, -1); continue; }
    if (occ.every(isDone)) { current++; d = addDays(d, -1); continue; }
    if (ds === today) { d = addDays(d, -1); continue; }
    break;
  }
  // Best: longest run over history (days with nothing scheduled don't break it).
  let best = 0, run = 0;
  [...hist.keys()].sort().forEach((ds) => {
    const occ = hist.get(ds);
    if (occ.every(isDone)) { run++; best = Math.max(best, run); } else if (ds !== today) run = 0;
  });
  return { current, best: Math.max(best, current) };
}

export function last7(hist, today) {
  return [...Array(7)].map((_, i) => {
    const ds = toDateStr(addDays(parseDate(today), i - 6));
    const occ = hist.get(ds) || [];
    return { date: ds, ratio: occ.length ? occ.filter(isDone).length / occ.length : null, isToday: ds === today };
  });
}

// Days in a month (up to `today`) on which cumulative spend stayed within the ideal pace.
function goodBudgetDays(expenses, monthlyBudget, today) {
  const months = new Set(expenses.map((e) => e.date.slice(0, 7)));
  let good = 0, thisMonthGood = 0, thisMonthElapsed = 0;
  const curKey = today.slice(0, 7);
  months.forEach((key) => {
    const [y, m] = key.split('-').map(Number);
    const dim = daysInMonth(y, m - 1);
    const per = new Array(dim + 1).fill(0);
    expenses.forEach((e) => { if (e.date.startsWith(key)) per[Number(e.date.slice(8, 10))] += Number(e.amount) || 0; });
    const elapsed = key < curKey ? dim : key === curKey ? Number(today.slice(8, 10)) : 0;
    let cum = 0, g = 0;
    for (let d = 1; d <= elapsed; d++) { cum += per[d]; if (cum <= (monthlyBudget / dim) * d) g++; }
    good += g;
    if (key === curKey) { thisMonthGood = g; thisMonthElapsed = elapsed; }
  });
  return { good, thisMonthGood, thisMonthElapsed };
}

export function gamify({ tasks, hist, expenses, monthlyBudget, today }) {
  let completed = 0, xpTasks = 0, highDone = 0, recurringDone = 0;
  tasks.forEach((t) => {
    const w = PRIORITY_XP[t.priority] || 10;
    if (!t.recurrence) { if (t.completed) { completed++; xpTasks += w; if (t.priority === 'High') highDone++; } return; }
    Object.values(t.instances || {}).forEach((inst) => { if (inst.completed && !inst.skipped) { completed++; xpTasks += w; recurringDone++; if (t.priority === 'High') highDone++; } });
  });
  let perfectDays = 0;
  hist.forEach((occ) => { if (occ.length && occ.every(isDone)) perfectDays++; });
  const b = goodBudgetDays(expenses, monthlyBudget, today);
  const xp = xpTasks + perfectDays * 15 + b.good * 5;
  return { completed, highDone, recurringDone, perfectDays, goodDays: b.good, monthGood: b.thisMonthGood, monthElapsed: b.thisMonthElapsed, xp };
}

// Attendance from a course's linked category: only sessions whose start time has passed count.
export function attendance(course, tasks, nowMs) {
  if (!course.linkedCategory) return null;
  const lectures = tasks.filter((t) => t.category === course.linkedCategory && t.recurrence);
  if (!lectures.length) return null;
  const today = parseDate(toDateStr(new Date(nowMs)));
  const occ = occurrencesBetween(lectures, addDays(today, -120), addDays(today, 1))
    .filter((o) => parseDateTime(o.date, o.item.time || '00:00').getTime() <= nowMs);
  if (!occ.length) return null;
  const attended = occ.filter(isDone).length;
  return { pct: (attended / occ.length) * 100, attended, total: occ.length };
}

export function budgetMonth({ expenses, monthlyBudget, year, month, today }) {
  const dim = daysInMonth(year, month);
  const key = `${year}-${String(month + 1).padStart(2, '0')}`;
  const list = expenses.filter((e) => e.date.startsWith(key));
  const curKey = today.slice(0, 7);
  const elapsed = key < curKey ? dim : key === curKey ? Number(today.slice(8, 10)) : 0;
  const per = new Array(dim + 1).fill(0);
  list.forEach((e) => { per[Number(e.date.slice(8, 10))] += Number(e.amount) || 0; });
  const cum = [0]; for (let d = 1; d <= dim; d++) cum[d] = cum[d - 1] + per[d];
  const spent = list.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const idealDaily = dim ? monthlyBudget / dim : 0;
  const idealToDate = idealDaily * elapsed;
  const remaining = monthlyBudget - spent;
  const daysLeft = Math.max(0, dim - elapsed);
  const safePerDay = daysLeft > 0 ? remaining / (key === curKey ? daysLeft + 1 : daysLeft) : remaining;
  const byCat = {}; list.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + (Number(e.amount) || 0); });
  const overUnder = spent - idealToDate;
  const status = elapsed === 0 ? 'neutral' : overUnder > monthlyBudget * 0.02 ? 'over' : overUnder < -monthlyBudget * 0.02 ? 'under' : 'neutral';
  return { list, dim, elapsed, cum, spent, idealDaily, idealToDate, remaining, daysLeft, safePerDay, byCat, overUnder, status, isCurrent: key === curKey };
}

export function insights({ tasks, sleep, checkins, expenses, habits, habitEntries, monthlyBudget, today }) {
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const t = parseDate(today);
  const dim = daysInMonth(t.getFullYear(), t.getMonth());
  const idealDaily = monthlyBudget / dim;
  const hist = indexByDate(tasks, addDays(t, -27), addDays(t, 1));
  const doneSet = new Set(habitEntries.map((e) => `${e.habitId}|${e.date}`));
  const rows = [...Array(28)].map((_, i) => {
    const ds = toDateStr(addDays(t, -i));
    const occ = hist.get(ds) || [];
    const s = sleep.find((x) => x.date === ds);
    const c = checkins.find((x) => x.date === ds);
    return {
      ds,
      completion: occ.length ? occ.filter(isDone).length / occ.length : null,
      sleepHours: s ? s.durationMinutes / 60 : null,
      mood: c ? c.mood : null, energy: c ? c.energy : null,
      spend: expenses.filter((e) => e.date === ds).reduce((a, e) => a + (Number(e.amount) || 0), 0),
    };
  });
  const out = [];
  const low = rows.filter((r) => r.sleepHours != null && r.sleepHours < 6.5 && r.completion != null);
  const good = rows.filter((r) => r.sleepHours != null && r.sleepHours >= 6.5 && r.completion != null);
  if (low.length >= 3 && good.length >= 3) {
    const a = avg(low.map((r) => r.completion)) * 100, b = avg(good.map((r) => r.completion)) * 100;
    if (Math.abs(b - a) >= 8) out.push({ tone: b > a ? 'warn' : 'info', text: `On nights with under 6.5h of sleep you finished ${Math.round(a)}% of planned tasks the next day, against ${Math.round(b)}% after a full night.` });
  }
  const hi = rows.filter((r) => r.mood != null && r.spend > idealDaily), lo = rows.filter((r) => r.mood != null && r.spend <= idealDaily);
  if (hi.length >= 3 && lo.length >= 3) {
    const a = avg(hi.map((r) => r.mood)), b = avg(lo.map((r) => r.mood));
    if (Math.abs(a - b) >= 0.5) out.push({ tone: 'info', text: `Your mood averages ${a.toFixed(1)}/5 on days you spend over your daily pace, and ${b.toFixed(1)}/5 on days you stay within it.` });
  }
  const moodRows = rows.filter((r) => r.mood != null);
  habits.forEach((h) => {
    const withH = moodRows.filter((r) => doneSet.has(`${h.id}|${r.ds}`)), without = moodRows.filter((r) => !doneSet.has(`${h.id}|${r.ds}`));
    if (withH.length >= 4 && without.length >= 4) {
      const a = avg(withH.map((r) => r.mood)), b = avg(without.map((r) => r.mood));
      if (a - b >= 0.5) out.push({ tone: 'good', text: `Days you "${h.name}" average a mood of ${a.toFixed(1)}/5, against ${b.toFixed(1)}/5 without it.` });
    }
  });
  const energyRows = rows.filter((r) => r.energy != null && r.sleepHours != null);
  if (energyRows.length >= 6) {
    const best = [...energyRows].sort((a, b) => b.energy - a.energy).slice(0, 3);
    const h = avg(best.map((r) => r.sleepHours));
    out.push({ tone: 'info', text: `Your three highest-energy days came after an average of ${h.toFixed(1)}h of sleep.` });
  }
  const loggedDays = rows.filter((r) => r.mood != null || r.sleepHours != null).length;
  return { items: out, loggedDays };
}

export function monthReport({ year, month, tasks, categories, expenses, sleep, checkins, workouts, habits, habitEntries, reflections, courses, scaleKey, now, today }) {
  const start = new Date(year, month, 1), dim = daysInMonth(year, month), end = addDays(start, dim);
  const key = `${year}-${String(month + 1).padStart(2, '0')}`;
  const inMonth = (d) => d && d.startsWith(key);
  const occ = occurrencesBetween(tasks, start, end);
  const pastOcc = occ.filter((o) => o.date <= today);
  const completed = pastOcc.filter(isDone).length;
  const timeByCat = {}; categories.forEach((c) => { timeByCat[c.name] = 0; });
  occ.forEach((o) => { timeByCat[o.item.category] = (timeByCat[o.item.category] || 0) + occActual(o.item, o.date, now); });
  const exp = expenses.filter((e) => inMonth(e.date));
  const spendByCat = {}; exp.forEach((e) => { spendByCat[e.category] = (spendByCat[e.category] || 0) + (Number(e.amount) || 0); });
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const sl = sleep.filter((s) => inMonth(s.date)), ci = checkins.filter((c) => inMonth(c.date)), wo = workouts.filter((w) => inMonth(w.date));
  const daysCounted = Math.max(1, Math.min(dim, Math.ceil((Math.min(end, addDays(parseDate(today), 1)) - start) / 86400000)));
  const habitRates = habits.map((h) => ({ habit: h, rate: Math.min(100, (habitEntries.filter((e) => e.habitId === h.id && inMonth(e.date)).length / daysCounted) * 100) }));
  const endStr = toDateStr(addDays(end, -1));
  const grades = courses.map((c) => ({ course: c, pct: coursePercent(c, endStr) })).filter((g) => g.pct != null);
  return {
    label: `${MONTHS[month]} ${year}`,
    total: pastOcc.length, completed, rate: pastOcc.length ? (completed / pastOcc.length) * 100 : null,
    timeByCat, spend: exp.reduce((s, e) => s + (Number(e.amount) || 0), 0), spendByCat,
    sleepAvg: avg(sl.map((s) => s.durationMinutes)), sleepQuality: avg(sl.map((s) => s.quality)),
    mood: avg(ci.map((c) => c.mood)), energy: avg(ci.map((c) => c.energy)),
    workouts: wo.length, workoutMinutes: wo.reduce((s, w) => s + (Number(w.durationMinutes) || 0), 0),
    habitRates, reflections: reflections.filter((r) => inMonth(r.weekStart)).sort((a, b) => a.weekStart.localeCompare(b.weekStart)),
    grades, scaleKey,
  };
}
