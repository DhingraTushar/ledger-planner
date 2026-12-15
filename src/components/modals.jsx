import React, { useEffect, useMemo, useState } from 'react';
import { Trash2, Plus, Sparkles, X, StickyNote } from 'lucide-react';
import { Modal, Field, Pills } from './ui.jsx';
import { RecurrenceEditor } from './planner.jsx';
import { useSettings, useKind, saveSettings } from '../data/hooks.js';
import { store } from '../data/store.js';
import * as act from '../data/actions.js';
import { uid, todayStr, fmtDateLong, fmtClock, fmtMinutes, minutesOf, parseDate, addDays, toDateStr } from '../lib/date.js';
import { PALETTE, shade, nextPaletteColor } from '../lib/colors.js';
import { scaleOf } from '../lib/grades.js';
import { planStudy } from '../lib/study.js';
import { occActual } from '../lib/recurrence.js';
import { confirmDialog, toast } from './feedback.jsx';

// ---------- host ----------
let setModalState = () => {};
export const openModal = (type, props = {}) => setModalState({ type, props });
export const closeModal = () => setModalState(null);

export function ModalHost() {
  const [m, setM] = useState(null);
  useEffect(() => { setModalState = setM; }, []);
  if (!m) return null;
  const C = MODALS[m.type];
  return C ? <C {...m.props} onClose={() => setM(null)} /> : null;
}

const Footer = ({ onDelete, onClose, onSave, saveLabel = 'Save', disabled }) => (
  <>
    {onDelete && <button type="button" className="btn ghost danger-text" onClick={onDelete}><Trash2 size={15} />Delete</button>}
    <span className="spacer" />
    <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
    <button type="submit" form="modal-form" className="btn primary" disabled={disabled} onClick={onSave}>{saveLabel}</button>
  </>
);
const Form = ({ onSubmit, children }) => <form id="modal-form" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>;

// Category pills plus an inline "+ New" that creates the category and selects it.
function CategoryPicker({ type, value, onChange }) {
  const s = useSettings();
  const list = type === 'task' ? s.categories : s.expenseCategories;
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const commit = () => { const n = act.addCategory(type, name); if (n) onChange(n); setName(''); setAdding(false); };
  return (
    <div className="cat-picker">
      <Pills options={list.map((c) => c.name)} value={value} onChange={onChange} colorOf={(n) => list.find((c) => c.name === n)?.color} />
      {adding
        ? <input className="pill-input" autoFocus value={name} placeholder="New category" aria-label="New category name" onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { e.stopPropagation(); setAdding(false); } }} onBlur={commit} />
        : <button type="button" className="pill ghost-pill" onClick={() => setAdding(true)}><Plus size={13} />New</button>}
    </div>
  );
}

// "Pin to sticky wall" checkbox; the pin is written when the form is saved.
const usePin = (kind, id) => useState(() => act.isPinned(kind, id));
const PinCheck = ({ value, onChange }) => (
  <label className="check-line pin-check"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /> <StickyNote size={14} /> Pin to sticky wall</label>
);

