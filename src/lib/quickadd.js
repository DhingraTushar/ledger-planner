// Natural-language quick add, e.g.
//   "Lab report fri 5pm #academics !high 45m"
//   "DSA lecture every mon wed 9:30am 1h30m #academics"
//   "Pay rent monthly 1st"   "Call home tomorrow 8pm"
import { toDateStr, addDays, dowOf, pad, todayStr } from './date.js';

const DAYS = { mon: 0, monday: 0, tue: 1, tues: 1, tuesday: 1, wed: 2, wednesday: 2, thu: 3, thur: 3, thurs: 3, thursday: 3, fri: 4, friday: 4, sat: 5, saturday: 5, sun: 6, sunday: 6 };
const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };

export function parseQuickAdd(input, categories = []) {
  let text = ` ${input.trim()} `;
  const out = { title: '', date: todayStr(), time: '', estimatedMinutes: null, category: null, priority: null, recurrence: null, dateSet: false };
  const take = (re, fn) => { text = text.replace(re, (...m) => { const r = fn(...m); return r === false ? m[0] : ' '; }); };
  const today = new Date(); today.setHours(0, 0, 0, 0);

  take(/\s#([\w-]+)/i, (_, c) => {
    const hit = categories.find((x) => x.name.toLowerCase() === c.toLowerCase()) || categories.find((x) => x.name.toLowerCase().startsWith(c.toLowerCase()));
    if (!hit) return false; out.category = hit.name;
  });
  take(/\s!(high|hi|h|medium|med|m|low|lo|l|1|2|3)\b/i, (_, p) => {
    const k = p.toLowerCase(); out.priority = ['high', 'hi', 'h', '1'].includes(k) ? 'High' : ['low', 'lo', 'l', '3'].includes(k) ? 'Low' : 'Medium';
  });
  // recurrence
  take(/\s(?:every\s+day|daily)\b/i, () => { out.recurrence = { freq: 'daily', interval: 1, days: [], until: null }; });
  take(/\s(?:every\s+month|monthly)\b/i, () => { out.recurrence = { freq: 'monthly', interval: 1, days: [], until: null }; });
  take(/\severy\s+((?:(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*[\s,&and]*)+)/i, (_, list) => {
    const days = [...new Set(list.toLowerCase().split(/[\s,&]+|and/).map((d) => DAYS[d]).filter((d) => d != null))].sort();
    if (!days.length) return false;
    out.recurrence = { freq: 'weekly', interval: 1, days, until: null };
  });
  take(/\s(?:weekdays)\b/i, () => { out.recurrence = { freq: 'weekly', interval: 1, days: [0, 1, 2, 3, 4], until: null }; });
  take(/\s(?:weekly|every\s+week)\b/i, () => { out.recurrence = { freq: 'weekly', interval: 1, days: [dowOf(today)], until: null }; });
  // duration
  take(/\s(\d+(?:\.\d+)?)\s?h(?:rs?|ours?)?\s?(\d+)\s?m(?:in(?:s|utes?)?)?\b/i, (_, h, m) => { out.estimatedMinutes = Math.round(parseFloat(h) * 60) + Number(m); });
  take(/\s(\d+(?:\.\d+)?)\s?h(?:rs?|ours?)?\b/i, (_, h) => { if (out.estimatedMinutes != null) return false; out.estimatedMinutes = Math.round(parseFloat(h) * 60); });
  take(/\s(\d+)\s?m(?:in(?:s|utes?)?)?\b/i, (_, m) => { if (out.estimatedMinutes != null) return false; out.estimatedMinutes = Number(m); });
  // time
  take(/\s@?(\d{1,2})(?::(\d{2}))?\s?(am|pm)\b/i, (_, h, m, ap) => {
    let hh = Number(h) % 12; if (ap.toLowerCase() === 'pm') hh += 12; out.time = `${pad(hh)}:${m || '00'}`;
  });
  if (!out.time) take(/\s@?([01]?\d|2[0-3]):([0-5]\d)\b/, (_, h, m) => { out.time = `${pad(Number(h))}:${m}`; });
  if (!out.time) take(/\s(noon)\b/i, () => { out.time = '12:00'; });
  // date
  const setDate = (d) => { out.date = toDateStr(d); out.dateSet = true; };
  take(/\s(today|tonight)\b/i, () => setDate(today));
  take(/\s(tomorrow|tmrw?|tmr)\b/i, () => setDate(addDays(today, 1)));
  take(/\sin\s+(\d+)\s+(day|days|week|weeks)\b/i, (_, n, u) => setDate(addDays(today, Number(n) * (u.startsWith('week') ? 7 : 1))));
  take(/\snext\s+week\b/i, () => setDate(addDays(today, 7 - dowOf(today))));
  take(/\s(?:next\s+)?(mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday|sun|sunday)\b/i, (m, d) => {
    if (out.recurrence?.freq === 'weekly') return false;
    let diff = (DAYS[d.toLowerCase()] - dowOf(today) + 7) % 7;
    if (/next/i.test(m) && diff === 0) diff = 7;
    setDate(addDays(today, diff));
  });
  take(/\s(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/i, (_, d, mo) => setDate(nextDate(today, MONTHS[mo.toLowerCase().slice(0, 3)], Number(d))));
  take(/\s(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+(\d{1,2})(?:st|nd|rd|th)?\b/i, (_, mo, d) => setDate(nextDate(today, MONTHS[mo.toLowerCase().slice(0, 3)], Number(d))));
  take(/\s(\d{1,2})\/(\d{1,2})\b/, (_, d, m) => setDate(nextDate(today, Number(m) - 1, Number(d))));
  take(/\s(\d{1,2})(st|nd|rd|th)\b/i, (_, d) => {
    const n = Number(d); if (n < 1 || n > 31) return false;
    const thisMonth = new Date(today.getFullYear(), today.getMonth(), n);
    setDate(thisMonth >= today ? thisMonth : new Date(today.getFullYear(), today.getMonth() + 1, n));
  });

  out.title = text.replace(/\s+/g, ' ').trim();
  if (out.title) out.title = out.title[0].toUpperCase() + out.title.slice(1);
  return out;
}

function nextDate(today, month, day) {
  const d = new Date(today.getFullYear(), month, day);
  return d < today ? new Date(today.getFullYear() + 1, month, day) : d;
}
