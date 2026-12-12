import React, { useMemo, useState } from 'react';
import { Plus, CornerDownLeft } from 'lucide-react';
import { useSettings } from '../data/hooks.js';
import { parseQuickAdd } from '../lib/quickadd.js';
import { describeRecurrence } from '../lib/recurrence.js';
import { relDay, fmtClock, fmtMinutes, uid, todayStr } from '../lib/date.js';
import * as act from '../data/actions.js';
import { openModal } from './modals.jsx';
import { toast } from './feedback.jsx';

// One line to add a task, reminder or expense. Examples in the placeholder.
export function QuickAdd({ autoFocus }) {
  const s = useSettings();
  const [text, setText] = useState('');
  const [kind, setKind] = useState('task');
  const p = useMemo(() => (text.trim() ? parseQuickAdd(text, kind === 'expense' ? s.expenseCategories : s.categories) : null), [text, kind, s]);
  const amount = kind === 'expense' ? Number((text.match(/(\d+(?:\.\d+)?)/) || [])[1]) : null;

  const build = () => {
    if (kind === 'task') return { id: uid(), title: p.title, category: p.category || s.categories[0]?.name, priority: p.priority || 'Medium', date: p.date, time: p.time, estimatedMinutes: p.estimatedMinutes ?? (p.time ? 60 : 30), recurrence: p.recurrence, instances: {}, completed: false, actualMinutes: 0, timerStart: null };
    if (kind === 'reminder') return { id: uid(), title: p.title, note: '', date: p.date, time: p.time, recurrence: p.recurrence, instances: {}, completed: false };
    const note = text.replace(/(\d+(?:\.\d+)?)/, '').replace(/#[\w-]+/, '').replace(/\s+/g, ' ').trim();
    return { id: uid(), amount, category: p.category || s.expenseCategories[0]?.name, note, date: p.dateSet ? p.date : todayStr() };
  };
  const submit = (e) => {
    e?.preventDefault();
    if (!p) return;
    if (kind === 'expense' ? !(amount > 0) : !p.title) return;
    const item = build();
    act.saveItem(kind, item);
    toast(kind === 'expense' ? `Logged ${s.currencySymbol}${amount} · ${item.category}` : `Added “${item.title}” · ${relDay(item.date)}${item.time ? ` ${fmtClock(item.time)}` : ''}`, { undo: () => act.deleteItem(kind, item) });
    setText('');
  };
  const details = () => {
    openModal(kind, p ? { initial: { ...build(), id: undefined } } : {});
    setText('');
  };
  const placeholder = kind === 'task' ? 'Add a task: “Lab report fri 5pm 2h #academics !high” or “DSA lecture every mon wed 9:30am 1h”'
    : kind === 'reminder' ? 'Add a reminder: “Pay mess fee monthly 5th” or “Call home sun 8pm”'
      : 'Log spending: “120 lunch #food” or “60 auto yesterday #transport”';

  return (
    <form className="quick-add no-print" onSubmit={submit}>
      <div className="qa-kinds" role="radiogroup" aria-label="Add as">
        {['task', 'reminder', 'expense'].map((k) => <button key={k} type="button" className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}
      </div>
      <div className="qa-input">
        <Plus size={16} className="muted" />
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label="Quick add" autoFocus={autoFocus} enterKeyHint="done" />
        {text && <button type="submit" className="btn sm primary" aria-label="Add"><CornerDownLeft size={14} /></button>}
        <button type="button" className="btn sm ghost" onClick={details}>Details…</button>
      </div>
      {p && (
        <div className="qa-preview small">
          {kind === 'expense' ? (<>
            <span className="chip">{amount > 0 ? `${s.currencySymbol}${amount}` : 'type an amount'}</span>
            <span className="chip">{p.category || s.expenseCategories[0]?.name}</span>
            <span className="chip">{relDay(p.dateSet ? p.date : todayStr())}</span>
          </>) : (<>
            <span className="chip strong">{p.title || '…'}</span>
            <span className="chip">{p.recurrence ? describeRecurrence(p.recurrence) : relDay(p.date)}</span>
            {p.time && <span className="chip">{fmtClock(p.time)}</span>}
            {kind === 'task' && <span className="chip">{p.category || s.categories[0]?.name}</span>}
            {kind === 'task' && p.priority && <span className="chip">{p.priority}</span>}
            {kind === 'task' && p.estimatedMinutes != null && <span className="chip">{fmtMinutes(p.estimatedMinutes)}</span>}
          </>)}
        </div>
      )}
    </form>
  );
}
