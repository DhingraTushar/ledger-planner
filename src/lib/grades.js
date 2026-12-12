// Grade scales, course statistics, SPI/CPI and grade history.
export const GRADE_SCALES = {
  iitb: {
    label: 'IIT Bombay (AA–FR)',
    bands: [
      { min: 90, points: 10, letter: 'AA' }, { min: 80, points: 9, letter: 'AB' }, { min: 70, points: 8, letter: 'BB' },
      { min: 60, points: 7, letter: 'BC' }, { min: 50, points: 6, letter: 'CC' }, { min: 45, points: 5, letter: 'CD' },
      { min: 40, points: 4, letter: 'DD' }, { min: 0, points: 0, letter: 'FR' },
    ],
  },
  generic: {
    label: '10-point (O–F)',
    bands: [
      { min: 90, points: 10, letter: 'O' }, { min: 80, points: 9, letter: 'A+' }, { min: 70, points: 8, letter: 'A' },
      { min: 60, points: 7, letter: 'B+' }, { min: 50, points: 6, letter: 'B' }, { min: 45, points: 5, letter: 'C' },
      { min: 40, points: 4, letter: 'P' }, { min: 0, points: 0, letter: 'F' },
    ],
  },
};
export const scaleOf = (key) => GRADE_SCALES[key] || GRADE_SCALES.iitb;
export const gradeFromPercent = (pct, scaleKey) => { const b = scaleOf(scaleKey).bands; return b.find((g) => pct >= g.min) || b[b.length - 1]; };
export const pointsFromLetter = (letter, scaleKey) => scaleOf(scaleKey).bands.find((b) => b.letter === letter)?.points ?? null;

// Weighted percentage over assignments dated on/before `asOf` (all if omitted).
export function coursePercent(course, asOf) {
  const graded = (course.assignments || []).filter((a) => a.maxScore > 0 && a.score != null && a.score !== '' && (!asOf || a.date <= asOf));
  const w = graded.reduce((s, a) => s + (Number(a.weight) || 0), 0);
  if (w <= 0) return null;
  return graded.reduce((s, a) => s + (Number(a.weight) || 0) * (a.score / a.maxScore) * 100, 0) / w;
}
// Share of the course's grade that has been assessed so far, 0–100.
export const weightCovered = (course) => Math.min(100, (course.assignments || []).reduce((s, a) => s + (Number(a.weight) || 0), 0));

// Grade points for a course: final letter if set, else estimated from current %.
export function coursePoints(course, scaleKey) {
  if (course.finalGrade) return { points: pointsFromLetter(course.finalGrade, scaleKey), letter: course.finalGrade, final: true };
  const pct = coursePercent(course);
  if (pct == null) return null;
  const g = gradeFromPercent(pct, scaleKey);
  return { points: g.points, letter: g.letter, final: false };
}

const weighted = (courses, scaleKey) => {
  let credits = 0, sum = 0;
  courses.forEach((c) => { const p = coursePoints(c, scaleKey); if (p && p.points != null) { credits += Number(c.credits) || 0; sum += (Number(c.credits) || 0) * p.points; } });
  return credits > 0 ? { value: sum / credits, credits } : null;
};

// Returns [{ semester, spi, credits, allFinal }] in the order semesters first appear, plus overall CPI.
export function semesterSummary(courses, scaleKey) {
  const order = []; const by = {};
  courses.forEach((c) => { const s = c.semester || 'Current'; if (!by[s]) { by[s] = []; order.push(s); } by[s].push(c); });
  const sems = order.map((s) => { const r = weighted(by[s], scaleKey); return { semester: s, spi: r?.value ?? null, credits: r?.credits ?? 0, allFinal: by[s].every((c) => !!c.finalGrade) }; });
  const cpi = weighted(courses, scaleKey);
  return { sems, cpi: cpi?.value ?? null, credits: cpi?.credits ?? 0 };
}

// Points of a course's running % after each assessment, for a trend line.
export function gradeHistory(course) {
  const dates = [...new Set((course.assignments || []).filter((a) => a.maxScore > 0).map((a) => a.date))].sort();
  return dates.map((d) => ({ date: d, pct: coursePercent(course, d) })).filter((p) => p.pct != null);
}

// What average is needed on the remaining weight to hit the target grade points?
export function neededOnRest(course, scaleKey) {
  const covered = weightCovered(course);
  const pct = coursePercent(course);
  if (covered >= 100 || pct == null || !course.targetGrade) return null;
  const band = [...scaleOf(scaleKey).bands].reverse().find((b) => b.points >= course.targetGrade);
  if (!band) return null;
  const need = (band.min * 100 - pct * covered) / (100 - covered);
  return { need, letter: band.letter };
}
