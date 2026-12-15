import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, CalendarDays, CalendarRange, ListChecks, GraduationCap, HeartPulse, Bell, Wallet, Trophy, FileText,
  Settings as SettingsIcon, StickyNote, Timer, Plus, Search, MoreHorizontal, X,
} from 'lucide-react';
import { store } from './data/store.js';
import * as act from './data/actions.js';
import { getSupabase, getCloudConfig, arrivedFromRecovery } from './data/supabase.js';
import { useKind, useSettings, saveSettings, useSyncStatus } from './data/hooks.js';
import { FeedbackHost, toast } from './components/feedback.jsx';
import { ModalHost, openModal } from './components/modals.jsx';
import { CommandPalette } from './components/CommandPalette.jsx';
import { useNow } from './components/ui.jsx';
import Dashboard from './views/Dashboard.jsx';
import { WeekView, MonthView, TasksView } from './views/Planner.jsx';
import Grades from './views/Grades.jsx';
import Wellbeing from './views/Wellbeing.jsx';
import { RemindersView, BudgetView } from './views/Money.jsx';
import { AchievementsView, ReportView } from './views/Progress.jsx';
import SettingsView, { SyncText } from './views/Settings.jsx';
import NotesView from './views/Notes.jsx';
import FocusView, { FocusLayer } from './views/Focus.jsx';
import AuthScreen, { NewPasswordScreen } from './views/Auth.jsx';
import { setDarkPalette } from './lib/colors.js';
import * as notify from './lib/notify.js';
import * as gcal from './lib/gcal.js';
import { pendingCharges } from './lib/subscriptions.js';
import { todayStr } from './lib/date.js';
import { historyIndex, streaks, gamify, levelInfo } from './lib/derived.js';
import { computeAchievements } from './lib/achievements.js';

const VIEWS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'week', label: 'Week', icon: CalendarRange },
  { id: 'month', label: 'Month', icon: CalendarDays },
  { id: 'tasks', label: 'All tasks', icon: ListChecks },
  { id: 'grades', label: 'Grades & exams', icon: GraduationCap },
  { id: 'wellbeing', label: 'Wellbeing', icon: HeartPulse },
  { id: 'reminders', label: 'Reminders', icon: Bell },
  { id: 'budget', label: 'Budget', icon: Wallet },
  { id: 'achievements', label: 'Achievements', icon: Trophy },
  { id: 'report', label: 'Report', icon: FileText },
  { id: 'notes', label: 'Sticky wall', icon: StickyNote },
  { id: 'focus', label: 'Focus timer', icon: Timer },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];
const MOBILE_TABS = ['dashboard', 'week', 'tasks', 'budget'];

function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('ledger-theme') || 'system');
  const [sysDark, setSysDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const fn = (e) => setSysDark(e.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);
  const dark = theme === 'dark' || (theme === 'system' && sysDark);
  setDarkPalette(dark);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#16181d' : '#ece8dc');
    localStorage.setItem('ledger-theme', theme);
  }, [dark, theme]);
  return [theme, setTheme];
}

export default function App() {
  const cloud = getCloudConfig();
  const sb = getSupabase();
  const [session, setSession] = useState(undefined); // undefined = checking
  const [localMode, setLocalMode] = useState(() => !cloud || localStorage.getItem('ledger-local-mode') === '1');
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState(arrivedFromRecovery);
  const [theme, setTheme] = useTheme();

  useEffect(() => {
    if (!sb) { setSession(null); return; }
    sb.auth.getSession().then(({ data }) => setSession(data.session || null));
    const { data: sub } = sb.auth.onAuthStateChange((e, s) => { if (e === 'PASSWORD_RECOVERY') setRecovery(true); setSession(s || null); });
    return () => sub.subscription.unsubscribe();
  }, [sb]);

  // Open the right local database and connect sync.
  const ns = session ? session.user.id : localMode ? 'local' : null;
  useEffect(() => {
    if (session === undefined || !ns) return;
    let cancelled = false;
    setReady(false);
    (async () => {
      await store.open(ns);
      if (cancelled) return;
      if (session && sb) store.connect(sb, session.user.id);
      setReady(true);
    })();
    return () => { cancelled = true; };
  }, [ns, session === undefined]);

  const signOut = async () => {
    if (session && sb) {
      if (store.outbox.size && !(await import('./components/feedback.jsx').then((m) => m.confirmDialog({ title: 'Sign out with unsynced changes?', message: `${store.outbox.size} change(s) haven't reached the cloud yet. They stay on this device and sync next time you sign in here.`, confirmLabel: 'Sign out' })))) return false;
      await sb.auth.signOut();
    }
    localStorage.removeItem('ledger-local-mode');
    setLocalMode(false);
    store.close();
    return true;
  };

  if (session === undefined) return <Splash text="Starting…" />;
  if (recovery && session) return <NewPasswordScreen sb={sb} onDone={() => { setRecovery(false); history.replaceState(null, '', location.pathname); }} />;
  if (!session && !localMode) return <AuthScreen sb={sb} onLocal={() => { localStorage.setItem('ledger-local-mode', '1'); setLocalMode(true); }} />;
  if (!ready) return <Splash text="Opening your planner…" />;
  return <Shell session={session} onSignOut={signOut} theme={theme} setTheme={setTheme} />;
}

