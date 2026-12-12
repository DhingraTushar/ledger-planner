import React, { useMemo, useState } from 'react';
import { Flame, Trophy, AlertTriangle, Bell, GraduationCap, Sparkles, Plus, Printer, CalendarClock, ArrowRight, Wallet, Pause } from 'lucide-react';
import { useKind, useSettings } from '../data/hooks.js';
import { Section, Stat, LedgerBar, RatingRow, Empty } from '../components/ui.jsx';
import { DayTimeline, TaskRow, ReminderRow, sortOccurrences } from '../components/planner.jsx';
import { openModal } from '../components/modals.jsx';
import { QuickAdd } from '../components/QuickAdd.jsx';
import * as act from '../data/actions.js';
import { todayStr, parseDate, addDays, toDateStr, weekStartOf, fmtMinutes, daysBetween, fmtDateLong, fmtClock, relDay } from '../lib/date.js';
import { occurrencesOn, occurrencesBetween, getInstance, occActual, sortByWhen } from '../lib/recurrence.js';
import { historyIndex, streaks, last7, gamify, levelInfo, budgetMonth, insights, attendance } from '../lib/derived.js';
import { coursePercent } from '../lib/grades.js';
import { shade } from '../lib/colors.js';

export default function Dashboard({ now, go }) {
  const s = useSettings();
  const tasks = useKind('task'), reminders = useKind('reminder'), expenses = useKind('expense'), courses = useKind('course');
  const exams = useKind('exam'), checkins = useKind('checkin'), habits = useKind('habit'), habitEntries = useKind('habitEntry'), sleep = useKind('sleep');
  const today = todayStr();
  const catColor = useMemo(() => Object.fromEntries(s.categories.map((c) => [c.name, c.color])), [s.categories]);

  const hist = useMemo(() => historyIndex(tasks, today), [tasks, today]);
  const st = useMemo(() => streaks(hist, today), [hist, today]);
  const strip = useMemo(() => last7(hist, today), [hist, today]);
  const g = useMemo(() => gamify({ tasks, hist, expenses, monthlyBudget: s.monthlyBudget, today }), [tasks, hist, expenses, s.monthlyBudget, today]);
  const lvl = levelInfo(g.xp);

  const occToday = useMemo(() => sortOccurrences(occurrencesOn(tasks, today)), [tasks, today]);
  const overdue = useMemo(() => tasks.filter((t) => !t.recurrence && !t.completed && t.date < today).map((t) => ({ item: t, date: t.date })), [tasks, today]);
  const doneToday = occToday.filter((o) => getInstance(o.item, o.date).completed).length;
  const remToday = useMemo(() => occurrencesOn(reminders, today).filter((o) => !getInstance(o.item, o.date).completed).sort(sortByWhen), [reminders, today]);
  const upcoming = useMemo(() => occurrencesBetween(tasks, addDays(parseDate(today), 1), addDays(parseDate(today), 8)).filter((o) => !getInstance(o.item, o.date).completed).sort(sortByWhen).slice(0, 5), [tasks, today]);
  const nextExams = exams.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);

  const t = parseDate(today);
  const bm = useMemo(() => budgetMonth({ expenses, monthlyBudget: s.monthlyBudget, year: t.getFullYear(), month: t.getMonth(), today }), [expenses, s.monthlyBudget, today]);
  const spentToday = expenses.filter((e) => e.date === today).reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const money = (v) => `${s.currencySymbol}${Math.round(Math.abs(v)).toLocaleString()}`;

  const wk = weekStartOf(t);
  const weekOcc = useMemo(() => occurrencesBetween(tasks, wk, addDays(wk, 7)), [tasks, today]);
  const weekByCat = useMemo(() => { const m = {}; weekOcc.forEach((o) => { m[o.item.category] = (m[o.item.category] || 0) + occActual(o.item, o.date, now); }); return m; }, [weekOcc, now]);

  const vulnerable = useMemo(() => courses.filter((c) => !c.finalGrade).map((c) => {
    const pct = coursePercent(c); const att = attendance(c, tasks, now);
    const reasons = [];
    if (pct != null && pct / 10 < (c.targetGrade || 0) - 0.5) reasons.push(`${pct.toFixed(0)}% vs target ${c.targetGrade}`);
    if (att && att.pct < s.attendanceThreshold) reasons.push(`attendance ${att.pct.toFixed(0)}%`);
    return { c, reasons };
  }).filter((x) => x.reasons.length), [courses, tasks, now, s.attendanceThreshold]);

  const checkin = checkins.find((c) => c.date === today);
  const ins = useMemo(() => insights({ tasks, sleep, checkins, expenses, habits, habitEntries, monthlyBudget: s.monthlyBudget, today }), [tasks, sleep, checkins, expenses, habits, habitEntries, s.monthlyBudget, today]);
  const running = act.runningTimer(tasks);
  const hour = new Date(now).getHours();
  const greeting = hour < 5 ? 'Up late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>{greeting}</h1>
          <p className="page-sub">{new Date(now).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · Level {lvl.level} {lvl.title} · {g.xp} XP</p>
        </div>
        <div className="head-actions no-print">
          <button className="btn ghost sm" onClick={() => window.print()}><Printer size={15} />Print</button>
        </div>
      </header>

      <QuickAdd />

      {running && (
        <div className="banner running-banner">
          <span className="pulse" /> Timing <b>{running.task.title}</b> · {fmtMinutes(occActual(running.task, running.date, now))}
          <button className="btn sm" onClick={() => act.stopTimer(running.task, running.date)}><Pause size={14} />Stop</button>
        </div>
      )}

      <div className="streak-strip" aria-label="Last 7 days completion">
        {strip.map((d) => (
          <div key={d.date} className="streak-cell" title={d.ratio == null ? 'Nothing scheduled' : `${Math.round(d.ratio * 100)}% done`}>
            <div className={`streak-sq ${d.isToday ? 'today' : ''}`}><div className="streak-fill" style={{ height: `${(d.ratio || 0) * 100}%`, opacity: d.ratio == null ? 0 : 1 }} /></div>
            <span className="streak-label">{parseDate(d.date).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>
          </div>
        ))}
        <div className="streak-meta"><Flame size={16} className="flame" /><b>{st.current}</b> day streak <span className="muted">· best {Math.max(st.best, s.longestStreak || 0)}</span></div>
      </div>

      <div className="stat-grid">
        <Stat label="Today" value={<>{doneToday}<small> / {occToday.length} done</small></>} sub={overdue.length ? <span className="danger">{overdue.length} overdue</span> : null} tone={occToday.length && doneToday === occToday.length ? 'good' : ''} />
        <Stat label="Safe to spend today" value={money(Math.max(0, bm.safePerDay - spentToday))} sub={`${money(spentToday)} spent today · ${money(bm.remaining)} left this month`} tone={bm.status === 'over' ? 'warn' : ''} />
        <Stat label="Level" value={<>{lvl.level}<small> {lvl.title}</small></>} sub={<div className="xp-bar"><div style={{ width: `${lvl.pct}%` }} /></div>} />
        {nextExams[0] && <Stat label="Next exam" value={<>{daysBetween(today, nextExams[0].date)}<small> days</small></>} sub={nextExams[0].title} tone={daysBetween(today, nextExams[0].date) <= 3 ? 'warn' : ''} />}
      </div>

      {vulnerable.length > 0 && (
        <div className="banner warn" role="alert">
          <AlertTriangle size={16} />
          <div><b>Needs attention:</b> {vulnerable.map((v) => `${v.c.name} (${v.reasons.join(', ')})`).join(' · ')}</div>
          <button className="btn ghost sm" onClick={() => go('grades')}>Grades<ArrowRight size={14} /></button>
        </div>
      )}

      <div className="two-col">
        <div>
          <Section title="Today" icon={CalendarClock} right={<button className="btn ghost sm no-print" onClick={() => openModal('task', { defaults: { date: today } })}><Plus size={14} />Task</button>}>
            <DayTimeline date={today} occurrences={occToday} tasks={tasks} settings={s} now={now} catColor={catColor} />
            {overdue.length > 0 && (
              <div className="group">
                <div className="group-label danger">Overdue <button className="link-btn" onClick={() => overdue.forEach((o) => act.saveItem('task', { ...o.item, date: today }))}>Move all to today</button></div>
                {overdue.map((o) => <TaskRow key={o.item.id} occ={o} now={now} catColor={catColor} onEdit={(x) => openModal('task', { initial: x })} showDate />)}
              </div>
            )}
            {occToday.length === 0 && overdue.length === 0
              ? <Empty title="Nothing scheduled today">Type above to add something: <span className="mono">Read chapter 4 6pm 45m</span></Empty>
              : occToday.map((o) => <TaskRow key={o.item.id + o.date} occ={o} now={now} catColor={catColor} onEdit={(x) => openModal('task', { initial: x })} />)}
          </Section>

          {remToday.length > 0 && (
            <Section title="Reminders today" icon={Bell}>
              {remToday.map((o) => <ReminderRow key={o.item.id + o.date} occ={o} showDate={false} onEdit={(x) => openModal('reminder', { initial: x })} />)}
            </Section>
          )}

          <Section title="Coming up" icon={ArrowRight}>
            {upcoming.length === 0 && nextExams.length === 0 ? <p className="muted small">Nothing in the next week.</p> : (
              <div className="upcoming">
                {nextExams.map((x) => (
                  <div key={x.id} className="up-row exam" onClick={() => go('grades')}>
                    <GraduationCap size={14} /><span className="up-title">{x.title}</span><span className="mono small">{relDay(x.date)}{x.time ? ` · ${fmtClock(x.time)}` : ''}</span>
                  </div>
                ))}
                {upcoming.map((o) => (
                  <div key={o.item.id + o.date} className="up-row" onClick={() => openModal('task', { initial: o.item })}>
                    <i className="dot" style={{ background: shade(catColor[o.item.category]) }} /><span className="up-title">{o.item.title}</span><span className="mono small">{relDay(o.date)}{o.item.time ? ` · ${fmtClock(o.item.time)}` : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>

        <div>
          <Section title="Check-in" icon={Sparkles}>
            <div className="checkin">
              <div><span className="small muted">Mood</span><RatingRow ariaLabel="Mood" value={checkin?.mood} labels={['Awful', 'Low', 'Okay', 'Good', 'Great']} onChange={(v) => act.saveCheckin(today, { mood: v })} /></div>
              <div><span className="small muted">Energy</span><RatingRow ariaLabel="Energy" value={checkin?.energy} labels={['Drained', 'Tired', 'Okay', 'Energetic', 'Buzzing']} onChange={(v) => act.saveCheckin(today, { energy: v })} /></div>
            </div>
            {habits.length > 0 && (
              <div className="habit-chips">
                {habits.map((h) => {
                  const on = habitEntries.some((e) => e.habitId === h.id && e.date === today);
                  return <button key={h.id} className={`habit-chip ${on ? 'on' : ''}`} style={{ '--pc': shade(h.color) }} aria-pressed={on} onClick={() => act.toggleHabit(h.id, today)}>{on ? '✓ ' : ''}{h.name}</button>;
                })}
              </div>
            )}
          </Section>

          <Section title="Time this week" icon={Trophy} right={<button className="link-btn no-print" onClick={() => openModal('categories')}>Budgets</button>}>
            {s.categories.map((c) => <LedgerBar key={c.name} label={c.name} color={c.color} ideal={c.weeklyMinutes || 0} actual={weekByCat[c.name] || 0} />)}
          </Section>

          <Section title="Spending" icon={Wallet} right={<button className="link-btn no-print" onClick={() => go('budget')}>Budget</button>}>
            <p className={`small ${bm.status === 'over' ? 'danger' : ''}`}>{money(bm.spent)} of {money(s.monthlyBudget)} this month · {bm.status === 'over' ? `${money(bm.overUnder)} ahead of pace` : bm.status === 'under' ? `${money(-bm.overUnder)} under pace` : 'on pace'}</p>
            <div className="xp-bar money"><div style={{ width: `${Math.min(100, (bm.spent / Math.max(1, s.monthlyBudget)) * 100)}%` }} /><i style={{ left: `${(bm.elapsed / bm.dim) * 100}%` }} /></div>
          </Section>

          <Section title="Insights" icon={Sparkles}>
            {ins.items.length ? ins.items.map((x, i) => <p key={i} className={`insight ${x.tone}`}>{x.text}</p>)
              : <p className="muted small">Insights appear once you've logged around two weeks of check-ins, sleep and tasks ({ins.loggedDays}/14 days so far).</p>}
          </Section>
        </div>
      </div>
      <div className="print-only small muted">Printed {fmtDateLong(today)} · week of {toDateStr(wk)}</div>
    </div>
  );
}
