// Google Calendar two-way sync with a dedicated "Ledger Planner" calendar.
// - Timed tasks/reminders are pushed as events (recurring items as native recurring
//   events, with skipped sessions as exceptions).
// - Events added to that calendar in Google come back as reminders.
// - Deleting in Ledger deletes the event; deleting the event in Google does NOT delete
//   the item here (so a slip in Google Calendar can't wipe your planner data).
// The OAuth Client ID is stored in your synced settings, so you paste it once.
import { parseDateTime, toDateStr, pad, uid } from './date.js';
import { normRecurrence } from './recurrence.js';

// Full calendar scope: needed to find/create the dedicated calendar (the first Ledger
// asked only for calendar.events, which can't create calendars).
const SCOPE = 'https://www.googleapis.com/auth/calendar';
const CAL_NAME = 'Ledger Planner';
const DOW = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const API = 'https://www.googleapis.com/calendar/v3';
let token = null, tokenClient = null, calendarId = localStorage.getItem('ledger-gcal-id') || null;

export const isConnected = () => !!(token && calendarId);
// Linked earlier on this device but the sign-in token is gone (page reloaded): needs one click to resume.
export const needsReconnect = () => !!calendarId && !token;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src; s.async = true; s.onload = resolve; s.onerror = () => reject(new Error('script'));
    document.head.appendChild(s);
  });
}
function requestToken(silent) {
  return new Promise((resolve) => {
    if (!tokenClient) return resolve(false);
    tokenClient.callback = (r) => { if (r.error) return resolve(false); token = r.access_token; resolve(true); };
    try { tokenClient.requestAccessToken(silent ? { prompt: '' } : {}); } catch { resolve(false); }
  });
}
async function call(path, options = {}) {
  const go = () => fetch(path.startsWith('http') ? path : API + path, { ...options, headers: { 'Content-Type': 'application/json', ...(options.headers || {}), Authorization: `Bearer ${token}` } });
  let res = await go();
  if (res.status === 401 && (await requestToken(true))) res = await go();
  return res;
}

export async function connect(clientId) {
  try { await loadScript('https://accounts.google.com/gsi/client'); } catch { throw new Error("Couldn't load Google sign-in. Check your internet connection."); }
  await new Promise((r) => setTimeout(r, 150));
  if (!window.google?.accounts) throw new Error("Google's sign-in library didn't load.");
  tokenClient = window.google.accounts.oauth2.initTokenClient({ client_id: clientId, scope: SCOPE, callback: () => {} });
  if (!(await requestToken(false))) throw new Error('Sign-in was cancelled or failed.');
  const list = await (await call('/users/me/calendarList')).json();
  const existing = (list.items || []).find((c) => c.summary === CAL_NAME);
  calendarId = existing ? existing.id : (await (await call('/calendars', { method: 'POST', body: JSON.stringify({ summary: CAL_NAME }) })).json()).id;
  if (!calendarId) throw new Error('Could not create the Ledger Planner calendar.');
  localStorage.setItem('ledger-gcal-id', calendarId);
}
export function disconnect() { token = null; calendarId = null; localStorage.removeItem('ledger-gcal-id'); localStorage.removeItem('ledger-gcal-pulled'); }

