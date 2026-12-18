import { useEffect, useMemo, useRef, useState } from 'react';
import {
  DIRECTIONS, ENROLLMENT_FIELDS, LEAD_FIELDS, LEAD_SECTIONS, ONBOARDING_STEPS, PHONE_RE, TOUCH_CHANNELS, normalisePhone,
} from '../../shared/crm.js';
import Field from './Field.jsx';
import {
  addDays, crm, formatDateTime, localToday, minutesToText, rupees, useLookups, whatsappLink,
} from './crmUtils.js';
import { Link, useRouter } from './router.jsx';
import { BackIcon, ChatIcon, CloseIcon, PhoneIcon, PlusIcon } from './Icons.jsx';
import { TempBadge } from './Leads.jsx';

const emptyLead = (ownerId) => ({
  ...Object.fromEntries(LEAD_FIELDS.map((f) => [f.key, f.type === 'multi' ? [] : f.type === 'bool' ? false : null])),
  stage: 'New',
  owner_id: ownerId, // every new lead gets an owner straight away: whoever adds it, unless changed
  courses: [],
});

const fromLead = (lead) => ({ ...Object.fromEntries(LEAD_FIELDS.map((f) => [f.key, lead[f.key]])), courses: lead.course_ids });

// The five fields the standard says must never be empty.
function missingEssentials(form) {
  const missing = [];
  if (!form.channel) missing.push('Source');
  if (!form.temperature) missing.push('Temperature');
  if (!form.owner_id) missing.push('Owner');
  if (!['Enrolled', 'Lost'].includes(form.stage) && !form.next_follow_up) missing.push('Next follow-up');
  if (form.channel === 'Meta ad' && (!form.platform || form.platform === 'Unknown')) missing.push('Ad platform');
  return missing;
}

