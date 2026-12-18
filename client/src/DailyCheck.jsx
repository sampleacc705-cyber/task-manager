import { crm, localToday, ownerLabel, useLoad, useLookups } from './crmUtils.js';
import { Link } from './router.jsx';

export default function DailyCheck() {
  const { users } = useLookups();
  const { data, error, reload } = useLoad(() => crm(`/checks?today=${localToday()}`));
  const total = data?.checks.reduce((s, c) => s + c.items.length, 0) ?? 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Daily data check</h1>
          <p className="muted">Run every morning. Fix each item on the lead's page.</p>
        </div>
        <button className="btn-ghost bordered" onClick={reload}>Run again</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? <p className="muted">Checking…</p> : (
        <>
          <section className="panel">
            <h2 className="panel-title">{total ? `${total} item${total > 1 ? 's' : ''} to fix` : 'All clear — nothing to fix today'}</h2>
            <ul className="check-summary">
              {data.checks.map((c) => (
                <li key={c.key} className={c.items.length ? 'has-items' : 'clear'}>
                  <span className="check-count" aria-hidden="true">{c.items.length || '✓'}</span>
                  <span>{c.title}</span>
                  <span className="sr-only">: {c.items.length}</span>
                </li>
              ))}
            </ul>
          </section>
          {data.checks.filter((c) => c.items.length).map((c) => {
            const byOwner = new Map();
            for (const item of c.items) {
              const key = ownerLabel(users, item.owner_id);
              byOwner.set(key, [...(byOwner.get(key) ?? []), item]);
            }
            return (
              <section key={c.key} className="panel" aria-label={c.title}>
                <h2 className="panel-title">{c.title} <span className="column-count">{c.items.length}</span></h2>
                {[...byOwner].map(([owner, items]) => (
                  <div key={owner} className="check-owner">
                    <h3>{owner}</h3>
                    <ul>
                      {items.map((item, i) => (
                        <li key={`${item.id}-${i}`}>
                          <Link to={`/leads/${item.id}`} className="lead-name">{item.name}</Link>
                          {item.detail && <span className="muted"> · {item.detail}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            );
          })}
        </>
      )}
    </>
  );
}
