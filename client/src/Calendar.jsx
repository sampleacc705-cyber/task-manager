import { useCallback, useEffect, useState } from 'react';
import { api, formatDate, todayISO } from './api.js';
import { PlusIcon } from './Icons.jsx';
import EventModal from './EventModal.jsx';
import Sidebar from './Sidebar.jsx';
import TaskModal from './TaskModal.jsx';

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
  const [modal, setModal] = useState(null); // { task } to edit, { date } to create
  const [editing, setEditing] = useState(null); // the Google event being edited
  const [version, setVersion] = useState(0); // goes up to load the events again

  const closeModal = useCallback(() => setModal(null), []);
  const closeEvent = useCallback(() => setEditing(null), []);
  const loadTasks = useCallback(() => api('/tasks').then((d) => setTasks(d.tasks), (e) => setError(e.message)), []);
  useEffect(() => { loadTasks(); }, [loadTasks]);

  // Runs a change, then closes the form and reloads. Returns false, leaving the form open, if it failed.
  async function change(path, options) {
    try {
      await api(path, options);
    } catch (e) {
      setError(e.message);
      return false;
    }
    setError('');
    setModal(null);
    await loadTasks();
    return true;
  }

  const save = (fields) => change(modal.task ? `/tasks/${modal.task.id}` : '/tasks', { method: modal.task ? 'PATCH' : 'POST', body: JSON.stringify(fields) });
  const remove = (task) => window.confirm(`Delete "${task.title}"?`) && change(`/tasks/${task.id}`, { method: 'DELETE' });

  useEffect(() => {
    let current = true; // false once another month is chosen, so a late answer is ignored
    const days = daysOf(month);
    const range = new URLSearchParams({ from: days[0].toISOString(), to: addDays(days.at(-1), 1).toISOString() });
    setError('');
    api(`/google/events?${range}`).then(
      (d) => { if (current) { setConnected(d.connected); setEvents(d.events); } },
      (e) => { if (current) setError(e.message); }
    );
    return () => { current = false; };
  }, [month, version]);

  // Failures are shown in the form, which stays open.
  async function changeEvent(options) {
    await api(`/google/events/${encodeURIComponent(editing.id)}`, options);
    setEditing(null);
    setVersion((v) => v + 1);
  }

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
            <div className="cal-actions">
              <button className="btn-ghost" onClick={() => move(-1)} aria-label="Previous month">‹</button>
              <button className="btn-ghost" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>Today</button>
              <button className="btn-ghost" onClick={() => move(1)} aria-label="Next month">›</button>
              <button className="btn-primary" onClick={() => setModal({ date: today })}><PlusIcon width={16} height={16} /> Create Task</button>
            </div>
          </div>
          <div className="cal-scroll">
            <div className="cal-grid">
              {days.slice(0, 7).map((d) => <div key={d.getDay()} className="cal-weekday">{d.toLocaleDateString(undefined, { weekday: 'short' })}</div>)}
              {days.map((d) => {
                const key = iso(d);
                return (
                  <div key={key} data-date={key} className={`cal-day ${d.getMonth() === month.getMonth() ? '' : 'other'} ${key === today ? 'today' : ''}`} onClick={() => setModal({ date: key })}>
                    <div className="cal-day-head">
                      <span className="cal-num">{d.getDate()}</span>
                      <button className="cal-add" aria-label={`Add task on ${formatDate(key)}`} title="Add task"><PlusIcon width={14} height={14} /></button>
                    </div>
                    {tasks.filter((t) => t.due_date === key).map((t) => (
                      <button key={`t${t.id}`} className={`cal-item cal-task ${t.done ? 'done' : ''}`} title={`Edit task: ${t.title}`} onClick={(e) => { e.stopPropagation(); setModal({ task: t }); }}>{t.title}</button>
                    ))}
                    {spans.filter((s) => s.days[0] <= key && key <= s.days[1]).map(({ event, days: [first] }) => (
                      <button key={event.id} className="cal-item cal-event" title={`Edit Google event: ${event.title}`} onClick={(e) => { e.stopPropagation(); setEditing(event); }}>
                        {!event.allDay && first === key && `${timeOf(event)} `}{event.title}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
          <p className="cal-legend muted small"><span className="cal-item cal-task">Task due</span> <span className="cal-item cal-event">Google event</span></p>
        </section>
      </div>

      {modal && (
        <TaskModal
          task={modal.task}
          initialDueDate={modal.date}
          categories={[...new Set(tasks.map((t) => t.category).filter(Boolean))].sort()}
          onSave={save}
          onDelete={() => remove(modal.task)}
          onClose={closeModal}
        />
      )}
      {editing && (
        <EventModal
          event={editing}
          onSave={(fields) => changeEvent({ method: 'PATCH', body: JSON.stringify(fields) })}
          onDelete={() => changeEvent({ method: 'DELETE' })}
          onClose={closeEvent}
        />
      )}
    </div>
  );
}
