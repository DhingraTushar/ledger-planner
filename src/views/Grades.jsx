import React, { useMemo, useState } from 'react';
import { Plus, AlertTriangle, ChevronDown, ChevronRight, Pencil, GraduationCap, CalendarClock, Sparkles, TrendingUp } from 'lucide-react';
import { useKind, useSettings, saveSettings } from '../data/hooks.js';
import { Section, Stat, Empty, ColumnChart, LineChart, Pills } from '../components/ui.jsx';
import { openModal } from '../components/modals.jsx';
import { coursePercent, coursePoints, gradeFromPercent, semesterSummary, gradeHistory, neededOnRest, weightCovered, GRADE_SCALES } from '../lib/grades.js';
import { attendance } from '../lib/derived.js';
import { occActual } from '../lib/recurrence.js';
import { todayStr, daysBetween, fmtDate, fmtClock, fmtMinutes } from '../lib/date.js';
import { PALETTE } from '../lib/colors.js';

export default function Grades({ now }) {
  const s = useSettings();
  const courses = useKind('course'), tasks = useKind('task'), exams = useKind('exam');
  const [open, setOpen] = useState(null);
  const [sem, setSem] = useState(null);
  const today = todayStr();
  const summary = useMemo(() => semesterSummary(courses, s.gradeScale), [courses, s.gradeScale]);
  const semesters = summary.sems.map((x) => x.semester);
  const curSem = sem && semesters.includes(sem) ? sem : semesters[semesters.length - 1];
  const list = courses.filter((c) => (c.semester || 'Current') === curSem);
  const rows = useMemo(() => list.map((c, i) => {
    const pct = coursePercent(c), pts = coursePoints(c, s.gradeScale), att = attendance(c, tasks, now);
    const vulnerable = !c.finalGrade && ((pct != null && pct / 10 < (c.targetGrade || 0) - 0.5) || (att && att.pct < s.attendanceThreshold));
    return { c, pct, pts, att, vulnerable, need: neededOnRest(c, s.gradeScale), covered: weightCovered(c), color: PALETTE[i % PALETTE.length] };
  }), [list, tasks, now, s.gradeScale, s.attendanceThreshold]);
  const thisSem = summary.sems.find((x) => x.semester === curSem);
  const upcomingExams = exams.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const pastExams = exams.filter((x) => x.date < today).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const trendSeries = rows.slice(0, 3).map((r) => ({ name: r.c.name, color: r.color, points: gradeHistory(r.c).map((p) => ({ date: p.date, value: p.pct })) })).filter((x) => x.points.length > 1);

  return (
    <div className="page">
      <header className="page-head">
        <div><h1>Grades</h1><p className="page-sub">{GRADE_SCALES[s.gradeScale]?.label} · estimates use your scores so far, final grades override them</p></div>
        <div className="head-actions">
          <button className="btn ghost" onClick={() => openModal('exam')}><CalendarClock size={15} />Add exam</button>
          <button className="btn primary" onClick={() => openModal('course', { initial: curSem ? { semester: curSem } : undefined })}><Plus size={15} />Add course</button>
        </div>
      </header>

      <div className="stat-grid">
        <Stat label="CPI" value={summary.cpi != null ? summary.cpi.toFixed(2) : '—'} sub={`${summary.credits} graded credits`} />
        <Stat label={`SPI · ${curSem || '—'}`} value={thisSem?.spi != null ? thisSem.spi.toFixed(2) : '—'} sub={thisSem?.allFinal ? 'final' : 'estimated'} />
        <Stat label="Needs attention" value={rows.filter((r) => r.vulnerable).length} tone={rows.some((r) => r.vulnerable) ? 'warn' : 'good'} sub={`of ${rows.length} courses`} />
        {upcomingExams[0] && <Stat label="Next exam" value={<>{daysBetween(today, upcomingExams[0].date)}<small> days</small></>} sub={upcomingExams[0].title} />}
      </div>

      {summary.sems.length > 1 && (
        <Section title="SPI by semester" icon={TrendingUp}>
          <ColumnChart data={summary.sems.map((x) => ({ label: x.semester, value: x.spi, muted: !x.allFinal, tip: `${x.semester}: ${x.spi?.toFixed(2) ?? '—'} SPI · ${x.credits} credits${x.allFinal ? '' : ' (estimated)'}` }))} />
        </Section>
      )}

      <Section title="Exams & deadlines" icon={GraduationCap}>
        {upcomingExams.length === 0 ? <p className="muted small">No upcoming exams. Add one to get a countdown and a study plan that fits your free time.</p> : (
          <div className="exam-list">
            {upcomingExams.map((x) => {
              const study = tasks.filter((t) => t.examId === x.id);
              const doneMin = study.reduce((a, t) => a + occActual(t, t.date, now), 0);
              const target = (Number(x.prepHours) || 0) * 60;
              const days = daysBetween(today, x.date);
              return (
                <div key={x.id} className={`exam-card ${days <= 3 ? 'soon' : ''}`}>
                  <div className="exam-count"><b>{days}</b><span>{days === 1 ? 'day' : 'days'}</span></div>
                  <div className="exam-main">
                    <div className="exam-title">{x.title}</div>
                    <div className="small muted">{fmtDate(x.date, { weekday: 'short', day: 'numeric', month: 'short' })}{x.time ? ` · ${fmtClock(x.time)}` : ''}{x.venue ? ` · ${x.venue}` : ''}</div>
                    {target > 0 && <><div className="xp-bar"><div style={{ width: `${Math.min(100, (doneMin / target) * 100)}%` }} /></div><div className="small">{fmtMinutes(doneMin)} of {x.prepHours}h prep · {study.filter((t) => !t.completed && t.date >= today).length} blocks planned</div></>}
                    {x.syllabus && <div className="small muted pre">{x.syllabus}</div>}
                  </div>
                  <div className="exam-actions">
                    <button className="btn sm" onClick={() => openModal('studyPlan', { exam: x })}><Sparkles size={14} />Plan study</button>
                    <button className="icon-btn" aria-label="Edit exam" onClick={() => openModal('exam', { initial: x })}><Pencil size={15} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {pastExams.length > 0 && <p className="small muted">Recent: {pastExams.map((x) => x.title).join(' · ')}</p>}
      </Section>

      {semesters.length > 1 && <div className="filter-bar"><Pills options={semesters} value={curSem} onChange={setSem} /></div>}

      {rows.length === 0 ? (
        <Empty icon={GraduationCap} title="No courses yet" action={<button className="btn primary" onClick={() => openModal('course')}><Plus size={15} />Add your first course</button>}>
          Add courses with their credits and a target grade. Link a course to a task category with weekly lectures and attendance is worked out from the sessions you tick off.
        </Empty>
      ) : (
        <div className="course-list">
          {rows.map((r) => {
            const isOpen = open === r.c.id;
            const hist = gradeHistory(r.c);
            return (
              <div key={r.c.id} className={`course-card ${r.vulnerable ? 'vulnerable' : ''}`}>
                <button className="course-head" onClick={() => setOpen(isOpen ? null : r.c.id)} aria-expanded={isOpen}>
                  {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  <div className="course-name">{r.vulnerable && <AlertTriangle size={14} className="danger" aria-label="Needs attention" />}{r.c.name}<span className="muted small"> · {r.c.credits} cr</span></div>
                  <div className="course-figs">
                    <span className="mono">{r.pct != null ? `${r.pct.toFixed(1)}%` : '—'}</span>
                    <span className="grade-badge">{r.pts ? `${r.pts.letter}${r.pts.final ? '' : '*'}` : '—'}</span>
                    {r.att && <span className={`small ${r.att.pct < s.attendanceThreshold ? 'danger' : 'muted'}`}>{r.att.pct.toFixed(0)}% att.</span>}
                  </div>
                </button>
                {isOpen && (
                  <div className="course-body">
                    <div className="course-facts small">
                      <span>Target {r.c.targetGrade}/10</span>
                      <span>{r.covered.toFixed(0)}% of grade assessed</span>
                      {r.need && <span className={r.need.need > 100 ? 'danger' : r.need.need > 85 ? 'urgent' : ''}>Need {r.need.need > 100 ? 'over 100' : r.need.need < 0 ? 'nothing more' : `${r.need.need.toFixed(0)}%`} on the rest for {r.need.letter}</span>}
                      {r.att && <span>Attended {r.att.attended}/{r.att.total} sessions</span>}
                      {r.c.linkedCategory ? <span>Lectures: {r.c.linkedCategory}</span> : <span className="muted">No lecture category linked</span>}
                    </div>
                    {hist.length > 1 && <LineChart height={150} series={[{ name: r.c.name, color: r.color, points: hist.map((p) => ({ date: p.date, value: p.pct })) }]} yMin={0} yMax={100} refLine={{ value: (r.c.targetGrade || 0) * 10 }} />}
                    <table className="assign-table">
                      <thead><tr><th>Assessment</th><th>Date</th><th>Score</th><th>Weight</th><th /></tr></thead>
                      <tbody>
                        {(r.c.assignments || []).slice().sort((a, b) => a.date.localeCompare(b.date)).map((a) => (
                          <tr key={a.id} onClick={() => openModal('assignment', { course: r.c, initial: a })}>
                            <td>{a.title}</td><td className="mono small">{fmtDate(a.date)}</td>
                            <td className="mono">{a.score != null && a.score !== '' ? `${a.score}/${a.maxScore}` : <span className="muted">pending</span>}{a.score != null && a.score !== '' && <span className="muted small"> · {gradeFromPercent((a.score / a.maxScore) * 100, s.gradeScale).letter}</span>}</td>
                            <td className="mono">{a.weight}%</td><td><Pencil size={13} className="muted" /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="course-actions">
                      <button className="btn sm" onClick={() => openModal('assignment', { course: r.c })}><Plus size={14} />Assessment</button>
                      <button className="btn sm ghost" onClick={() => openModal('exam', { initial: { courseId: r.c.id, title: `${r.c.name} exam` } })}><CalendarClock size={14} />Exam</button>
                      <button className="btn sm ghost" onClick={() => openModal('course', { initial: r.c })}><Pencil size={14} />Edit course</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          <p className="small muted">* estimated from scores so far. Relative grading means the real letter can differ. Set the final grade in “Edit course” when results are out.</p>
        </div>
      )}

      {trendSeries.length > 1 && (
        <Section title="Running percentage over time" icon={TrendingUp}>
          <LineChart series={trendSeries} yMin={0} yMax={100} />
          {rows.length > 3 && <p className="small muted">Showing the first three courses. Open a course to see its own trend.</p>}
        </Section>
      )}

      <Section title="Grading">
        <div className="inline-fields">
          <label className="mini">Scale <select value={s.gradeScale} onChange={(e) => saveSettings({ gradeScale: e.target.value })}>{Object.entries(GRADE_SCALES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
          <label className="mini">Flag attendance below <input type="number" min="0" max="100" value={s.attendanceThreshold} onChange={(e) => saveSettings({ attendanceThreshold: Number(e.target.value) || 0 })} />%</label>
        </div>
      </Section>
    </div>
  );
}
