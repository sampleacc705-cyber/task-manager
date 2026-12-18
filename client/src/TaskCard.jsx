import { useEffect, useRef, useState } from 'react';
import { COLUMNS, formatDate, isOverdue, tagColour } from './api.js';
import { CalendarIcon, CheckIcon, DotsIcon } from './Icons.jsx';

export default function TaskCard({ task, onEdit, onMove, onToggleDone, onDelete, onDragStart, onDragEnd, dragging }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e) => { if (!menuRef.current?.contains(e.target)) setMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  const overdue = isOverdue(task);
  const pick = (fn) => () => { setMenuOpen(false); fn(); };

  return (
    <article
      className={`card ${dragging ? 'dragging' : ''} ${task.done ? 'is-done' : ''}`}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(task.id)); e.dataTransfer.effectAllowed = 'move'; onDragStart(task.id); }}
      onDragEnd={onDragEnd}
      data-testid={`card-${task.id}`}
    >
      <div className="card-top">
        {task.category ? <span className={`tag tag-${tagColour(task.category)}`}>{task.category}</span> : <span />}
        <div className="menu" ref={menuRef}>
          <button className="icon-btn" aria-label={`Actions for ${task.title}`} aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
            <DotsIcon />
          </button>
          {menuOpen && (
            <div className="menu-list" role="menu">
              <button role="menuitem" onClick={pick(onEdit)}>Edit</button>
              {COLUMNS.filter((c) => c.status !== task.status).map((c) => (
                <button role="menuitem" key={c.status} onClick={pick(() => onMove(c.status))}>Move to {c.label}</button>
              ))}
              <button role="menuitem" className="danger" onClick={pick(onDelete)}>Delete</button>
            </div>
          )}
        </div>
      </div>

      <h3 className="card-title" onClick={onEdit}>{task.title}</h3>
      {task.description && <p className="card-desc">{task.description}</p>}

      <div className="progress-row">
        <span className="muted small">Progress</span>
        <span className="small strong">{task.progress}%</span>
      </div>
      <div className="bar" role="progressbar" aria-valuenow={task.progress} aria-valuemin={0} aria-valuemax={100} aria-label={`${task.title} progress`}>
        <div className="bar-fill" style={{ width: `${task.progress}%` }} />
      </div>

      <div className="card-foot">
        <span className={`due ${overdue ? 'overdue' : ''}`}>
          {task.due_date ? (<><CalendarIcon width={14} height={14} />{overdue ? 'Overdue · ' : ''}{formatDate(task.due_date)}</>) : <span className="muted">No due date</span>}
        </span>
        <button
          className={`check ${task.done ? 'checked' : ''}`}
          aria-label={task.done ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`}
          aria-pressed={task.done}
          onClick={onToggleDone}
        >
          <CheckIcon width={14} height={14} />
        </button>
      </div>
    </article>
  );
}