function rrule(item) {
  const r = normRecurrence(item.recurrence);
  if (!r) return null;
  const parts = [`FREQ=${r.freq.toUpperCase()}`];
  if (r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.freq === 'weekly') parts.push(`BYDAY=${r.days.map((d) => DOW[d]).join(',')}`);
  if (r.until) parts.push(`UNTIL=${r.until.replace(/-/g, '')}T235959Z`);
  const rules = [`RRULE:${parts.join(';')}`];
  const skipped = Object.entries(item.instances || {}).filter(([, i]) => i.skipped).map(([d]) => `${d.replace(/-/g, '')}T${item.time.replace(':', '')}00`);
  if (skipped.length) rules.push(`EXDATE;TZID=${Intl.DateTimeFormat().resolvedOptions().timeZone}:${skipped.join(',')}`);
  return rules;
}
function toEvent(item, kind) {
  const start = parseDateTime(item.date, item.time);
  const end = new Date(start.getTime() + (Number(item.estimatedMinutes) || 30) * 60000);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const fmt = (d) => `${toDateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  const ev = { summary: item.title, description: item.note || '', start: { dateTime: fmt(start), timeZone }, end: { dateTime: fmt(end), timeZone }, extendedProperties: { private: { plannerId: item.id, plannerKind: kind } } };
  const rr = rrule(item);
  if (rr) ev.recurrence = rr;
  return ev;
}

// Returns the event id (new or existing), or null if not pushed.
export async function pushItem(item, kind) {
  if (!isConnected() || !item.time) return null;
  const base = `/calendars/${encodeURIComponent(calendarId)}/events`;
  const body = JSON.stringify(toEvent(item, kind));
  try {
    if (item.gcalEventId) {
      const res = await call(`${base}/${item.gcalEventId}`, { method: 'PATCH', body });
      if (res.ok) return item.gcalEventId;
      if (res.status !== 404 && res.status !== 410) return null;
    }
    const res = await call(base, { method: 'POST', body });
    return res.ok ? (await res.json()).id : null;
  } catch { return null; }
}
export async function deleteItem(item) {
  if (!isConnected() || !item.gcalEventId) return;
  try { await call(`/calendars/${encodeURIComponent(calendarId)}/events/${item.gcalEventId}`, { method: 'DELETE' }); } catch { /* already gone */ }
}

function eventToFields(ev) {
  const start = ev.start?.dateTime ? new Date(ev.start.dateTime) : null;
  if (!start) return null;
  const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : null;
  let recurrence = null;
  const rule = (ev.recurrence || []).find((r) => r.startsWith('RRULE'));
  if (rule) {
    const freq = (rule.match(/FREQ=(\w+)/) || [])[1]?.toLowerCase();
    const by = (rule.match(/BYDAY=([A-Z,]+)/) || [])[1];
    const until = (rule.match(/UNTIL=(\d{8})/) || [])[1];
    const interval = Number((rule.match(/INTERVAL=(\d+)/) || [])[1] || 1);
    if (['daily', 'weekly', 'monthly'].includes(freq)) {
      recurrence = { freq, interval, days: by ? by.split(',').map((c) => DOW.indexOf(c)).filter((d) => d >= 0) : [(start.getDay() + 6) % 7], until: until ? `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}` : null };
    }
  }
  return { title: ev.summary || '(untitled event)', date: toDateStr(start), time: `${pad(start.getHours())}:${pad(start.getMinutes())}`, estimatedMinutes: end ? Math.max(5, Math.round((end - start) / 60000)) : 30, recurrence };
}

// Pull events changed in Google since the last pull. `apply` receives
// { kind: 'task'|'reminder'|'new', plannerId?, fields, eventId }.
export async function pull(apply) {
  if (!isConnected()) return;
  const since = localStorage.getItem('ledger-gcal-pulled');
  const startedAt = new Date().toISOString();
  let pageToken = '';
  do {
    const q = new URLSearchParams({ maxResults: '250', showDeleted: 'false', ...(since ? { updatedMin: since } : {}), ...(pageToken ? { pageToken } : {}) });
    const res = await call(`/calendars/${encodeURIComponent(calendarId)}/events?${q}`);
    if (!res.ok) throw new Error(`Google Calendar returned ${res.status}`);
    const data = await res.json();
    (data.items || []).forEach((ev) => {
      if (ev.status === 'cancelled') return;
      const fields = eventToFields(ev); if (!fields) return;
      const p = ev.extendedProperties?.private || {};
      apply({ kind: p.plannerKind || 'new', plannerId: p.plannerId, fields, eventId: ev.id });
    });
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  localStorage.setItem('ledger-gcal-pulled', startedAt);
}

export const newReminderFromEvent = (fields, eventId) => ({ id: uid(), note: 'Added in Google Calendar', instances: {}, completed: false, ...fields, gcalEventId: eventId });
