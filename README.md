# Task manager

Kanban-style task board. React (Vite) front end on http://localhost:3000, Express API on http://localhost:4000, PostgreSQL database `taskdb`.

## First-time setup

1. Create the database user and database (in `psql` as the `postgres` superuser):

   ```sql
   CREATE USER taskuser WITH PASSWORD 'pick-a-password';
   CREATE DATABASE taskdb OWNER taskuser;
   ```

2. Copy `.env.example` to `.env` and put that password in `PGPASSWORD`.
3. `npm install`

## Run

`npm run dev` creates the `tasks` table if it is missing (`server/schema.sql`), then starts the API on port 4000 and the front end on port 3000. Open http://localhost:3000.

## Signing in

The app opens on a sign-in page; nobody can see or change tasks without signing in (the API refuses task requests without a valid session).

Create an account (or set a new password for an existing one) in the project folder:

```bash
npm run set-password -- you@example.com
```

It asks for the password twice (at least 8 characters) without showing it. Setting a new password signs that account out everywhere. The **Forgot password?** link on the sign-in page explains the same command, because the app doesn't send emails.

- Passwords are stored as salted scrypt hashes; sessions last 7 days in an HttpOnly, SameSite=Strict cookie.
- After 5 wrong passwords for an email, that email is locked for 15 minutes.
- All signed-in accounts share the same tasks.

## Connecting Google Calendar

1. In `.env`, fill in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from the OAuth client (type: Web application) in Google Cloud. Its authorised redirect URI must be `http://localhost:4000/auth/google/callback`.
2. Make an encryption key and put it in `TOKEN_ENCRYPTION_KEY`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

3. Restart the app, open **Settings** and choose **Connect Google**.

- The only permission asked for is Google Calendar (`https://www.googleapis.com/auth/calendar`).
- Each account has its own connection. The refresh token is stored encrypted (AES-256-GCM) in `google_connections` and is never sent to the browser.
- **Disconnect** deletes the saved token and revokes it at Google.
- If `TOKEN_ENCRYPTION_KEY` changes, saved tokens can't be read any more: disconnect and connect again.

## Using the board

- **Columns:** Started, On Going, Completed. Drag a card to another column, or use its `…` menu (Move to …, Edit, Delete).
- **Create Task** (or a column's `+`) opens a form: title, category, due date, description, column and progress.
- **The round button on a card** ticks it done (moves it to Completed at 100%); clicking again moves it back to On Going.
- **Side panel:** completion ring, counts per column, the next deadline and how many tasks are overdue. The badge at the top shows how many are open.

Existing tasks keep their data: `npm run dev` adds the board's columns (status, category, description, progress) to the `tasks` table on start.

## Calendar, Sheets and Mail

- **Calendar** shows a month of task due dates, plus events from your main Google calendar once Google is connected in Settings. Click a day to add a task due then, or a task to edit it; click a Google event to edit it in Google Calendar. The Google Calendar API must be turned on for the project in Google Cloud.
- **Tasks in Google Calendar:** every task with a due date becomes an all-day event in the main calendar of each connected account, and is updated or deleted with the task. This goes one way: changing that event in Google does not change the task. Disconnecting leaves the events in Google.
- **Sheets** and **Mail** open Google Sheets and Gmail in a new tab. The app has no access to either.

## API

- `POST /api/auth/login` `{ email, password }` → sets the session cookie
- `POST /api/auth/logout`
- `GET /api/auth/me` → `{ user }` (`null` when signed out)

- `GET /api/google/status` → `{ connected, syncError }` (signed-in session needed for all `/api/google` routes)
- `GET /api/google/events?from=&to=` → `{ connected, events }`, from the main calendar
- `PATCH /api/google/events/:id` `{ title, allDay, start, end }` and `DELETE /api/google/events/:id`
- `POST /api/google/connect` → `{ url }`, Google's consent page
- `POST /api/google/disconnect` → `{ connected, revoked }`
- `GET /auth/google/callback` is where Google sends the browser back

All `/api/tasks` routes need a signed-in session (401 otherwise):

- `GET /api/tasks` → `{ tasks, openCount }`
- `POST /api/tasks` `{ title, dueDate?, category?, description?, status?, progress? }`
- `PATCH /api/tasks/:id` any of `{ title, dueDate, category, description, status, progress, done }`; status is `todo`, `in_progress` or `done`
- `DELETE /api/tasks/:id`
