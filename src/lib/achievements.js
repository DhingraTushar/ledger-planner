import { Check, Flame, Trophy, Star, Repeat, Wallet, Award, GraduationCap, Sparkles } from 'lucide-react';
import { toDateStr, addDays, parseDate } from './date.js';
import { occActual } from './recurrence.js';

function bestHabitStreak(habits, entries) {
  const set = new Set(entries.map((e) => `${e.habitId}|${e.date}`));
  let best = 0;
  habits.forEach((h) => {
    entries.filter((e) => e.habitId === h.id).forEach((e) => {
      if (set.has(`${h.id}|${toDateStr(addDays(parseDate(e.date), -1))}`)) return; // not the start of a run
      let n = 0, d = parseDate(e.date);
      while (set.has(`${h.id}|${toDateStr(d)}`)) { n++; d = addDays(d, 1); }
      best = Math.max(best, n);
    });
  });
  return best;
}

export function computeAchievements({ g, st, longest, level, debts, exams, tasks, habits, habitEntries, now }) {
  const best = Math.max(st.best, longest || 0);
  const prepared = exams.filter((x) => {
    const target = (Number(x.prepHours) || 0) * 60;
    if (!target) return false;
    return tasks.filter((t) => t.examId === x.id).reduce((a, t) => a + occActual(t, t.date, now), 0) >= target;
  }).length;
  const habitBest = bestHabitStreak(habits, habitEntries);
  const debtFree = debts.length > 0 && debts.every((d) => d.settled);
  return [
    { id: 'first_task', icon: Check, title: 'First Steps', desc: 'Complete your first task', target: 1, progress: g.completed },
    { id: 'streak_7', icon: Flame, title: 'On a Roll', desc: 'Reach a 7-day streak', target: 7, progress: best },
    { id: 'streak_30', icon: Flame, title: 'Unstoppable', desc: 'Reach a 30-day streak', target: 30, progress: best },
    { id: 'century', icon: Trophy, title: 'Century Club', desc: 'Complete 100 tasks in total', target: 100, progress: g.completed },
    { id: 'high_achiever', icon: Star, title: 'High Achiever', desc: 'Complete 20 high-priority tasks', target: 20, progress: g.highDone },
    { id: 'lecture_regular', icon: Repeat, title: 'Regular Attendee', desc: 'Complete 10 recurring sessions (e.g. lectures)', target: 10, progress: g.recurringDone },
    { id: 'budget_boss', icon: Wallet, title: 'Budget Boss', desc: 'Stay within your daily pace every day this month (at least 7 days in)', target: 7, progress: g.monthElapsed >= 7 && g.monthGood >= g.monthElapsed ? 7 : Math.min(g.monthGood, 6) },
    { id: 'debt_free', icon: Check, title: 'Debt Free', desc: 'Settle every debt', target: 1, progress: debtFree ? 1 : 0 },
    { id: 'prepared', icon: GraduationCap, title: 'Well Prepared', desc: 'Hit the prep target for an exam', target: 1, progress: prepared },
    { id: 'habit_hero', icon: Sparkles, title: 'Habit Hero', desc: 'Keep any habit going for 21 days', target: 21, progress: habitBest },
    { id: 'level5', icon: Award, title: 'Distinguished Scholar', desc: 'Reach Level 5', target: 5, progress: level },
  ].map((a) => ({ ...a, unlocked: a.progress >= a.target }));
}
