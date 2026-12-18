import { useMemo, useState } from 'react';
import { CHANNELS, LOST_REASONS, STAGES, TEMPERATURES } from '../../shared/crm.js';
import { crm, followUpState, formatDay, localToday, ownerLabel, timeAgo, useLoad, useLookups, whatsappLink } from './crmUtils.js';
import { Link, useRouter } from './router.jsx';
import { ChatIcon, PlusIcon, SearchIcon } from './Icons.jsx';

export function TempBadge({ value }) {
  if (!value) return null;
  return <span className={`temp temp-${value.toLowerCase()}`}>{value}</span>;
}

export function CourseChips({ ids, courses, enrolledIds = [] }) {
  return (
    <span className="course-chips">
      {ids.map((id) => {
        const c = courses.find((x) => x.id === id);
        if (!c) return null;
        const enrolled = enrolledIds.includes(id);
        return <span key={id} className={`course-chip ${enrolled ? 'enrolled' : ''}`} title={enrolled ? `${c.name} · enrolled` : c.name}>{c.short_name || c.name}{enrolled ? ' ✓' : ''}</span>;
      })}
    </span>
  );
}

export function FollowUpText({ lead, today }) {
  const state = followUpState(lead, today);
  if (state === 'closed') return <span className="muted">—</span>;
  if (state === 'missing') return <span className="fu fu-missing">No follow-up set</span>;
  const label = state === 'today' ? 'Today' : formatDay(lead.next_follow_up);
  return <span className={`fu fu-${state}`}>{state === 'overdue' ? `Overdue · ${label}` : label}</span>;
}

function LostDialog({ lead, onConfirm, onCancel }) {
  const [reason, setReason] = useState('');
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <form className="modal small" role="dialog" aria-modal="true" aria-labelledby="lost-title"
        onSubmit={(e) => { e.preventDefault(); if (reason) onConfirm(reason); }}>
        <h2 id="lost-title">Why was {lead.name} lost?</h2>
        <label className="field">
          <span>Lost reason</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)} autoFocus>
            <option value="">Choose a reason</option>
            {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <div className="modal-actions">
          <span className="spacer" />
          <button type="button" className="btn-ghost" onClick={onCancel}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={!reason}>Mark as lost</button>
        </div>
      </form>
    </div>
  );
}

