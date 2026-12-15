// Ctrl/⌘+K: search everything and jump, or run a command.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, CornerDownLeft } from 'lucide-react';
import { store } from '../data/store.js';
import { openModal } from './modals.jsx';
import { fmtDate } from '../lib/date.js';

const COMMANDS = [
  { label: 'New task', run: () => openModal('task'), keys: 'add create todo' },
  { label: 'New reminder', run: () => openModal('reminder'), keys: 'add remind' },
  { label: 'Log expense', run: () => openModal('expense'), keys: 'spend money add' },
  { label: 'Split a bill', run: () => openModal('split'), keys: 'friends share' },
  { label: 'Add exam', run: () => openModal('exam'), keys: 'test deadline' },
  { label: 'Log workout', run: () => openModal('workout'), keys: 'exercise gym run' },
  { label: 'Log sleep', run: () => openModal('sleep'), keys: 'bed' },
];

export function CommandPalette({ open, onClose, go, views }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  useEffect(() => { if (open) { setQ(''); setSel(0); setTimeout(() => inputRef.current?.focus(), 0); } }, [open]);

  const results = useMemo(() => {
    if (!open) return [];
    const term = q.trim().toLowerCase();
    const out = [];
    const hit = (s) => s && String(s).toLowerCase().includes(term);
    views.forEach((v) => { if (!term || hit(v.label)) out.push({ group: 'Go to', label: v.label, run: () => go(v.id) }); });
    COMMANDS.forEach((c) => { if (!term || hit(c.label) || hit(c.keys)) out.push({ group: 'Actions', label: c.label, run: c.run }); });
    if (term.length >= 2) {
      const push = (group, label, sub, run) => { if (out.filter((o) => o.group === group).length < 8) out.push({ group, label, sub, run }); };
      store.all('task').forEach((t) => { if (hit(t.title) || hit(t.notes) || hit(t.category)) push('Tasks', t.title, `${t.category} · ${fmtDate(t.date)}`, () => openModal('task', { initial: t })); });
      store.all('reminder').forEach((r) => { if (hit(r.title) || hit(r.note)) push('Reminders', r.title, fmtDate(r.date), () => openModal('reminder', { initial: r })); });
      store.all('expense').forEach((e) => { if (hit(e.note) || hit(e.category) || String(e.amount) === term) push('Expenses', e.note || e.category, `${e.amount} · ${fmtDate(e.date)}`, () => openModal('expense', { initial: e })); });
      store.all('debt').forEach((d) => { if (hit(d.person) || hit(d.note)) push('Debts', `${d.person}: ${d.note || ''}`, `${d.amount}${d.settled ? ' · settled' : ''}`, () => openModal('debt', { initial: d })); });
      store.all('course').forEach((c) => {
        if (hit(c.name)) push('Courses', c.name, c.semester, () => go('grades'));
        (c.assignments || []).forEach((a) => { if (hit(a.title)) push('Courses', `${c.name} · ${a.title}`, fmtDate(a.date), () => openModal('assignment', { course: c, initial: a })); });
      });
      store.all('exam').forEach((x) => { if (hit(x.title) || hit(x.syllabus)) push('Exams', x.title, fmtDate(x.date), () => openModal('exam', { initial: x })); });
      store.all('reflection').forEach((r) => { if (hit(r.goodText) || hit(r.improveText)) push('Reflections', `Week of ${fmtDate(r.weekStart)}`, (r.goodText || r.improveText || '').slice(0, 60), () => go('wellbeing')); });
      store.all('checkin').forEach((c) => { if (hit(c.note)) push('Journal', c.note.slice(0, 60), fmtDate(c.date), () => go('wellbeing')); });
      store.all('note').forEach((n) => { if (!n.ref && hit(n.text)) push('Sticky notes', n.text.slice(0, 60), 'Sticky wall', () => go('notes')); });
      store.all('subscription').forEach((x) => { if (hit(x.name)) push('Recurring', x.name, `${x.amount}/${x.cadence}`, () => openModal('subscription', { initial: x })); });
    }
    return out;
  }, [q, open, views, go]);

  if (!open) return null;
  const choose = (r) => { onClose(); setTimeout(r.run, 0); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === 'Enter' && results[sel]) choose(results[sel]);
    else if (e.key === 'Escape') onClose();
  };
  let lastGroup = null;
  return (
    <div className="modal-overlay palette-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-label="Search">
        <div className="palette-input"><Search size={17} /><input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }} onKeyDown={onKey} placeholder="Search tasks, expenses, courses, notes… or type a command" /></div>
        <div className="palette-list">
          {results.length === 0 && <div className="muted small pad">No matches for “{q}”.</div>}
          {results.map((r, i) => {
            const head = r.group !== lastGroup ? <div key={`h${i}`} className="palette-group">{r.group}</div> : null;
            lastGroup = r.group;
            return (
              <React.Fragment key={i}>
                {head}
                <button className={`palette-item ${i === sel ? 'sel' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => choose(r)}>
                  <span>{r.label}</span>{r.sub && <span className="muted small">{r.sub}</span>}{i === sel && <CornerDownLeft size={13} className="muted" />}
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
