// Calls to the Google Calendar API, all on the user's main calendar.
import crypto from 'node:crypto';

const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const REQUEST_TIMEOUT_MS = 10_000;
const TASK_MARK = 'taskManagerTask'; // private property that marks events made from tasks

async function call(accessToken, method, path = '', body) {
  const res = await fetch(EVENTS_URL + path, {
    method,
    headers: { Authorization: `Bearer ${accessToken}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data.error?.errors?.[0]?.reason ?? res.status;
    throw Object.assign(new Error(`calendar request failed: ${reason}`), { reason, status: res.status });
  }
  return data;
}

const eventPath = (id) => `/${encodeURIComponent(id)}`;

// Events between two times, without the ones made from tasks (the app already shows those as tasks).
export async function listEvents(accessToken, from, to) {
  const events = [];
  let pageToken;
  do {
    const query = new URLSearchParams({
      timeMin: from, timeMax: to, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500',
      fields: 'nextPageToken,items(id,summary,htmlLink,start,end,extendedProperties/private)',
      ...(pageToken && { pageToken }),
    });
    const page = await call(accessToken, 'GET', `?${query}`);
    events.push(...(page.items ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken);

  return events.filter((e) => !e.extendedProperties?.private?.[TASK_MARK]).map((e) => ({
    id: e.id,
    title: e.summary || '(No title)',
    link: e.htmlLink,
    allDay: Boolean(e.start.date),
    start: e.start.date ?? e.start.dateTime,
    end: e.end.date ?? e.end.dateTime,
  }));
}

export function updateEvent(accessToken, id, { title, allDay, start, end }) {
  const field = allDay ? 'date' : 'dateTime';
  return call(accessToken, 'PATCH', eventPath(id), { summary: title, start: { [field]: start }, end: { [field]: end } });
}

export async function deleteEvent(accessToken, id) {
  try {
    await call(accessToken, 'DELETE', eventPath(id));
  } catch (e) {
    if (e.status !== 404 && e.status !== 410) throw e; // already gone is fine
  }
}

// ---------- tasks as events ----------

// The same task always gets the same event id, so reconnecting Google can't create a second copy.
export const taskEventId = (task) =>
  crypto.createHash('sha256').update(`${task.id}|${task.created_at.toISOString()}`).digest('hex');

export function taskEvent(task) {
  const nextDay = new Date(`${task.due_date}T00:00:00Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  return {
    summary: task.done ? `✓ ${task.title}` : task.title,
    description: task.description,
    start: { date: task.due_date },
    end: { date: nextDay.toISOString().slice(0, 10) }, // Google's end is exclusive
    transparency: 'transparent', // a due date doesn't make the day "busy"
    status: 'confirmed', // brings the event back if it was deleted at Google
    extendedProperties: { private: { [TASK_MARK]: String(task.id) } },
  };
}

export async function putTaskEvent(accessToken, id, event) {
  try {
    await call(accessToken, 'PATCH', eventPath(id), event);
  } catch (e) {
    if (e.status !== 404) throw e;
    await call(accessToken, 'POST', '', { id, ...event });
  }
}
