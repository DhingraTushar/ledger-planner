import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Cloud, Bell, Database, Trash2, Calendar, Palette, LogOut, Download, Upload, RotateCcw, RefreshCw, Clock } from 'lucide-react';
import { useKind, useSettings, saveSettings, useSyncStatus } from '../data/hooks.js';
import { store } from '../data/store.js';
import { Section, Field } from '../components/ui.jsx';
import { toast, confirmDialog } from '../components/feedback.jsx';
import { openModal } from '../components/modals.jsx';
import * as notify from '../lib/notify.js';
import * as gcal from '../lib/gcal.js';
import * as act from '../data/actions.js';
import { exportCsv, exportBackup, importFile } from '../lib/exporters.js';
import { getCloudConfig, saveCloudConfig, clearCloudConfig, getSupabase, hasBuiltInCloud, cloudHost } from '../data/supabase.js';
import { PasswordForm } from './Auth.jsx';

const KIND_LABEL = { task: 'Task', reminder: 'Reminder', expense: 'Expense', debt: 'Debt', subscription: 'Recurring expense', course: 'Course', exam: 'Exam', workout: 'Workout', sleep: 'Sleep', habit: 'Habit', habitEntry: 'Habit tick', checkin: 'Check-in', reflection: 'Reflection', note: 'Sticky note' };

