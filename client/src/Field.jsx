// One form control for a field definition from shared/crm.js.
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function Field({ field, value, onChange, users = [], courses = [], invalid }) {
  const id = `f-${field.key}`;
  const hintId = field.hint ? `${id}-hint` : undefined;
  const common = { id, 'aria-invalid': invalid || undefined, 'aria-describedby': hintId };
  let control;

  switch (field.type) {
    case 'select':
      control = (
        <select {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">—</option>
          {field.options.map((o) => <option key={o} value={o}>{field.labels?.[o] ?? o}</option>)}
        </select>
      );
      break;
    case 'owner':
      control = (
        <select {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
          <option value="">No owner</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
        </select>
      );
      break;
    case 'course':
      control = (
        <select {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
          <option value="">Choose a course</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      );
      break;
    case 'multi':
      return (
        <fieldset className="field">
          <legend>{field.label}</legend>
          <div className="chips-input">
            {field.options.map((o) => {
              const on = (value ?? []).includes(o);
              return (
                <label key={o} className={`chip-toggle ${on ? 'on' : ''}`}>
                  <input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((v) => v !== o) : [...(value ?? []), o])} />
                  {o}
                </label>
              );
            })}
          </div>
        </fieldset>
      );
    case 'bool':
      return (
        <label className="field check-field">
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
          <span>{field.label}</span>
        </label>
      );
    case 'number':
      control = (
        <input {...common} type="number" inputMode="numeric" min={field.min} max={field.max} value={value ?? ''}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />
      );
      break;
    case 'date':
      control = <input {...common} type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)} />;
      break;
    case 'datetime':
      control = (
        <input {...common} type="datetime-local" value={toLocalInput(value)}
          onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} />
      );
      break;
    case 'textarea':
      control = <textarea {...common} rows={3} maxLength={field.max} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
      break;
    default:
      control = (
        <input {...common} type={field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : 'text'}
          maxLength={field.max} value={value ?? ''} onChange={(e) => onChange(e.target.value)}
          placeholder={field.type === 'phone' ? '+91 98765 43210' : undefined} />
      );
  }

  return (
    <div className="field">
      <label htmlFor={id} className="field-label">{field.label}{field.required && <em className="req" aria-hidden="true"> *</em>}</label>
      {control}
      {field.hint && <small className="hint" id={hintId}>{field.hint}</small>}
    </div>
  );
}
