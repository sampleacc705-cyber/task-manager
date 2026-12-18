import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

export const APP_NAME = 'Task Manager';

function AuthCard({ title, subtitle, children }) {
  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <div className="logo" aria-hidden="true"><span /><span /><span /></div>
          <span>{APP_NAME}</span>
        </div>
        <h1 id="auth-title">{title}</h1>
        {subtitle && <p className="muted auth-subtitle">{subtitle}</p>}
        {children}
      </section>
    </main>
  );
}

export function LoginPage({ onSignedIn, navigate }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const emailRef = useRef(null);

  useEffect(() => { emailRef.current?.focus(); }, []);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { user } = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
      onSignedIn(user);
    } catch (err) {
      setError(err.message);
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Sign in" subtitle="Welcome back! Sign in to see your tasks.">
      <form className="auth-form" onSubmit={submit} noValidate>
        <label className="field">
          <span>Email</span>
          <input ref={emailRef} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
        </label>
        <label className="field">
          <span className="field-label-row">
            Password
            <a href="/forgot-password" className="auth-link" onClick={(e) => { e.preventDefault(); navigate('/forgot-password'); }}>
              Forgot password?
            </a>
          </span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <p className="auth-error" role="alert">{error}</p>
        <button type="submit" className="btn-primary auth-submit" disabled={busy || !email.trim() || !password}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthCard>
  );
}

export function ForgotPasswordPage({ navigate }) {
  return (
    <AuthCard title="Forgot your password?" subtitle="This app doesn't send emails, so a new password is set on the computer that runs it.">
      <ol className="auth-steps">
        <li>Open the Terminal on that computer, in the <code>task-manager</code> folder.</li>
        <li>Run this command with your email:<pre><code>npm run set-password -- you@example.com</code></pre></li>
        <li>Type the new password twice, then sign in with it.</li>
      </ol>
      <a href="/login" className="btn-primary auth-submit" onClick={(e) => { e.preventDefault(); navigate('/login'); }}>
        Back to sign in
      </a>
    </AuthCard>
  );
}
