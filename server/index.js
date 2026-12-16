import express from 'express';
import cors from 'cors';
import { pool } from './db.js';

const app = express();
app.use(cors({ origin: 'http://localhost:3000' }));
app.use(express.json());

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

app.get('/api/tasks', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, title, due_date, done FROM tasks ORDER BY done, due_date NULLS LAST, id'
    );
    const openCount = rows.filter((t) => !t.done).length;
    res.json({ tasks: rows, openCount });
  } catch (e) { next(e); }
});

app.post('/api/tasks', async (req, res, next) => {
  try {
    const title = String(req.body.title ?? '').trim();
    const dueDate = req.body.dueDate || null;
    if (!title) return res.status(400).json({ error: 'Title is required' });
    if (dueDate && !DATE_RE.test(dueDate)) return res.status(400).json({ error: 'Due date must be YYYY-MM-DD' });
    const { rows } = await pool.query(
      'INSERT INTO tasks (title, due_date) VALUES ($1, $2) RETURNING id, title, due_date, done',
      [title, dueDate]
    );
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

app.patch('/api/tasks/:id', async (req, res, next) => {
  try {
    if (typeof req.body.done !== 'boolean') return res.status(400).json({ error: 'done must be true or false' });
    const { rows } = await pool.query(
      'UPDATE tasks SET done = $1 WHERE id = $2 RETURNING id, title, due_date, done',
      [req.body.done, Number(req.params.id)]
    );
    if (!rows.length) return res.status(404).json({ error: 'Task not found' });
    res.json(rows[0]);
  } catch (e) { next(e); }
});

app.delete('/api/tasks/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM tasks WHERE id = $1', [Number(req.params.id)]);
    if (!rowCount) return res.status(404).json({ error: 'Task not found' });
    res.status(204).end();
  } catch (e) { next(e); }
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

const port = Number(process.env.PORT) || 4000;
app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
