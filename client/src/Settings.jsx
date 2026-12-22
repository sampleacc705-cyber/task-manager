import { useEffect, useState } from 'react';
import { api } from './api.js';
import Sidebar from './Sidebar.jsx';

// What the server puts in /settings?google=... after the visit to Google.
const RESULT_ERRORS = {
  denied: 'Google was not connected because access was not allowed.',
  expired: 'That Google sign-in expired. Please try again.',
  error: 'Could not connect Google. Please try again.',
};

export default function Settings({ user, onSignOut, navigate }) {
  const [connected, setConnected] = useState(null); // null: not known yet
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => RESULT_ERRORS[new URLSearchParams(window.location.search).get('google')] ?? '');

  useEffect(() => {
    // Drop ?google=... so a reload doesn't show the message again.
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
    api('/google/status').then((s) => { setConnected(s.connected); if (s.syncError) setError(s.syncError); }, (e) => setError(e.message));
    // Coming back with the browser's Back button can restore this page as it was left.
    const onShow = (e) => { if (e.persisted) setBusy(false); };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  async function connect() {
    setError('');
    setBusy(true);
    try {
      const { url } = await api('/google/connect', { method: 'POST' });
      window.location.assign(url);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm('Disconnect Google?')) return;
    setError('');
    setBusy(true);
    try {
      const { revoked } = await api('/google/disconnect', { method: 'POST' });
      setConnected(false);
      if (!revoked) {
        setError('Disconnected here, but Google could not be told. Remove this app at myaccount.google.com/permissions to finish.');
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <Sidebar current="/settings" navigate={navigate} />
      <div className="main">
        <header className="topbar">
          <h1>Settings</h1>
          <div className="topbar-right">
            <span className="user-email" title={user.email}>{user.email}</span>
            <button className="btn-ghost" onClick={onSignOut}>Sign out</button>
          </div>
        </header>

        {error && <p className="error" role="alert">{error}</p>}

        <section className="panel setting-row" aria-labelledby="google-title">
          <div>
            <h2 className="panel-title" id="google-title">Google Calendar</h2>
            <p className="muted">Tasks with a due date are added to your Google Calendar, and your Google events show on the Calendar page.</p>
          </div>
          <div className="setting-action">
            {connected === null && !error && <span className="muted">Loading…</span>}
            {connected === true && (
              <>
                <span className="connected" role="status">Google connected ✓</span>
                <button className="btn-ghost danger" onClick={disconnect} disabled={busy}>{busy ? 'Disconnecting…' : 'Disconnect'}</button>
              </>
            )}
            {connected === false && (
              <button className="btn-primary" onClick={connect} disabled={busy}>{busy ? 'Opening Google…' : 'Connect Google'}</button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