export default function Leads() {
  const { navigate } = useRouter();
  const { courses, users } = useLookups();
  const { data, error, setError, reload } = useLoad(() => crm('/leads'));
  const [view, setView] = useState('pipeline');
  const [filters, setFilters] = useState({ q: '', course: '', owner: '', temperature: '', channel: '', attention: false, showLost: false });
  const [dragId, setDragId] = useState(null);
  const [dropStage, setDropStage] = useState(null);
  const [losing, setLosing] = useState(null);
  const today = localToday();
  const leads = data?.leads ?? [];

  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const visible = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return leads.filter((l) => {
      if (q && !`${l.name} ${l.phone} ${l.email ?? ''} ${l.city ?? ''} ${l.ad_code ?? ''}`.toLowerCase().includes(q)) return false;
      if (filters.course && !l.course_ids.includes(Number(filters.course))) return false;
      if (filters.owner === 'none' ? l.owner_id : filters.owner && l.owner_id !== Number(filters.owner)) return false;
      if (filters.temperature && l.temperature !== filters.temperature) return false;
      if (filters.channel && l.channel !== filters.channel) return false;
      if (filters.attention && !['overdue', 'missing', 'today'].includes(followUpState(l, today))) return false;
      return true;
    });
  }, [leads, filters, today]);

  async function moveStage(lead, stage, lostReason) {
    try {
      await crm(`/leads/${lead.id}`, { method: 'PATCH', body: JSON.stringify(stage === 'Lost' ? { stage, lost_reason: lostReason } : { stage }) });
    } catch (e) {
      setError(e.message);
    }
    reload();
  }

  function drop(e, stage) {
    e.preventDefault();
    setDropStage(null);
    const lead = leads.find((l) => l.id === (Number(e.dataTransfer.getData('text/plain')) || dragId));
    setDragId(null);
    if (!lead || lead.stage === stage) return;
    if (stage === 'Lost') setLosing(lead);
    else moveStage(lead, stage);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Leads</h1>
          <p className="muted">{visible.length} of {leads.length} leads</p>
        </div>
        <div className="page-head-actions">
          <div className="segmented" role="group" aria-label="View">
            <button className={view === 'pipeline' ? 'on' : ''} aria-pressed={view === 'pipeline'} onClick={() => setView('pipeline')}>Pipeline</button>
            <button className={view === 'table' ? 'on' : ''} aria-pressed={view === 'table'} onClick={() => setView('table')}>Table</button>
          </div>
          <button className="btn-primary" onClick={() => navigate('/leads/new')}><PlusIcon width={16} height={16} /> New lead</button>
        </div>
      </div>

      <div className="filters">
        <label className="search">
          <SearchIcon />
          <input type="search" placeholder="Name, number, email, city, ad code" value={filters.q} onChange={set('q')} aria-label="Search leads" />
        </label>
        <select value={filters.course} onChange={set('course')} aria-label="Course">
          <option value="">All courses</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.short_name || c.name}</option>)}
        </select>
        <select value={filters.owner} onChange={set('owner')} aria-label="Owner">
          <option value="">All owners</option>
          <option value="none">No owner</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
        </select>
        <select value={filters.temperature} onChange={set('temperature')} aria-label="Temperature">
          <option value="">Any temperature</option>
          {TEMPERATURES.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={filters.channel} onChange={set('channel')} aria-label="Source">
          <option value="">All sources</option>
          {CHANNELS.map((c) => <option key={c}>{c}</option>)}
        </select>
        <label className="check-inline">
          <input type="checkbox" checked={filters.attention} onChange={set('attention')} /> Needs follow-up
        </label>
        <label className="check-inline">
          <input type="checkbox" checked={filters.showLost} onChange={set('showLost')} /> Show lost
        </label>
      </div>

      {error && <p className="error" role="alert">{error} <button className="link" onClick={() => setError('')}>Dismiss</button></p>}
      {!data ? <p className="muted">Loading…</p> : view === 'pipeline' ? (
        <div className="pipeline">
          {STAGES.filter((stage) => filters.showLost || stage !== 'Lost').map((stage) => {
            const inStage = visible.filter((l) => l.stage === stage);
            return (
              <section key={stage} className={`column ${dropStage === stage ? 'drop-target' : ''}`} aria-label={stage} data-testid={`stage-${stage}`}
                onDragOver={(e) => { e.preventDefault(); setDropStage(stage); }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDropStage(null); }}
                onDrop={(e) => drop(e, stage)}>
                <div className="column-head"><h2>{stage} <span className="column-count">{inStage.length}</span></h2></div>
                <div className="cards">
                  {inStage.map((l) => (
                    <article key={l.id} className={`card lead-card ${dragId === l.id ? 'dragging' : ''}`} draggable
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(l.id)); setDragId(l.id); }}
                      onDragEnd={() => { setDragId(null); setDropStage(null); }}>
                      <div className="card-top">
                        <Link to={`/leads/${l.id}`} className="lead-name">{l.name}</Link>
                        <TempBadge value={l.temperature} />
                      </div>
                      <CourseChips ids={l.course_ids} courses={courses} enrolledIds={l.enrolled_course_ids} />
                      <p className="small muted lead-meta">{[l.city, l.role, l.channel].filter(Boolean).join(' · ') || 'No details yet'}</p>
                      <div className="card-foot">
                        <FollowUpText lead={l} today={today} />
                        <a className="icon-btn wa" href={whatsappLink(l.phone)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${l.name}`} title="Open WhatsApp"><ChatIcon width={16} height={16} /></a>
                      </div>
                      <p className="small muted">{ownerLabel(users, l.owner_id)} · last touch {timeAgo(l.last_touch_at)}</p>
                    </article>
                  ))}
                  {!inStage.length && <p className="empty">No leads</p>}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Name</th><th>WhatsApp</th><th>Courses</th><th>Stage</th><th>Temp</th><th>Owner</th><th>Next follow-up</th><th>Last touch</th><th>Source</th></tr>
            </thead>
            <tbody>
              {visible.map((l) => (
                <tr key={l.id}>
                  <td><Link to={`/leads/${l.id}`} className="lead-name">{l.name}</Link><div className="small muted">{l.city}</div></td>
                  <td><a href={whatsappLink(l.phone)} target="_blank" rel="noreferrer">{l.phone}</a></td>
                  <td><CourseChips ids={l.course_ids} courses={courses} enrolledIds={l.enrolled_course_ids} /></td>
                  <td>{l.stage}{l.lost_reason ? <div className="small muted">{l.lost_reason}</div> : null}</td>
                  <td><TempBadge value={l.temperature} /></td>
                  <td>{ownerLabel(users, l.owner_id)}</td>
                  <td><FollowUpText lead={l} today={today} /></td>
                  <td>{timeAgo(l.last_touch_at)}</td>
                  <td>{l.channel ?? <span className="muted">—</span>}{l.platform && l.channel === 'Meta ad' ? <div className="small muted">{l.platform}</div> : null}</td>
                </tr>
              ))}
              {!visible.length && <tr><td colSpan={9} className="muted center">No leads match these filters</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {view === 'pipeline' && dragId && !filters.showLost && (
        <div className={`lost-drop ${dropStage === 'Lost' ? 'over' : ''}`} data-testid="lost-drop"
          onDragOver={(e) => { e.preventDefault(); setDropStage('Lost'); }}
          onDragLeave={() => setDropStage(null)}
          onDrop={(e) => drop(e, 'Lost')}>
          Drop here to mark as lost
        </div>
      )}

      {losing && (
        <LostDialog lead={losing} onCancel={() => setLosing(null)} onConfirm={(reason) => { moveStage(losing, 'Lost', reason); setLosing(null); }} />
      )}
    </>
  );
}