export default function SettingsView({ session, onSignOut, theme, setTheme }) {
  const s = useSettings();
  const status = useSyncStatus();
  const tasks = useKind('task'), reminders = useKind('reminder');
  const [prefs, setPrefsState] = useState(notify.getPrefs());
  const [perm, setPerm] = useState(notify.permission());
  const [gcalState, setGcalState] = useState(gcal.isConnected() ? 'connected' : gcal.needsReconnect() ? 'paused' : 'disconnected');
  const [gcalMsg, setGcalMsg] = useState('');
  const [trashVer, setTrashVer] = useState(0);
  const [pwOpen, setPwOpen] = useState(false);
  const fileRef = useRef(null);
  const cfg = getCloudConfig();
  const [cloudUrl, setCloudUrl] = useState(cfg?.source === 'device' ? cfg.url : '');
  const [cloudKey, setCloudKey] = useState(cfg?.source === 'device' ? cfg.key : '');
  const trash = useMemo(() => store.trash().filter((r) => r.kind !== 'habitEntry'), [trashVer, status]);

  useEffect(() => { if (s.googleClientId) gcal.preload(s.googleClientId).catch(() => {}); }, [s.googleClientId]);

  const updatePrefs = (p) => { const n = { ...prefs, ...p }; setPrefsState(n); notify.setPrefs(n); };
  const enableNotifications = async () => {
    const r = await notify.requestPermission();
    setPerm(r);
    if (r === 'granted') { updatePrefs({ enabled: true }); notify.testNotification(); }
    else toast(r === 'unsupported' ? "This browser doesn't support notifications. On iPad, add Ledger to the Home Screen first." : 'Notifications are blocked. Allow them in your browser\'s site settings.');
  };

  const connectCalendar = async () => {
    if (!s.googleClientId) { toast('Paste your Google OAuth Client ID first.'); return; }
    setGcalState('connecting'); setGcalMsg('');
    try { await act.calendarConnect(s.googleClientId); setGcalState('connected'); setGcalMsg(`Last synced ${new Date().toLocaleTimeString()}`); }
    catch (e) { setGcalState('error'); setGcalMsg(e.message); }
  };
  const syncCalendar = async () => {
    setGcalMsg('Syncing…');
    try { await act.calendarFullSync(); setGcalMsg(`Last synced ${new Date().toLocaleTimeString()}`); } catch (e) { setGcalMsg(e.message); }
  };

  const onImport = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      if (!(await confirmDialog({ title: `Import ${f.name}?`, message: 'Items in the file are added to your planner. Items with the same id are replaced by the version in the file.', confirmLabel: 'Import' }))) return;
      const n = importFile(text);
      toast(`Imported ${n} items`);
    } catch (err) { toast(`Import failed: ${err.message}`, { tone: 'error' }); }
  };

  const restore = (r) => { store.restore(r.kind, r.id); setTrashVer((v) => v + 1); toast(`Restored ${KIND_LABEL[r.kind] || r.kind}`); };
  const purgeAll = async () => {
    if (!(await confirmDialog({ title: 'Empty trash?', message: 'Items in the trash are deleted permanently. This cannot be undone.', confirmLabel: 'Empty trash', danger: true }))) return;
    store.purge(store.trash().map((r) => r.key)); setTrashVer((v) => v + 1);
  };

  return (
    <div className="page">
      <header className="page-head"><div><h1>Settings</h1><p className="page-sub">Account, sync, notifications and your data</p></div></header>

      <Section title="Account & sync" icon={Cloud}>
        {session ? (
          <div className="settings-block">
            <p>Signed in as <b>{session.user.email}</b>. Your planner is saved to the cloud and kept on this device, so it works offline and syncs when you're back online.</p>
            <p className="small">Status: <SyncText status={status} /></p>
            <p className="small muted">Database: {cfg?.source === 'device' && hasBuiltInCloud() ? <>your own Supabase project (<span className="mono">{cloudHost(cfg)}</span>). Only you can see this data.</> : <>the shared Ledger database (<span className="mono">{cloudHost(cfg)}</span>). Your records are visible only to your account in the app, though the database owner can see them in Supabase.</>}</p>
            <div className="action-row">
              <button className="btn" onClick={() => store.sync()}><RefreshCw size={15} />Sync now</button>
              <button className="btn ghost" onClick={onSignOut}><LogOut size={15} />Sign out</button>
              <button className="btn ghost" onClick={() => setPwOpen((o) => !o)}>Change password</button>
              {cfg?.source === 'device' && hasBuiltInCloud() && <button className="btn ghost" onClick={async () => { if (await onSignOut()) { clearCloudConfig(); location.reload(); } }}>Switch to the shared Ledger</button>}
            </div>
            {pwOpen && <div className="pw-box"><PasswordForm sb={getSupabase()} onDone={() => setTimeout(() => setPwOpen(false), 1200)} /></div>}
          </div>
        ) : (
          <div className="settings-block">
            <p>You're using Ledger <b>on this device only</b>. To use it on your other devices, connect a Supabase project (see README, “Cloud setup”).</p>
            {cfg?.source !== 'build' && (
              <form className="grid-2" onSubmit={(e) => { e.preventDefault(); if (!cloudUrl || !cloudKey) return; saveCloudConfig(cloudUrl, cloudKey); location.reload(); }}>
                <Field label="Supabase project URL"><input value={cloudUrl} onChange={(e) => setCloudUrl(e.target.value)} placeholder="https://xxxx.supabase.co" /></Field>
                <Field label="Anon (public) key"><input value={cloudKey} onChange={(e) => setCloudKey(e.target.value)} placeholder="eyJhbGciOi…" /></Field>
                <div><button className="btn primary">Save & reload</button>{cfg?.source === 'device' && <button type="button" className="btn ghost" onClick={() => { clearCloudConfig(); location.reload(); }}>Forget</button>}</div>
              </form>
            )}
            {cfg && <button className="btn" onClick={onSignOut}>Sign in to sync</button>}
          </div>
        )}
      </Section>

      <Section title="Notifications" icon={Bell}>
        <p className="small muted">Alerts arrive while Ledger is open in a tab or installed as an app (even in the background). They're set per device. For alerts on your phone or iPad when the app is closed, also turn on Google Calendar sync below, so timed items show up in Google Calendar with its own reminders.</p>
        {perm !== 'granted' || !prefs.enabled ? (
          <button className="btn primary" onClick={enableNotifications}><Bell size={15} />Turn on notifications</button>
        ) : (
          <div className="settings-grid">
            <label className="check-line"><input type="checkbox" checked={prefs.enabled} onChange={(e) => updatePrefs({ enabled: e.target.checked })} /> Enabled on this device</label>
            <label className="mini">Alert before timed tasks <select value={prefs.taskLead} onChange={(e) => updatePrefs({ taskLead: Number(e.target.value) })}>{[0, 5, 10, 15, 30, 60].map((m) => <option key={m} value={m}>{m ? `${m} min` : 'at start'}</option>)}</select></label>
            <label className="mini">Untimed reminders at <select value={prefs.reminderHour} onChange={(e) => updatePrefs({ reminderHour: Number(e.target.value) })}>{[6, 7, 8, 9, 10, 12].map((h) => <option key={h} value={h}>{h}:00</option>)}</select></label>
            <label className="check-line"><input type="checkbox" checked={prefs.exams} onChange={(e) => updatePrefs({ exams: e.target.checked })} /> Exam alerts (a day before and 2 hours before)</label>
            <label className="check-line"><input type="checkbox" checked={prefs.checkin} onChange={(e) => updatePrefs({ checkin: e.target.checked })} /> Daily check-in nudge at <input type="time" value={prefs.checkinTime} onChange={(e) => updatePrefs({ checkinTime: e.target.value })} /></label>
            <button className="btn ghost sm" onClick={() => notify.testNotification()}>Send a test</button>
          </div>
        )}
      </Section>

      <Section title="Appearance & schedule" icon={Palette}>
        <div className="settings-grid">
          <label className="mini">Theme <select value={theme} onChange={(e) => setTheme(e.target.value)}><option value="system">Match system</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
          <label className="mini"><Clock size={14} /> Day starts <select value={s.dayStartHour} onChange={(e) => saveSettings({ dayStartHour: Number(e.target.value) })}>{[5, 6, 7, 8, 9, 10].map((h) => <option key={h} value={h}>{h}:00</option>)}</select></label>
          <label className="mini">Day ends <select value={s.dayEndHour} onChange={(e) => saveSettings({ dayEndHour: Number(e.target.value) })}>{[20, 21, 22, 23, 24].map((h) => <option key={h} value={h}>{h}:00</option>)}</select></label>
          <button className="btn ghost sm" onClick={() => openModal('categories')}>Task categories & time budgets</button>
          <button className="btn ghost sm" onClick={() => openModal('budgetSettings')}>Budget & expense categories</button>
        </div>
      </Section>

      <Section title="Google Calendar sync" icon={Calendar}>
        <p className="small muted">Two-way sync of timed tasks and reminders with a dedicated “Ledger Planner” calendar. Needs a Google OAuth Client ID with this site's address as an authorised origin (see README). The ID is saved with your settings, so you paste it once for all devices. Deleting an event in Google doesn't delete the item here.</p>
        <div className="grid-2">
          <Field label="Google OAuth Client ID"><input value={s.googleClientId || ''} onChange={(e) => saveSettings({ googleClientId: e.target.value })} placeholder="xxxx.apps.googleusercontent.com" /></Field>
          <div className="action-row bottom">
            {gcalState === 'connected'
              ? <><button className="btn" onClick={syncCalendar}><RefreshCw size={15} />Sync now</button><button className="btn ghost" onClick={() => { gcal.disconnect(); setGcalState('disconnected'); }}>Disconnect</button></>
              : <button className="btn primary" disabled={gcalState === 'connecting'} onClick={connectCalendar}>{gcalState === 'connecting' ? 'Connecting…' : gcalState === 'paused' ? 'Reconnect Google Calendar' : 'Connect Google Calendar'}</button>}
          </div>
        </div>
        {gcalState === 'paused' && !gcalMsg && <p className="small urgent">Linked on this device. Google sign-ins expire when the page reloads, so click Reconnect to resume syncing.</p>}
        {gcalMsg && <p className={`small ${gcalState === 'error' ? 'danger' : 'muted'}`}>{gcalMsg}</p>}
      </Section>

      <Section title="Your data" icon={Database}>
        <div className="action-row">
          <button className="btn" onClick={exportBackup}><Download size={15} />Full backup (JSON)</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}><Upload size={15} />Import backup / old Ledger file</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={onImport} />
        </div>
        <div className="action-row">
          <span className="small muted">Spreadsheet (CSV):</span>
          {[['tasks', 'Tasks'], ['expenses', 'Expenses'], ['grades', 'Grades'], ['wellbeing', 'Wellbeing']].map(([k, l]) => <button key={k} className="btn ghost sm" onClick={() => exportCsv(k)}><Download size={13} />{l}</button>)}
        </div>
        <p className="small muted">Moving from the first Ledger? Import its <span className="mono">planner-sync.json</span> (from Google Drive or your sync folder) and everything comes across: tasks, lectures, grades, budget, habits and reflections.</p>
        {!s.onboarded && store.all('task').length === 0 && <button className="btn ghost sm" onClick={() => { import('../lib/sample.js').then((m) => { m.loadSample(); toast('Sample data added. Delete it any time from Trash after removing items.'); }); }}>Load sample data to explore</button>}
      </Section>

      <Section title={`Trash (${trash.length})`} icon={Trash2} right={trash.length > 0 && <button className="link-btn danger" onClick={purgeAll}>Empty trash</button>}>
        <p className="small muted">Deleted items stay here for 30 days.</p>
        {trash.slice(0, 60).map((r) => (
          <div key={r.key} className="log-row static">
            <span>{r.data.title || r.data.name || r.data.person || r.data.note || r.data.text || (r.data.ref ? `Pin: ${KIND_LABEL[r.data.ref.kind] || ''}` : '') || r.data.date || r.id}</span>
            <span className="small muted">{KIND_LABEL[r.kind] || r.kind} · {new Date(r.deleted_at).toLocaleDateString()}</span>
            <button className="btn ghost sm" onClick={() => restore(r)}><RotateCcw size={13} />Restore</button>
          </div>
        ))}
      </Section>
    </div>
  );
}

export function SyncText({ status }) {
  if (status.mode !== 'cloud') return <span className="muted">This device only</span>;
  if (!status.online) return <span className="urgent">Offline{status.pending ? ` · ${status.pending} change${status.pending === 1 ? '' : 's'} waiting` : ''}</span>;
  if (status.state === 'error') return <span className="danger" title={status.error}>Sync problem, retrying</span>;
  if (status.state === 'syncing' || status.pending) return <span className="muted">Syncing…</span>;
  return <span className="good-text">Synced{status.lastSync ? ` ${new Date(status.lastSync).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</span>;
}
