import React, { useState } from 'react';
import { Cloud, HardDrive, KeyRound } from 'lucide-react';

export default function AuthScreen({ sb, onLocal }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);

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
      setMsg({ ok: false, text: err.message || String(err) });
    } finally { setBusy(false); }
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="brand big">Ledger</div>
        <p className="muted">Tasks, lectures, grades, money and wellbeing on one calendar, synced across your laptop, desktop and iPad.</p>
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
