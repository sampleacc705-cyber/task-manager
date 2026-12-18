// Creates an account, or sets a new password for an existing one.
//   npm run set-password -- you@example.com
//   npm run set-password -- you@example.com "Display name"   (name shown as lead owner)
import readline from 'node:readline';
import { pool } from './db.js';
import { hashPassword, MIN_PASSWORD_LENGTH, normaliseEmail } from './auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// One prompt reader for both questions; what is typed is not shown.
function hiddenPrompt() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  let muted = false;
  rl._writeToOutput = (text) => { if (!muted) process.stdout.write(text); };
  const lines = [];
  const waiting = [];
  rl.on('line', (line) => (waiting.length ? waiting.shift()(line) : lines.push(line)));
  rl.on('close', () => waiting.splice(0).forEach((resolve) => resolve('')));
  return {
    ask(question) {
      muted = false;
      process.stdout.write(question);
      muted = true;
      return new Promise((resolve) => {
        const done = (answer) => { process.stdout.write('\n'); resolve(answer); };
        lines.length ? done(lines.shift()) : waiting.push(done);
      });
    },
    close: () => rl.close(),
  };
}

async function main() {
  const email = normaliseEmail(process.argv[2]);
  if (!EMAIL_RE.test(email)) {
    console.error('Usage: npm run set-password -- you@example.com ["Display name"]');
    return 1;
  }

  const prompt = hiddenPrompt();
  const password = await prompt.ask(`New password for ${email}: `);
  const again = password.length >= MIN_PASSWORD_LENGTH ? await prompt.ask('Type it again: ') : '';
  prompt.close();
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`The password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
    return 1;
  }
  if (again !== password) {
    console.error('The two passwords do not match. Nothing was changed.');
    return 1;
  }

  const name = String(process.argv[3] ?? '').trim().slice(0, 80);
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash,
       name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE users.name END
     RETURNING id, (xmax = 0) AS created`,
    [email, await hashPassword(password), name]
  );
  // A new password signs the account out everywhere.
  await pool.query('DELETE FROM sessions WHERE user_id = $1', [rows[0].id]);
  console.log(rows[0].created ? `Account created for ${email}. You can sign in now.` : `Password changed for ${email}.`);
  return 0;
}

try {
  process.exitCode = await main();
} catch (err) {
  console.error(`Could not set the password: ${err.message}`);
  if (/relation "users" does not exist/.test(err.message)) console.error('Run npm run db:init (or npm run dev) once first.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
