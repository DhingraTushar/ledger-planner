import React, { useMemo, useState } from 'react';
import { Printer, Flame, Trophy } from 'lucide-react';
import { useKind, useSettings } from '../data/hooks.js';
import { Section, Stat, Stepper, LedgerBar } from '../components/ui.jsx';
import { todayStr, fmtMinutes, fmtDate } from '../lib/date.js';
import { historyIndex, streaks, gamify, levelInfo, LEVELS, monthReport } from '../lib/derived.js';
import { computeAchievements } from '../lib/achievements.js';
import { gradeFromPercent } from '../lib/grades.js';
import { shade } from '../lib/colors.js';

export function AchievementsView({ now }) {
  const s = useSettings();
  const tasks = useKind('task'), expenses = useKind('expense'), debts = useKind('debt'), exams = useKind('exam'), habits = useKind('habit'), habitEntries = useKind('habitEntry');
  const today = todayStr();
  const hist = useMemo(() => historyIndex(tasks, today), [tasks, today]);
  const st = useMemo(() => streaks(hist, today), [hist, today]);
  const g = useMemo(() => gamify({ tasks, hist, expenses, monthlyBudget: s.monthlyBudget, today }), [tasks, hist, expenses, s.monthlyBudget, today]);
  const lvl = levelInfo(g.xp);
  const ach = computeAchievements({ g, st, longest: s.longestStreak, level: lvl.level, debts, exams, tasks, habits, habitEntries, now });
  return (
    <div className="page">
      <header className="page-head"><div><h1>Achievements</h1><p className="page-sub">XP is earned, never lost: it counts your whole history</p></div></header>
      <div className="level-card">
        <div className="level-num">{lvl.level}</div>
        <div className="grow">
          <div className="level-title">{lvl.title}</div>
          <div className="xp-bar big"><div style={{ width: `${lvl.pct}%` }} /></div>
          <div className="small muted">{g.xp} XP{lvl.next ? ` · ${lvl.next.xp - g.xp} to ${lvl.next.title}` : ' · max level'}</div>
        </div>
      </div>
      <div className="stat-grid">
        <Stat label="Current streak" value={<><Flame size={18} className="flame" /> {st.current}</>} sub="days with everything done" />
        <Stat label="Best streak" value={Math.max(st.best, s.longestStreak || 0)} />
        <Stat label="Tasks completed" value={g.completed} />
        <Stat label="Perfect days" value={g.perfectDays} />
      </div>
      <Section title="Badges" icon={Trophy}>
        <div className="badge-grid">
          {ach.map((a) => (
            <div key={a.id} className={`badge ${a.unlocked ? 'on' : ''}`}>
              <a.icon size={22} />
              <div className="badge-title">{a.title}</div>
              <div className="small muted">{a.desc}</div>
              {!a.unlocked && <div className="xp-bar"><div style={{ width: `${Math.min(100, (a.progress / a.target) * 100)}%` }} /></div>}
              <div className="small mono">{a.unlocked ? 'Unlocked' : `${Math.min(a.progress, a.target)} / ${a.target}`}</div>
            </div>
          ))}
        </div>
      </Section>
      <Section title="How XP works">
        <ul className="small plain-list">
          <li>10 / 20 / 30 XP per completed task (Low / Medium / High priority), including each recurring session</li>
          <li>15 XP for every perfect day (everything scheduled got done)</li>
          <li>5 XP for every day your month-to-date spending stayed within pace</li>
        </ul>
        <div className="level-ladder small">{LEVELS.map((l) => <span key={l.level} className={l.level <= lvl.level ? 'on' : ''}>{l.level}. {l.title} <span className="muted">({l.xp})</span></span>)}</div>
        <p className="small muted">If keeping a streak alive ever pushes you to skip rest or sleep, ignore the streak. It's there to reward consistency, not to be optimised.</p>
      </Section>
    </div>
  );
}

