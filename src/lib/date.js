// Date helpers. All "date strings" are local YYYY-MM-DD; all "time strings" are HH:MM.
export const pad = (n) => String(n).padStart(2, '0');
export const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 12) : Math.random().toString(36).slice(2, 14));

export const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toDateStr(new Date());
export const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const parseDateTime = (s, t) => {
  const [y, m, d] = s.split('-').map(Number);
  const [hh, mm] = (t || '23:59').split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm);
};
export const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
export const addDaysStr = (s, n) => toDateStr(addDays(parseDate(s), n));
export const dowOf = (d) => (d.getDay() + 6) % 7; // 0 = Mon … 6 = Sun
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate();
export const weekStartOf = (d) => { const r = new Date(d); r.setHours(0, 0, 0, 0); r.setDate(r.getDate() - dowOf(r)); return r; };
export const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
export const minutesOf = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const timeFromMinutes = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

export const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const fmtMinutes = (m) => {
  if (m == null || isNaN(m)) return '—';
  const t = Math.max(0, Math.round(m)); const h = Math.floor(t / 60), mm = t % 60;
  if (h === 0) return `${mm}m`;
  return mm === 0 ? `${h}h` : `${h}h ${mm}m`;
};
export const fmtClock = (t) => {
  if (!t) return '';
  let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM';
  h %= 12; if (h === 0) h = 12;
  return `${h}:${pad(m)} ${ap}`;
};
export const fmtDate = (s, opts = { day: 'numeric', month: 'short' }) => parseDate(s).toLocaleDateString(undefined, opts);
export const fmtDateLong = (s) => fmtDate(s, { weekday: 'short', day: 'numeric', month: 'short' });
export const relDay = (s) => {
  const diff = daysBetween(todayStr(), s);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return parseDate(s).toLocaleDateString(undefined, { weekday: 'long' });
  return fmtDate(s);
};
export const timeRemaining = (deadline, now) => {
  const diff = deadline - now, abs = Math.abs(diff);
  const d = Math.floor(abs / 86400000), h = Math.floor((abs % 86400000) / 3600000), m = Math.floor((abs % 3600000) / 60000);
  const str = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
  return { str: diff < 0 ? `${str} overdue` : `${str} left`, overdue: diff < 0, urgent: diff >= 0 && diff < 6 * 3600000 };
};
