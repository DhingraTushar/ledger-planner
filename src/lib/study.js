// Free-time computation and the exam study planner.
import { toDateStr, addDays, parseDate, minutesOf, timeFromMinutes } from './date.js';
import { occurrencesOn } from './recurrence.js';

// Busy intervals [start, end) in minutes-from-midnight for one day.
export function busyIntervals(tasks, ds) {
  return occurrencesOn(tasks.filter((t) => t.time), ds)
    .map((o) => { const s = minutesOf(o.item.time); return [s, s + (Number(o.item.estimatedMinutes) || 30)]; })
    .sort((a, b) => a[0] - b[0]);
}

// Free intervals inside [dayStart, dayEnd] hours, optionally starting no earlier than `fromMin`.
export function freeIntervals(tasks, ds, dayStartHour, dayEndHour, fromMin = 0, buffer = 0) {
  let cursor = Math.max(dayStartHour * 60, fromMin);
  const end = dayEndHour * 60;
  const free = [];
  busyIntervals(tasks, ds).forEach(([s, e]) => {
    if (s - buffer > cursor) free.push([cursor, Math.min(s - buffer, end)]);
    cursor = Math.max(cursor, e + buffer);
  });
  if (cursor < end) free.push([cursor, end]);
  return free.filter(([s, e]) => e - s > 0);
}
export const freeMinutes = (tasks, ds, a, b, fromMin) => freeIntervals(tasks, ds, a, b, fromMin).reduce((s, [x, y]) => s + (y - x), 0);

// Suggest study blocks before an exam. Returns [{ date, time, minutes }].
export function planStudy({ exam, minutesNeeded, tasks, dayStartHour, dayEndHour, blockMinutes = 60, maxPerDay = 2, preferredHour = 18, now = new Date() }) {
  const today = toDateStr(now);
  const lastDay = toDateStr(addDays(parseDate(exam.date), -1));
  if (lastDay < today || minutesNeeded <= 0) return [];
  const days = [];
  for (let d = parseDate(today); toDateStr(d) <= lastDay; d = addDays(d, 1)) days.push(toDateStr(d));
  let blocks = Math.ceil(minutesNeeded / blockMinutes);
  const perDay = Math.min(maxPerDay, Math.max(1, Math.ceil(blocks / days.length)));
  const plan = [];
  const working = [...tasks];
  // Fill from the day before the exam backwards so revision sits close to it, then return in date order.
  for (let i = days.length - 1; i >= 0 && blocks > 0; i--) {
    const ds = days[i];
    const fromMin = ds === today ? now.getHours() * 60 + now.getMinutes() + 30 : 0;
    let placed = 0;
    while (placed < perDay && blocks > 0) {
      // Among free slots that fit, choose the start time closest to the preferred hour.
      const want = preferredHour * 60;
      let start = null;
      freeIntervals(working, ds, dayStartHour, dayEndHour, fromMin, 15).forEach(([s, e]) => {
        const lo = Math.ceil(s / 15) * 15, hi = Math.floor((e - blockMinutes) / 15) * 15;
        if (hi < lo) return;
        const cand = Math.min(hi, Math.max(lo, Math.round(want / 15) * 15));
        if (start == null || Math.abs(cand - want) < Math.abs(start - want)) start = cand;
      });
      if (start == null) break;
      const block = { date: ds, time: timeFromMinutes(start), minutes: blockMinutes };
      plan.push(block);
      working.push({ id: `tmp${plan.length}`, date: ds, time: block.time, estimatedMinutes: blockMinutes, recurrence: null });
      placed++; blocks--;
    }
  }
  return plan.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}