// ---------- tasks ----------
function TaskModal({ initial, defaults, onClose }) {
  const s = useSettings();
  const [f, setF] = useState(() => ({
    title: '', category: s.categories[0]?.name, priority: 'Medium', date: todayStr(), time: '', estimatedMinutes: 30, recurrence: null, notes: '',
    ...defaults, ...initial,
  }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const [pin, setPin] = usePin('task', f.id);
  const valid = f.title.trim() && (!f.recurrence || f.recurrence.freq !== 'weekly' || f.recurrence.days.length);
  const save = () => {
    if (!valid) return;
    const id = f.id || uid();
    act.saveItem('task', { instances: {}, actualMinutes: 0, completed: false, timerStart: null, ...f, id, title: f.title.trim(), estimatedMinutes: Number(f.estimatedMinutes) || 0 });
    act.setPinned('task', id, pin);
    onClose();
  };
  const del = async () => {
    if (f.recurrence && !(await confirmDialog({ title: 'Delete the whole series?', message: 'This removes every session and its history. You can restore it from Trash for 30 days.', confirmLabel: 'Delete series', danger: true }))) return;
    act.deleteItem('task', initial); onClose();
  };
  return (
    <Modal title={initial?.id ? 'Edit task' : 'New task'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && del} disabled={!valid} />}>
      <Form onSubmit={save}>
        <Field label="Title"><input value={f.title} onChange={set('title')} placeholder="What needs doing?" autoFocus /></Field>
        <Field label="Category"><CategoryPicker type="task" value={f.category} onChange={set('category')} /></Field>
        <Field label="Priority"><Pills options={['High', 'Medium', 'Low']} value={f.priority} onChange={set('priority')} /></Field>
        <Field label="Repeats"><RecurrenceEditor value={f.recurrence} onChange={set('recurrence')} startDate={f.date} /></Field>
        <div className="grid-3">
          <Field label={f.recurrence ? 'Starts' : 'Date'}><input type="date" value={f.date} onChange={set('date')} required /></Field>
          <Field label="Time" hint="optional"><input type="time" value={f.time} onChange={set('time')} /></Field>
          <Field label={f.time ? 'Duration (min)' : 'Est. minutes'}><input type="number" min="0" step="5" value={f.estimatedMinutes} onChange={set('estimatedMinutes')} /></Field>
        </div>
        <Field label="Notes" hint="optional"><textarea rows={2} value={f.notes || ''} onChange={set('notes')} /></Field>
        <PinCheck value={pin} onChange={setPin} />
      </Form>
    </Modal>
  );
}

function ReminderModal({ initial, onClose }) {
  const [f, setF] = useState(() => ({ title: '', note: '', date: todayStr(), time: '', recurrence: null, ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const [pin, setPin] = usePin('reminder', f.id);
  const valid = f.title.trim() && (!f.recurrence || f.recurrence.freq !== 'weekly' || f.recurrence.days.length);
  const save = () => { if (!valid) return; const id = f.id || uid(); act.saveItem('reminder', { instances: {}, completed: false, ...f, id, title: f.title.trim() }); act.setPinned('reminder', id, pin); onClose(); };
  return (
    <Modal title={initial?.id ? 'Edit reminder' : 'New reminder'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && (() => { act.deleteItem('reminder', initial); onClose(); })} disabled={!valid} />}>
      <Form onSubmit={save}>
        <Field label="Remind me to"><input value={f.title} onChange={set('title')} placeholder="Renew library card" autoFocus /></Field>
        <Field label="Note" hint="optional"><input value={f.note} onChange={set('note')} /></Field>
        <div className="grid-2">
          <Field label="Date"><input type="date" value={f.date} onChange={set('date')} required /></Field>
          <Field label="Time" hint="optional"><input type="time" value={f.time} onChange={set('time')} /></Field>
        </div>
        <Field label="Repeats"><RecurrenceEditor value={f.recurrence} onChange={set('recurrence')} startDate={f.date} /></Field>
        <PinCheck value={pin} onChange={setPin} />
      </Form>
    </Modal>
  );
}

// ---------- money ----------
function ExpenseModal({ initial, onClose }) {
  const s = useSettings();
  const [f, setF] = useState(() => ({ amount: '', category: s.expenseCategories[0]?.name, note: '', date: todayStr(), ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const [pin, setPin] = usePin('expense', f.id);
  const valid = Number(f.amount) > 0;
  const save = () => { if (!valid) return; const id = f.id || uid(); act.saveItem('expense', { ...f, id, amount: Number(f.amount) }); act.setPinned('expense', id, pin); onClose(); };
  return (
    <Modal title={initial?.id ? 'Edit expense' : 'Log expense'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && (() => { act.deleteItem('expense', initial); onClose(); })} disabled={!valid} />}>
      <Form onSubmit={save}>
        <Field label={`Amount (${s.currencySymbol})`}><input type="number" inputMode="decimal" min="0" step="any" value={f.amount} onChange={set('amount')} autoFocus /></Field>
        <Field label="Category"><CategoryPicker type="expense" value={f.category} onChange={set('category')} /></Field>
        <div className="grid-2">
          <Field label="Note" hint="optional"><input value={f.note} onChange={set('note')} placeholder="Lunch at canteen" /></Field>
          <Field label="Date"><input type="date" value={f.date} onChange={set('date')} /></Field>
        </div>
        <PinCheck value={pin} onChange={setPin} />
      </Form>
    </Modal>
  );
}

function DebtModal({ initial, onClose }) {
  const s = useSettings();
  const people = [...new Set(useKind('debt').map((d) => d.person))];
  const [f, setF] = useState(() => ({ person: '', amount: '', direction: 'i_owe', note: '', date: todayStr(), settled: false, ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const [pin, setPin] = usePin('debt', f.id);
  const valid = f.person.trim() && Number(f.amount) > 0;
  const save = () => { if (!valid) return; const id = f.id || uid(); act.saveItem('debt', { ...f, id, person: f.person.trim(), amount: Number(f.amount) }); act.setPinned('debt', id, pin); onClose(); };
  return (
    <Modal title={initial?.id ? 'Edit debt' : 'Add debt'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && (() => { act.deleteItem('debt', initial); onClose(); })} disabled={!valid} />}>
      <Form onSubmit={save}>
        <Field label="Direction"><Pills options={[{ value: 'i_owe', label: 'I owe them' }, { value: 'owed_to_me', label: 'They owe me' }]} value={f.direction} onChange={set('direction')} /></Field>
        <div className="grid-2">
          <Field label="Person"><input list="people" value={f.person} onChange={set('person')} autoFocus /><datalist id="people">{people.map((p) => <option key={p} value={p} />)}</datalist></Field>
          <Field label={`Amount (${s.currencySymbol})`}><input type="number" inputMode="decimal" min="0" step="any" value={f.amount} onChange={set('amount')} /></Field>
        </div>
        <div className="grid-2">
          <Field label="Note" hint="optional"><input value={f.note} onChange={set('note')} /></Field>
          <Field label="Date"><input type="date" value={f.date} onChange={set('date')} /></Field>
        </div>
        <PinCheck value={pin} onChange={setPin} />
      </Form>
    </Modal>
  );
}

function SplitModal({ onClose }) {
  const s = useSettings();
  const known = [...new Set(useKind('debt').map((d) => d.person))];
  const [title, setTitle] = useState('');
  const [total, setTotal] = useState('');
  const [date, setDate] = useState(todayStr());
  const [category, setCategory] = useState(s.expenseCategories[0]?.name);
  const [people, setPeople] = useState([]);
  const [newPerson, setNewPerson] = useState('');
  const [payer, setPayer] = useState('me');
  const [mode, setMode] = useState('equal');
  const [custom, setCustom] = useState({});
  const all = ['me', ...people];
  const T = Number(total) || 0;
  const shares = all.map((p) => ({ person: p, amount: mode === 'equal' ? T / all.length : Number(custom[p]) || 0 }));
  const sum = shares.reduce((a, x) => a + x.amount, 0);
  const valid = title.trim() && T > 0 && people.length > 0 && Math.abs(sum - T) < 0.5;
  const addPerson = (n) => { n = n.trim(); if (n && n.toLowerCase() !== 'me' && !people.includes(n)) setPeople([...people, n]); setNewPerson(''); };
  const save = () => { if (!valid) return; act.saveSplit({ title: title.trim(), total: T, date, category, payer, shares }); onClose(); };
  const money = (v) => `${s.currencySymbol}${(Math.round(v * 100) / 100).toLocaleString()}`;
  return (
    <Modal title="Split a bill" onClose={onClose} footer={<Footer onClose={onClose} saveLabel="Save split" disabled={!valid} />}>
      <Form onSubmit={save}>
        <div className="grid-2">
          <Field label="What for"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner at Gulmohar" autoFocus /></Field>
          <Field label={`Total (${s.currencySymbol})`}><input type="number" inputMode="decimal" min="0" step="any" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
        </div>
        <Field label="Split with">
          <div className="pill-row">
            {people.map((p) => <span key={p} className="pill active">{p}<button type="button" className="pill-x" aria-label={`Remove ${p}`} onClick={() => setPeople(people.filter((x) => x !== p))}><X size={12} /></button></span>)}
            <input className="pill-input" list="split-people" value={newPerson} placeholder="Add name…" onChange={(e) => setNewPerson(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addPerson(newPerson); } }} onBlur={() => addPerson(newPerson)} />
            <datalist id="split-people">{known.filter((k) => !people.includes(k)).map((k) => <option key={k} value={k} />)}</datalist>
          </div>
        </Field>
        <Field label="Who paid"><Pills options={all.map((p) => ({ value: p, label: p === 'me' ? 'Me' : p }))} value={payer} onChange={setPayer} /></Field>
        <Field label="Shares"><Pills options={[{ value: 'equal', label: 'Equally' }, { value: 'custom', label: 'Custom amounts' }]} value={mode} onChange={setMode} /></Field>
        {people.length > 0 && T > 0 && (
          <div className="split-table">
            {shares.map((x) => (
              <div key={x.person} className="split-row">
                <span>{x.person === 'me' ? 'Me' : x.person}</span>
                {mode === 'equal' ? <span className="mono">{money(x.amount)}</span>
                  : <input type="number" inputMode="decimal" step="any" value={custom[x.person] ?? ''} onChange={(e) => setCustom({ ...custom, [x.person]: e.target.value })} />}
              </div>
            ))}
            {mode === 'custom' && Math.abs(sum - T) >= 0.5 && <div className="small danger">Shares add up to {money(sum)}, not {money(T)}.</div>}
          </div>
        )}
        <div className="grid-2">
          <Field label="My share goes to"><select value={category} onChange={(e) => setCategory(e.target.value)}>{s.expenseCategories.map((c) => <option key={c.name}>{c.name}</option>)}</select></Field>
          <Field label="Date"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        {valid && <p className="small muted">This logs your share ({money(shares[0].amount)}) as an expense{payer === 'me' ? ` and records what each friend owes you` : ` and records that you owe ${payer} ${money(shares[0].amount)}`}.</p>}
      </Form>
    </Modal>
  );
}

function SubscriptionModal({ initial, onClose }) {
  const s = useSettings();
  const [f, setF] = useState(() => ({ name: '', amount: '', category: s.expenseCategories.find((c) => c.name === 'Subscriptions')?.name || s.expenseCategories[0]?.name, cadence: 'monthly', startDate: todayStr(), endDate: '', active: true, ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const [pin, setPin] = usePin('subscription', f.id);
  const valid = f.name.trim() && Number(f.amount) > 0;
  const save = () => { if (!valid) return; const id = f.id || uid(); act.saveItem('subscription', { ...f, id, name: f.name.trim(), amount: Number(f.amount), endDate: f.endDate || null }); act.setPinned('subscription', id, pin); onClose(); };
  return (
    <Modal title={initial?.id ? 'Edit recurring expense' : 'New recurring expense'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && (() => { act.deleteItem('subscription', initial); onClose(); })} disabled={!valid} />}>
      <Form onSubmit={save}>
        <div className="grid-2">
          <Field label="Name"><input value={f.name} onChange={set('name')} placeholder="Mess fee, Spotify, rent…" autoFocus /></Field>
          <Field label={`Amount (${s.currencySymbol})`}><input type="number" inputMode="decimal" min="0" step="any" value={f.amount} onChange={set('amount')} /></Field>
        </div>
        <Field label="Charged"><Pills options={[{ value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} value={f.cadence} onChange={set('cadence')} /></Field>
        <Field label="Category"><CategoryPicker type="expense" value={f.category} onChange={set('category')} /></Field>
        <div className="grid-2">
          <Field label="First charge"><input type="date" value={f.startDate} onChange={set('startDate')} /></Field>
          <Field label="Ends" hint="optional"><input type="date" value={f.endDate || ''} onChange={set('endDate')} /></Field>
        </div>
        <label className="check-line"><input type="checkbox" checked={f.active !== false} onChange={(e) => set('active')(e.target.checked)} /> Active (logs an expense automatically on each due date)</label>
        <PinCheck value={pin} onChange={setPin} />
      </Form>
    </Modal>
  );
}

// ---------- grades ----------
function CourseModal({ initial, onClose }) {
  const s = useSettings();
  const sems = [...new Set(useKind('course').map((c) => c.semester).filter(Boolean))];
  const [f, setF] = useState(() => ({ name: '', credits: 6, targetGrade: 8, linkedCategory: '', semester: sems[sems.length - 1] || 'Current', finalGrade: '', assignments: [], ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const valid = f.name.trim();
  const save = () => { if (!valid) return; act.saveItem('course', { ...f, id: f.id || uid(), name: f.name.trim(), credits: Number(f.credits) || 0, targetGrade: Number(f.targetGrade) || 0, linkedCategory: f.linkedCategory || null, finalGrade: f.finalGrade || null }); onClose(); };
  const del = async () => { if (await confirmDialog({ title: `Delete ${initial.name}?`, message: 'Its assessments go with it. You can restore it from Trash for 30 days.', confirmLabel: 'Delete', danger: true })) { act.deleteItem('course', initial); onClose(); } };
  return (
    <Modal title={initial?.id ? 'Edit course' : 'Add course'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && del} disabled={!valid} />}>
      <Form onSubmit={save}>
        <Field label="Course"><input value={f.name} onChange={set('name')} placeholder="EE 224 · Digital Systems" autoFocus /></Field>
        <div className="grid-3">
          <Field label="Credits"><input type="number" min="0" step="0.5" value={f.credits} onChange={set('credits')} /></Field>
          <Field label="Target (out of 10)"><input type="number" min="0" max="10" step="0.5" value={f.targetGrade} onChange={set('targetGrade')} /></Field>
          <Field label="Semester"><input list="sems" value={f.semester} onChange={set('semester')} placeholder="Sem 3 / Autumn 2026" /><datalist id="sems">{sems.map((x) => <option key={x} value={x} />)}</datalist></Field>
        </div>
        <Field label="Lecture category" hint="for automatic attendance">
          <select value={f.linkedCategory || ''} onChange={set('linkedCategory')}>
            <option value="">Not linked</option>
            {s.categories.map((c) => <option key={c.name}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="Final grade" hint="once the semester ends">
          <select value={f.finalGrade || ''} onChange={set('finalGrade')}>
            <option value="">Not out yet (estimate from scores)</option>
            {scaleOf(s.gradeScale).bands.map((b) => <option key={b.letter} value={b.letter}>{b.letter} ({b.points})</option>)}
          </select>
        </Field>
      </Form>
    </Modal>
  );
}

function AssignmentModal({ course, initial, onClose }) {
  const [f, setF] = useState(() => ({ title: '', score: '', maxScore: 100, weight: 10, date: todayStr(), ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const valid = f.title.trim() && Number(f.maxScore) > 0;
  const write = (list) => act.saveItem('course', { ...course, assignments: list });
  const save = () => {
    if (!valid) return;
    const a = { ...f, id: f.id || uid(), title: f.title.trim(), score: f.score === '' ? null : Number(f.score), maxScore: Number(f.maxScore), weight: Number(f.weight) || 0 };
    const list = course.assignments || [];
    write(list.some((x) => x.id === a.id) ? list.map((x) => (x.id === a.id ? a : x)) : [...list, a]);
    onClose();
  };
  const del = () => {
    const before = course.assignments;
    write(before.filter((x) => x.id !== initial.id));
    toast(`Deleted “${initial.title}”`, { undo: () => act.saveItem('course', { ...store.get('course', course.id), assignments: before }) });
    onClose();
  };
  return (
    <Modal title={`${initial?.id ? 'Edit' : 'Add'} assessment · ${course.name}`} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && del} disabled={!valid} />}>
      <Form onSubmit={save}>
        <Field label="Title"><input value={f.title} onChange={set('title')} placeholder="Quiz 1, Midsem…" autoFocus /></Field>
        <div className="grid-3">
          <Field label="Score" hint="blank if not out yet"><input type="number" inputMode="decimal" step="any" value={f.score ?? ''} onChange={set('score')} /></Field>
          <Field label="Out of"><input type="number" inputMode="decimal" step="any" value={f.maxScore} onChange={set('maxScore')} /></Field>
          <Field label="Weight (%)"><input type="number" step="any" value={f.weight} onChange={set('weight')} /></Field>
        </div>
        <Field label="Date"><input type="date" value={f.date} onChange={set('date')} /></Field>
      </Form>
    </Modal>
  );
}

function ExamModal({ initial, onClose }) {
  const s = useSettings();
  const courses = useKind('course');
  const tasks = useKind('task');
  const [f, setF] = useState(() => ({ title: '', courseId: '', date: toDateStr(addDays(new Date(), 14)), time: '', durationMinutes: 180, venue: '', syllabus: '', prepHours: 10, category: s.categories[0]?.name, ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const course = courses.find((c) => c.id === f.courseId);
  const valid = f.title.trim() && f.date;
  const save = () => {
    if (!valid) return;
    act.saveItem('exam', { ...f, id: f.id || uid(), title: f.title.trim(), prepHours: Number(f.prepHours) || 0, durationMinutes: Number(f.durationMinutes) || 0, category: course?.linkedCategory || f.category });
    onClose();
  };
  return (
    <Modal title={initial?.id ? 'Edit exam' : 'Add exam or deadline'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && (() => { act.deleteItem('exam', initial, { related: tasks.filter((t) => t.examId === initial.id && !t.completed).map((t) => ['task', t.id]) }); onClose(); })} disabled={!valid} />}>
      <Form onSubmit={save}>
        <Field label="Title"><input value={f.title} onChange={set('title')} placeholder="EE 224 Endsem" autoFocus /></Field>
        <Field label="Course" hint="optional">
          <select value={f.courseId} onChange={(e) => setF((x) => { const c = courses.find((cc) => cc.id === e.target.value); return { ...x, courseId: e.target.value, title: x.title || (c ? `${c.name} exam` : '') }; })}>
            <option value="">None</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="grid-3">
          <Field label="Date"><input type="date" value={f.date} onChange={set('date')} /></Field>
          <Field label="Time" hint="optional"><input type="time" value={f.time} onChange={set('time')} /></Field>
          <Field label="Prep target (h)"><input type="number" min="0" step="0.5" value={f.prepHours} onChange={set('prepHours')} /></Field>
        </div>
        {!course?.linkedCategory && <Field label="Study category"><CategoryPicker type="task" value={f.category} onChange={set('category')} /></Field>}
        <Field label="Venue" hint="optional"><input value={f.venue} onChange={set('venue')} placeholder="LH 101" /></Field>
        <Field label="Syllabus / notes" hint="optional"><textarea rows={3} value={f.syllabus} onChange={set('syllabus')} /></Field>
      </Form>
    </Modal>
  );
}

function StudyPlanModal({ exam, onClose }) {
  const s = useSettings();
  const tasks = useKind('task');
  const [block, setBlock] = useState(60);
  const [perDay, setPerDay] = useState(2);
  const [pref, setPref] = useState(18);
  const studyTasks = tasks.filter((t) => t.examId === exam.id);
  const done = studyTasks.reduce((a, t) => a + occActual(t, t.date, Date.now()), 0);
  const planned = studyTasks.filter((t) => !t.completed && t.date >= todayStr()).reduce((a, t) => a + (Number(t.estimatedMinutes) || 0), 0);
  const needed = Math.max(0, (Number(exam.prepHours) || 0) * 60 - done - planned);
  const plan = useMemo(() => planStudy({ exam, minutesNeeded: needed, tasks, dayStartHour: s.dayStartHour, dayEndHour: s.dayEndHour, blockMinutes: block, maxPerDay: perDay, preferredHour: pref }), [exam, needed, tasks, s.dayStartHour, s.dayEndHour, block, perDay, pref]);
  const [picked, setPicked] = useState(null);
  const chosen = picked || plan.map((_, i) => i);
  const add = () => {
    const pairs = plan.filter((_, i) => chosen.includes(i)).map((b) => ['task', { id: uid(), title: `Study · ${exam.title}`, category: exam.category || s.categories[0]?.name, priority: 'High', date: b.date, time: b.time, estimatedMinutes: b.minutes, recurrence: null, instances: {}, completed: false, actualMinutes: 0, timerStart: null, examId: exam.id }]);
    store.putMany(pairs);
    toast(`Added ${pairs.length} study block${pairs.length === 1 ? '' : 's'}`, { undo: () => store.removeMany(pairs.map(([k, d]) => [k, d.id])) });
    onClose();
  };
  return (
    <Modal title={`Plan study · ${exam.title}`} onClose={onClose} wide footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!chosen.length} onClick={add}><Sparkles size={15} />Add {chosen.length} block{chosen.length === 1 ? '' : 's'}</button></>}>
      <p className="muted small">Target {exam.prepHours}h · {fmtMinutes(done)} done · {fmtMinutes(planned)} already planned · <b>{fmtMinutes(needed)} still to schedule</b>. Blocks go into free time on your timeline ({s.dayStartHour}:00–{s.dayEndHour}:00), working back from the day before the exam.</p>
      <div className="inline-fields">
        <label className="mini">Block length <select value={block} onChange={(e) => { setBlock(Number(e.target.value)); setPicked(null); }}>{[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</select></label>
        <label className="mini">Preferred time <select value={pref} onChange={(e) => { setPref(Number(e.target.value)); setPicked(null); }}>{[[8, 'Morning'], [14, 'Afternoon'], [18, 'Evening'], [21, 'Night']].map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select></label>
        <label className="mini">Max per day <select value={perDay} onChange={(e) => { setPerDay(Number(e.target.value)); setPicked(null); }}>{[1, 2, 3, 4].map((n) => <option key={n}>{n}</option>)}</select></label>
      </div>
      {needed <= 0 ? <p>Your prep target is already covered.</p> : plan.length === 0 ? <p>No free slots found before the exam. Try shorter blocks, or widen your day hours in Settings.</p> : (
        <div className="plan-list">
          {plan.map((b, i) => (
            <label key={i} className="plan-row">
              <input type="checkbox" checked={chosen.includes(i)} onChange={() => setPicked(chosen.includes(i) ? chosen.filter((x) => x !== i) : [...chosen, i])} />
              <span>{fmtDateLong(b.date)}</span><span className="mono">{fmtClock(b.time)}</span><span className="muted">{b.minutes} min</span>
            </label>
          ))}
          {plan.length * block < needed && <p className="small urgent">Only {fmtMinutes(plan.length * block)} fits. Consider more blocks per day.</p>}
        </div>
      )}
    </Modal>
  );
}

// ---------- wellbeing ----------
function WorkoutModal({ initial, onClose }) {
  const [f, setF] = useState(() => ({ type: 'Run', durationMinutes: 30, intensity: 'Medium', note: '', date: todayStr(), ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const save = () => { act.saveItem('workout', { ...f, id: f.id || uid(), durationMinutes: Number(f.durationMinutes) || 0 }); onClose(); };
  return (
    <Modal title={initial?.id ? 'Edit workout' : 'Log workout'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && (() => { act.deleteItem('workout', initial); onClose(); })} />}>
      <Form onSubmit={save}>
        <Field label="Type"><Pills options={['Run', 'Gym', 'Walk', 'Cycle', 'Swim', 'Sport', 'Yoga', 'Other']} value={f.type} onChange={set('type')} /></Field>
        <div className="grid-2">
          <Field label="Minutes"><input type="number" min="0" step="5" value={f.durationMinutes} onChange={set('durationMinutes')} /></Field>
          <Field label="Date"><input type="date" value={f.date} onChange={set('date')} /></Field>
        </div>
        <Field label="Intensity"><Pills options={['Low', 'Medium', 'High']} value={f.intensity} onChange={set('intensity')} /></Field>
        <Field label="Note" hint="optional"><input value={f.note} onChange={set('note')} /></Field>
      </Form>
    </Modal>
  );
}

function SleepModal({ initial, onClose }) {
  const [f, setF] = useState(() => ({ bedTime: '23:30', wakeTime: '07:00', quality: 3, date: todayStr(), ...initial }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const dur = (() => { const b = minutesOf(f.bedTime), w = minutesOf(f.wakeTime); return w > b ? w - b : 1440 - b + w; })();
  const save = () => { act.saveItem('sleep', { ...f, id: f.id || uid(), durationMinutes: dur, quality: Number(f.quality) }); onClose(); };
  return (
    <Modal title={initial?.id ? 'Edit sleep' : 'Log sleep'} onClose={onClose} footer={<Footer onClose={onClose} onDelete={initial?.id && (() => { act.deleteItem('sleep', initial); onClose(); })} />}>
      <Form onSubmit={save}>
        <Field label="Woke up on" hint="the morning this sleep ended"><input type="date" value={f.date} onChange={set('date')} /></Field>
        <div className="grid-2">
          <Field label="Bedtime"><input type="time" value={f.bedTime} onChange={set('bedTime')} /></Field>
          <Field label="Wake time"><input type="time" value={f.wakeTime} onChange={set('wakeTime')} /></Field>
        </div>
        <p className="small muted">That's {fmtMinutes(dur)} of sleep.</p>
        <Field label="Quality"><Pills options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))} value={Number(f.quality)} onChange={set('quality')} /></Field>
      </Form>
    </Modal>
  );
}

// ---------- categories & budgets ----------
function CategoryList({ type, list, valueKey, valueLabel, settings }) {
  const [name, setName] = useState('');
  const listKey = type === 'task' ? 'categories' : 'expenseCategories';
  const update = (n, patch) => saveSettings((cur) => ({ [listKey]: cur[listKey].map((c) => (c.name === n ? { ...c, ...patch } : c)) }));
  const add = () => {
    const n = name.trim(); if (!n) return;
    if (list.some((c) => c.name.toLowerCase() === n.toLowerCase())) { toast('That category already exists.'); return; }
    act.addCategory(type, n);
    setName('');
  };
  return (
    <div className="cat-list">
      {list.map((c) => (
        <div key={c.name} className="cat-edit">
          <div className="swatches">{PALETTE.map((p) => <button key={p} type="button" aria-label="Colour" className={`swatch ${c.color === p ? 'on' : ''}`} style={{ background: shade(p) }} onClick={() => update(c.name, { color: p })} />)}</div>
          <input className="cat-name" defaultValue={c.name} aria-label="Category name" onBlur={(e) => act.renameCategory(type, c.name, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
          <label className="mini">{valueLabel}<input type="number" min="0" value={type === 'task' ? Math.round((c[valueKey] || 0) / 60 * 10) / 10 : c[valueKey] || 0}
            onChange={(e) => update(c.name, { [valueKey]: type === 'task' ? Math.round(Number(e.target.value) * 60) : Number(e.target.value) })} /></label>
          <button type="button" className="icon-btn" aria-label={`Delete ${c.name}`} onClick={() => act.deleteCategory(type, c.name, settings)}><Trash2 size={15} /></button>
        </div>
      ))}
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" />
        <button className="btn sm"><Plus size={14} />Add</button>
      </form>
    </div>
  );
}

function CategoriesModal({ onClose }) {
  const s = useSettings();
  return (
    <Modal title="Task categories & weekly time budgets" onClose={onClose} wide footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <p className="small muted">Add a category at the bottom. Rename one by editing its name. Deleting a category moves its tasks to the first remaining one (with Undo).</p>
      <CategoryList type="task" list={s.categories} valueKey="weeklyMinutes" valueLabel="h / week" settings={s} />
    </Modal>
  );
}

function BudgetSettingsModal({ onClose }) {
  const s = useSettings();
  return (
    <Modal title="Budget settings" onClose={onClose} wide footer={<button className="btn primary" onClick={onClose}>Done</button>}>
      <div className="grid-2">
        <Field label="Monthly budget"><input type="number" min="0" value={s.monthlyBudget} onChange={(e) => saveSettings({ monthlyBudget: Number(e.target.value) || 0 })} /></Field>
        <Field label="Currency symbol"><input value={s.currencySymbol} maxLength={4} onChange={(e) => saveSettings({ currencySymbol: e.target.value })} /></Field>
      </div>
      <h4 className="sub-head">Expense categories & monthly caps <span className="muted small">(0 = no cap)</span></h4>
      <CategoryList type="expense" list={s.expenseCategories} valueKey="cap" valueLabel={`${s.currencySymbol} cap`} settings={s} />
    </Modal>
  );
}

const MODALS = {
  task: TaskModal, reminder: ReminderModal, expense: ExpenseModal, debt: DebtModal, split: SplitModal, subscription: SubscriptionModal,
  course: CourseModal, assignment: AssignmentModal, exam: ExamModal, studyPlan: StudyPlanModal, workout: WorkoutModal, sleep: SleepModal,
  categories: CategoriesModal, budgetSettings: BudgetSettingsModal,
};
