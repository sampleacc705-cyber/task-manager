import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, COLUMNS } from './api.js';
import { BoardIcon, PlusIcon, SearchIcon } from './Icons.jsx';
import TaskCard from './TaskCard.jsx';
import TaskModal from './TaskModal.jsx';
import Overview from './Overview.jsx';

export default function Board({ user, onSignOut }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null); // { task } to edit, { status } to create
  const [dragId, setDragId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await api('/tasks');
      setTasks(data.tasks);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Shows a change at once, saves it, then reloads; on failure the reload restores the real state.
  async function update(id, changes, optimistic) {
    if (optimistic) setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, ...optimistic } : t)));
    try {
      await api(`/tasks/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
    } catch (e) {
      setError(e.message);
    }
    await load();
  }

  const moveTo = (task, status) => {
    if (task.status === status) return;
    const done = status === 'done';
    update(task.id, { status }, { status, done, progress: done ? 100 : task.progress === 100 ? (status === 'todo' ? 0 : 90) : task.progress });
  };

  async function remove(task) {
    if (!window.confirm(`Delete "${task.title}"?`)) return;
    setTasks((ts) => ts.filter((t) => t.id !== task.id));
    try {
      await api(`/tasks/${task.id}`, { method: 'DELETE' });
    } catch (e) {
      setError(e.message);
    }
    setModal(null);
    await load();
  }

  async function save(fields) {
    try {
      if (modal.task) await api(`/tasks/${modal.task.id}`, { method: 'PATCH', body: JSON.stringify(fields) });
      else await api('/tasks', { method: 'POST', body: JSON.stringify(fields) });
      setModal(null);
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  const query = search.trim().toLowerCase();
  const visible = useMemo(
    () => (query ? tasks.filter((t) => `${t.title} ${t.category} ${t.description}`.toLowerCase().includes(query)) : tasks),
    [tasks, query]
  );
  const categories = useMemo(() => [...new Set(tasks.map((t) => t.category).filter(Boolean))].sort(), [tasks]);
  const openCount = tasks.filter((t) => !t.done).length;
  const closeModal = useCallback(() => setModal(null), []);

  function drop(e, status) {
    e.preventDefault();
    const id = Number(e.dataTransfer.getData('text/plain')) || dragId;
    const task = tasks.find((t) => t.id === id);
    setDropTarget(null);
    setDragId(null);
    if (task) moveTo(task, status);
  }

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <div className="logo" aria-hidden="true"><span /><span /><span /></div>
        <a className="nav-item active" href="#board" aria-current="page" title="Board"><BoardIcon /></a>
      </nav>

      <div className="main">
        <header className="topbar">
          <label className="search">
            <SearchIcon />
            <input type="search" placeholder="Search tasks" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search tasks" />
          </label>
          <div className="topbar-right">
            <span className="count" data-testid="open-count">{openCount} open</span>
            <span className="user-email" title={user.email}>{user.email}</span>
            <button className="btn-ghost" onClick={onSignOut}>Sign out</button>
          </div>
        </header>

        {error && (
          <p className="error" role="alert">
            {error} <button className="link" onClick={() => setError('')}>Dismiss</button>
          </p>
        )}

        <div className="content">
          <section className="board-panel" id="board">
            <div className="board-head">
              <h1>Tasks</h1>
              <button className="btn-primary" onClick={() => setModal({ status: 'todo' })}><PlusIcon width={16} height={16} /> Create Task</button>
            </div>

            {loading ? (
              <p className="muted">Loading…</p>
            ) : (
              <div className="board">
                {COLUMNS.map((col) => {
                  const colTasks = visible.filter((t) => t.status === col.status);
                  return (
                    <section
                      key={col.status}
                      className={`column ${dropTarget === col.status ? 'drop-target' : ''}`}
                      aria-label={col.label}
                      data-testid={`column-${col.status}`}
                      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropTarget(col.status); }}
                      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropTarget(null); }}
                      onDrop={(e) => drop(e, col.status)}
                    >
                      <div className="column-head">
                        <h2>{col.label} <span className="column-count">{colTasks.length}</span></h2>
                        <button className="icon-btn" aria-label={`Add task to ${col.label}`} onClick={() => setModal({ status: col.status })}><PlusIcon /></button>
                      </div>
                      <div className="cards">
                        {colTasks.map((t) => (
                          <TaskCard
                            key={t.id}
                            task={t}
                            dragging={dragId === t.id}
                            onDragStart={setDragId}
                            onDragEnd={() => { setDragId(null); setDropTarget(null); }}
                            onEdit={() => setModal({ task: t })}
                            onMove={(status) => moveTo(t, status)}
                            onToggleDone={() => moveTo(t, t.done ? 'in_progress' : 'done')}
                            onDelete={() => remove(t)}
                          />
                        ))}
                        {colTasks.length === 0 && (
                          <p className="empty">{query ? 'No matches' : 'Drop a task here'}</p>
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </section>

          <Overview tasks={tasks} />
        </div>
      </div>

      {modal && (
        <TaskModal
          task={modal.task}
          initialStatus={modal.status}
          categories={categories}
          onSave={save}
          onDelete={() => remove(modal.task)}
          onClose={closeModal}
        />
      )}
    </div>
  );
}
