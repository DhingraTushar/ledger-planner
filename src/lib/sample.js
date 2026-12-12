// Optional sample data (only when the user asks for it: never seeded automatically).
import { store } from '../data/store.js';
import { uid, toDateStr, addDays, dowOf } from './date.js';

export function loadSample() {
  const d = (n) => toDateStr(addDays(new Date(), n));
  const today = new Date();
  const lectureId = uid();
  const courseId = uid();
  const pairs = [
    ['task', { id: lectureId, title: 'Signals lecture', category: 'Academics', priority: 'High', date: d(-21), time: '09:30', estimatedMinutes: 60, recurrence: { freq: 'weekly', interval: 1, days: [0, 2, 4], until: null }, instances: {}, sample: true }],
    ['task', { id: uid(), title: 'Problem set 3', category: 'Academics', priority: 'High', date: d(1), time: '18:00', estimatedMinutes: 90, recurrence: null, instances: {}, completed: false, actualMinutes: 20, sample: true }],
    ['task', { id: uid(), title: 'Guitar practice', category: 'Hobbies', priority: 'Low', date: d(0), time: '', estimatedMinutes: 30, recurrence: null, instances: {}, completed: false, actualMinutes: 0, sample: true }],
    ['task', { id: uid(), title: 'Call home', category: 'Relationships', priority: 'Medium', date: d(0), time: '20:00', estimatedMinutes: 20, recurrence: { freq: 'weekly', interval: 1, days: [6], until: null }, instances: {}, sample: true }],
    ['course', { id: courseId, name: 'Signals & Systems', credits: 6, targetGrade: 8, linkedCategory: 'Academics', semester: 'Current', finalGrade: null, assignments: [
      { id: uid(), title: 'Quiz 1', score: 7, maxScore: 10, weight: 10, date: d(-14) },
      { id: uid(), title: 'Midsem', score: 21, maxScore: 30, weight: 30, date: d(-5) },
    ], sample: true }],
    ['exam', { id: uid(), title: 'Signals endsem', courseId, date: d(12), time: '09:30', prepHours: 12, category: 'Academics', venue: 'LH 101', syllabus: '', sample: true }],
    ['expense', { id: uid(), date: d(0), category: 'Food', amount: 180, note: 'Lunch out', sample: true }],
    ['expense', { id: uid(), date: d(-1), category: 'Transport', amount: 60, note: 'Auto', sample: true }],
    ['debt', { id: uid(), person: 'Rahul', amount: 250, direction: 'owed_to_me', note: 'Dinner split', date: d(-2), settled: false, sample: true }],
    ['habit', { id: uid(), name: 'Read 20 pages', color: '#257de0', sample: true }],
    ['reminder', { id: uid(), title: 'Pay mess fee', note: '', date: d(3), time: '', recurrence: null, instances: {}, completed: false, sample: true }],
  ];
  // Mark past lectures as attended except one, so attendance shows something.
  const lecture = pairs[0][1];
  for (let i = 21; i >= 1; i--) {
    const day = addDays(today, -i);
    if ([0, 2, 4].includes(dowOf(day))) lecture.instances[toDateStr(day)] = { completed: i !== 9, actualMinutes: i !== 9 ? 60 : 0 };
  }
  store.putMany(pairs);
}
