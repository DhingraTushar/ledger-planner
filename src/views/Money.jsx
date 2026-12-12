import React, { useMemo, useState } from 'react';
import { Plus, Bell, Wallet, Users, Repeat, Settings, Check, ArrowDownLeft, ArrowUpRight, Trash2, Download } from 'lucide-react';
import { useKind, useSettings } from '../data/hooks.js';
import { Section, Stat, Stepper, BurnChart, Empty, LedgerBar } from '../components/ui.jsx';
import { ReminderRow } from '../components/planner.jsx';
import { openModal } from '../components/modals.jsx';
import * as act from '../data/actions.js';
import { todayStr, parseDate, addDays, MONTHS, relDay, fmtDate, toDateStr } from '../lib/date.js';
import { occurrencesBetween, getInstance, sortByWhen, describeRecurrence } from '../lib/recurrence.js';
import { budgetMonth } from '../lib/derived.js';
import { nextDue, monthlyEquivalent } from '../lib/subscriptions.js';
import { shade } from '../lib/colors.js';
import { exportCsv } from '../lib/exporters.js';

export function RemindersView() {
  const reminders = useKind('reminder');
  const today = todayStr();
  const [showDone, setShowDone] = useState(false);
  const occ = useMemo(() => occurrencesBetween(reminders, addDays(parseDate(today), -30), addDays(parseDate(today), 90)).sort(sortByWhen), [reminders, today]);
  const open = occ.filter((o) => !getInstance(o.item, o.date).completed);
  const missed = open.filter((o) => o.date < today && !o.item.recurrence);
  const todayList = open.filter((o) => o.date === today);
  const later = open.filter((o) => o.date > today);
  const done = occ.filter((o) => getInstance(o.item, o.date).completed && o.date >= toDateStr(addDays(parseDate(today), -14))).reverse();
  const edit = (r) => openModal('reminder', { initial: r });
  const series = reminders.filter((r) => r.recurrence);
  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Reminders</h1><p className="page-sub">Things to remember: no priorities, no time tracking</p></div>
        <button className="btn primary" onClick={() => openModal('reminder')}><Plus size={15} />Add reminder</button>
      </header>
      {open.length === 0 && <Empty icon={Bell} title="All clear">Nothing to remember right now.</Empty>}
      {missed.length > 0 && <Section title={<span className="danger">Missed</span>}>{missed.map((o) => <ReminderRow key={o.item.id + o.date} occ={o} onEdit={edit} />)}</Section>}
      {todayList.length > 0 && <Section title="Today">{todayList.map((o) => <ReminderRow key={o.item.id + o.date} occ={o} showDate={false} onEdit={edit} />)}</Section>}
      {later.length > 0 && <Section title="Upcoming">{later.slice(0, 40).map((o) => <ReminderRow key={o.item.id + o.date} occ={o} onEdit={edit} />)}</Section>}
      {series.length > 0 && (
        <Section title="Repeating reminders" icon={Repeat}>
          {series.map((r) => <button key={r.id} className="log-row" onClick={() => edit(r)}><span>{r.title}</span><span className="small muted">{describeRecurrence(r.recurrence)}</span><span /></button>)}
        </Section>
      )}
      {done.length > 0 && <Section title={<button className="link-btn plain" onClick={() => setShowDone(!showDone)}>Done recently ({done.length})</button>}>{showDone && done.map((o) => <ReminderRow key={o.item.id + o.date} occ={o} onEdit={edit} />)}</Section>}
    </div>
  );
}

