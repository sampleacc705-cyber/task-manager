import { formatDate, isOverdue, todayISO } from './api.js';
import { AlertIcon, ClockIcon } from './Icons.jsx';

function Ring({ percent }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ring" viewBox="0 0 140 140" role="img" aria-label={`${percent}% of tasks completed`}>
      <circle cx="70" cy="70" r={r} className="ring-track" />
      <circle cx="70" cy="70" r={r} className="ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - percent / 100)} transform="rotate(-90 70 70)" />
      <text x="70" y="70" className="ring-text" dominantBaseline="central" textAnchor="middle">{percent}%</text>
    </svg>
  );
}

export default function Overview({ tasks }) {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'done').length;
  const inProgress = tasks.filter((t) => t.status === 'in_progress').length;
  const notStarted = tasks.filter((t) => t.status === 'todo').length;
  const overdue = tasks.filter(isOverdue).length;
  const percent = total ? Math.round((completed / total) * 100) : 0;
  const next = tasks
    .filter((t) => !t.done && t.due_date && t.due_date >= todayISO())
    .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];

  return (
    <aside className="overview" aria-label="Overview">
      <section className="panel">
        <p className="eyebrow">Overall</p>
        <h2 className="panel-title">Completion</h2>
        <Ring percent={percent} />

        <h3 className="stats-title">Tasks</h3>
        <div className="stats">
          <div className="stat stat-blue"><span>Total</span><strong data-testid="stat-total">{total}</strong></div>
          <div className="stat stat-orange"><span>Completed</span><strong data-testid="stat-completed">{completed}</strong></div>
          <div className="stat stat-pink"><span>On Going</span><strong data-testid="stat-in-progress">{inProgress}</strong></div>
          <div className="stat stat-purple"><span>Started</span><strong data-testid="stat-not-started">{notStarted}</strong></div>
        </div>
      </section>

      <section className="panel reminders">
        <div className="reminder">
          <span className="reminder-icon purple"><ClockIcon /></span>
          <div>
            <p className="muted small">{next ? formatDate(next.due_date, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Next deadline'}</p>
            <p className="strong">{next ? next.title : 'Nothing due'}</p>
          </div>
        </div>
        <div className="reminder">
          <span className={`reminder-icon ${overdue ? 'red' : 'blue'}`}><AlertIcon /></span>
          <div>
            <p className="muted small">Overdue</p>
            <p className="strong">{overdue ? `${overdue} task${overdue > 1 ? 's' : ''} past due` : 'All on track'}</p>
          </div>
        </div>
      </section>
    </aside>
  );
}
