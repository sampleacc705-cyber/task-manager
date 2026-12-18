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

## Using the board

- **Columns:** Started, On Going, Completed. Drag a card to another column, or use its `…` menu (Move to …, Edit, Delete).
- **Create Task** (or a column's `+`) opens a form: title, category, due date, description, column and progress.
- **The round button on a card** ticks it done (moves it to Completed at 100%); clicking again moves it back to On Going.
- **Side panel:** completion ring, counts per column, the next deadline and how many tasks are overdue. The badge at the top shows how many are open.

Existing tasks keep their data: `npm run dev` adds the board's columns (status, category, description, progress) to the `tasks` table on start.

## API

- `GET /api/tasks` → `{ tasks, openCount }`
- `POST /api/tasks` `{ title, dueDate?, category?, description?, status?, progress? }`
- `PATCH /api/tasks/:id` any of `{ title, dueDate, category, description, status, progress, done }`; status is `todo`, `in_progress` or `done`
- `DELETE /api/tasks/:id`
