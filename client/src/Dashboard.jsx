import { STAGES, TEMPERATURES } from '../../shared/crm.js';
import { crm, localToday, minutesToText, rupees, useLoad } from './crmUtils.js';
import { Link } from './router.jsx';

// One measure per list, one colour; every bar carries its number, so no legend is needed.
function BarList({ title, rows, total, note, extra }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section className="panel" aria-label={title}>
      <h2 className="panel-title">{title}</h2>
      {note && <p className="small muted bar-note">{note}</p>}
      {!rows.length ? <p className="muted small">No data yet.</p> : (
        <ul className="bars">
          {rows.map((r) => {
            const pct = total ? Math.round((r.count / total) * 100) : null;
            const tip = `${r.label}: ${r.count}${pct != null ? ` (${pct}%)` : ''}${extra ? ` · ${extra(r)}` : ''}`;
            return (
              <li key={r.label} title={tip}>
                <span className="bar-label">{r.label}</span>
                <span className="bar-track"><span className="bar-value" style={{ width: `${(r.count / max) * 100}%` }} /></span>
                <span className="bar-num">{r.count}{extra && <span className="muted"> · {extra(r)}</span>}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Tile({ label, value, sub, tone, to }) {
  const body = (
    <>
      <span className="tile-label">{label}</span>
      <strong className="tile-value">{value}</strong>
      {sub && <span className="tile-sub">{sub}</span>}
    </>
  );
  return to ? <Link to={to} className={`tile ${tone ?? ''}`}>{body}</Link> : <div className={`tile ${tone ?? ''}`}>{body}</div>;
}

const ordered = (rows, order) => order.map((label) => rows.find((r) => r.label === label) ?? { label, count: 0 });

export default function Dashboard() {
  const { data, error } = useLoad(() => crm(`/reports?today=${localToday()}`));
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const t = data.totals;
  const tempRows = ordered(data.byTemperature, TEMPERATURES);
  const notSet = data.byTemperature.find((r) => r.label === 'Not set');
  if (notSet) tempRows.push(notSet);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">Sales across all courses.</p>
        </div>
        <Link to="/leads/new" className="btn-primary">New lead</Link>
      </div>

      <div className="tiles">
        <Tile label="Open leads" value={t.open} sub={`${t.leads} leads in total`} to="/leads" />
        <Tile label="Follow-ups due today" value={t.dueToday} to="/follow-ups" />
        <Tile label="Overdue follow-ups" value={t.overdue} tone={t.overdue ? 'alert' : ''} sub={t.overdue ? 'Needs attention' : 'All on time'} to="/follow-ups" />
        <Tile label="Enrolled" value={t.enrolled} sub="Paid or part-paid" />
        <Tile label="Revenue collected" value={rupees(t.revenue)} sub={`${rupees(t.outstanding)} still to collect`} />
        <Tile label="Median first reply" value={minutesToText(t.medianFirstReplyMinutes)} sub="Target: under 60 min for Hot" />
      </div>

      <h2 className="section-title">Courses</h2>
      <div className="course-cards">
        {data.courses.filter((c) => c.active || c.interested).map((c) => (
          <section key={c.id} className="panel course-card" aria-label={c.name}>
            <h3>{c.name}</h3>
            <dl>
              <div><dt>Interested</dt><dd>{c.interested}</dd></div>
              <div><dt>Enrolled</dt><dd>{c.enrolled}</dd></div>
              <div><dt>Conversion</dt><dd>{c.conversion}%</dd></div>
              <div><dt>Revenue</dt><dd>{rupees(c.revenue)}</dd></div>
            </dl>
          </section>
        ))}
      </div>

      <div className="report-grid">
        <BarList title="Leads by stage" rows={ordered(data.byStage, STAGES)} total={t.leads} />
        <BarList title="Open leads by temperature" rows={tempRows} total={t.open} />
        <BarList title="Leads by source" rows={data.byChannel} total={t.leads} extra={(r) => `${r.enrolled} enrolled`} />
        <BarList title="Leads by role" rows={data.byRole} total={t.leads} note="Buyers are mostly professionals and business owners." />
        <BarList title="Lost reasons" rows={data.lostReasons} />
        <BarList title="Main objections" rows={data.objections} />
      </div>

      <section className="panel table-wrap" aria-label="Owners">
        <h2 className="panel-title">Owners</h2>
        <table className="table">
          <thead><tr><th>Owner</th><th>Leads</th><th>Open</th><th>Overdue or no date</th><th>Enrolled</th></tr></thead>
          <tbody>
            {data.byOwner.map((o) => (
              <tr key={o.label}>
                <td>{o.label}</td><td>{o.count}</td><td>{o.open}</td>
                <td className={o.overdue ? 'alert-text' : ''}>{o.overdue}</td><td>{o.enrolled}</td>
              </tr>
            ))}
            {!data.byOwner.length && <tr><td colSpan={5} className="muted center">No leads yet</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
