import crypto from 'node:crypto';
import express from 'express';
import { pool } from './db.js';
import { readCookie } from './auth.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SETTINGS_URL = 'http://localhost:3000/settings';
const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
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

async function listEvents(accessToken, from, to) {
  const events = [];
  let pageToken;
  do {
    const query = new URLSearchParams({
      timeMin: from, timeMax: to, singleEvents: 'true', orderBy: 'startTime', maxResults: '2500',
      fields: 'nextPageToken,items(id,summary,htmlLink,start,end)',
      ...(pageToken && { pageToken }),
    });
    const res = await fetch(`${EVENTS_URL}?${query}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const reason = body.error?.errors?.[0]?.reason ?? res.status;
      throw Object.assign(new Error(`calendar request failed: ${reason}`), { reason });
    }
    events.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken);

  return events.map((e) => ({
    id: e.id,
    title: e.summary || '(No title)',
    link: e.htmlLink,
    allDay: Boolean(e.start.date),
    start: e.start.date ?? e.start.dateTime,
    end: e.end.date ?? e.end.dateTime,
  }));
}

// True when Google no longer accepts the token (including when it was already revoked).
async function revoke(token) {
  const res = await postForm(REVOKE_URL, { token });
  if (res.ok) return true;
  const body = await res.json().catch(() => ({}));
  return body.error === 'invalid_token';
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
    res.json({ connected: rowCount > 0 });
  } catch (e) { next(e); }
});

googleRouter.get('/events', async (req, res, next) => {
  try {
    const from = new Date(req.query.from);
    const to = new Date(req.query.to);
    if (!(from < to)) return res.status(400).json({ error: 'from and to must be dates, with from first' });

    const { rows } = await pool.query('SELECT refresh_token_encrypted FROM google_connections WHERE user_id = $1', [req.user.id]);
    if (!rows.length) return res.json({ connected: false, events: [] });
    const problem = configError();
    if (problem) return res.status(503).json({ error: problem });

    let refreshToken;
    try {
      refreshToken = decrypt(rows[0].refresh_token_encrypted, req.user.id);
    } catch {
      return res.status(409).json({ error: 'The saved Google connection can no longer be read. In Settings, disconnect Google and connect it again.' });
    }

    try {
      const accessToken = await getAccessToken(refreshToken);
      if (!accessToken) {
        // Expired or removed at Google. Only that token's row goes, in case the user has just reconnected.
        await pool.query(
          'DELETE FROM google_connections WHERE user_id = $1 AND refresh_token_encrypted = $2',
          [req.user.id, rows[0].refresh_token_encrypted]
        );
        return res.status(409).json({ error: 'The Google connection has expired. Connect Google again in Settings.' });
      }
      res.json({ connected: true, events: await listEvents(accessToken, from.toISOString(), to.toISOString()) });
    } catch (e) {
      console.error(`Google events: ${e.message}`);
      const error = e.reason === 'accessNotConfigured'
        ? 'The Google Calendar API is turned off. Turn it on for this project in Google Cloud, wait a few minutes, then reload.'
        : 'Could not load your Google events. Please try again.';
      res.status(502).json({ error });
    }
  } catch (e) { next(e); }
});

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
    finish('connected');
  } catch (e) {
    console.error(`Google connect: ${e.message}`);
    finish('error');
  }
}
