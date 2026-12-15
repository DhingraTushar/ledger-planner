// Notifications for timed tasks, reminders, exams and a daily check-in nudge.
// They fire while the app is open (any tab, including in the background). Preferences
// are per device, since you may want alerts on the laptop but not the iPad.
import { toDateStr, parseDateTime, addDays, parseDate, fmtClock } from './date.js';
import { occurrencesOn, getInstance } from './recurrence.js';

const PREF_KEY = 'ledger-notify-prefs', SENT_KEY = 'ledger-notify-sent';
export const DEFAULT_PREFS = { enabled: false, taskLead: 10, reminderHour: 9, checkin: true, checkinTime: '21:00', exams: true };

export const getPrefs = () => { try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') }; } catch { return { ...DEFAULT_PREFS }; } };
export const setPrefs = (p) => localStorage.setItem(PREF_KEY, JSON.stringify(p));
export const supported = () => typeof window !== 'undefined' && 'Notification' in window;
export const permission = () => (supported() ? Notification.permission : 'unsupported');

export async function requestPermission() {
  if (!supported()) return 'unsupported';
  return Notification.requestPermission();
}

async function show(title, body, tag) {
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    const opts = { body, tag, icon: `${import.meta.env.BASE_URL}pwa-192x192.png`, badge: `${import.meta.env.BASE_URL}pwa-64x64.png` };
    if (reg) await reg.showNotification(title, opts); else new Notification(title, opts);
  } catch (e) { console.warn('Notification failed', e); }
}
// For the focus timer: shown whenever the browser allows notifications, even if Ledger's
// own reminders are switched off on this device.
export const showAlert = (title, body, tag) => { if (permission() === 'granted') show(title, body, tag); };
// While a focus session runs in focus mode, Ledger holds its alerts.
const focusQuiet = () => { try { const f = JSON.parse(localStorage.getItem('ledger-focus') || 'null'); return !!(f && f.running && f.phase === 'focus' && f.focusMode); } catch { return false; } };
export const testNotification = () => show('Ledger notifications are on', 'You will be alerted here about upcoming items.', 'test');

function sentSet() {
  try { return JSON.parse(localStorage.getItem(SENT_KEY) || '{}'); } catch { return {}; }
}

// Called every ~30s with current data.
export function tick({ tasks, reminders, exams, checkins, now = Date.now() }) {
  const prefs = getPrefs();
  if (!prefs.enabled || permission() !== 'granted' || focusQuiet()) return;
  const sent = sentSet();
  const today = toDateStr(new Date(now));
  const window = 15 * 60000; // don't fire alerts more than 15 min late (e.g. after the laptop wakes)
  const due = [];
  const consider = (key, fireAt, title, body) => { if (!sent[key] && fireAt <= now && now - fireAt < window) due.push({ key, title, body }); };

  [today, toDateStr(addDays(parseDate(today), 1))].forEach((ds) => {
    occurrencesOn(tasks.filter((t) => t.time), ds).forEach(({ item, date }) => {
      if (getInstance(item, date).completed) return;
      const at = parseDateTime(date, item.time).getTime();
      consider(`t:${item.id}:${date}`, at - prefs.taskLead * 60000, item.title, `${prefs.taskLead ? `Starts in ${prefs.taskLead} min` : 'Starting now'} · ${fmtClock(item.time)}`);
    });
    occurrencesOn(reminders, ds).forEach(({ item, date }) => {
      if (getInstance(item, date).completed) return;
      const at = item.time ? parseDateTime(date, item.time).getTime() : parseDateTime(date, `${String(prefs.reminderHour).padStart(2, '0')}:00`).getTime();
      consider(`r:${item.id}:${date}`, at, `Reminder: ${item.title}`, item.note || (item.time ? fmtClock(item.time) : 'Today'));
    });
  });
  if (prefs.exams) {
    exams.forEach((x) => {
      const at = parseDateTime(x.date, x.time || '09:00').getTime();
      consider(`x1:${x.id}`, at - 86400000, `Exam tomorrow: ${x.title}`, x.time ? `At ${fmtClock(x.time)}` : 'Tomorrow');
      consider(`x2:${x.id}`, at - 2 * 3600000, `Exam in 2 hours: ${x.title}`, x.venue || 'Good luck!');
    });
  }
  if (prefs.checkin && !checkins.some((c) => c.date === today)) {
    consider(`c:${today}`, parseDateTime(today, prefs.checkinTime).getTime(), 'How was today?', 'Take 5 seconds to log your mood and energy.');
  }
  if (!due.length) return;
  due.forEach((d) => { sent[d.key] = now; show(d.title, d.body, d.key); });
  // prune entries older than 3 days
  Object.keys(sent).forEach((k) => { if (now - sent[k] > 3 * 86400000) delete sent[k]; });
  localStorage.setItem(SENT_KEY, JSON.stringify(sent));
}
