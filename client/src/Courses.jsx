import { useState } from 'react';
import { crm, rupees, useLoad } from './crmUtils.js';

function CourseRow({ course, onSaved, onError }) {
  const [form, setForm] = useState(course);
  const dirty = JSON.stringify(form) !== JSON.stringify(course);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : k === 'default_price' ? Number(e.target.value) : e.target.value }));
  async function save() {
    try {
      await crm(`/courses/${course.id}`, { method: 'PATCH', body: JSON.stringify({ name: form.name, short_name: form.short_name, default_price: form.default_price, active: form.active }) });
      onSaved();
    } catch (e) { onError(e.message); }
  }
  return (
    <tr>
      <td><input value={form.name} onChange={set('name')} aria-label="Course name" maxLength={120} /></td>
      <td><input value={form.short_name} onChange={set('short_name')} aria-label="Short name" maxLength={30} /></td>
      <td><input type="number" min="0" value={form.default_price} onChange={set('default_price')} aria-label="Default price" /></td>
      <td><input type="checkbox" checked={form.active} onChange={set('active')} aria-label="Active" /></td>
      <td>{dirty ? <button className="btn-primary small-btn" onClick={save}>Save</button> : <span className="muted small">{rupees(course.default_price)}</span>}</td>
    </tr>
  );
}

export default function Courses() {
  const { data, error, setError, reload } = useLoad(() => crm('/courses'));
  const [adding, setAdding] = useState({ name: '', short_name: '', default_price: '' });

  async function add(e) {
    e.preventDefault();
    try {
      await crm('/courses', { method: 'POST', body: JSON.stringify({ ...adding, default_price: Number(adding.default_price) }) });
      setAdding({ name: '', short_name: '', default_price: '' });
      reload();
    } catch (err) { setError(err.message); }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Courses</h1>
          <p className="muted">The products you sell. The default price fills in when you add an enrolment.</p>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <section className="panel table-wrap">
        <table className="table edit-table">
          <thead><tr><th>Course</th><th>Short name</th><th>Default price (₹)</th><th>Active</th><th /></tr></thead>
          <tbody>
            {(data?.courses ?? []).map((c) => <CourseRow key={`${c.id}-${c.name}-${c.default_price}-${c.active}-${c.short_name}`} course={c} onSaved={reload} onError={setError} />)}
          </tbody>
        </table>
        <form className="add-course" onSubmit={add}>
          <input placeholder="New course name" value={adding.name} onChange={(e) => setAdding((a) => ({ ...a, name: e.target.value }))} aria-label="New course name" maxLength={120} />
          <input placeholder="Short name" value={adding.short_name} onChange={(e) => setAdding((a) => ({ ...a, short_name: e.target.value }))} aria-label="New course short name" maxLength={30} />
          <input type="number" min="0" placeholder="Price" value={adding.default_price} onChange={(e) => setAdding((a) => ({ ...a, default_price: e.target.value }))} aria-label="New course price" />
          <button className="btn-primary" disabled={!adding.name.trim() || adding.default_price === ''}>Add course</button>
        </form>
      </section>
    </>
  );
}
