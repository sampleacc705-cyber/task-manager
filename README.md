# Task manager

React (Vite) front end on http://localhost:3000, Express API on http://localhost:4000, PostgreSQL database `taskdb`.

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

## API

- `GET /api/tasks` → `{ tasks, openCount }`
- `POST /api/tasks` `{ title, dueDate? }`
- `PATCH /api/tasks/:id` `{ done }`
- `DELETE /api/tasks/:id`
