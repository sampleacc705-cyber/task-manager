import { useEffect, useState } from 'react';
import { api, todayISO } from './api.js';
import Sidebar from './Sidebar.jsx';

const iso = (date) => date.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);

// Whole weeks (Monday first) covering the month.
function daysOf(month) {
  const start = addDays(month, -((month.getDay() + 6) % 7));
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((((month.getDay() + 6) % 7) + daysInMonth) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

// First and last day an event covers. Google's end is exclusive.
function eventDays(event) {
  if (event.allDay) {
    const [y, m, d] = event.end.split('-').map(Number);
    return [event.start, iso(new Date(y, m - 1, d - 1))];
  }
  const start = new Date(event.start);
  const end = new Date(event.end);
  return [iso(start), iso(end > start ? new Date(end - 1) : start)];
}

const timeOf = (event) => new Date(event.start).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export default function Calendar({ user, onSignOut, navigate }) {
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [tasks, setTasks] = useState([]);
  const [events, setEvents] = useState([]);
  const [connected, setConnected] = useState(null); // null: not known yet
  const [error, setError] = useState('');

  useEffect(() => {
    api('/tasks').then((d) => setTasks(d.tasks), (e) => setError(e.message));
  }, []);

  useEffect(() => {
    let current = true; // false once another month is chosen, so a late answer is ignored
    const days = daysOf(month);
    const range = new URLSearchParams({ from: days[0].toISOString(), to: addDays(days.at(-1), 1).toISOString() });
    setEvents([]);
    setError('');
    api(`/google/events?${range}`).then(
      (d) => { if (current) { setConnected(d.connected); setEvents(d.events); } },
      (e) => { if (current) setError(e.message); }
    );
    return () => { current = false; };
  }, [month]);

  const move = (n) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));
  const days = daysOf(month);
  const today = todayISO();
  const spans = events.map((event) => ({ event, days: eventDays(event) }));

  return (
    <div className="shell">
      <Sidebar current="/calendar" navigate={navigate} />
      <div className="main">
        <header className="topbar">
          <h1>Calendar</h1>
          <div className="topbar-right">
            <span className="user-email" title={user.email}>{user.email}</span>
            <button className="btn-ghost" onClick={onSignOut}>Sign out</button>
          </div>
        </header>

        {error && <p className="error" role="alert">{error}</p>}
        {connected === false && (
          <p className="notice">
            Showing your tasks only. To see your Google events too, <button className="link" onClick={() => navigate('/settings')}>connect Google in Settings</button>.
          </p>
        )}

        <section className="board-panel">
          <div className="board-head">
            <h2 aria-live="polite">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
            <div>
              <button className="btn-ghost" onClick={() => move(-1)} aria-label="Previous month">‹</button>
              <button className="btn-ghost" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</button>
              <button className="btn-ghost" onClick={() => move(1)} aria-label="Next month">›</button>
            </div>
          </div>
          <div className="cal-scroll">
            <div className="cal-grid">
              {days.slice(0, 7).map((d) => <div key={d.getDay()} className="cal-weekday">{d.toLocaleDateString(undefined, { weekday: 'short' })}</div>)}
              {days.map((d) => {
                const key = iso(d);
                return (
                  <div key={key} data-date={key} className={`cal-day ${d.getMonth() === month.getMonth() ? '' : 'other'} ${key === today ? 'today' : ''}`}>
                    <span className="cal-num">{d.getDate()}</span>
                    {tasks.filter((t) => t.due_date === key).map((t) => (
                      <span key={`t${t.id}`} className={`cal-item cal-task ${t.done ? 'done' : ''}`} title={`Task: ${t.title}`}>{t.title}</span>
                    ))}
                    {spans.filter((s) => s.days[0] <= key && key <= s.days[1]).map(({ event, days: [first] }) => (
                      <a key={event.id} className="cal-item cal-event" href={event.link} target="_blank" rel="noreferrer" title={event.title}>
                        {!event.allDay && first === key && `${timeOf(event)} `}{event.title}
                      </a>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
          <p className="cal-legend muted small"><span className="cal-item cal-task">Task due</span> <span className="cal-item cal-event">Google event</span></p>
        </section>
      </div>
    </div>
  );
}