function TouchForm({ leadId, onSaved, onError }) {
  const [touch, setTouch] = useState({ channel: 'WhatsApp', direction: 'Outgoing', body: '', next_follow_up: addDays(localToday(), 1) });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setTouch((t) => ({ ...t, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    if (!touch.body.trim()) return;
    setBusy(true);
    try {
      await crm(`/leads/${leadId}/touches`, { method: 'POST', body: JSON.stringify(touch) });
      setTouch((t) => ({ ...t, body: '' }));
      await onSaved();
    } catch (err) {
      onError(err.message);
    }
    setBusy(false);
  }

  return (
    <form className="touch-form" onSubmit={submit}>
      <div className="touch-row">
        <select value={touch.channel} onChange={set('channel')} aria-label="Channel">{TOUCH_CHANNELS.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={touch.direction} onChange={set('direction')} aria-label="Direction">{DIRECTIONS.map((d) => <option key={d}>{d}</option>)}</select>
      </div>
      <textarea rows={3} value={touch.body} onChange={set('body')} placeholder="What was said, and the next step" aria-label="Message or note" maxLength={4000} />
      <div className="touch-row">
        <label className="field inline">
          <span>Next follow-up</span>
          <input type="date" value={touch.next_follow_up} onChange={set('next_follow_up')} aria-label="Next follow-up after this touch" />
        </label>
        <button type="submit" className="btn-primary" disabled={busy || !touch.body.trim()}>Log</button>
      </div>
    </form>
  );
}

function EnrollmentModal({ enrollment, leadId, courses, onClose, onSaved }) {
  const [form, setForm] = useState(() => enrollment ?? { payment_status: 'Unpaid', failed_attempts: 0 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const setField = (key) => (value) => setForm((f) => {
    const next = { ...f, [key]: value };
    if (key === 'course_id' && !f.price) next.price = courses.find((c) => c.id === value)?.default_price ?? null;
    return next;
  });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const body = Object.fromEntries(ENROLLMENT_FIELDS.map((f) => [f.key, form[f.key]]));
    try {
      if (enrollment) await crm(`/enrollments/${enrollment.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await crm(`/leads/${leadId}/enrollments`, { method: 'POST', body: JSON.stringify(body) });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const payment = ENROLLMENT_FIELDS.filter((f) => !f.key.startsWith('ob_'));
  const onboarding = ENROLLMENT_FIELDS.filter((f) => f.key.startsWith('ob_'));
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="enrol-title">
        <div className="modal-head">
          <h2 id="enrol-title">{enrollment ? 'Edit enrolment' : 'Add enrolment'}</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>
        <div className="form-grid">
          {payment.map((f) => <Field key={f.key} field={f} value={form[f.key]} onChange={setField(f.key)} courses={courses} />)}
        </div>
        <fieldset className="onboarding">
          <legend>Onboarding</legend>
          {onboarding.map((f) => <Field key={f.key} field={f} value={form[f.key]} onChange={setField(f.key)} />)}
        </fieldset>
        <p className="small muted">Paid or part-paid moves the lead to Enrolled. A failed attempt or a part payment makes the lead Hot and puts it in Track C.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <span className="spacer" />
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy || !form.course_id || form.price == null}>Save</button>
        </div>
      </form>
    </div>
  );
}

export default function LeadDetail({ id, user }) {
  const isNew = id === 'new';
  const { navigate } = useRouter();
  const { courses, users } = useLookups();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(isNew ? emptyLead(user.id) : null);
  const [saved, setSaved] = useState(null);
  const savedRef = useRef(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [enrolModal, setEnrolModal] = useState(null); // {} new, or an enrolment

  async function load() {
    if (isNew) return;
    try {
      const d = await crm(`/leads/${id}`);
      const fresh = fromLead(d.lead);
      const previous = savedRef.current;
      setData(d);
      // Keep unsaved edits; take only the fields the server changes by itself (after a touch or payment).
      setForm((current) => {
        if (!current || !previous || JSON.stringify(current) === JSON.stringify(previous)) return fresh;
        const auto = ['stage', 'next_follow_up', 'temperature', 'track', 'lost_reason', 'courses'];
        return { ...current, ...Object.fromEntries(auto.filter((k) => JSON.stringify(previous[k]) !== JSON.stringify(fresh[k])).map((k) => [k, fresh[k]])) };
      });
      savedRef.current = fresh;
      setSaved(fresh);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = useMemo(() => isNew || JSON.stringify(form) !== JSON.stringify(saved), [form, saved, isNew]);

  if (!form) return error ? <p className="error" role="alert">{error}</p> : <p className="muted">Loading…</p>;

  const setField = (key) => (value) => { setNotice(''); setForm((f) => ({ ...f, [key]: value })); };
  const toggleCourse = (cid) => setForm((f) => ({ ...f, courses: f.courses.includes(cid) ? f.courses.filter((c) => c !== cid) : [...f.courses, cid] }));
  const missing = missingEssentials(form);
  const lead = data?.lead;

  async function save(e) {
    e?.preventDefault();
    setError('');
    if (!PHONE_RE.test(normalisePhone(form.phone))) {
      setError('WhatsApp number must start with + and the country code, e.g. +919876543210');
      return;
    }
    setBusy(true);
    try {
      if (isNew) {
        const { id: newId } = await crm('/leads', { method: 'POST', body: JSON.stringify(form) });
        navigate(`/leads/${newId}`, { replace: true });
      } else {
        await crm(`/leads/${id}`, { method: 'PATCH', body: JSON.stringify(form) });
        await load();
        setNotice('Saved');
      }
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm(`Delete ${lead.name} and their whole history? This can't be undone.`)) return;
    try {
      await crm(`/leads/${id}`, { method: 'DELETE' });
      navigate('/leads');
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeTouch(t) {
    if (!window.confirm('Delete this entry?')) return;
    try { await crm(`/touches/${t.id}`, { method: 'DELETE' }); } catch (err) { setError(err.message); }
    load();
  }

  async function removeEnrollment(en) {
    if (!window.confirm(`Delete the ${en.course_name} enrolment?`)) return;
    try { await crm(`/enrollments/${en.id}`, { method: 'DELETE' }); } catch (err) { setError(err.message); }
    load();
  }

  const firstReply = lead?.first_reply_at ? Math.round((new Date(lead.first_reply_at) - new Date(lead.arrived_at)) / 60000) : null;

  return (
    <>
      <div className="page-head">
        <div>
          <Link to="/leads" className="back-link"><BackIcon width={16} height={16} /> Leads</Link>
          <h1>{isNew ? 'New lead' : lead.name}</h1>
          {!isNew && (
            <p className="lead-sub">
              <span>{lead.stage}</span>
              <TempBadge value={lead.temperature} />
              {lead.track && <span className="muted">Track {lead.track}{lead.track_day ? ` · day ${lead.track_day}` : ''}</span>}
              <span className="muted">First reply: {firstReply == null ? 'not yet' : minutesToText(firstReply)}</span>
            </p>
          )}
        </div>
        {!isNew && (
          <div className="page-head-actions">
            <a className="btn-wa" href={whatsappLink(lead.phone)} target="_blank" rel="noreferrer"><ChatIcon width={16} height={16} /> WhatsApp</a>
            <a className="btn-ghost bordered" href={`tel:${lead.phone}`}><PhoneIcon width={16} height={16} /> Call</a>
            <button className="btn-ghost danger" onClick={remove}>Delete</button>
          </div>
        )}
      </div>

      {missing.length > 0 && (
        <p className="warning" role="status">Missing essentials: {missing.join(', ')}</p>
      )}

      <div className="lead-layout">
        <form className="lead-form" onSubmit={save} noValidate>
          <section className="panel">
            <h2 className="panel-title">Interested in</h2>
            <div className="chips-input">
              {courses.map((c) => (
                <label key={c.id} className={`chip-toggle ${form.courses.includes(c.id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={form.courses.includes(c.id)} onChange={() => toggleCourse(c.id)} /> {c.name}
                </label>
              ))}
            </div>
          </section>

          {LEAD_SECTIONS.map((section) => (
            <section className="panel" key={section.title}>
              <h2 className="panel-title">{section.title}</h2>
              <div className="form-grid">
                {section.fields
                  .filter((f) => f.key !== 'lost_reason' || form.stage === 'Lost')
                  .filter((f) => f.key !== 'platform' || form.channel === 'Meta ad' || form.platform)
                  .map((f) => (
                    <Field key={f.key} field={f} value={form[f.key]} onChange={setField(f.key)} users={users}
                      invalid={(f.key === 'lost_reason' && form.stage === 'Lost' && !form.lost_reason) || (f.required && !form[f.key])} />
                  ))}
              </div>
            </section>
          ))}

          <div className="save-bar">
            {error && <p className="error" role="alert">{error}</p>}
            {notice && !dirty && <span className="saved-note" role="status">{notice}</span>}
            <span className="spacer" />
            {!isNew && dirty && <button type="button" className="btn-ghost" onClick={() => setForm(saved)}>Discard changes</button>}
            <button type="submit" className="btn-primary" disabled={busy || !dirty}>{isNew ? 'Create lead' : 'Save changes'}</button>
          </div>
        </form>

        {!isNew && (
          <aside className="lead-side">
            <section className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Enrolments</h2>
                <button className="btn-ghost small-btn" onClick={() => setEnrolModal({})}><PlusIcon width={14} height={14} /> Add</button>
              </div>
              {!data.enrollments.length && <p className="muted small">No enrolment yet. Add one when they pay or get a payment link.</p>}
              {data.enrollments.map((en) => {
                const done = ONBOARDING_STEPS.filter(([k]) => en[k]).length;
                return (
                  <div key={en.id} className="enrol-card">
                    <div className="enrol-top">
                      <strong>{en.course_name}</strong>
                      <span className={`pay pay-${en.payment_status.toLowerCase()}`}>{en.payment_status}</span>
                    </div>
                    <p className="small">{rupees(en.amount_paid)} of {rupees(en.price)}{en.payment_method ? ` · ${en.payment_method}` : ''}
                      {en.instalments_planned ? ` · instalments ${en.instalments_paid ?? 0}/${en.instalments_planned}` : ''}
                      {en.failed_attempts ? ` · ${en.failed_attempts} failed` : ''}</p>
                    <p className="small muted">Onboarding {done}/{ONBOARDING_STEPS.length}{en.batch ? ` · batch ${en.batch}` : ''}</p>
                    <div className="enrol-actions">
                      <button className="link" onClick={() => setEnrolModal(en)}>Edit</button>
                      <button className="link danger" onClick={() => removeEnrollment(en)}>Delete</button>
                    </div>
                  </div>
                );
              })}
            </section>

            <section className="panel">
              <h2 className="panel-title">Chats & calls</h2>
              <TouchForm leadId={lead.id} onSaved={load} onError={setError} />
              <ol className="timeline">
                {data.touches.map((t) => (
                  <li key={t.id} className={`touch ${t.direction === 'Incoming' ? 'in' : 'out'}`}>
                    <div className="touch-meta">
                      <span>{t.direction === 'Incoming' ? `${lead.name} →` : `${t.user_name || t.user_email || 'Team'} →`} {t.channel}</span>
                      <span>{formatDateTime(t.at)}</span>
                    </div>
                    <p className="touch-body">{t.body}</p>
                    <button className="link danger small" onClick={() => removeTouch(t)} aria-label="Delete this entry">Delete</button>
                  </li>
                ))}
                {!data.touches.length && <li className="muted small">Nothing logged yet. Log every message and call.</li>}
              </ol>
            </section>
          </aside>
        )}
      </div>

      {enrolModal && (
        <EnrollmentModal enrollment={enrolModal.id ? enrolModal : null} leadId={lead.id} courses={courses}
          onClose={() => setEnrolModal(null)} onSaved={load} />
      )}
    </>
  );
}
