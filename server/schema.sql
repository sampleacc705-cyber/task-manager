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

-- ---------------------------------------------------------------- Sales CRM
ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS courses (
  id            SERIAL PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE,
  short_name    TEXT NOT NULL DEFAULT '',
  default_price INTEGER NOT NULL DEFAULT 0 CHECK (default_price >= 0),
  active        BOOLEAN NOT NULL DEFAULT TRUE
);
INSERT INTO courses (name, short_name, default_price) VALUES
  ('Applied AI with Claude in Tamil', 'Applied AI', 5499),
  ('AI Automation Mastery', 'Mastery', 29499),
  ('Applied Cloud Automations', 'Cloud', 2000)
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS leads (
  id                 SERIAL PRIMARY KEY,
  -- contact
  name               TEXT NOT NULL CHECK (length(trim(name)) > 0),
  phone              TEXT NOT NULL UNIQUE,
  email              TEXT,
  city               TEXT,
  country            TEXT,
  language           TEXT,
  -- profile
  role               TEXT,
  age                INTEGER,
  goal               TEXT,
  hours_per_week     TEXT,
  ai_tools           TEXT[] NOT NULL DEFAULT '{}',
  used_claude        TEXT,
  claude_plan        TEXT,
  -- source
  channel            TEXT,
  platform           TEXT,
  campaign_id        TEXT,
  ad_code            TEXT,
  wa_number          TEXT,
  how_found          TEXT,
  referred_by        TEXT,
  -- stage and follow-up
  stage              TEXT NOT NULL DEFAULT 'New',
  temperature        TEXT,
  lost_reason        TEXT,
  owner_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  next_follow_up     DATE,
  track              TEXT,
  track_day          TEXT,
  main_objection     TEXT,
  arrived_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- webinar
  webinar_registered BOOLEAN NOT NULL DEFAULT FALSE,
  webinar_slot       TIMESTAMPTZ,
  webinar_attended   BOOLEAN NOT NULL DEFAULT FALSE,
  webinar_pct        INTEGER CHECK (webinar_pct BETWEEN 0 AND 100),
  webinar_question   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leads_owner_idx ON leads (owner_id);
CREATE INDEX IF NOT EXISTS leads_follow_up_idx ON leads (next_follow_up);

-- Which courses a lead is interested in (one person, one record, many courses).
CREATE TABLE IF NOT EXISTS lead_courses (
  lead_id   INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (lead_id, course_id)
);

-- Every message and call: the chat history of a lead.
CREATE TABLE IF NOT EXISTS touches (
  id         SERIAL PRIMARY KEY,
  lead_id    INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  channel    TEXT NOT NULL,
  direction  TEXT NOT NULL,
  body       TEXT NOT NULL CHECK (length(trim(body)) > 0),
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS touches_lead_idx ON touches (lead_id, at);

-- A purchase of a course: payment and onboarding.
CREATE TABLE IF NOT EXISTS enrollments (
  id                  SERIAL PRIMARY KEY,
  lead_id             INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  course_id           INTEGER NOT NULL REFERENCES courses(id),
  price               INTEGER NOT NULL CHECK (price >= 0),
  payment_status      TEXT NOT NULL,
  amount_paid         INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  payment_method      TEXT,
  instalments_planned INTEGER,
  instalments_paid    INTEGER,
  failed_attempts     INTEGER NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  batch               TEXT,
  ob_student_form     BOOLEAN NOT NULL DEFAULT FALSE,
  ob_batch_assigned   BOOLEAN NOT NULL DEFAULT FALSE,
  ob_group_added      BOOLEAN NOT NULL DEFAULT FALSE,
  ob_access_given     BOOLEAN NOT NULL DEFAULT FALSE,
  ob_reminder_sent    BOOLEAN NOT NULL DEFAULT FALSE,
  ob_gst_invoice      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (lead_id, course_id)
);