export function ReportView({ now }) {
  const s = useSettings();
  const data = {
    tasks: useKind('task'), expenses: useKind('expense'), sleep: useKind('sleep'), checkins: useKind('checkin'), workouts: useKind('workout'),
    habits: useKind('habit'), habitEntries: useKind('habitEntry'), reflections: useKind('reflection'), courses: useKind('course'),
  };
  const [anchor, setAnchor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const r = useMemo(() => monthReport({ year: anchor.getFullYear(), month: anchor.getMonth(), categories: s.categories, scaleKey: s.gradeScale, now, today: todayStr(), ...data }),
    [anchor, s.categories, s.gradeScale, now, ...Object.values(data)]);
  const money = (v) => `${s.currencySymbol}${Math.round(v).toLocaleString()}`;
  const maxTime = Math.max(1, ...Object.values(r.timeByCat));
  const maxSpend = Math.max(1, ...Object.values(r.spendByCat));
  return (
    <div className="page report">
      <header className="page-head">
        <div><h1>Report · {r.label}</h1><p className="page-sub">Your month across every part of the planner</p></div>
        <div className="head-actions no-print">
          <Stepper label="" onPrev={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() - 1, 1))} onNext={() => setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + 1, 1))} />
          <button className="btn" onClick={() => window.print()}><Printer size={15} />Print / PDF</button>
        </div>
      </header>
      <div className="stat-grid">
        <Stat label="Completion" value={r.rate != null ? `${Math.round(r.rate)}%` : '—'} sub={`${r.completed} of ${r.total} scheduled`} />
        <Stat label="Spent" value={money(r.spend)} sub={`budget ${money(s.monthlyBudget)}`} tone={r.spend > s.monthlyBudget ? 'warn' : ''} />
        <Stat label="Avg sleep" value={r.sleepAvg != null ? fmtMinutes(r.sleepAvg) : '—'} sub={r.sleepQuality != null ? `quality ${r.sleepQuality.toFixed(1)}/5` : null} />
        <Stat label="Mood / energy" value={r.mood != null ? `${r.mood.toFixed(1)} / ${r.energy?.toFixed(1) ?? '—'}` : '—'} />
        <Stat label="Workouts" value={r.workouts} sub={fmtMinutes(r.workoutMinutes)} />
      </div>
      <div className="two-col">
        <Section title="Time by category">
          {s.categories.map((c) => (
            <div key={c.name} className="cat-spend-row static">
              <span className="cat-spend-name"><i className="dot" style={{ background: shade(c.color) }} />{c.name}</span>
              <span className="csbar"><span style={{ width: `${((r.timeByCat[c.name] || 0) / maxTime) * 100}%`, background: shade(c.color) }} /></span>
              <span className="mono small">{fmtMinutes(r.timeByCat[c.name] || 0)}</span>
            </div>
          ))}
        </Section>
        <Section title="Spend by category">
          {s.expenseCategories.filter((c) => r.spendByCat[c.name]).map((c) => (
            <div key={c.name} className="cat-spend-row static">
              <span className="cat-spend-name"><i className="dot" style={{ background: shade(c.color) }} />{c.name}</span>
              <span className="csbar"><span style={{ width: `${(r.spendByCat[c.name] / maxSpend) * 100}%`, background: shade(c.color) }} /></span>
              <span className="mono small">{money(r.spendByCat[c.name])}</span>
            </div>
          ))}
          {!Object.keys(r.spendByCat).length && <p className="muted small">No spending logged.</p>}
        </Section>
      </div>
      <div className="two-col">
        <Section title="Grades at month end">
          {r.grades.length ? r.grades.map((g) => <div key={g.course.id} className="log-row static"><span>{g.course.name}</span><span className="mono">{g.pct.toFixed(1)}%</span><span className="grade-badge">{gradeFromPercent(g.pct, r.scaleKey).letter}</span></div>) : <p className="muted small">No graded work by the end of this month.</p>}
        </Section>
        <Section title="Habits">
          {r.habitRates.length ? r.habitRates.map((h) => <LedgerBar key={h.habit.id} label={h.habit.name} color={h.habit.color} ideal={100} actual={h.rate} fmt={(v) => `${Math.round(v)}%`} />) : <p className="muted small">No habits tracked.</p>}
        </Section>
      </div>
      <Section title="Reflections">
        {r.reflections.length ? r.reflections.map((x) => (
          <div key={x.id} className="reflection static"><div className="small muted">Week of {fmtDate(x.weekStart)}</div>{x.goodText && <p><b>Went well:</b> {x.goodText}</p>}{x.improveText && <p><b>Improve:</b> {x.improveText}</p>}</div>
        )) : <p className="muted small">No reflections saved this month.</p>}
      </Section>
    </div>
  );
}