function Splash({ text }) {
  return <div className="splash"><div className="brand big">Ledger</div><div className="muted">{text}</div></div>;
}

function Shell({ session, onSignOut, theme, setTheme }) {
  const [view, setView] = useState(() => (location.hash.slice(1) && VIEWS.some((v) => v.id === location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard'));
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);
  const now = useNow(15000);
  const status = useSyncStatus();
  const s = useSettings();
  const tasks = useKind('task'), reminders = useKind('reminder'), exams = useKind('exam'), checkins = useKind('checkin'), subs = useKind('subscription');
  const expenses = useKind('expense'), debts = useKind('debt'), habits = useKind('habit'), habitEntries = useKind('habitEntry');
  const waitingForCloud = status.mode === 'cloud' && !status.initialSynced && status.online;

  const go = useCallback((id) => { setView(id); setMore(false); if (location.hash !== `#${id}`) history.pushState(null, '', `#${id}`); window.scrollTo(0, 0); }, []);
  useEffect(() => {
    const onHash = () => { const id = location.hash.slice(1); if (VIEWS.some((v) => v.id === id)) setView(id); };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('popstate', onHash); };
  }, []);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal-overlay')) return;
      if (e.key === '/') { e.preventDefault(); setPalette(true); }
      else if (e.key === 'n') { e.preventDefault(); openModal('task'); }
      else if (e.key === 'e') { e.preventDefault(); openModal('expense'); }
      else if (e.key === 'r') { e.preventDefault(); openModal('reminder'); }
      else if (/^[1-9]$/.test(e.key)) { const v = VIEWS[Number(e.key) - 1]; if (v) go(v.id); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  // Notifications.
  useEffect(() => { notify.tick({ tasks, reminders, exams, checkins, now }); }, [now, tasks, reminders, exams, checkins]);

  // Recurring expenses: materialise due charges (deterministic ids, so devices never duplicate).
  const today = todayStr();
  useEffect(() => {
    if (waitingForCloud || !subs.length) return;
    const existing = new Set([...store.records.values()].filter((r) => r.kind === 'expense').map((r) => r.id));
    const due = pendingCharges(subs, existing, today);
    if (due.length) {
      store.putMany(due.map((e) => ['expense', e]));
      toast(`Logged ${due.length} recurring charge${due.length === 1 ? '' : 's'}`);
    }
  }, [subs, today, waitingForCloud]);

  // Longest streak & achievement unlocks (remembered in settings so they toast once, on one device).
  const hist = useMemo(() => historyIndex(tasks, today), [tasks, today]);
  useEffect(() => {
    if (waitingForCloud) return;
    const st = streaks(hist, today);
    const g = gamify({ tasks, hist, expenses, monthlyBudget: s.monthlyBudget, today });
    const ach = computeAchievements({ g, st, longest: s.longestStreak, level: levelInfo(g.xp).level, debts, exams, tasks, habits, habitEntries, now: Date.now() });
    const unlocked = ach.filter((a) => a.unlocked).map((a) => a.id);
    const known = s.unlocked || null;
    const fresh = known ? unlocked.filter((id) => !known.includes(id)) : [];
    const patch = {};
    if (st.best > (s.longestStreak || 0)) patch.longestStreak = st.best;
    if (!known || fresh.length) patch.unlocked = [...new Set([...(known || []), ...unlocked])];
    if (Object.keys(patch).length) saveSettings(patch);
    fresh.forEach((id) => { const a = ach.find((x) => x.id === id); toast(`🏆 Achievement unlocked: ${a.title}`, { tone: 'gold', duration: 6000 }); });
  }, [hist, expenses, debts, exams, habits, habitEntries, s.monthlyBudget, waitingForCloud]);

  // Google Calendar: pull remote changes every 2 minutes while connected.
  const [gcalPaused, setGcalPaused] = useState(() => gcal.needsReconnect() && !!s.googleClientId);
  useEffect(() => {
    setGcalPaused(gcal.needsReconnect() && !!s.googleClientId);
    if (gcal.needsReconnect() && s.googleClientId) gcal.preload(s.googleClientId).catch(() => {});
  }, [s.googleClientId]);
  useEffect(() => {
    const t = setInterval(() => { if (gcal.isConnected()) act.calendarPull().catch(() => {}); }, 120000);
    return () => clearInterval(t);
  }, []);
  const reconnectCalendar = async () => {
    try { await act.calendarConnect(s.googleClientId); setGcalPaused(false); toast('Google Calendar synced'); }
    catch (e) { toast(`Google Calendar: ${e.message}`, { tone: 'error' }); }
  };

  const props = { now, go };
  const page = {
    dashboard: <Dashboard {...props} />, week: <WeekView {...props} />, month: <MonthView {...props} />, tasks: <TasksView {...props} />,
    grades: <Grades {...props} />, wellbeing: <Wellbeing {...props} />, reminders: <RemindersView {...props} />, budget: <BudgetView {...props} />,
    achievements: <AchievementsView {...props} />, report: <ReportView {...props} />, notes: <NotesView {...props} />, focus: <FocusView {...props} />,
    settings: <SettingsView session={session} onSignOut={onSignOut} theme={theme} setTheme={setTheme} />,
  }[view];
  const primaryAction = view === 'budget' ? ['expense', 'Log expense'] : view === 'reminders' ? ['reminder', 'Add reminder'] : view === 'grades' ? ['course', 'Add course'] : view === 'wellbeing' ? ['workout', 'Log workout'] : ['task', 'New task'];

  return (
    <div className="app">
      <aside className="sidebar no-print">
        <div className="brand">Ledger<span>Personal planner</span></div>
        <button className="search-trigger" onClick={() => setPalette(true)}><Search size={15} />Search<kbd>Ctrl K</kbd></button>
        <nav>
          {VIEWS.map((v, i) => (
            <button key={v.id} className={`nav-item ${view === v.id ? 'active' : ''}`} onClick={() => go(v.id)} aria-keyshortcuts={i < 9 ? String(i + 1) : undefined} aria-current={view === v.id ? 'page' : undefined}>
              <v.icon size={17} />{v.label}
            </button>
          ))}
        </nav>
        <button className="add-btn" onClick={() => openModal(primaryAction[0])}><Plus size={16} />{primaryAction[1]}</button>
        <div className="sidebar-foot small"><SyncText status={status} /></div>
      </aside>

      <main className="main">
        {waitingForCloud && <div className="banner info">Downloading your planner from the cloud… you can browse, and edits will sync once it's done.</div>}
        {status.mode === 'cloud' && !status.online && <div className="banner offline no-print">You're offline. Changes are saved on this device and will sync when you reconnect.</div>}
        {gcalPaused && view !== 'settings' && <div className="banner info no-print">Google Calendar sync is paused on this device. <button className="btn sm" onClick={reconnectCalendar}>Reconnect</button><button className="link-btn" onClick={() => setGcalPaused(false)}>Not now</button></div>}
        {page}
      </main>

      <nav className="tabbar no-print" aria-label="Main">
        {MOBILE_TABS.map((id) => { const v = VIEWS.find((x) => x.id === id); return <button key={id} className={view === id ? 'active' : ''} onClick={() => go(id)}><v.icon size={20} /><span>{v.label.split(' ')[0]}</span></button>; })}
        <button className="tab-add" aria-label={primaryAction[1]} onClick={() => openModal(primaryAction[0])}><Plus size={22} /></button>
        <button className={!MOBILE_TABS.includes(view) ? 'active' : ''} onClick={() => setMore(true)}><MoreHorizontal size={20} /><span>More</span></button>
      </nav>

      {more && (
        <div className="sheet-overlay" onClick={() => setMore(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head"><b>Go to</b><button className="icon-btn" aria-label="Close" onClick={() => setMore(false)}><X size={18} /></button></div>
            <button className="search-trigger" onClick={() => { setMore(false); setPalette(true); }}><Search size={15} />Search everything</button>
            <div className="sheet-grid">{VIEWS.map((v) => <button key={v.id} className={view === v.id ? 'active' : ''} onClick={() => go(v.id)}><v.icon size={20} />{v.label}</button>)}</div>
            <div className="small center"><SyncText status={status} /></div>
          </div>
        </div>
      )}

      <CommandPalette open={palette} onClose={() => setPalette(false)} go={go} views={VIEWS} />
      <FocusLayer go={go} view={view} />
      <ModalHost />
      <FeedbackHost />
    </div>
  );
}
