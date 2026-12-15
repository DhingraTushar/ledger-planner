import React, { useMemo, useState } from 'react';
import { Plus, Repeat, Search, ChevronDown, ChevronRight, Pencil, Trash2, Tags } from 'lucide-react';
import { useKind, useSettings } from '../data/hooks.js';
import { Stepper, Section, Empty, Pills } from '../components/ui.jsx';
import { DayTimeline, TaskRow, ReminderRow, sortOccurrences } from '../components/planner.jsx';
import { openModal } from '../components/modals.jsx';
import * as act from '../data/actions.js';
import { todayStr, toDateStr, parseDate, addDays, weekStartOf, MONTHS, DOW_SHORT, fmtDate, fmtClock, fmtMinutes } from '../lib/date.js';
import { occurrencesBetween, getInstance, describeRecurrence, nextOccurrence, occActual } from '../lib/recurrence.js';
import { shade } from '../lib/colors.js';
import { confirmDialog } from '../components/feedback.jsx';

const useCatColor = (s) => useMemo(() => Object.fromEntries(s.categories.map((c) => [c.name, c.color])), [s.categories]);
const edit = (t) => openModal('task', { initial: t });

// Drag a one-time task onto another day to reschedule it.
const dragProps = (o) => (o.item.recurrence ? {} : { draggable: true, onDragStart: (e) => e.dataTransfer.setData('text/ledger-task', o.item.id) });
const dropProps = (ds, tasks) => ({
  onDragOver: (e) => { if (e.dataTransfer.types.includes('text/ledger-task')) { e.preventDefault(); e.currentTarget.classList.add('drop'); } },
  onDragLeave: (e) => e.currentTarget.classList.remove('drop'),
  onDrop: (e) => { e.currentTarget.classList.remove('drop'); const id = e.dataTransfer.getData('text/ledger-task'); const t = tasks.find((x) => x.id === id); if (t && t.date !== ds) act.moveToDate('task', t, ds); },
});

