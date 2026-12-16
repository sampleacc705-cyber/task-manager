import 'dotenv/config';
import pg from 'pg';

// Return DATE columns as plain 'YYYY-MM-DD' strings, not JS Dates (avoids timezone shifts).
pg.types.setTypeParser(1082, (v) => v);

export const pool = new pg.Pool(); // reads PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD from .env
