import React, { useMemo, useState } from 'react';
import { Plus, StickyNote, Check, X, Pencil, Bell, ListChecks, Wallet, Repeat } from 'lucide-react';
import { useKind, useSettings } from '../data/hooks.js';
import { store } from '../data/store.js';
import { Empty, Pills } from '../components/ui.jsx';
import { openModal } from '../components/modals.jsx';
import { toast } from '../components/feedback.jsx';
import * as act from '../data/actions.js';
import { getInstance, nextOccurrence, describeRecurrence } from '../lib/recurrence.js';
import { todayStr, fmtClock, fmtMinutes, relDay } from '../lib/date.js';

export const NOTE_COLORS = ['yellow', 'pink', 'blue', 'green', 'orange', 'purple'];
const KIND_ICON = { task: ListChecks, reminder: Bell, expense: Wallet, debt: Wallet, subscription: Repeat };
const KIND_NAME = { task: 'Task', reminder: 'Reminder', expense: 'Expense', debt: 'Debt', subscription: 'Recurring' };
const FILTERS = [
  { value: 'all', label: 'All' }, { value: 'task', label: 'Tasks' }, { value: 'reminder', label: 'Reminders' },
  { value: 'money', label: 'Budget' }, { value: 'free', label: 'Notes' },
];
const MONEY = ['expense', 'debt', 'subscription'];

// Small stable tilt per note, so the wall looks hand-placed but doesn't jump around.
const tilt = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return ((Math.abs(h) % 7) - 3) * 0.6; };

// Turn a note (+ its linked item) into what the card shows and how "done" works.
function resolve(note, src, s, today) {
  if (!note.ref) return { title: note.text, done: !!note.done, toggle: () => store.put('note', { ...note, done: !note.done }) };
  if (!src) return null; // linked item was deleted; the note comes back if it's restored
  const { kind } = note.ref;
  const money = (v) => `${s.currencySymbol}${Number(v || 0).toLocaleString()}`;
  const ownToggle = () => store.put('note', { ...note, done: !note.done });
  if (kind === 'task' || kind === 'reminder') {
    const date = src.recurrence ? nextOccurrence(src, today) || src.date : src.date;
    const inst = getInstance(src, date);
    const lines = [[relDay(date), src.time && fmtClock(src.time)].filter(Boolean).join(' · ')];
    if (kind === 'task') lines.push([src.category, src.estimatedMinutes ? fmtMinutes(src.estimatedMinutes) : null].filter(Boolean).join(' · '));
    if (src.recurrence) lines.push(describeRecurrence(src.recurrence));
    if (kind === 'reminder' && src.note) lines.push(src.note);
    return { title: src.title, lines, done: inst.completed, overdue: !inst.completed && !src.recurrence && date < today, toggle: () => act.toggleOccurrence(kind, src, date) };
  }
  if (kind === 'debt') {
    const title = src.direction === 'i_owe' ? `Pay ${src.person} ${money(src.amount)}` : `Collect ${money(src.amount)} from ${src.person}`;
    return { title, lines: [src.note].filter(Boolean), done: !!src.settled, toggle: () => act.saveItem('debt', { ...src, settled: !src.settled, settledOn: src.settled ? null : today }) };
  }
  if (kind === 'expense') return { title: src.note || src.category, lines: [`${money(src.amount)} · ${src.category}`, relDay(src.date)], done: !!note.done, toggle: ownToggle };
  if (kind === 'subscription') return { title: src.name, lines: [`${money(src.amount)} / ${src.cadence.replace('ly', '')}`, src.category], done: !!note.done, toggle: ownToggle };
  return null;
}

