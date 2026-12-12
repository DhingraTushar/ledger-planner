// Recurring expenses (subscriptions, rent, mess fees…).
// subscription: { id, name, amount, category, cadence: 'weekly'|'monthly'|'yearly', startDate, endDate?, active, note }
// Due expenses are materialised with deterministic ids (`sub_<id>_<date>`) so two devices
// generating the same charge produce the same record instead of a duplicate.
import { parseDate, toDateStr, addDays, daysInMonth } from './date.js';

export function dueDates(sub, fromStr, toStr) {
  const out = [];
  if (!sub.startDate) return out;
  const start = parseDate(sub.startDate);
  const end = sub.endDate && sub.endDate < toStr ? sub.endDate : toStr;
  if (sub.cadence === 'weekly') {
    for (let d = start; toDateStr(d) <= end; d = addDays(d, 7)) { const ds = toDateStr(d); if (ds >= fromStr) out.push(ds); }
    return out;
  }
  const stepMonths = sub.cadence === 'yearly' ? 12 : 1;
  for (let i = 0; i < 600; i++) {
    const y = start.getFullYear(), m = start.getMonth() + i * stepMonths;
    const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12;
    const ds = toDateStr(new Date(yy, mm, Math.min(start.getDate(), daysInMonth(yy, mm))));
    if (ds > end) break;
    if (ds >= fromStr) out.push(ds);
  }
  return out;
}

export const subExpenseId = (sub, date) => `sub_${sub.id}_${date}`;

// Expense records that should exist (up to today) but don't yet.
export function pendingCharges(subs, existingExpenseIds, today) {
  const out = [];
  subs.filter((s) => s.active !== false).forEach((s) => {
    dueDates(s, s.startDate, today).forEach((d) => {
      const id = subExpenseId(s, d);
      if (!existingExpenseIds.has(id) && !(s.skipped || []).includes(d)) out.push({ id, date: d, amount: Number(s.amount) || 0, category: s.category, note: s.name, subscriptionId: s.id });
    });
  });
  return out;
}

export const nextDue = (sub, today) => dueDates(sub, today, toDateStr(addDays(parseDate(today), 400)))[0] || null;
export const monthlyEquivalent = (s) => (Number(s.amount) || 0) * (s.cadence === 'weekly' ? 52 / 12 : s.cadence === 'yearly' ? 1 / 12 : 1);
