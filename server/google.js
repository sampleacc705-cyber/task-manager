import crypto from 'node:crypto';
import express from 'express';
import { pool } from './db.js';
import { readCookie } from './auth.js';
import { deleteEvent, listEvents, putTaskEvent, taskEvent, taskEventId, updateEvent } from './googleCalendar.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SETTINGS_URL = 'http://localhost:3000/settings';
const REQUEST_TIMEOUT_MS = 10_000;

const STATE_COOKIE = 'google_oauth_state';
const STATE_MINUTES = 10;

const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const redirectUri = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:4000/auth/google/callback';
const encryptionKey = Buffer.from(process.env.TOKEN_ENCRYPTION_KEY ?? '', 'base64');

function configError() {
  if (!clientId || !clientSecret) return 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env, then restart the app';
  if (encryptionKey.length !== 32) return 'Set TOKEN_ENCRYPTION_KEY in .env (see README), then restart the app';
  return null;
}

// ---------- refresh token encryption (AES-256-GCM) ----------

// The user id is authenticated too, so a stored token can't be moved to another user's row.
function encrypt(text, userId) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
  cipher.setAAD(Buffer.from(String(userId)));
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return ['v1', iv, cipher.getAuthTag(), data].map((p) => (typeof p === 'string' ? p : p.toString('base64'))).join('$');
}

