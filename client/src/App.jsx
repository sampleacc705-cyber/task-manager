import { useEffect, useState } from 'react';

async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.status === 204 ? null : res.json();
}

function formatDate(d) {
  if (!d) return 'No due date';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

function isOverdue(task) {
  if (task.done || !task.due_date) return false;
  return task.due_date < new Date().toLocaleDateString('en-CA'); // en-CA gives YYYY-MM-DD
}

export default function App() {
  const [tasks, setTasks] = useState([]);
  const [openCount, setOpenCount] = useState(0);
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    try {
      const data = await api('/tasks');
      setTasks(data.tasks);
      setOpenCount(data.openCount);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function run(action) {
    try {
      await action();
      await load();
    } catch (e) {
      setError(e.message);
    }
  }

  // Tick/untick updates the screen at once, then saves; on failure load() restores the real state.
  function toggle(task) {
    const done = !task.done;
    setTasks((ts) => ts.map((t) => (t.id === task.id ? { ...t, done } : t)));
    setOpenCount((c) => c + (done ? -1 : 1));
    run(() => api(`/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify({ done }) }));
  }

  function addTask(e) {
    e.preventDefault();
    if (!title.trim()) return;
    run(async () => {
      await api('/tasks', { method: 'POST', body: JSON.stringify({ title, dueDate: dueDate || null }) });
      setTitle('');
      setDueDate('');
    });
  }

  return (
    <main className="app">
      <header>
        <h1>Tasks</h1>
        <span className="count" data-testid="open-count">
          {openCount} open
        </span>
      </header>

      <form onSubmit={addTask} className="add">
        <input
          aria-label="Task title"
          placeholder="What needs doing?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input aria-label="Due date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        <button type="submit" disabled={!title.trim()}>Add</button>
      </form>

      {error && <p className="error" role="alert">{error}</p>}

      {loading ? (
        <p className="muted">Loading…</p>
      ) : tasks.length === 0 ? (
        <p className="muted">No tasks yet. Add one above.</p>
      ) : (
        <ul className="list">
          {tasks.map((t) => (
            <li key={t.id} className={t.done ? 'done' : ''}>
              <label>
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() => toggle(t)}
                />
                <span className="title">{t.title}</span>
              </label>
              <span className={`due ${isOverdue(t) ? 'overdue' : ''}`}>{formatDate(t.due_date)}</span>
              <button
                className="delete"
                aria-label={`Delete ${t.title}`}
                onClick={() => run(() => api(`/tasks/${t.id}`, { method: 'DELETE' }))}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
