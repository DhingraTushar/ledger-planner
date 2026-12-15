// Every user-initiated change goes through here, so undo, Google Calendar
// pushes and category bookkeeping live in one place.
import { store } from './store.js';
import { saveSettings } from './hooks.js';
import { toast } from '../components/feedback.jsx';
import { getInstance, withInstance } from '../lib/recurrence.js';
import { todayStr, uid } from '../lib/date.js';
import * as gcal from '../lib/gcal.js';
import { nextPaletteColor } from '../lib/colors.js';

const LABEL = { task: 'Task', reminder: 'Reminder', expense: 'Expense', debt: 'Debt', subscription: 'Subscription', course: 'Course', exam: 'Exam', workout: 'Workout', sleep: 'Sleep log', habit: 'Habit', reflection: 'Reflection', note: 'Sticky note' };

async function syncToCalendar(kind, item) {
  if (!gcal.isConnected() || !item.time) return;
  const id = await gcal.pushItem(item, kind);
  if (id && id !== item.gcalEventId) store.update(kind, item.id, (cur) => ({ ...cur, gcalEventId: id }));
}

// ---------- generic ----------
export function saveItem(kind, item) {
  store.put(kind, item);
  if (kind === 'task' || kind === 'reminder') syncToCalendar(kind, item);
}
export function deleteItem(kind, item, { related = [] } = {}) {
  const pairs = [[kind, item.id], ...related];
  store.removeMany(pairs);
  if ((kind === 'task' || kind === 'reminder') && item.gcalEventId) gcal.deleteItem(item);
  const name = item.title || item.name || item.person || item.note || LABEL[kind];
  toast(`Deleted ${LABEL[kind]?.toLowerCase() || 'item'}${name && name !== LABEL[kind] ? ` “${name}”` : ''}`, {
    undo: () => { store.restoreMany(pairs); const back = store.get(kind, item.id); if (back) syncToCalendar(kind, back); },
  });
}