function decrypt(stored, userId) {
  const [version, iv, tag, data] = stored.split('$');
  if (version !== 'v1') throw new Error('Unknown token format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey, Buffer.from(iv, 'base64'), { authTagLength: 16 });
  decipher.setAAD(Buffer.from(String(userId)));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}

// ---------- talking to Google ----------

const postForm = (url, fields) =>
  fetch(url, { method: 'POST', body: new URLSearchParams(fields), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

async function exchangeCode(code, verifier) {
  const res = await postForm(TOKEN_URL, {
    grant_type: 'authorization_code',
    code,
    code_verifier: verifier,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
  });
  const body = await res.json().catch(() => ({}));
  // Only Google's error code is reported: the rest of the body may hold tokens.
  if (!res.ok) throw new Error(`token exchange failed: ${body.error ?? res.status}`);
  if (!body.refresh_token) throw new Error('Google sent no refresh token');
  if (!(body.scope ?? '').split(' ').includes(SCOPE)) throw new Error('Calendar access was not granted');
  return body.refresh_token;
}

// Trades the saved refresh token for a short-lived access token. Returns null when Google no longer accepts it.
async function getAccessToken(refreshToken) {
  const res = await postForm(TOKEN_URL, {
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  });
  const body = await res.json().catch(() => ({}));
  if (body.error === 'invalid_grant') return null;
  if (!res.ok) throw new Error(`token refresh failed: ${body.error ?? res.status}`);
  return body.access_token;
}

// True when Google no longer accepts the token (including when it was already revoked).
async function revoke(token) {
  const res = await postForm(REVOKE_URL, { token });
  if (res.ok) return true;
  const body = await res.json().catch(() => ({}));
  return body.error === 'invalid_token';
}

// ---------- access for one user ----------

const userError = (message) => Object.assign(new Error(message), { userMessage: message });

// An access token for the user, or null when they have not connected Google.
async function accessTokenFor(userId) {
  const { rows } = await pool.query('SELECT refresh_token_encrypted FROM google_connections WHERE user_id = $1', [userId]);
  if (!rows.length) return null;
  const problem = configError();
  if (problem) throw userError(problem);

  const encrypted = rows[0].refresh_token_encrypted;
  let refreshToken;
  try {
    refreshToken = decrypt(encrypted, userId);
  } catch {
    throw userError('The saved Google connection can no longer be read. In Settings, disconnect Google and connect it again.');
  }
  const accessToken = await getAccessToken(refreshToken);
  if (!accessToken) {
    // Expired or removed at Google. Only that token's row goes, in case the user has just reconnected.
    await pool.query('DELETE FROM google_connections WHERE user_id = $1 AND refresh_token_encrypted = $2', [userId, encrypted]);
    throw userError('The Google connection has expired. Connect Google again in Settings.');
  }
  return accessToken;
}

function explain(e) {
  if (e.reason === 'accessNotConfigured') {
    return 'The Google Calendar API is turned off. Turn it on for this project in Google Cloud, wait a few minutes, then reload.';
  }
  if (e.status === 403) return 'Google did not allow this change. You may not be able to edit this event.';
  return 'Could not reach your Google Calendar. Please try again.';
}

// ---------- tasks -> Google Calendar ----------

// Makes the user's calendar match the tasks that have a due date. It compares everything with what
// was last sent, so a change that failed (Google unreachable, app closed) is sent the next time.
async function syncNow(userId) {
  const accessToken = await accessTokenFor(userId);
  if (!accessToken) return;
  const { rows: tasks } = await pool.query('SELECT id, title, description, due_date, done, created_at FROM tasks WHERE due_date IS NOT NULL ORDER BY id');
  const { rows: sent } = await pool.query('SELECT task_id, event_id, synced FROM task_google_events WHERE user_id = $1', [userId]);
  const sentByTask = new Map(sent.map((row) => [row.task_id, row]));

  // One event Google rejects must not hold up the others; anything wider (access, network) stops the run.
  let rejected;
  const attempt = async (action) => {
    try {
      await action();
    } catch (e) {
      if (![400, 404, 409, 410].includes(e.status)) throw e;
      rejected = e;
    }
  };

  for (const task of tasks) {
    const event = taskEvent(task);
    const synced = JSON.stringify(event);
    if (sentByTask.get(task.id)?.synced === synced) continue;
    const eventId = taskEventId(task);
    await attempt(async () => {
      await putTaskEvent(accessToken, eventId, event);
      await pool.query(
        `INSERT INTO task_google_events (user_id, task_id, event_id, synced) VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id, task_id) DO UPDATE SET event_id = EXCLUDED.event_id, synced = EXCLUDED.synced`,
        [userId, task.id, eventId, synced]
      );
    });
  }

  const dated = new Set(tasks.map((t) => t.id));
  for (const row of sent.filter((r) => !dated.has(r.task_id))) {
    await attempt(async () => {
      await deleteEvent(accessToken, row.event_id);
      await pool.query('DELETE FROM task_google_events WHERE user_id = $1 AND task_id = $2', [userId, row.task_id]);
    });
  }
  if (rejected) throw rejected;
}

const syncs = new Map(); // userId -> { running, again }
const syncErrors = new Map(); // userId -> message from the last sync, if it failed

// One sync at a time per user; changes made meanwhile cause one more run afterwards. Never throws.
async function syncUser(userId) {
  const active = syncs.get(userId);
  if (active) { active.again = true; return; }
  const state = { again: false };
  syncs.set(userId, state);
  try {
    do {
      state.again = false;
      await syncNow(userId);
    } while (state.again);
    syncErrors.delete(userId);
  } catch (e) {
    console.error(`Google sync: ${e.message}`);
    syncErrors.set(userId, e.userMessage ?? explain(e));
  } finally {
    syncs.delete(userId);
  }
}

// Tasks are shared, so every connected account's calendar is updated. Runs in the background.
export async function syncTasks() {
  try {
    const { rows } = await pool.query('SELECT user_id FROM google_connections');
    await Promise.all(rows.map((row) => syncUser(row.user_id)));
  } catch (e) {
    console.error(`Google sync: ${e.message}`);
  }
}

// ---------- sign-ins in progress ----------

const pending = new Map(); // state -> { userId, verifier, expiresAt }

// SameSite=Lax, because the session cookie (Strict) is not sent when Google redirects back here.
// It ties the callback to the browser that pressed Connect.
const stateCookie = (value, maxAgeSeconds) =>
  `${STATE_COOKIE}=${value}; Path=/auth/google; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;

// ---------- routes: /api/google/... (signed-in users only) ----------

export const googleRouter = express.Router();

googleRouter.get('/status', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('SELECT 1 FROM google_connections WHERE user_id = $1', [req.user.id]);
    res.json({ connected: rowCount > 0, syncError: syncErrors.get(req.user.id) ?? null });
  } catch (e) { next(e); }
});

// Runs a route that talks to Google Calendar and turns failures into messages for the page.
const calendarRoute = (handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (e) {
    console.error(`Google Calendar: ${e.message}`);
    res.status(e.userMessage ? 409 : 502).json({ error: e.userMessage ?? explain(e) });
  }
};

googleRouter.get('/events', calendarRoute(async (req, res) => {
  const from = new Date(req.query.from);
  const to = new Date(req.query.to);
  if (!(from < to)) return res.status(400).json({ error: 'from and to must be dates, with from first' });
  const accessToken = await accessTokenFor(req.user.id);
  if (!accessToken) return res.json({ connected: false, events: [] });
  syncUser(req.user.id); // catches up on anything that failed earlier
  res.json({ connected: true, events: await listEvents(accessToken, from.toISOString(), to.toISOString()) });
}));

const NOT_CONNECTED = { error: 'Google is not connected. Connect it in Settings.' };

googleRouter.patch('/events/:id', calendarRoute(async (req, res) => {
  const { allDay, start, end } = req.body;
  const title = String(req.body.title ?? '').trim();
  if (!title || title.length > 200) return res.status(400).json({ error: 'Title must be 1 to 200 characters' });
  const format = allDay ? /^\d{4}-\d{2}-\d{2}$/ : /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;
  const valid = [start, end].every((v) => typeof v === 'string' && format.test(v) && !Number.isNaN(Date.parse(v)));
  if (!valid || (allDay ? end <= start : end < start)) return res.status(400).json({ error: 'The end must be after the start' });
  const accessToken = await accessTokenFor(req.user.id);
  if (!accessToken) return res.status(409).json(NOT_CONNECTED);
  await updateEvent(accessToken, req.params.id, { title, allDay: Boolean(allDay), start, end });
  res.status(204).end();
}));

googleRouter.delete('/events/:id', calendarRoute(async (req, res) => {
  const accessToken = await accessTokenFor(req.user.id);
  if (!accessToken) return res.status(409).json(NOT_CONNECTED);
  await deleteEvent(accessToken, req.params.id);
  res.status(204).end();
}));

googleRouter.post('/connect', (req, res) => {
  const problem = configError();
  if (problem) return res.status(503).json({ error: problem });

  const now = Date.now();
  for (const [key, entry] of pending) if (entry.expiresAt <= now) pending.delete(key);

  const state = crypto.randomBytes(32).toString('base64url');
  const verifier = crypto.randomBytes(32).toString('base64url');
  pending.set(state, { userId: req.user.id, verifier, expiresAt: now + STATE_MINUTES * 60 * 1000 });

  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline', // asks for a refresh token
    prompt: 'consent', // without this Google sends the refresh token only the first time
    state,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  res.setHeader('Set-Cookie', stateCookie(state, STATE_MINUTES * 60));
  res.json({ url: url.href });
});

googleRouter.post('/disconnect', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM google_connections WHERE user_id = $1 RETURNING refresh_token_encrypted',
      [req.user.id]
    );
    syncErrors.delete(req.user.id);
    let revoked = true;
    if (rows.length) {
      try {
        revoked = await revoke(decrypt(rows[0].refresh_token_encrypted, req.user.id));
      } catch (e) {
        console.error(`Google disconnect: could not revoke access: ${e.message}`);
        revoked = false;
      }
    }
    res.json({ connected: false, revoked });
  } catch (e) { next(e); }
});

// ---------- GET /auth/google/callback: Google sends the browser here ----------

export async function googleCallback(req, res) {
  const finish = (result) => res.redirect(303, `${SETTINGS_URL}?google=${result}`);
  res.setHeader('Set-Cookie', stateCookie('', 0));
  try {
    const { state, code, error } = req.query;
    const entry = typeof state === 'string' && readCookie(req, STATE_COOKIE) === state ? pending.get(state) : undefined;
    if (!entry) return finish('expired');
    pending.delete(state); // each state works once
    if (entry.expiresAt <= Date.now()) return finish('expired');
    if (error === 'access_denied') return finish('denied');
    if (typeof code !== 'string') throw new Error(`Google returned: ${error ?? 'no code'}`);

    const refreshToken = await exchangeCode(code, entry.verifier);
    await pool.query(
      `INSERT INTO google_connections (user_id, refresh_token_encrypted) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE
       SET refresh_token_encrypted = EXCLUDED.refresh_token_encrypted, connected_at = now()`,
      [entry.userId, encrypt(refreshToken, entry.userId)]
    );
    // It may be a different Google account now, so every task is sent again.
    await pool.query('UPDATE task_google_events SET synced = NULL WHERE user_id = $1', [entry.userId]);
    syncErrors.delete(entry.userId);
    syncUser(entry.userId);
    finish('connected');
  } catch (e) {
    console.error(`Google connect: ${e.message}`);
    finish('error');
  }
}
