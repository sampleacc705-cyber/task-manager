import { useEffect, useRef, useState } from 'react';
import { COLUMNS } from './api.js';
import { CloseIcon } from './Icons.jsx';

// Create a task (task = null) or edit one.
export default function TaskModal({ task, initialStatus = 'todo', initialDueDate = '', categories, onSave, onDelete, onClose }) {
  const [form, setForm] = useState(() => ({
    title: task?.title ?? '',
    category: task?.category ?? '',
    description: task?.description ?? '',
    dueDate: task ? task.due_date ?? '' : initialDueDate,
    status: task?.status ?? initialStatus,
    progress: task?.progress ?? 0,
  }));
  const [saving, setSaving] = useState(false);
  const titleRef = useRef(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const isDone = form.status === 'done';

  async function submit(e) {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    const ok = await onSave({
      title: form.title,
      category: form.category,
      description: form.description,
      dueDate: form.dueDate || null,
      status: form.status,
      progress: isDone ? 100 : Number(form.progress),
    });
    if (!ok) setSaving(false);
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-head">
          <h2 id="modal-title">{task ? 'Edit task' : 'Create task'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>

        <label className="field">
          <span>Title</span>
          <input ref={titleRef} value={form.title} onChange={set('title')} maxLength={200} placeholder="What needs doing?" required />
        </label>

        <div className="field-row">
          <label className="field">
            <span>Category</span>
            <input value={form.category} onChange={set('category')} maxLength={40} list="category-list" placeholder="e.g. Web Design" />
            <datalist id="category-list">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <label className="field">
            <span>Due date</span>
            <input type="date" value={form.dueDate} onChange={set('dueDate')} />
          </label>
        </div>

        <label className="field">
          <span>Description</span>
          <textarea value={form.description} onChange={set('description')} maxLength={1000} rows={3} placeholder="Optional details" />
        </label>

        <div className="field-row">
          <label className="field">
            <span>Column</span>
            <select value={form.status} onChange={set('status')}>
              {COLUMNS.map((c) => <option key={c.status} value={c.status}>{c.label}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Progress: {isDone ? 100 : form.progress}%</span>
            <input type="range" min="0" max="100" step="5" value={isDone ? 100 : form.progress} onChange={set('progress')} disabled={isDone} />
          </label>
        </div>

        <div className="modal-actions">
          {task && <button type="button" className="btn-ghost danger" onClick={onDelete}>Delete</button>}
          <span className="spacer" />
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={!form.title.trim() || saving}>{task ? 'Save' : 'Create'}</button>
        </div>
      </form>
    </div>
  );
}