export function BudgetView() {
  const s = useSettings();
  const expenses = useKind('expense'), debts = useKind('debt'), subs = useKind('subscription');
  const today = todayStr();
  const [anchor, setAnchor] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [catFilter, setCatFilter] = useState(null);
  const y = anchor.getFullYear(), m = anchor.getMonth();
  const bm = useMemo(() => budgetMonth({ expenses, monthlyBudget: s.monthlyBudget, year: y, month: m, today }), [expenses, s.monthlyBudget, y, m, today]);
  const money = (v) => `${s.currencySymbol}${Math.round(Math.abs(v)).toLocaleString()}`;
  const catColor = Object.fromEntries(s.expenseCategories.map((c) => [c.name, c.color]));
  const list = bm.list.filter((e) => !catFilter || e.category === catFilter).sort((a, b) => b.date.localeCompare(a.date) || 0);

  const open = debts.filter((d) => !d.settled);
  const byPerson = {};
  open.forEach((d) => { byPerson[d.person] = (byPerson[d.person] || 0) + (d.direction === 'owed_to_me' ? 1 : -1) * d.amount; });
  const owedToMe = open.filter((d) => d.direction === 'owed_to_me').reduce((a, d) => a + d.amount, 0);
  const iOwe = open.filter((d) => d.direction === 'i_owe').reduce((a, d) => a + d.amount, 0);
  const activeSubs = subs.filter((x) => x.active !== false);
  const subMonthly = activeSubs.reduce((a, x) => a + monthlyEquivalent(x), 0);

  const pace = bm.elapsed === 0 ? "This month hasn't started yet."
    : !bm.isCurrent ? `You spent ${money(bm.spent)} of ${money(s.monthlyBudget)} (${bm.spent > s.monthlyBudget ? `${money(bm.spent - s.monthlyBudget)} over` : `${money(s.monthlyBudget - bm.spent)} under`}).`
      : bm.status === 'over' ? `You're ${money(bm.overUnder)} ahead of pace. To land on budget, keep it to ${money(Math.max(0, bm.safePerDay))}/day for the rest of the month.`
        : bm.status === 'under' ? `You're ${money(-bm.overUnder)} under pace. You can spend up to ${money(bm.safePerDay)}/day and still land on budget.`
          : `You're on pace. Keep it to about ${money(bm.safePerDay)}/day for the rest of the month.`;

  const settle = (d) => act.saveItem('debt', { ...d, settled: !d.settled, settledOn: d.settled ? null : today });
  const settlePerson = (p) => open.filter((d) => d.person === p).forEach((d) => act.saveItem('debt', { ...d, settled: true, settledOn: today }));

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Budget</h1><p className="page-sub">{MONTHS[m]} {y}</p></div>
        <div className="head-actions">
          <Stepper label="" onPrev={() => setAnchor(new Date(y, m - 1, 1))} onNext={() => setAnchor(new Date(y, m + 1, 1))} onToday={() => { const d = new Date(); setAnchor(new Date(d.getFullYear(), d.getMonth(), 1)); }} />
          <button className="icon-btn" aria-label="Budget settings" title="Budget settings" onClick={() => openModal('budgetSettings')}><Settings size={17} /></button>
        </div>
      </header>
      <div className="action-row">
        <button className="btn primary" onClick={() => openModal('expense')}><Plus size={15} />Log expense</button>
        <button className="btn" onClick={() => openModal('split')}><Users size={15} />Split a bill</button>
        <button className="btn ghost" onClick={() => openModal('debt')}><Plus size={15} />Add debt</button>
        <button className="btn ghost" onClick={() => openModal('subscription')}><Repeat size={15} />Recurring</button>
        <button className="btn ghost" onClick={() => exportCsv('expenses')}><Download size={15} />CSV</button>
      </div>

      <div className="stat-grid">
        <Stat label="Spent" value={money(bm.spent)} sub={`of ${money(s.monthlyBudget)}`} tone={bm.spent > s.monthlyBudget ? 'warn' : ''} />
        <Stat label="Left" value={money(bm.remaining)} sub={bm.remaining < 0 ? <span className="danger">over budget</span> : `${bm.daysLeft} days to go`} tone={bm.remaining < 0 ? 'warn' : ''} />
        <Stat label="Net balance" value={<span className={owedToMe - iOwe < 0 ? 'danger' : ''}>{owedToMe - iOwe < 0 ? '−' : ''}{money(owedToMe - iOwe)}</span>} sub={`owed ${money(owedToMe)} · you owe ${money(iOwe)}`} />
        <Stat label="Recurring / month" value={money(subMonthly)} sub={`${activeSubs.length} active`} />
      </div>

      <div className={`banner ${bm.status === 'over' ? 'warn' : bm.status === 'under' ? 'good' : 'info'}`}>{pace}</div>
      <BurnChart cum={bm.cum} dim={bm.dim} budget={s.monthlyBudget} elapsed={bm.elapsed} fmt={money} />

      <div className="two-col">
        <div>
          <Section title="By category" icon={Wallet}>
            {s.expenseCategories.map((c) => (
              c.cap > 0 ? <div key={c.name} onClick={() => setCatFilter(catFilter === c.name ? null : c.name)} className={`clickable ${catFilter === c.name ? 'sel' : ''}`}><LedgerBar label={c.name} color={c.color} ideal={c.cap} actual={bm.byCat[c.name] || 0} fmt={money} /></div>
                : (
                  <button key={c.name} className={`cat-spend-row ${catFilter === c.name ? 'sel' : ''}`} onClick={() => setCatFilter(catFilter === c.name ? null : c.name)}>
                    <span className="cat-spend-name"><i className="dot" style={{ background: shade(c.color) }} />{c.name}</span>
                    <span className="csbar"><span style={{ width: `${bm.spent ? ((bm.byCat[c.name] || 0) / bm.spent) * 100 : 0}%`, background: shade(c.color) }} /></span>
                    <span className="mono small">{money(bm.byCat[c.name] || 0)}</span>
                  </button>
                )
            ))}
          </Section>
          <Section title={catFilter ? `${catFilter} expenses` : 'Expenses'} right={catFilter && <button className="link-btn" onClick={() => setCatFilter(null)}>Show all</button>}>
            {list.length === 0 ? <p className="muted small">No expenses{catFilter ? ' in this category' : ''} this month.</p> : list.slice(0, 150).map((e) => (
              <div key={e.id} className="exp-row">
                <button className="exp-main" onClick={() => openModal('expense', { initial: e })}>
                  <i className="dot" style={{ background: shade(catColor[e.category]) }} />
                  <span className="exp-note">{e.note || e.category}{e.subscriptionId && <Repeat size={11} className="muted" />}</span>
                  <span className="small muted">{relDay(e.date)}</span>
                  <span className="mono">{money(e.amount)}</span>
                </button>
                <button className="icon-btn sm" aria-label="Delete expense" onClick={() => act.deleteItem('expense', e)}><Trash2 size={14} /></button>
              </div>
            ))}
          </Section>
        </div>
        <div>
          <Section title="Debts" icon={Users}>
            {Object.keys(byPerson).length === 0 && <p className="muted small">No open debts. Use “Split a bill” to share a cost with friends.</p>}
            {Object.entries(byPerson).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([p, net]) => (
              <div key={p} className="person-card">
                <div className="person-head">
                  <b>{p}</b>
                  <span className={net < 0 ? 'danger' : 'good-text'}>{net < 0 ? `you owe ${money(net)}` : net > 0 ? `owes you ${money(net)}` : 'even'}</span>
                  <button className="btn sm ghost" onClick={() => settlePerson(p)}><Check size={14} />Settle all</button>
                </div>
                {open.filter((d) => d.person === p).map((d) => (
                  <div key={d.id} className="debt-row">
                    {d.direction === 'owed_to_me' ? <ArrowDownLeft size={14} className="good-text" /> : <ArrowUpRight size={14} className="danger" />}
                    <button className="link-btn plain grow" onClick={() => openModal('debt', { initial: d })}>{d.note || (d.direction === 'owed_to_me' ? 'Owes you' : 'You owe')} <span className="muted small">· {fmtDate(d.date)}</span></button>
                    <span className="mono small">{money(d.amount)}</span>
                    <button className="icon-btn sm" aria-label="Mark settled" onClick={() => settle(d)}><Check size={14} /></button>
                  </div>
                ))}
              </div>
            ))}
            {debts.some((d) => d.settled) && <p className="small muted">{debts.filter((d) => d.settled).length} settled debts are kept in your history.</p>}
          </Section>
          <Section title="Recurring expenses" icon={Repeat} right={<button className="link-btn" onClick={() => openModal('subscription')}>Add</button>}>
            {subs.length === 0 ? <p className="muted small">Add rent, mess fees or subscriptions and they'll be logged automatically on each due date.</p> : subs.map((x) => {
              const next = nextDue(x, today);
              return (
                <button key={x.id} className={`log-row ${x.active === false ? 'muted' : ''}`} onClick={() => openModal('subscription', { initial: x })}>
                  <span>{x.name}</span>
                  <span className="small muted">{x.active === false ? 'paused' : next ? `next ${relDay(next)}` : 'ended'}</span>
                  <span className="mono small">{money(x.amount)}/{x.cadence === 'weekly' ? 'wk' : x.cadence === 'yearly' ? 'yr' : 'mo'}</span>
                </button>
              );
            })}
          </Section>
        </div>
      </div>
    </div>
  );
}
