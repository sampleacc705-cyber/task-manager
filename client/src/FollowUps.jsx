import { useMemo, useState } from 'react';
import { OPEN_STAGES } from '../../shared/crm.js';
import { addDays, crm, followUpState, localToday, ownerLabel, timeAgo, useLoad, useLookups, whatsappLink } from './crmUtils.js';
import { Link } from './router.jsx';
import { ChatIcon } from './Icons.jsx';
import { CourseChips, FollowUpText, TempBadge } from './Leads.jsx';

const TEMP_ORDER = { Hot: 0, Warm: 1, Cold: 2 };

export default function FollowUps({ user }) {
  const { courses, users } = useLookups();
  const { data, error } = useLoad(() => crm('/leads'));
  const [mine, setMine] = useState(false);
  const today = localToday();
  const weekEnd = addDays(today, 7);

  const groups = useMemo(() => {
    const open = (data?.leads ?? []).filter((l) => OPEN_STAGES.includes(l.stage) && (!mine || l.owner_id === user.id));
    const sort = (a, b) => (TEMP_ORDER[a.temperature] ?? 3) - (TEMP_ORDER[b.temperature] ?? 3) || String(a.next_follow_up).localeCompare(String(b.next_follow_up));
    return [
      { key: 'overdue', title: 'Overdue', leads: open.filter((l) => followUpState(l, today) === 'overdue') },
      { key: 'today', title: 'Today', leads: open.filter((l) => followUpState(l, today) === 'today') },
      { key: 'missing', title: 'No follow-up date', leads: open.filter((l) => followUpState(l, today) === 'missing') },
      { key: 'week', title: 'Next 7 days', leads: open.filter((l) => l.next_follow_up > today && l.next_follow_up <= weekEnd) },
    ].map((g) => ({ ...g, leads: g.leads.sort(sort) }));
  }, [data, mine, user.id, today, weekEnd]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Follow-ups</h1>
          <p className="muted">Open leads to contact, hottest first. Log each touch on the lead and set the next date.</p>
        </div>
        <div className="segmented" role="group" aria-label="Whose follow-ups">
          <button className={!mine ? 'on' : ''} aria-pressed={!mine} onClick={() => setMine(false)}>Everyone</button>
          <button className={mine ? 'on' : ''} aria-pressed={mine} onClick={() => setMine(true)}>Mine</button>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? <p className="muted">Loading…</p> : groups.map((g) => (
        <section key={g.key} className={`panel fu-group fu-group-${g.key}`} aria-label={g.title}>
          <h2 className="panel-title">{g.title} <span className="column-count">{g.leads.length}</span></h2>
          {!g.leads.length ? <p className="muted small">Nothing here.</p> : (
            <ul className="fu-list">
              {g.leads.map((l) => (
                <li key={l.id}>
                  <div className="fu-main">
                    <Link to={`/leads/${l.id}`} className="lead-name">{l.name}</Link> <TempBadge value={l.temperature} />
                    <div className="small muted">{l.stage}{l.track ? ` · Track ${l.track}` : ''}{l.main_objection ? ` · ${l.main_objection}` : ''} · last touch {timeAgo(l.last_touch_at)} · {ownerLabel(users, l.owner_id)}</div>
                  </div>
                  <CourseChips ids={l.course_ids} courses={courses} enrolledIds={l.enrolled_course_ids} />
                  <FollowUpText lead={l} today={today} />
                  <a className="btn-wa small-btn" href={whatsappLink(l.phone)} target="_blank" rel="noreferrer"><ChatIcon width={14} height={14} /> WhatsApp</a>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
