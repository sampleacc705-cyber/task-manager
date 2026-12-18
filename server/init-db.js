import fs from 'node:fs';
import { pool } from './db.js';

const sql = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
try {
  await pool.query(sql);
  console.log('tasks table is ready');
} catch (err) {
  console.error(`\nCould not set up the tasks table: ${err.message}`);
  if (err.code === '42501') {
    // Adding the board's columns needs the table's owner (e.g. a table first made by the postgres user).
    console.error(
      'The database user in .env must own the tasks table. Run this once, then npm run dev again:\n' +
        `  sudo -u postgres psql -d ${process.env.PGDATABASE} -c "ALTER TABLE tasks OWNER TO ${process.env.PGUSER};"\n`
    );
  }
  process.exitCode = 1;
} finally {
  await pool.end();
}
