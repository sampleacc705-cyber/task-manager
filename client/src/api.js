export async function api(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  // A 401 anywhere but the sign-in call means the session ended: send the user to the sign-in page.
  if (res.status === 401 && path !== '/auth/login') window.dispatchEvent(new Event('auth:signed-out'));
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.status === 204 ? null : res.json();
}

export const COLUMNS = [
  { status: 'todo', label: 'Started' },
  { status: 'in_progress', label: 'On Going' },
  { status: 'done', label: 'Completed' },
];

export const todayISO = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

export function isOverdue(task) {
  return !task.done && !!task.due_date && task.due_date < todayISO();
}

export function formatDate(d, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, options);
}

// Each category gets a steady colour from this set, picked from its name.
const TAG_COLOURS = ['blue', 'orange', 'purple', 'pink', 'teal'];
export function tagColour(category) {
  let h = 0;
  for (const ch of category.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLOURS[h % TAG_COLOURS.length];
}
