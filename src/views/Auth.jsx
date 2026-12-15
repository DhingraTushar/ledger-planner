import React, { useState } from 'react';
import { Cloud, HardDrive, KeyRound, Database, Copy, ExternalLink, ArrowLeft } from 'lucide-react';
import { getCloudConfig, hasBuiltInCloud, cloudHost, checkCloudConfig, saveCloudConfig, clearCloudConfig } from '../data/supabase.js';
import schemaSql from '../../supabase/schema.sql?raw';

const siteUrl = () => location.origin + import.meta.env.BASE_URL;

// "Use my own database": a friend points this site at their own free Supabase project,
// so their data lives only there. Saved on this device; each device is set up once.
function OwnDatabase({ onBack }) {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [copied, setCopied] = useState('');
  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 2000); } catch { setMsg({ ok: false, text: 'Copy failed: select the text and copy it by hand.' }); } };
  const connect = async (e) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    const r = await checkCloudConfig(url, key);
    setBusy(false);
    if (!r.ok) return setMsg(r);
    saveCloudConfig(url, key);
    location.reload();
  };
  return (
    <div className="own-db">
      <button type="button" className="link-btn" onClick={onBack}><ArrowLeft size={14} />Back</button>
      <h3>Use your own database</h3>
      <p className="small muted">Your planner is stored in your own free Supabase project, so only you can see it. This takes about 5 minutes, once.</p>
      <ol className="own-steps small">
        <li>Go to <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">supabase.com <ExternalLink size={11} /></a>, sign up free and create a <b>New project</b> (any name and region; note the database password somewhere safe).</li>
        <li>Open <b>SQL Editor</b>, click <b>New query</b>, paste the setup SQL and press <b>Run</b>.
          <button type="button" className="btn ghost sm" onClick={() => copy(schemaSql, 'sql')}><Copy size={13} />{copied === 'sql' ? 'Copied' : 'Copy setup SQL'}</button></li>
        <li>Open <b>Authentication → URL Configuration</b> and set <b>Site URL</b> to
          <button type="button" className="btn ghost sm mono" onClick={() => copy(siteUrl(), 'url')}><Copy size={13} />{copied === 'url' ? 'Copied' : siteUrl()}</button>
          so confirmation and password-reset emails bring you back here.</li>
        <li>Open <b>Project Settings → API Keys</b> (or <b>Connect</b>) and copy the <b>Project URL</b> and the <b>publishable</b> key (older projects call it <b>anon</b>). Never use the secret key.</li>
      </ol>
      <form className="auth-form" onSubmit={connect}>
        <label className="field"><span className="field-label">Project URL</span><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcdefgh.supabase.co" required autoComplete="off" spellCheck={false} /></label>
        <label className="field"><span className="field-label">Publishable key</span><input value={key} onChange={(e) => setKey(e.target.value)} placeholder="sb_publishable_… or eyJhbGciOi…" required autoComplete="off" spellCheck={false} /></label>
        {msg && <p className={`small ${msg.ok ? 'good-text' : 'danger'}`}>{msg.text}</p>}
        <button className="btn primary wide" disabled={busy}><Database size={16} />{busy ? 'Checking…' : 'Connect my database'}</button>
      </form>
      <p className="small muted">Then press <b>Create account</b> to make your login in your own project. On each of your other devices, open this site and connect the same project once. After setting up, you can switch off <b>Allow new users to sign up</b> (Authentication → Sign In / Providers) so nobody else can join it.</p>
    </div>
  );
}

