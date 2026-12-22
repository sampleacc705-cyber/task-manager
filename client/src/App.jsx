import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Board from './Board.jsx';
import { ForgotPasswordPage, LoginPage } from './Login.jsx';
import Calendar from './Calendar.jsx';
import Settings from './Settings.jsx';

const PUBLIC_PATHS = ['/login', '/forgot-password'];
const PAGES = { '/calendar': Calendar, '/settings': Settings };

export default function App() {
  const [user, setUser] = useState(undefined); // undefined: still checking, null: signed out
  const [path, setPath] = useState(window.location.pathname);

  const navigate = useCallback((to, { replace = false } = {}) => {
    if (to === window.location.pathname) return;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', to);
    setPath(to);
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    const onSignedOut = () => setUser(null);
    window.addEventListener('popstate', onPop);
    window.addEventListener('auth:signed-out', onSignedOut);
    api('/auth/me').then(({ user }) => setUser(user ?? null), () => setUser(null));
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('auth:signed-out', onSignedOut);
    };
  }, []);

  // Signed out: any page but the sign-in pages goes to /login. Signed in: the sign-in pages go to the board.
  useEffect(() => {
    if (user === null && !PUBLIC_PATHS.includes(path)) navigate('/login', { replace: true });
    if (user && PUBLIC_PATHS.includes(path)) navigate('/', { replace: true });
  }, [user, path, navigate]);

  async function signOut() {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* signed out either way */ }
    setUser(null);
  }

  if (user === undefined) return <p className="muted center-note">Loading…</p>;
  if (!user) {
    return path === '/forgot-password' ? <ForgotPasswordPage navigate={navigate} /> : <LoginPage onSignedIn={setUser} navigate={navigate} />;
  }
  if (PUBLIC_PATHS.includes(path)) return null; // about to move to the board
  const Page = PAGES[path] ?? Board;
  return <Page user={user} onSignOut={signOut} navigate={navigate} />;
}