export function WeekView({ now }) {
  const s = useSettings(); const tasks = useKind('task'); const reminders = useKind('reminder');
  const catColor = useCatColor(s);
  const [anchor, setAnchor] = useState(() => weekStartOf(new Date()));
  const days = [...Array(7)].map((_, i) => addDays(anchor, i));
  const occ = useMemo(() => occurrencesBetween(tasks, anchor, addDays(anchor, 7)), [tasks, anchor]);
  const rem = useMemo(() => occurrencesBetween(reminders, anchor, addDays(anchor, 7)), [reminders, anchor]);
  const today = todayStr();
  const done = occ.filter((o) => getInstance(o.item, o.date).completed).length;
  const logged = occ.reduce((a, o) => a + occActual(o.item, o.date, now), 0);
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Week</h1><p className="page-sub">{fmtDate(toDateStr(anchor))} – {fmtDate(toDateStr(addDays(anchor, 6)))} · {done}/{occ.length} done · {fmtMinutes(logged)} logged</p></div>
        <Stepper label="" onPrev={() => setAnchor(addDays(anchor, -7))} onNext={() => setAnchor(addDays(anchor, 7))} onToday={() => setAnchor(weekStartOf(new Date()))} />
      </header>
      <p className="small muted no-print">Tip: drag a one-time task onto another day to move it.</p>
      <div className="week-grid">
        {days.map((d) => {
          const ds = toDateStr(d);
          const dayOcc = sortOccurrences(occ.filter((o) => o.date === ds));
          const dayRem = rem.filter((o) => o.date === ds);
          return (
            <div key={ds} className={`week-col ${ds === today ? 'today' : ''}`} {...dropProps(ds, tasks)}>
              <div className="week-col-head">
                <span><b>{DOW_SHORT[(d.getDay() + 6) % 7]}</b> {d.getDate()}</span>
                <button className="icon-btn sm no-print" aria-label={`Add task on ${ds}`} onClick={() => openModal('task', { defaults: { date: ds } })}><Plus size={14} /></button>
              </div>
              <DayTimeline date={ds} occurrences={dayOcc} tasks={tasks} settings={s} now={now} catColor={catColor} compact />
              {dayOcc.map((o) => <div key={o.item.id + ds} {...dragProps(o)}><TaskRow occ={o} now={now} catColor={catColor} onEdit={edit} /></div>)}
              {dayRem.map((o) => <ReminderRow key={o.item.id + ds} occ={o} showDate={false} onEdit={(x) => openModal('reminder', { initial: x })} />)}
              {!dayOcc.length && !dayRem.length && <div className="muted small empty-day">Free day</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MonthView({ now }) {
  const s = useSettings(); const tasks = useKind('task'); const reminders = useKind('reminder'); const exams = useKind('exam');
  const catColor = useCatColor(s);
  const [anchor, setAnchor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [sel, setSel] = useState(todayStr());
  const gridStart = weekStartOf(anchor);
  const cells = [...Array(42)].map((_, i) => addDays(gridStart, i));
  const occ = useMemo(() => occurrencesBetween(tasks, cells[0], addDays(cells[41], 1)), [tasks, anchor]);
  const rem = useMemo(() => occurrencesBetween(reminders, cells[0], addDays(cells[41], 1)), [reminders, anchor]);
  const byDate = useMemo(() => { const m = {}; occ.forEach((o) => { (m[o.date] = m[o.date] || []).push(o); }); return m; }, [occ]);
  const today = todayStr();
  const selOcc = sortOccurrences(byDate[sel] || []);
  const selRem = rem.filter((o) => o.date === sel);
  const selExams = exams.filter((x) => x.date === sel);
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>{MONTHS[anchor.getMonth()]} {anchor.getFullYear()}</h1></div>
        <Stepper label="" onPrev={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1))} onNext={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1))} onToday={() => { const d = new Date(); setAnchor(new Date(d.getFullYear(), d.getMonth(), 1)); setSel(todayStr()); }} />
      </header>
      <div className="month-grid" role="grid">
        {DOW_SHORT.map((d) => <div key={d} className="month-dow">{d}</div>)}
        {cells.map((d) => {
          const ds = toDateStr(d), list = byDate[ds] || [];
          const hasExam = exams.some((x) => x.date === ds), hasRem = rem.some((o) => o.date === ds);
          const allDone = list.length > 0 && list.every((o) => getInstance(o.item, o.date).completed);
          return (
            <button key={ds} className={`month-cell ${d.getMonth() !== anchor.getMonth() ? 'other' : ''} ${ds === today ? 'today' : ''} ${ds === sel ? 'sel' : ''}`} onClick={() => setSel(ds)} {...dropProps(ds, tasks)}>
              <span className="month-num">{d.getDate()}{allDone && <span className="tick">✓</span>}</span>
              <span className="month-dots">
                {hasExam && <i className="exam-dot" title="Exam" />}
                {list.slice(0, 6).map((o) => <i key={o.item.id} className={getInstance(o.item, o.date).completed ? 'done' : ''} style={{ background: shade(catColor[o.item.category]) }} />)}
                {list.length > 6 && <em>+{list.length - 6}</em>}
                {hasRem && <i className="rem-dot" title="Reminder" />}
              </span>
            </button>
          );
        })}
      </div>
      <Section title={parseDate(sel).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} right={<button className="btn ghost sm" onClick={() => openModal('task', { defaults: { date: sel } })}><Plus size={14} />Task</button>}>
        <DayTimeline date={sel} occurrences={selOcc} tasks={tasks} settings={s} now={now} catColor={catColor} />
        {selExams.map((x) => <div key={x.id} className="banner info">🎓 {x.title}{x.time ? ` at ${fmtClock(x.time)}` : ''}{x.venue ? ` · ${x.venue}` : ''}</div>)}
        {selOcc.map((o) => <div key={o.item.id} {...dragProps(o)}><TaskRow occ={o} now={now} catColor={catColor} onEdit={edit} /></div>)}
        {selRem.map((o) => <ReminderRow key={o.item.id} occ={o} showDate={false} onEdit={(x) => openModal('reminder', { initial: x })} />)}
        {!selOcc.length && !selRem.length && !selExams.length && <p className="muted small">Nothing on this day.</p>}
      </Section>
    </div>
  );
}

export function TasksView({ now }) {
  const s = useSettings(); const tasks = useKind('task');
  const catColor = useCatColor(s);
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [showDone, setShowDone] = useState(false);
  const today = todayStr();
  const match = (t) => (cat === 'All' || t.category === cat) && (!q || `${t.title} ${t.notes || ''}`.toLowerCase().includes(q.toLowerCase()));
  const oneOff = tasks.filter((t) => !t.recurrence && match(t));
  const series = tasks.filter((t) => t.recurrence && match(t)).sort((a, b) => a.title.localeCompare(b.title));
  const groups = [
    { label: 'Overdue', tone: 'danger', list: oneOff.filter((t) => !t.completed && t.date < today) },
    { label: 'Today', list: oneOff.filter((t) => !t.completed && t.date === today) },
    { label: 'Upcoming', list: oneOff.filter((t) => !t.completed && t.date > today) },
  ];
  const done = oneOff.filter((t) => t.completed).sort((a, b) => b.date.localeCompare(a.date));
  const occ = (t) => ({ item: t, date: t.date });
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>All tasks</h1><p className="page-sub">{oneOff.filter((t) => !t.completed).length} open · {series.length} repeating</p></div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => openModal('categories')}><Tags size={15} />Categories</button>
          <button className="btn primary" onClick={() => openModal('task', { defaults: cat !== 'All' ? { category: cat } : {} })}><Plus size={15} />New task</button>
        </div>
      </header>
      <div className="filter-bar">
        <div className="search-box"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter tasks…" aria-label="Filter tasks" /></div>
        <Pills options={['All', ...s.categories.map((c) => c.name)]} value={cat} onChange={setCat} colorOf={(n) => (n === 'All' ? null : catColor[n])} />
      </div>
      {groups.map((g) => g.list.length > 0 && (
        <Section key={g.label} title={<span className={g.tone}>{g.label} <span className="muted">({g.list.length})</span></span>}>
          {sortOccurrences(g.list.map(occ)).map((o) => <TaskRow key={o.item.id} occ={o} now={now} catColor={catColor} onEdit={edit} showDate={g.label !== 'Today'} />)}
        </Section>
      ))}
      {!groups.some((g) => g.list.length) && !series.length && <Empty title={q || cat !== 'All' ? 'No matching tasks' : 'No tasks yet'}>Add one with the button above, or from the Dashboard's quick-add line.</Empty>}

      {series.length > 0 && (
        <Section title={<><Repeat size={15} /> Repeating</>}>
          <div className="series-grid">
            {series.map((t) => {
              const next = nextOccurrence(t, today);
              const sessions = Object.values(t.instances || {}).filter((i) => i.completed).length;
              const total = Object.values(t.instances || {}).reduce((a, i) => a + (i.actualMinutes || 0), 0);
              return (
                <div key={t.id} className="series-card" style={{ '--cc': shade(catColor[t.category]) }}>
                  <div className="series-title">{t.title}</div>
                  <div className="small muted">{describeRecurrence(t.recurrence)}{t.time ? ` · ${fmtClock(t.time)}` : ''}</div>
                  <div className="small">{next ? `Next: ${fmtDate(next, { weekday: 'short', day: 'numeric', month: 'short' })}` : 'Ended'} · {sessions} done · {fmtMinutes(total)}</div>
                  <div className="series-actions">
                    <button className="icon-btn" aria-label="Edit series" onClick={() => edit(t)}><Pencil size={15} /></button>
                    <button className="icon-btn" aria-label="Delete series" onClick={async () => { if (await confirmDialog({ title: `Delete “${t.title}”?`, message: 'Removes every session and its history (restorable from Trash for 30 days).', confirmLabel: 'Delete series', danger: true })) act.deleteItem('task', t); }}><Trash2 size={15} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {done.length > 0 && (
        <Section title={<button className="link-btn plain" onClick={() => setShowDone(!showDone)}>{showDone ? <ChevronDown size={15} /> : <ChevronRight size={15} />} Completed ({done.length})</button>}>
          {showDone && done.slice(0, 100).map((t) => <TaskRow key={t.id} occ={occ(t)} now={now} catColor={catColor} onEdit={edit} showDate />)}
        </Section>
      )}
    </div>
  );
}
