import { useEffect, useState } from 'react';
import { CloseIcon } from './Icons.jsx';

const pad = (n) => String(n).padStart(2, '0');
const localInput = (value) => { // what <input type="datetime-local"> wants
  const d = new Date(value);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const shiftDay = (date, n) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Edit an event of the user's Google Calendar.
export default function EventModal({ event, onSave, onDelete, onClose }) {
  const { allDay } = event;
  const [title, setTitle] = useState(event.title);
  // Google's end is the day after an all-day event; the form shows its last day.
  const [start, setStart] = useState(allDay ? event.start : localInput(event.start));
  const [end, setEnd] = useState(allDay ? shiftDay(event.end, -1) : localInput(event.end));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputType = allDay ? 'date' : 'datetime-local';

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function run(action) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  function submit(e) {
    e.preventDefault();
    if (end < start) return setError('The end must be after the start');
    run(() => onSave({
      title,
      allDay,
      start: allDay ? start : new Date(start).toISOString(),
      end: allDay ? shiftDay(end, 1) : new Date(end).toISOString(),
    }));
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="event-title">
        <div className="modal-head">
          <h2 id="event-title">Edit Google event</h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><CloseIcon /></button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus required />
        </label>
        <div className="field-row">
          <label className="field"><span>Starts</span><input type={inputType} value={start} onChange={(e) => setStart(e.target.value)} required /></label>
          <label className="field"><span>Ends</span><input type={inputType} value={end} onChange={(e) => setEnd(e.target.value)} required /></label>
        </div>
        <a className="auth-link" href={event.link} target="_blank" rel="noreferrer">Open in Google Calendar</a>
        <div className="modal-actions">
          <button type="button" className="btn-ghost danger" disabled={busy} onClick={() => window.confirm(`Delete "${event.title}" from your Google Calendar?`) && run(onDelete)}>Delete</button>
          <span className="spacer" />
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy || !title.trim()}>Save</button>
        </div>
      </form>
    </div>
  );
}
