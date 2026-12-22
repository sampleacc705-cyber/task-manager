CREATE TABLE IF NOT EXISTS tasks (
  id         SERIAL PRIMARY KEY,
  title      TEXT NOT NULL CHECK (length(trim(title)) > 0),
  due_date   DATE,
  done       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Kanban board fields, added to an existing table without losing data.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS status      TEXT    NOT NULL DEFAULT 'todo';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS category    TEXT    NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS description TEXT    NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS progress    INTEGER NOT NULL DEFAULT 0;

-- Tasks ticked done before the board existed belong in the Completed column.
UPDATE tasks SET status = 'done', progress = 100 WHERE done AND status <> 'done';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_status_check') THEN
    ALTER TABLE tasks ADD CONSTRAINT tasks_status_check CHECK (status IN ('todo', 'in_progress', 'done'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_progress_check') THEN
    ALTER TABLE tasks ADD CONSTRAINT tasks_progress_check CHECK (progress BETWEEN 0 AND 100);
  END IF;
END $$;

-- Sign-in: accounts and their active sessions.
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,                  -- SHA-256 of the cookie value; the cookie itself is never stored
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);

-- Google Calendar: one connection per account.
CREATE TABLE IF NOT EXISTS google_connections (
  user_id                 INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  refresh_token_encrypted TEXT NOT NULL,         -- AES-256-GCM; the key is TOKEN_ENCRYPTION_KEY in .env
  connected_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Which Google event shows which task, per connected account. A row outlives its task
-- until the event has been deleted at Google, so task_id is not a foreign key.
CREATE TABLE IF NOT EXISTS task_google_events (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id  INTEGER NOT NULL,
  event_id TEXT NOT NULL,
  synced   TEXT,                                 -- the event as last sent; NULL: send it again
  PRIMARY KEY (user_id, task_id)
);
