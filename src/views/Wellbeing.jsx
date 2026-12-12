import React, { useEffect, useMemo, useState } from 'react';
import { Smile, Activity, Moon, Plus, Trash2, BookOpen, Flame } from 'lucide-react';
import { useKind, useSettings, saveSettings } from '../data/hooks.js';
import { Section, Stat, LedgerBar, RatingRow, Stepper } from '../components/ui.jsx';
import { openModal } from '../components/modals.jsx';
import { confirmDialog } from '../components/feedback.jsx';
import * as act from '../data/actions.js';
import { todayStr, toDateStr, parseDate, addDays, weekStartOf, fmtMinutes, fmtDate, DAY_LETTERS, uid, relDay } from '../lib/date.js';
import { shade, nextPaletteColor } from '../lib/colors.js';

function habitStreak(id, set, today) {
  let n = 0; let d = parseDate(today);
  if (!set.has(`${id}|${today}`)) d = addDays(d, -1); // today not done yet doesn't break it
  while (set.has(`${id}|${toDateStr(d)}`)) { n++; d = addDays(d, -1); }
  return n;
}

export default function Wellbeing() {
  const s = useSettings();
  const workouts = useKind('workout'), sleep = useKind('sleep'), checkins = useKind('checkin'), habits = useKind('habit'), entries = useKind('habitEntry'), reflections = useKind('reflection');
  const today = todayStr();
  const [ciDate, setCiDate] = useState(today);
  const ci = checkins.find((c) => c.date === ciDate);
  const [newHabit, setNewHabit] = useState('');
  const [wk, setWk] = useState(() => weekStartOf(new Date()));
  const wkStr = toDateStr(wk);
  const refl = reflections.find((r) => r.weekStart === wkStr);
  const [draft, setDraft] = useState({ good: '', improve: '' });
  useEffect(() => { setDraft({ good: refl?.goodText || '', improve: refl?.improveText || '' }); }, [wkStr, refl?.goodText, refl?.improveText]);

  const set = useMemo(() => new Set(entries.map((e) => `${e.habitId}|${e.date}`)), [entries]);
  const days7 = [...Array(7)].map((_, i) => toDateStr(addDays(parseDate(today), i - 6)));
  const thisWeek = toDateStr(weekStartOf(new Date()));
  const weekWorkouts = workouts.filter((w) => w.date >= thisWeek);
  const activeMin = weekWorkouts.reduce((a, w) => a + (Number(w.durationMinutes) || 0), 0);
  const weekSleep = sleep.filter((x) => x.date >= toDateStr(addDays(parseDate(today), -6)));
  const avgSleep = weekSleep.length ? weekSleep.reduce((a, x) => a + x.durationMinutes, 0) / weekSleep.length : null;
  const sleepDebt = weekSleep.reduce((a, x) => a + (s.sleepGoalHours * 60 - x.durationMinutes), 0);
  const avgQ = weekSleep.length ? weekSleep.reduce((a, x) => a + Number(x.quality), 0) / weekSleep.length : null;
  const recentCheckins = checkins.filter((c) => c.date >= toDateStr(addDays(parseDate(today), -13))).sort((a, b) => a.date.localeCompare(b.date));

  const addHabit = (e) => {
    e.preventDefault();
    const n = newHabit.trim(); if (!n) return;
    act.saveItem('habit', { id: uid(), name: n, color: nextPaletteColor(habits.map((h) => h.color)) });
    setNewHabit('');
  };
  const delHabit = async (h) => {
    if (!(await confirmDialog({ title: `Delete “${h.name}”?`, message: 'Its history goes with it (restorable from Trash for 30 days).', confirmLabel: 'Delete', danger: true }))) return;
    act.deleteItem('habit', h, { related: entries.filter((e) => e.habitId === h.id).map((e) => ['habitEntry', e.id]) });
  };

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Wellbeing</h1><p className="page-sub">Mood, habits, movement, sleep and reflection</p></div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => openModal('workout')}><Activity size={15} />Log workout</button>
          <button className="btn ghost" onClick={() => openModal('sleep')}><Moon size={15} />Log sleep</button>
        </div>
      </header>

      <div className="two-col">
        <div>
          <Section title="Check-in" icon={Smile} right={<input type="date" className="date-mini" value={ciDate} max={today} onChange={(e) => setCiDate(e.target.value || today)} aria-label="Check-in date" />}>
            <p className="small muted">{ciDate === today ? 'How are you today?' : `Filling in ${relDay(ciDate)}`}</p>
            <div className="checkin">
              <div><span className="small muted">Mood</span><RatingRow ariaLabel="Mood" value={ci?.mood} labels={['Awful', 'Low', 'Okay', 'Good', 'Great']} onChange={(v) => act.saveCheckin(ciDate, { mood: v })} /></div>
              <div><span className="small muted">Energy</span><RatingRow ariaLabel="Energy" value={ci?.energy} labels={['Drained', 'Tired', 'Okay', 'Energetic', 'Buzzing']} onChange={(v) => act.saveCheckin(ciDate, { energy: v })} /></div>
            </div>
            <input className="note-input" placeholder="A line about the day (optional)" value={ci?.note || ''} onChange={(e) => act.saveCheckin(ciDate, { note: e.target.value })} />
            {recentCheckins.length > 2 && (
              <div className="mood-strip" aria-label="Mood, last two weeks">
                {recentCheckins.map((c) => <div key={c.date} className="mood-bar" title={`${fmtDate(c.date)}: mood ${c.mood ?? '—'}, energy ${c.energy ?? '—'}`}><div style={{ height: `${(c.mood || 0) * 20}%` }} /></div>)}
              </div>
            )}
          </Section>

          <Section title="Habits" icon={Flame}>
            <div className="habit-grid">
              <div className="habit-row head"><span />{days7.map((d) => <span key={d} className={`small muted ${d === today ? 'strong' : ''}`}>{DAY_LETTERS[(parseDate(d).getDay() + 6) % 7]}</span>)}<span className="small muted">Streak</span><span /></div>
              {habits.map((h) => (
                <div key={h.id} className="habit-row">
                  <span className="habit-name"><i className="dot" style={{ background: shade(h.color) }} />{h.name}</span>
                  {days7.map((d) => {
                    const on = set.has(`${h.id}|${d}`);
                    return <button key={d} className={`habit-box ${on ? 'on' : ''}`} style={{ '--pc': shade(h.color) }} aria-pressed={on} aria-label={`${h.name} on ${d}`} onClick={() => act.toggleHabit(h.id, d)}>{on ? '✓' : ''}</button>;
                  })}
                  <span className="mono small">{habitStreak(h.id, set, today)}</span>
                  <button className="icon-btn sm" aria-label={`Delete ${h.name}`} onClick={() => delHabit(h)}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
            <form className="inline-form" onSubmit={addHabit}>
              <input value={newHabit} onChange={(e) => setNewHabit(e.target.value)} placeholder="New habit (e.g. Meditate)" />
              <button className="btn sm"><Plus size={14} />Add</button>
            </form>
          </Section>
        </div>

        <div>
          <Section title="Movement" icon={Activity}>
            <LedgerBar label="Active minutes this week" color="#00b894" ideal={s.fitnessGoalMinutes} actual={activeMin} />
            <label className="mini">Weekly goal <input type="number" min="0" step="10" value={s.fitnessGoalMinutes} onChange={(e) => saveSettings({ fitnessGoalMinutes: Number(e.target.value) || 0 })} /> min</label>
            <div className="log-list">
              {workouts.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((w) => (
                <button key={w.id} className="log-row" onClick={() => openModal('workout', { initial: w })}>
                  <span>{w.type}</span><span className="muted small">{relDay(w.date)}</span><span className="mono small">{fmtMinutes(w.durationMinutes)} · {w.intensity}</span>
                </button>
              ))}
            </div>
          </Section>

          <Section title="Sleep" icon={Moon}>
            <div className="stat-grid small-stats">
              <Stat label="Avg (7 days)" value={avgSleep != null ? fmtMinutes(avgSleep) : '—'} />
              <Stat label="Sleep debt" value={weekSleep.length ? fmtMinutes(Math.max(0, sleepDebt)) : '—'} tone={sleepDebt > 120 ? 'warn' : ''} />
              <Stat label="Quality" value={avgQ != null ? `${avgQ.toFixed(1)}/5` : '—'} />
            </div>
            <label className="mini">Nightly goal <input type="number" min="4" max="12" step="0.5" value={s.sleepGoalHours} onChange={(e) => saveSettings({ sleepGoalHours: Number(e.target.value) || 8 })} /> h</label>
            <div className="log-list">
              {sleep.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((x) => (
                <button key={x.id} className="log-row" onClick={() => openModal('sleep', { initial: x })}>
                  <span>{relDay(x.date)}</span><span className="mono small">{x.bedTime}–{x.wakeTime}</span><span className="mono small">{fmtMinutes(x.durationMinutes)} · {x.quality}/5</span>
                </button>
              ))}
            </div>
          </Section>
        </div>
      </div>

      <Section title="Weekly reflection" icon={BookOpen} right={<Stepper label={`Week of ${fmtDate(wkStr)}`} onPrev={() => setWk(addDays(wk, -7))} onNext={() => setWk(addDays(wk, 7))} />}>
        <div className="grid-2">
          <label className="field"><span className="field-label">What went well this week?</span><textarea rows={3} value={draft.good} onChange={(e) => setDraft({ ...draft, good: e.target.value })} /></label>
          <label className="field"><span className="field-label">What would you improve?</span><textarea rows={3} value={draft.improve} onChange={(e) => setDraft({ ...draft, improve: e.target.value })} /></label>
        </div>
        <button className="btn primary" disabled={!draft.good.trim() && !draft.improve.trim()} onClick={() => act.saveReflection(wkStr, draft.good, draft.improve)}>Save reflection</button>
        <div className="reflection-list">
          {reflections.filter((r) => r.weekStart !== wkStr).sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, 4).map((r) => (
            <div key={r.id} className="reflection" onClick={() => setWk(parseDate(r.weekStart))} role="button" tabIndex={0}>
              <div className="small muted">Week of {fmtDate(r.weekStart)}</div>
              {r.goodText && <p><b>Went well:</b> {r.goodText}</p>}
              {r.improveText && <p><b>Improve:</b> {r.improveText}</p>}
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