export default function NotesView() {
  const s = useSettings();
  const notes = useKind('note');
  const sources = {
    task: useKind('task'), reminder: useKind('reminder'), expense: useKind('expense'), debt: useKind('debt'), subscription: useKind('subscription'),
  };
  const [filter, setFilter] = useState('all');
  const [showDone, setShowDone] = useState(true);
  const [dragId, setDragId] = useState(null);
  const today = todayStr();

  const maps = useMemo(() => Object.fromEntries(Object.entries(sources).map(([k, list]) => [k, new Map(list.map((x) => [x.id, x]))])), Object.values(sources));
  const cards = useMemo(() => notes
    .map((n) => ({ note: n, kind: n.ref?.kind || 'free', view: resolve(n, n.ref && maps[n.ref.kind]?.get(n.ref.id), s, today) }))
    .filter((c) => c.view)
    .sort((a, b) => (a.note.order || 0) - (b.note.order || 0)), [notes, maps, s, today]);

  const shown = cards.filter((c) => (filter === 'all' || c.kind === filter || (filter === 'money' && MONEY.includes(c.kind))) && (showDone || !c.view.done));
  const doneCount = cards.filter((c) => c.view.done).length;

  const remove = (n) => { store.remove('note', n.id); toast(n.ref ? 'Unpinned from the wall' : 'Note deleted', { undo: () => store.restore('note', n.id) }); };
  const clearDone = () => {
    const pairs = cards.filter((c) => c.view.done).map((c) => ['note', c.note.id]);
    store.removeMany(pairs);
    toast(`Cleared ${pairs.length} done note${pairs.length === 1 ? '' : 's'}`, { undo: () => store.restoreMany(pairs) });
  };
  const recolor = (n) => store.put('note', { ...n, color: NOTE_COLORS[(NOTE_COLORS.indexOf(n.color) + 1) % NOTE_COLORS.length] });
  const edit = (n) => { const src = maps[n.ref.kind]?.get(n.ref.id); if (src) openModal(n.ref.kind, { initial: src }); };
  const newNote = () => { act.addNote(''); setFilter((f) => (f === 'all' || f === 'free' ? f : 'all')); };

  // Drag to rearrange (mouse/trackpad). Dropping on a note puts the dragged one just before it.
  const drop = (target) => {
    if (!dragId || dragId === target.id) return;
    const list = cards.map((c) => c.note);
    const i = list.findIndex((n) => n.id === target.id);
    const before = list[i - 1]?.id === dragId ? list[i - 2] : list[i - 1];
    const order = before ? ((before.order || 0) + (target.order || 0)) / 2 : (target.order || 0) - 1000;
    const dragged = list.find((n) => n.id === dragId);
    store.put('note', { ...dragged, order });
    setDragId(null);
  };

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Sticky wall</h1><p className="page-sub">{cards.length - doneCount} to do · {doneCount} done</p></div>
        <div className="head-actions">
          {doneCount > 0 && <button className="btn ghost" onClick={clearDone}>Clear done</button>}
          <button className="btn primary" onClick={newNote}><Plus size={15} />New note</button>
        </div>
      </header>
      <div className="filter-bar">
        <Pills options={FILTERS} value={filter} onChange={setFilter} />
        <label className="check-line"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done</label>
      </div>

      {cards.length === 0 ? (
        <Empty icon={StickyNote} title="Your wall is empty" action={<button className="btn primary" onClick={newNote}><Plus size={15} />Write a note</button>}>
          Write a note here, or tick <b>Pin to sticky wall</b> when adding or editing a task, reminder, expense, debt or recurring expense.
        </Empty>
      ) : shown.length === 0 ? (
        <p className="muted center">Nothing here with these filters.</p>
      ) : (
        <div className="wall">
          {shown.map(({ note: n, kind, view: v }) => {
            const Icon = KIND_ICON[kind];
            return (
              <article key={n.id} className={`sticky c-${n.color || 'yellow'} ${v.done ? 'done' : ''} ${dragId === n.id ? 'dragging' : ''}`} style={{ '--tilt': `${tilt(n.id)}deg` }}
                draggable onDragStart={(e) => { setDragId(n.id); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => setDragId(null)}
                onDragOver={(e) => { if (dragId) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); drop(n); }}>
                <div className="sticky-top">
                  <button className={`sticky-check ${v.done ? 'on' : ''}`} aria-label={v.done ? 'Mark not done' : 'Mark done'} onClick={v.toggle}>{v.done && <Check size={14} />}</button>
                  {Icon ? <span className="sticky-kind"><Icon size={12} />{KIND_NAME[kind]}</span> : <span className="sticky-kind">Note</span>}
                  <span className="spacer" />
                  <button className="sticky-btn color" aria-label="Change colour" title="Change colour" onClick={() => recolor(n)}><i /></button>
                  {n.ref && <button className="sticky-btn" aria-label="Edit item" title="Edit" onClick={() => edit(n)}><Pencil size={13} /></button>}
                  <button className="sticky-btn" aria-label={n.ref ? 'Unpin' : 'Delete note'} title={n.ref ? 'Unpin (the item itself stays)' : 'Delete note'} onClick={() => remove(n)}><X size={14} /></button>
                </div>
                {n.ref ? (
                  <div className="sticky-body" onDoubleClick={() => edit(n)}>
                    <div className="sticky-title">{v.title}</div>
                    {v.lines?.filter(Boolean).map((l, i) => <div key={i} className={`sticky-line ${i === 0 && v.overdue ? 'danger' : ''}`}>{l}{i === 0 && v.overdue ? ' · overdue' : ''}</div>)}
                  </div>
                ) : (
                  <textarea key={n.id} className="sticky-text" defaultValue={n.text} placeholder="Write something…" aria-label="Note text" autoFocus={!n.text}
                    onBlur={(e) => { const text = e.target.value; if (text !== n.text) store.put('note', { ...store.get('note', n.id), text }); }} />
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