// ---------- tasks & reminders occurrences ----------
export function toggleOccurrence(kind, item, date) {
  const inst = getInstance(item, date);
  const now = Date.now();
  let patch = { completed: !inst.completed };
  if (!inst.completed && inst.timerStart) patch = { ...patch, actualMinutes: inst.actualMinutes + (now - inst.timerStart) / 60000, timerStart: null };
  if (!inst.completed && kind === 'task' && !inst.actualMinutes && !inst.timerStart && item.estimatedMinutes && item.autoLog !== false && item.recurrence) {
    // Recurring sessions (e.g. lectures) count their scheduled length when ticked off.
    patch.actualMinutes = Number(item.estimatedMinutes) || 0;
  }
  store.put(kind, withInstance(item, date, patch));
}
export function skipOccurrence(kind, item, date) {
  if (!item.recurrence) return deleteItem(kind, item);
  store.put(kind, withInstance(item, date, { skipped: true }));
  toast(`Skipped “${item.title}” on this day`, { undo: () => store.update(kind, item.id, (cur) => withInstance(cur, date, { skipped: false })) });
  syncToCalendar(kind, store.get(kind, item.id));
}
function stopAll() {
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
export function startTimer(task, date) {
  window.dispatchEvent(new Event('ledger-row-timer')); // pauses a running focus timer
  stopAll();
  const fresh = store.get('task', task.id);
  store.put('task', withInstance(fresh, date, { timerStart: Date.now() }));
}
export function stopTimer(task, date) {
  const i = getInstance(task, date);
  if (!i.timerStart) return;
  store.put('task', withInstance(task, date, { actualMinutes: i.actualMinutes + (Date.now() - i.timerStart) / 60000, timerStart: null }));
}
export function logMinutes(task, date, minutes) {
  const i = getInstance(task, date);
  store.put('task', withInstance(task, date, { actualMinutes: Math.max(0, i.actualMinutes + minutes) }));
}
export function runningTimer(tasks) {
  for (const t of tasks) {
    if (!t.recurrence && t.timerStart) return { task: t, date: t.date, start: t.timerStart };
    for (const [d, i] of Object.entries(t.instances || {})) if (i.timerStart) return { task: t, date: d, start: i.timerStart };
  }
  return null;
}
export function moveToDate(kind, item, date) {
  if (item.recurrence) return;
  store.put(kind, { ...item, date });
  toast(`Moved “${item.title}”`, { undo: () => store.put(kind, item) });
}

// ---------- wellbeing ----------
export function toggleHabit(habitId, date = todayStr()) {
  const id = `${habitId}_${date}`;
  if (store.get('habitEntry', id)) store.remove('habitEntry', id);
  else if (store.records.has(`habitEntry:${id}`)) store.restore('habitEntry', id);
  else store.put('habitEntry', { id, habitId, date });
}
export function saveCheckin(date, patch) {
  const cur = store.get('checkin', date) || { id: date, date };
  store.put('checkin', { ...cur, ...patch });
}
export function saveReflection(weekStart, good, improve) {
  store.put('reflection', { id: weekStart, weekStart, goodText: good, improveText: improve });
  toast('Reflection saved');
}

// ---------- categories ----------
// Adds a category (task or expense) and returns its name, or null if it was empty or a duplicate.
export function addCategory(type, name) {
  const n = (name || '').trim();
  if (!n) return null;
  const listKey = type === 'task' ? 'categories' : 'expenseCategories';
  const cur = { ...(store.get('settings', 'main') || {}) };
  const list = cur[listKey] || [];
  const existing = list.find((c) => c.name.toLowerCase() === n.toLowerCase());
  if (existing) return existing.name;
  saveSettings((s) => ({ [listKey]: [...s[listKey], { name: n, color: nextPaletteColor(s[listKey].map((c) => c.color)), [type === 'task' ? 'weeklyMinutes' : 'cap']: 0 }] }));
  return n;
}
export function setCategory(kind, item, category) {
  if (item.category === category) return;
  store.put(kind, { ...item, category });
  toast(`Moved “${item.title || item.note || item.name || 'item'}” to ${category}`, { undo: () => store.update(kind, item.id, (c) => ({ ...c, category: item.category })) });
}
export function renameCategory(type, oldName, newName) {
  newName = newName.trim();
  if (!newName || newName === oldName) return;
  const listKey = type === 'task' ? 'categories' : 'expenseCategories';
  saveSettings((s) => ({ [listKey]: s[listKey].map((c) => (c.name === oldName ? { ...c, name: newName } : c)) }));
  if (type === 'task') {
    const touched = [];
    store.all('task').forEach((t) => { if (t.category === oldName) touched.push(['task', { ...t, category: newName }]); });
    store.all('course').forEach((c) => { if (c.linkedCategory === oldName) touched.push(['course', { ...c, linkedCategory: newName }]); });
    store.all('exam').forEach((x) => { if (x.category === oldName) touched.push(['exam', { ...x, category: newName }]); });
    if (touched.length) store.putMany(touched);
  } else {
    const touched = [];
    ['expense', 'subscription'].forEach((k) => store.all(k).forEach((e) => { if (e.category === oldName) touched.push([k, { ...e, category: newName }]); }));
    if (touched.length) store.putMany(touched);
  }
}
export function deleteCategory(type, name, settings) {
  const listKey = type === 'task' ? 'categories' : 'expenseCategories';
  const remaining = settings[listKey].filter((c) => c.name !== name);
  if (!remaining.length) { toast('Keep at least one category.'); return; }
  const fallback = remaining[0].name;
  const touched = [];
  if (type === 'task') {
    store.all('task').forEach((t) => { if (t.category === name) touched.push(['task', { ...t, category: fallback }]); });
    store.all('course').forEach((c) => { if (c.linkedCategory === name) touched.push(['course', { ...c, linkedCategory: null }]); });
  } else {
    ['expense', 'subscription'].forEach((k) => store.all(k).forEach((e) => { if (e.category === name) touched.push([k, { ...e, category: fallback }]); }));
  }
  const before = settings[listKey];
  saveSettings({ [listKey]: remaining });
  if (touched.length) store.putMany(touched);
  toast(`Deleted category “${name}”${touched.length ? ` · ${touched.length} item${touched.length === 1 ? '' : 's'} moved to ${fallback}` : ''}`, {
    undo: () => {
      saveSettings({ [listKey]: before });
      if (touched.length) store.putMany(touched.map(([k, d]) => [k, { ...d, category: name, ...(k === 'course' ? { linkedCategory: name } : {}) }]));
    },
  });
}

// ---------- bill split ----------
// payer: 'me' or a friend's name. shares: [{ person: 'me'|name, amount }]
export function saveSplit({ title, total, date, category, payer, shares, note }) {
  const groupId = uid();
  const mine = shares.find((s) => s.person === 'me')?.amount || 0;
  const pairs = [];
  if (mine > 0) pairs.push(['expense', { id: uid(), date, category, amount: Math.round(mine * 100) / 100, note: `${title} (my share)`, splitId: groupId }]);
  shares.filter((s) => s.person !== 'me' && s.amount > 0).forEach((s) => {
    if (payer === 'me') pairs.push(['debt', { id: uid(), person: s.person, amount: Math.round(s.amount * 100) / 100, direction: 'owed_to_me', note: title, date, settled: false, splitId: groupId }]);
  });
  if (payer !== 'me' && mine > 0) pairs.push(['debt', { id: uid(), person: payer, amount: Math.round(mine * 100) / 100, direction: 'i_owe', note: title, date, settled: false, splitId: groupId }]);
  store.putMany(pairs);
  toast(`Split “${title}” saved · ${pairs.length} entr${pairs.length === 1 ? 'y' : 'ies'}`, { undo: () => store.removeMany(pairs.map(([k, d]) => [k, d.id])) });
  void total; void note;
}

// ---------- Google Calendar ----------
// Push every timed task/reminder, then pull changes made in Google. Safe to repeat.
export async function calendarFullSync() {
  for (const kind of ['task', 'reminder']) {
    for (const it of store.all(kind).filter((x) => x.time)) {
      const id = await gcal.pushItem(it, kind);
      if (id && id !== it.gcalEventId) store.update(kind, it.id, (c) => ({ ...c, gcalEventId: id }));
    }
  }
  await calendarPull();
}
export function calendarPull() {
  return gcal.pull(({ kind, plannerId, fields, eventId }) => {
    if ((kind === 'task' || kind === 'reminder') && plannerId) {
      store.update(kind, plannerId, (c) => ({ ...c, title: fields.title, date: fields.date, time: fields.time, ...(kind === 'task' ? { estimatedMinutes: fields.estimatedMinutes } : {}), recurrence: fields.recurrence || c.recurrence }));
    } else if (!store.all('reminder').some((r) => r.gcalEventId === eventId)) {
      store.put('reminder', gcal.newReminderFromEvent(fields, eventId));
    }
  });
}
export async function calendarConnect(clientId) {
  await gcal.connect(clientId.trim());
  await calendarFullSync();
}

// ---------- sticky notes ----------
// A pinned item gets a note with a deterministic id, so pinning on two devices never duplicates it.
export const pinId = (kind, id) => `pin_${kind}_${id}`;
export const isPinned = (kind, id) => !!(id && store.get('note', pinId(kind, id)));
const PIN_COLOR = { task: 'yellow', reminder: 'pink', expense: 'green', debt: 'green', subscription: 'green' };
export function setPinned(kind, id, on) {
  const nid = pinId(kind, id);
  if (!on) { if (store.get('note', nid)) store.remove('note', nid); return; }
  if (store.get('note', nid)) return;
  if (store.records.has(`note:${nid}`)) store.restore('note', nid);
  else store.put('note', { id: nid, ref: { kind, id }, color: PIN_COLOR[kind] || 'yellow', order: Date.now(), done: false });
}
export function togglePin(kind, item) {
  const on = !isPinned(kind, item.id);
  setPinned(kind, item.id, on);
  toast(on ? 'Pinned to the sticky wall' : 'Removed from the sticky wall', { undo: () => setPinned(kind, item.id, !on) });
}
export function addNote(text = '') {
  const id = uid();
  store.put('note', { id, text, color: 'yellow', order: Date.now(), done: false });
  return id;
}