export default function AuthScreen({ sb, onLocal }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [ownSetup, setOwnSetup] = useState(false);
  const cfg = getCloudConfig();
  const onOwn = cfg?.source === 'device' && hasBuiltInCloud();

  const submit = async (e) => {
    e.preventDefault();
    if (!sb) return;
    setBusy(true); setMsg(null);
    try {
      if (mode === 'signin') {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + import.meta.env.BASE_URL } });
        if (error) throw error;
        if (!data.session) setMsg({ ok: true, text: 'Check your email and click the confirmation link, then sign in here.' });
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + import.meta.env.BASE_URL });
        if (error) throw error;
        setMsg({ ok: true, text: 'Password reset email sent.' });
      }
    } catch (err) {
      const text = err.message || String(err);
      setMsg({ ok: false, text: /signups? not allowed/i.test(text) ? "New accounts here are invite-only. Ask the owner for an invite, or use your own database (below)." : text });
    } finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand big">Ledger</div>
        <p className="muted">Tasks, lectures, grades, money and wellbeing on one calendar, synced across your laptop, desktop and iPad.</p>
        {ownSetup ? <OwnDatabase onBack={() => setOwnSetup(false)} /> : <>
        {onOwn && (
          <div className="own-db-active small">
            <Database size={14} /> Your own database: <b className="mono">{cloudHost(cfg)}</b>
            <button type="button" className="link-btn" onClick={() => { clearCloudConfig(); location.reload(); }}>Switch to the shared Ledger</button>
          </div>
        )}
        {sb ? (
          <form onSubmit={submit} className="auth-form">
            <div className="pill-row">
              <button type="button" className={`pill ${mode === 'signin' ? 'active' : ''}`} onClick={() => setMode('signin')}>Sign in</button>
              <button type="button" className={`pill ${mode === 'signup' ? 'active' : ''}`} onClick={() => setMode('signup')}>Create account</button>
            </div>
            <label className="field"><span className="field-label">Email</span><input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
            {mode !== 'reset' && <label className="field"><span className="field-label">Password</span><input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>}
            {msg && <p className={`small ${msg.ok ? 'good-text' : 'danger'}`}>{msg.text}</p>}
            <button className="btn primary wide" disabled={busy}><Cloud size={16} />{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset link'}</button>
            {mode === 'signin' && <button type="button" className="link-btn" onClick={() => setMode('reset')}>Forgot password?</button>}
          </form>
        ) : <p className="small">Cloud sync isn't set up in this copy yet. See README, “Cloud setup”.</p>}
        <div className="auth-or"><span>or</span></div>
        <button className="btn ghost wide" onClick={onLocal}><HardDrive size={16} />Use on this device only</button>
        <p className="small muted">Device-only data stays in this browser. You can move it to an account later with Settings → Full backup, then Import after signing in.</p>
        {!onOwn && <button type="button" className="link-btn own-db-link" onClick={() => setOwnSetup(true)}><Database size={14} />Use your own database instead</button>}
        </>}
      </div>
    </div>
  );
}

// Shared by the reset-link screen and Settings → Change password.
export function PasswordForm({ sb, onDone, submitLabel = 'Save new password' }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < 8) return setMsg({ ok: false, text: 'Use at least 8 characters.' });
    if (pw !== pw2) return setMsg({ ok: false, text: "The two passwords don't match." });
    setBusy(true); setMsg(null);
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setPw(''); setPw2('');
    setMsg({ ok: true, text: 'Password updated.' });
    onDone?.();
  };
  return (
    <form onSubmit={submit} className="auth-form">
      <label className="field"><span className="field-label">New password</span><input type="password" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
      <label className="field"><span className="field-label">Repeat it</span><input type="password" autoComplete="new-password" minLength={8} value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
      {msg && <p className={`small ${msg.ok ? 'good-text' : 'danger'}`}>{msg.text}</p>}
      <button className="btn primary" disabled={busy}><KeyRound size={16} />{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}

export function NewPasswordScreen({ sb, onDone }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand big">Ledger</div>
        <p>Choose a new password for your account. Your planner data is untouched.</p>
        <PasswordForm sb={sb} onDone={() => setTimeout(onDone, 900)} />
        <button className="link-btn" onClick={onDone}>Skip for now</button>
      </div>
    </div>
  );
}
