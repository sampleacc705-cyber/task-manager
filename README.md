# ForgeMind CRM and task manager

Sales CRM for ForgeMind's courses (Applied AI with Claude in Tamil, AI Automation Mastery, Applied Cloud Automations) plus a kanban task board. React (Vite) front end on http://localhost:3000, Express API on http://localhost:4000, PostgreSQL database `taskdb`.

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
npm run set-password -- you@example.com "Your Name"
```

It asks for the password twice (at least 8 characters) without showing it. Setting a new password signs that account out everywhere. The **Forgot password?** link on the sign-in page explains the same command, because the app doesn't send emails.

- Passwords are stored as salted scrypt hashes; sessions last 7 days in an HttpOnly, SameSite=Strict cookie.
- After 5 wrong passwords for an email, that email is locked for 15 minutes.
- All signed-in accounts share the same leads and tasks. Give each salesperson their own account so leads can be assigned to them; the name is what the app shows as the owner.

## The CRM

It follows the ForgeMind lead-data standard: the same fields, allowed values and rules for every lead.

- **Dashboard:** open leads, follow-ups due today and overdue, enrolments, revenue collected and still to collect, median first-reply time, one card per course, and leads by stage, temperature, source, role, lost reason and objection. The Owners table shows each salesperson's open and overdue leads.
- **Leads:** a pipeline (New → Contacted → Webinar registered → Attended → Payment pending → Enrolled, with Lost hidden behind "Show lost") or a table. Filter by course, owner, temperature, source, or "Needs follow-up". Drag a card to change its stage; dropping it on Lost asks for the lost reason.
- **Lead page:** contact, profile, source, stage and follow-up, and webinar fields; which courses they're interested in; a warning when one of the 5 essentials is missing (source, stage, temperature, owner, next follow-up). Buttons open WhatsApp (wa.me) or call the number.
- **Chats & calls:** log every WhatsApp message, call, DM, email or note, incoming or outgoing, with the next follow-up date. The app doesn't connect to WhatsApp: you copy the important lines in yourself.
- **Enrolments:** per course: price, payment status, amount paid, instalments, method, failed attempts, and the onboarding checklist.
- **Follow-ups:** overdue, today, no date, next 7 days; Hot leads first; Everyone or Mine.
- **Daily check:** leads with no owner, no or overdue follow-up, Hot leads with no reply in the last hour, enrolled with no payment recorded, failed or part payments not in Track C, missing source or unknown ad platform, and lost with no reason. Grouped by owner.
- **Courses:** edit names and default prices, add courses, or mark one inactive.

Rules the app applies by itself:

- WhatsApp numbers must start with `+` and the country code, and each number can belong to only one lead.
- A new lead's owner is whoever creates it, unless you pick someone else.
- Logging an outgoing message moves a New lead to Contacted.
- Lost needs a lost reason; moving a lead out of Lost clears it.
- An enrolment marked Paid or Part-paid moves the lead to Enrolled.
- A failed payment attempt or a part payment makes the lead Hot and puts it in Track C.
- The amount paid can't be more than the price.

## Using the board

- **Columns:** Started, On Going, Completed. Drag a card to another column, or use its `…` menu (Move to …, Edit, Delete).
- **Create Task** (or a column's `+`) opens a form: title, category, due date, description, column and progress.
- **The round button on a card** ticks it done (moves it to Completed at 100%); clicking again moves it back to On Going.
- **Side panel:** completion ring, counts per column, the next deadline and how many tasks are overdue. The badge at the top shows how many are open.

Existing tasks keep their data: `npm run dev` (or `npm run db:init`) creates the CRM tables and adds the board's columns (status, category, description, progress) to the `tasks` table on start.

## API

All `/api/crm` routes need a signed-in session: `leads`, `leads/:id/touches`, `leads/:id/enrollments`, `enrollments/:id`, `touches/:id`, `courses`, `users`, `checks` and `reports`. See `server/crm.js`; the field rules are in `shared/crm.js`.

- `POST /api/auth/login` `{ email, password }` → sets the session cookie
- `POST /api/auth/logout`
- `GET /api/auth/me` → `{ user }` (`null` when signed out)

All `/api/tasks` routes need a signed-in session (401 otherwise):

- `GET /api/tasks` → `{ tasks, openCount }`
- `POST /api/tasks` `{ title, dueDate?, category?, description?, status?, progress? }`
- `PATCH /api/tasks/:id` any of `{ title, dueDate, category, description, status, progress, done }`; status is `todo`, `in_progress` or `done`
- `DELETE /api/tasks/:id`
