import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { authRouter, requireAuth } from './auth.js';
import { googleCallback, googleRouter, syncTasks } from './google.js';

const app = express();
app.use(cors({ origin: 'http://localhost:3000' }));
app.use(express.json());

app.use('/api/auth', authRouter);
app.use('/api/tasks', requireAuth); // every task request needs a signed-in user
app.use('/api/google', requireAuth, googleRouter);
app.get('/auth/google/callback', googleCallback);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['todo', 'in_progress', 'done'];
const COLUMNS = 'id, title, due_date, done, status, category, description, progress';

// Checks the fields a client sent. Returns { values } (column name -> value) or { error }.
function readTaskFields(body, { requireTitle }) {
  const values = {};
  if (body.title !== undefined || requireTitle) {
    const title = String(body.title ?? '').trim();
    if (!title) return { error: 'Title is required' };
    if (title.length > 200) return { error: 'Title must be 200 characters or fewer' };
    values.title = title;
  }
  if (body.dueDate !== undefined) {
    const dueDate = body.dueDate || null;
    if (dueDate && !DATE_RE.test(dueDate)) return { error: 'Due date must be YYYY-MM-DD' };
    values.due_date = dueDate;
  }
  if (body.category !== undefined) values.category = String(body.category ?? '').trim().slice(0, 40);
  if (body.description !== undefined) values.description = String(body.description ?? '').trim().slice(0, 1000);
  if (body.progress !== undefined) {
    const p = Number(body.progress);
    if (!Number.isInteger(p) || p < 0 || p > 100) return { error: 'Progress must be a whole number from 0 to 100' };
    values.progress = p;
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) return { error: `Status must be one of: ${STATUSES.join(', ')}` };
    values.status = body.status;
  }
  if (body.done !== undefined) {
    if (typeof body.done !== 'boolean') return { error: 'done must be true or false' };
    values.done = body.done;
  }
  return { values };
}

// Keeps status, done and progress consistent: Completed means done and 100%.
function reconcile(values, current = { status: 'todo', progress: 0 }) {
  if (values.done !== undefined && values.status === undefined) {
    values.status = values.done ? 'done' : current.status === 'done' ? 'in_progress' : current.status;
  }
  if (values.status !== undefined) {
    values.done = values.status === 'done';
    const progress = values.progress ?? current.progress;
    if (values.status === 'done') values.progress = 100;
    else if (progress === 100) values.progress = values.status === 'todo' ? 0 : 90;
  }
  return values;
}

app.get('/api/tasks', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT ${COLUMNS} FROM tasks ORDER BY due_date NULLS LAST, id`);
    const openCount = rows.filter((t) => !t.done).length;
    res.json({ tasks: rows, openCount });
  } catch (e) { next(e); }
});

app.post('/api/tasks', async (req, res, next) => {
  try {
    const { values, error } = readTaskFields(req.body, { requireTitle: true });
    if (error) return res.status(400).json({ error });
    reconcile(values);
    const keys = Object.keys(values);
    const { rows } = await pool.query(
      `INSERT INTO tasks (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${COLUMNS}`,
      keys.map((k) => values[k])
    );
    syncTasks();
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

app.patch('/api/tasks/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { values, error } = readTaskFields(req.body, { requireTitle: false });
    if (error) return res.status(400).json({ error });
    if (!Object.keys(values).length) return res.status(400).json({ error: 'Nothing to update' });

    const current = await pool.query('SELECT status, progress FROM tasks WHERE id = $1', [id]);
    if (!current.rows.length) return res.status(404).json({ error: 'Task not found' });
    reconcile(values, current.rows[0]);

    const keys = Object.keys(values);
    const { rows } = await pool.query(
      `UPDATE tasks SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')} WHERE id = $${keys.length + 1} RETURNING ${COLUMNS}`,
      [...keys.map((k) => values[k]), id]
    );
    syncTasks();
    res.json(rows[0]);
  } catch (e) { next(e); }
});

app.delete('/api/tasks/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM tasks WHERE id = $1', [Number(req.params.id)]);
    if (!rowCount) return res.status(404).json({ error: 'Task not found' });
    syncTasks();
    res.status(204).end();
  } catch (e) { next(e); }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
  syncTasks(); // sends changes that could not be sent before the app last closed
});
