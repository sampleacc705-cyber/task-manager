import crypto from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';
import { pool } from './db.js';

const scrypt = promisify(crypto.scrypt);
const SESSION_COOKIE = 'sid';
const SESSION_DAYS = 7;
const KEY_LENGTH = 64;
export const MIN_PASSWORD_LENGTH = 8;

// ---------- passwords ----------

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyPassword(password, stored) {
  const [scheme, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// Checked against when the email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = await hashPassword(crypto.randomBytes(16).toString('hex'));

export const normaliseEmail = (email) => String(email ?? '').trim().toLowerCase();

// ---------- sessions ----------

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

function sessionCookie(value, maxAgeSeconds) {
  // HttpOnly: page scripts can't read it. SameSite=Strict: other sites can't send it.
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}`;
}

async function startSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`,
    [sha256(token), userId]
  );
  res.setHeader('Set-Cookie', sessionCookie(token, SESSION_DAYS * 24 * 60 * 60));
}

async function userFromRequest(req) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  const { rows } = await pool.query(
    `SELECT u.id, u.email, NULLIF(u.name, '') AS name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [sha256(token)]
  );
  return rows[0] ?? null;
}

// Lets a request through only when it carries a valid session.
export async function requireAuth(req, res, next) {
  try {
    const user = await userFromRequest(req);
    if (!user) return res.status(401).json({ error: 'Please sign in' });
    req.user = user;
    next();
  } catch (e) { next(e); }
}

// ---------- failed sign-in limit ----------

// After 5 wrong passwords for one email, that email is locked for 15 minutes.
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const failures = new Map(); // email -> { count, lockedUntil }

function lockedFor(email) {
  const entry = failures.get(email);
  if (!entry?.lockedUntil) return 0;
  const left = entry.lockedUntil - Date.now();
  if (left <= 0) { failures.delete(email); return 0; }
  return left;
}

function recordFailure(email) {
  const entry = failures.get(email) ?? { count: 0, lockedUntil: 0 };
  entry.count += 1;
  if (entry.count >= MAX_FAILURES) entry.lockedUntil = Date.now() + LOCK_MS;
  failures.set(email, entry);
}

// ---------- routes: /api/auth/... ----------

export const authRouter = express.Router();

authRouter.post('/login', async (req, res, next) => {
  try {
    const email = normaliseEmail(req.body.email);
    const password = String(req.body.password ?? '');
    if (!email || !password) return res.status(400).json({ error: 'Enter your email and password' });

    const wait = lockedFor(email);
    if (wait) {
      return res.status(429).json({ error: `Too many attempts. Try again in ${Math.ceil(wait / 60000)} minutes.` });
    }

    const { rows } = await pool.query("SELECT id, email, NULLIF(name, '') AS name, password_hash FROM users WHERE email = $1", [email]);
    const user = rows[0];
    const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) {
      recordFailure(email);
      return res.status(401).json({ error: 'Email or password is incorrect' });
    }

    failures.delete(email);
    await pool.query('DELETE FROM sessions WHERE expires_at <= now()');
    await startSession(res, user.id);
    res.json({ user: { id: user.id, email: user.email, name: user.name } });
  } catch (e) { next(e); }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const token = readCookie(req, SESSION_COOKIE);
    if (token) await pool.query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
    res.setHeader('Set-Cookie', sessionCookie('', 0));
    res.status(204).end();
  } catch (e) { next(e); }
});

authRouter.get('/me', async (req, res, next) => {
  try {
    // Answers "not signed in" with user: null rather than an error; the page asks this on every visit.
    res.json({ user: await userFromRequest(req) });
  } catch (e) { next(e); }
});
