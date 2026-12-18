import express from 'express';
import { pool } from './db.js';
import {
  DIRECTIONS, EMAIL_RE, ENROLLMENT_FIELDS, LEAD_FIELDS, OPEN_STAGES, PHONE_RE, TOUCH_CHANNELS, normalisePhone,
} from '../shared/crm.js';

export const crmRouter = express.Router();

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const bad = (message) => ({ error: message });

// Checks one field's value against its definition. Returns { value } or { error }.
function readValue(field, raw) {
  const empty = raw === undefined || raw === null || (typeof raw === 'string' && raw.trim() === '');
  if (field.type === 'bool') {
    if (empty) return { value: false };
    if (typeof raw !== 'boolean') return bad(`${field.label} must be true or false`);
    return { value: raw };
  }
  if (field.type === 'multi') {
    const list = Array.isArray(raw) ? raw : [];
    if (!list.every((v) => field.options.includes(v))) return bad(`${field.label} has a value that isn't allowed`);
    return { value: [...new Set(list)] };
  }
  if (empty) return field.required ? bad(`${field.label} is required`) : { value: null };

  switch (field.type) {
    case 'text':
    case 'textarea': {
      const v = String(raw).trim();
      if (field.max && v.length > field.max) return bad(`${field.label} must be ${field.max} characters or fewer`);
      return { value: v };
    }
    case 'email': {
      const v = String(raw).trim().toLowerCase();
      return EMAIL_RE.test(v) ? { value: v } : bad(`${field.label} doesn't look like an email address`);
    }
    case 'phone': {
      const v = normalisePhone(raw);
      return PHONE_RE.test(v) ? { value: v } : bad(`${field.label} must start with + and the country code, e.g. +919876543210`);
    }
    case 'number':
    case 'owner':
    case 'course': {
      const v = Number(raw);
      if (!Number.isInteger(v)) return bad(`${field.label} must be a whole number`);
      if ((field.min !== undefined && v < field.min) || (field.max !== undefined && v > field.max)) {
        return bad(`${field.label} must be between ${field.min} and ${field.max}`);
      }
      return { value: v };
    }
    case 'date':
      return DATE_RE.test(raw) ? { value: raw } : bad(`${field.label} must be a date (YYYY-MM-DD)`);
    case 'datetime': {
      const d = new Date(raw);
      return Number.isNaN(d.getTime()) ? bad(`${field.label} must be a date and time`) : { value: d.toISOString() };
    }
    case 'select':
      return field.options.includes(raw) ? { value: raw } : bad(`${field.label}: "${raw}" isn't one of the allowed values`);
    default:
      return bad(`Unknown field ${field.key}`);
  }
}

// Reads the given fields from a request body. partial: only the keys present.
function readFields(body, fields, { partial }) {
  const values = {};
  for (const field of fields) {
    if (partial && !(field.key in body)) continue;
    const { value, error } = readValue(field, body[field.key]);
    if (error) return { error };
    values[field.key] = value;
  }
  return { values };
}

const insertSql = (table, values) => {
  const keys = Object.keys(values);
  return [
    `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
    keys.map((k) => values[k]),
  ];
};
const updateSql = (table, values, id) => {
  const keys = Object.keys(values);
  return [
    `UPDATE ${table} SET ${keys.map((k, i) => `${k} = $${i + 1}`).join(', ')} WHERE id = $${keys.length + 1}`,
    [...keys.map((k) => values[k]), id],
  ];
};

async function checkReferences(values) {
  if (values.owner_id != null) {
    const { rowCount } = await pool.query('SELECT 1 FROM users WHERE id = $1', [values.owner_id]);
    if (!rowCount) return 'That owner does not exist';
  }
  if (values.course_id != null) {
    const { rowCount } = await pool.query('SELECT 1 FROM courses WHERE id = $1', [values.course_id]);
    if (!rowCount) return 'That course does not exist';
  }
  return null;
}

async function readCourseIds(raw) {
  if (raw === undefined) return { ids: undefined };
  if (!Array.isArray(raw) || !raw.every(Number.isInteger)) return bad('Courses must be a list of course ids');
  const ids = [...new Set(raw)];
  if (ids.length) {
    const { rows } = await pool.query('SELECT id FROM courses WHERE id = ANY($1)', [ids]);
    if (rows.length !== ids.length) return bad('One of the courses does not exist');
  }
  return { ids };
}

async function saveCourses(client, leadId, ids) {
  if (ids === undefined) return;
  await client.query('DELETE FROM lead_courses WHERE lead_id = $1', [leadId]);
  for (const id of ids) await client.query('INSERT INTO lead_courses (lead_id, course_id) VALUES ($1, $2)', [leadId, id]);
}

// Runs fn inside one transaction.
async function inTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

const duplicatePhone = (e) => e.code === '23505' && /phone/.test(e.constraint ?? '');

// ---------------------------------------------------------------- leads

const LEAD_LIST_SQL = `
  SELECT l.*,
         u.email AS owner_email, NULLIF(u.name, '') AS owner_name,
         COALESCE((SELECT array_agg(course_id ORDER BY course_id) FROM lead_courses c WHERE c.lead_id = l.id), '{}') AS course_ids,
         COALESCE((SELECT array_agg(course_id ORDER BY course_id) FROM enrollments e WHERE e.lead_id = l.id), '{}') AS enrolled_course_ids,
         (SELECT max(at) FROM touches t WHERE t.lead_id = l.id) AS last_touch_at,
         (SELECT max(at) FROM touches t WHERE t.lead_id = l.id AND t.direction = 'Outgoing') AS last_outgoing_at,
         (SELECT min(at) FROM touches t WHERE t.lead_id = l.id AND t.direction = 'Outgoing') AS first_reply_at,
         (SELECT count(*)::int FROM touches t WHERE t.lead_id = l.id) AS touch_count
  FROM leads l LEFT JOIN users u ON u.id = l.owner_id`;

crmRouter.get('/leads', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(`${LEAD_LIST_SQL} ORDER BY l.next_follow_up NULLS LAST, l.arrived_at DESC`);
    res.json({ leads: rows });
  } catch (e) { next(e); }
});

crmRouter.get('/leads/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { rows } = await pool.query(`${LEAD_LIST_SQL} WHERE l.id = $1`, [id]);
    if (!rows.length) return res.status(404).json({ error: 'Lead not found' });
    const touches = await pool.query(
      `SELECT t.*, u.email AS user_email, NULLIF(u.name, '') AS user_name
       FROM touches t LEFT JOIN users u ON u.id = t.user_id WHERE t.lead_id = $1 ORDER BY t.at DESC, t.id DESC`,
      [id]
    );
    const enrollments = await pool.query(
      `SELECT e.*, c.name AS course_name FROM enrollments e JOIN courses c ON c.id = e.course_id
       WHERE e.lead_id = $1 ORDER BY e.created_at`,
      [id]
    );
    res.json({ lead: rows[0], touches: touches.rows, enrollments: enrollments.rows });
  } catch (e) { next(e); }
});

// Applies the standard's rules to a lead's stage fields.
function leadRules(values, current = {}) {
  const stage = values.stage ?? current.stage;
  const lostReason = 'lost_reason' in values ? values.lost_reason : current.lost_reason;
  if (stage === 'Lost' && !lostReason) return 'Choose a lost reason when the stage is Lost';
  if (stage !== 'Lost' && 'stage' in values) values.lost_reason = null;
  return null;
}

crmRouter.post('/leads', async (req, res, next) => {
  try {
    const { values, error } = readFields(req.body, LEAD_FIELDS, { partial: true });
    if (error) return res.status(400).json({ error });
    for (const f of LEAD_FIELDS.filter((f) => f.required)) {
      if (values[f.key] == null) {
        if (f.key === 'stage') values.stage = 'New';
        else return res.status(400).json(bad(`${f.label} is required`));
      }
    }
    if (values.owner_id === undefined) values.owner_id = req.user.id; // every lead gets an owner
    if (values.arrived_at == null) delete values.arrived_at;
    const ruleError = leadRules(values) ?? (await checkReferences(values));
    if (ruleError) return res.status(400).json(bad(ruleError));
    const courses = await readCourseIds(req.body.courses);
    if (courses.error) return res.status(400).json(courses);

    const id = await inTransaction(async (client) => {
      const { rows } = await client.query(...insertSql('leads', values));
      await saveCourses(client, rows[0].id, courses.ids ?? []);
      return rows[0].id;
    });
    res.status(201).json({ id });
  } catch (e) {
    if (duplicatePhone(e)) return res.status(409).json(bad('A lead with this WhatsApp number already exists'));
    next(e);
  }
});

crmRouter.patch('/leads/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const current = await pool.query('SELECT stage, lost_reason FROM leads WHERE id = $1', [id]);
    if (!current.rows.length) return res.status(404).json({ error: 'Lead not found' });
    const { values, error } = readFields(req.body, LEAD_FIELDS, { partial: true });
    if (error) return res.status(400).json({ error });
    if (values.arrived_at === null) delete values.arrived_at;
    const ruleError = leadRules(values, current.rows[0]) ?? (await checkReferences(values));
    if (ruleError) return res.status(400).json(bad(ruleError));
    const courses = await readCourseIds(req.body.courses);
    if (courses.error) return res.status(400).json(courses);
    if (!Object.keys(values).length && courses.ids === undefined) return res.status(400).json(bad('Nothing to update'));

    await inTransaction(async (client) => {
      values.updated_at = new Date().toISOString();
      await client.query(...updateSql('leads', values, id));
      await saveCourses(client, id, courses.ids);
    });
    res.json({ id });
  } catch (e) {
    if (duplicatePhone(e)) return res.status(409).json(bad('A lead with this WhatsApp number already exists'));
    next(e);
  }
});

crmRouter.delete('/leads/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM leads WHERE id = $1', [Number(req.params.id)]);
    if (!rowCount) return res.status(404).json({ error: 'Lead not found' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------- touches (chat and call log)

const TOUCH_FIELDS = [
  { key: 'channel', label: 'Channel', type: 'select', options: TOUCH_CHANNELS, required: true },
  { key: 'direction', label: 'Direction', type: 'select', options: DIRECTIONS, required: true },
  { key: 'body', label: 'Message or note', type: 'textarea', max: 4000, required: true },
  { key: 'at', label: 'Time', type: 'datetime' },
];
const NEXT_FOLLOW_UP = LEAD_FIELDS.find((f) => f.key === 'next_follow_up');

crmRouter.post('/leads/:id/touches', async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    const lead = await pool.query('SELECT stage FROM leads WHERE id = $1', [leadId]);
    if (!lead.rows.length) return res.status(404).json({ error: 'Lead not found' });
    const { values, error } = readFields(req.body, TOUCH_FIELDS, { partial: false });
    if (error) return res.status(400).json({ error });
    if (values.at === null) delete values.at;
    let nextFollowUp;
    if ('next_follow_up' in req.body) {
      const r = readValue(NEXT_FOLLOW_UP, req.body.next_follow_up);
      if (r.error) return res.status(400).json(r);
      nextFollowUp = r.value;
    }

    await inTransaction(async (client) => {
      await client.query(...insertSql('touches', { ...values, lead_id: leadId, user_id: req.user.id }));
      const changes = { updated_at: new Date().toISOString() };
      // Our first reply moves a New lead to Contacted.
      if (values.direction === 'Outgoing' && lead.rows[0].stage === 'New') changes.stage = 'Contacted';
      if (nextFollowUp !== undefined) changes.next_follow_up = nextFollowUp;
      await client.query(...updateSql('leads', changes, leadId));
    });
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
});

crmRouter.delete('/touches/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM touches WHERE id = $1', [Number(req.params.id)]);
    if (!rowCount) return res.status(404).json({ error: 'Entry not found' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------- enrollments (payment + onboarding)

// When someone pays: Enrolled. A failed attempt or a part payment: Hot and Track C.
async function applyPaymentRules(client, leadId, e) {
  const changes = {};
  if (e.payment_status === 'Paid' || e.payment_status === 'Part-paid') {
    changes.stage = 'Enrolled';
    changes.lost_reason = null;
  }
  if (e.failed_attempts > 0 || e.payment_status === 'Part-paid') {
    changes.temperature = 'Hot';
    changes.track = 'C';
  }
  if (Object.keys(changes).length) {
    changes.updated_at = new Date().toISOString();
    await client.query(...updateSql('leads', changes, leadId));
  }
}

function enrollmentRules(values) {
  if (values.payment_status === 'Paid' && !values.amount_paid) values.amount_paid = values.price;
  if (values.amount_paid == null) values.amount_paid = 0;
  if (values.failed_attempts == null) values.failed_attempts = 0;
  if (values.amount_paid > values.price) return 'Amount paid is more than the price';
  if (values.instalments_paid != null && values.instalments_planned != null && values.instalments_paid > values.instalments_planned) {
    return 'Instalments paid is more than planned';
  }
  return null;
}

crmRouter.post('/leads/:id/enrollments', async (req, res, next) => {
  try {
    const leadId = Number(req.params.id);
    const lead = await pool.query('SELECT 1 FROM leads WHERE id = $1', [leadId]);
    if (!lead.rowCount) return res.status(404).json({ error: 'Lead not found' });
    const { values, error } = readFields(req.body, ENROLLMENT_FIELDS, { partial: false });
    if (error) return res.status(400).json({ error });
    const ruleError = enrollmentRules(values) ?? (await checkReferences(values));
    if (ruleError) return res.status(400).json(bad(ruleError));

    await inTransaction(async (client) => {
      await client.query(...insertSql('enrollments', { ...values, lead_id: leadId }));
      await client.query('INSERT INTO lead_courses (lead_id, course_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [leadId, values.course_id]);
      await applyPaymentRules(client, leadId, values);
    });
    res.status(201).json({ ok: true });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json(bad('This lead already has an enrolment for that course'));
    next(e);
  }
});

crmRouter.patch('/enrollments/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const current = await pool.query('SELECT * FROM enrollments WHERE id = $1', [id]);
    if (!current.rows.length) return res.status(404).json({ error: 'Enrolment not found' });
    const { values, error } = readFields(req.body, ENROLLMENT_FIELDS, { partial: true });
    if (error) return res.status(400).json({ error });
    const merged = { ...current.rows[0], ...values };
    const ruleError = enrollmentRules(merged) ?? (await checkReferences(values));
    if (ruleError) return res.status(400).json(bad(ruleError));
    for (const k of ['amount_paid', 'failed_attempts']) if (k in values || merged[k] !== current.rows[0][k]) values[k] = merged[k];
    if (!Object.keys(values).length) return res.status(400).json(bad('Nothing to update'));

    await inTransaction(async (client) => {
      await client.query(...updateSql('enrollments', values, id));
      await applyPaymentRules(client, merged.lead_id, merged);
    });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json(bad('This lead already has an enrolment for that course'));
    next(e);
  }
});

crmRouter.delete('/enrollments/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM enrollments WHERE id = $1', [Number(req.params.id)]);
    if (!rowCount) return res.status(404).json({ error: 'Enrolment not found' });
    res.status(204).end();
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------- courses and owners

const COURSE_FIELDS = [
  { key: 'name', label: 'Course name', type: 'text', max: 120, required: true },
  { key: 'short_name', label: 'Short name', type: 'text', max: 30 },
  { key: 'default_price', label: 'Default price', type: 'number', min: 0, max: 1000000, required: true },
  { key: 'active', label: 'Active', type: 'bool' },
];

crmRouter.get('/courses', async (_req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM courses ORDER BY id');
    res.json({ courses: rows });
  } catch (e) { next(e); }
});

crmRouter.post('/courses', async (req, res, next) => {
  try {
    const { values, error } = readFields(req.body, COURSE_FIELDS, { partial: false });
    if (error) return res.status(400).json({ error });
    if (!('active' in req.body)) values.active = true;
    values.short_name ??= '';
    const { rows } = await pool.query(...insertSql('courses', values));
    res.status(201).json({ id: rows[0].id });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json(bad('A course with this name already exists'));
    next(e);
  }
});

crmRouter.patch('/courses/:id', async (req, res, next) => {
  try {
    const { values, error } = readFields(req.body, COURSE_FIELDS, { partial: true });
    if (error) return res.status(400).json({ error });
    if ('short_name' in values) values.short_name ??= '';
    if (!Object.keys(values).length) return res.status(400).json(bad('Nothing to update'));
    const { rowCount } = await pool.query(...updateSql('courses', values, Number(req.params.id)));
    if (!rowCount) return res.status(404).json({ error: 'Course not found' });
    res.json({ ok: true });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json(bad('A course with this name already exists'));
    next(e);
  }
});

crmRouter.get('/users', async (_req, res, next) => {
  try {
    const { rows } = await pool.query("SELECT id, email, NULLIF(name, '') AS name FROM users ORDER BY email");
    res.json({ users: rows });
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------- daily data check

// today comes from the browser (the team's local date); falls back to the server's date.
const todayFrom = (req) => (DATE_RE.test(req.query.today ?? '') ? req.query.today : new Date().toISOString().slice(0, 10));

crmRouter.get('/checks', async (req, res, next) => {
  try {
    const today = todayFrom(req);
    const { rows: leads } = await pool.query(LEAD_LIST_SQL);
    const { rows: enrollments } = await pool.query(
      `SELECT e.*, c.name AS course_name, l.name AS lead_name, l.track, l.owner_id
       FROM enrollments e JOIN courses c ON c.id = e.course_id JOIN leads l ON l.id = e.lead_id`
    );
    const isOpen = (l) => OPEN_STAGES.includes(l.stage);
    const hourAgo = Date.now() - 60 * 60 * 1000;
    const brief = (l) => ({ id: l.id, name: l.name, owner_id: l.owner_id, stage: l.stage, temperature: l.temperature, next_follow_up: l.next_follow_up });

    const checks = [
      { key: 'no_owner', title: 'Leads with no owner', items: leads.filter((l) => !l.owner_id).map(brief) },
      {
        key: 'follow_up',
        title: 'Open leads with no next follow-up, or overdue',
        items: leads.filter((l) => isOpen(l) && (!l.next_follow_up || l.next_follow_up < today))
          .map((l) => ({ ...brief(l), detail: l.next_follow_up ? `Overdue since ${l.next_follow_up}` : 'No follow-up date' })),
      },
      {
        key: 'hot_no_reply',
        title: 'Hot leads with no reply in the last hour',
        items: leads.filter((l) => isOpen(l) && l.temperature === 'Hot' && (!l.last_outgoing_at || new Date(l.last_outgoing_at).getTime() < hourAgo))
          .map((l) => ({ ...brief(l), detail: l.last_outgoing_at ? 'Last reply over an hour ago' : 'Never replied' })),
      },
      {
        key: 'enrolled_no_payment',
        title: 'Enrolled leads with no product or payment recorded',
        items: leads.filter((l) => l.stage === 'Enrolled' && l.enrolled_course_ids.length === 0).map(brief),
      },
      {
        key: 'payment_not_track_c',
        title: 'Failed or part payments not in Track C',
        items: enrollments.filter((e) => (e.failed_attempts > 0 || e.payment_status === 'Part-paid') && e.track !== 'C')
          .map((e) => ({ id: e.lead_id, name: e.lead_name, owner_id: e.owner_id, detail: `${e.course_name}: ${e.payment_status}, ${e.failed_attempts} failed` })),
      },
      {
        key: 'source',
        title: 'Leads with no source, or ad leads with platform unknown',
        items: leads.filter((l) => !l.channel || (l.channel === 'Meta ad' && (!l.platform || l.platform === 'Unknown')))
          .map((l) => ({ ...brief(l), detail: l.channel ? 'Meta ad: platform unknown' : 'No source' })),
      },
      {
        key: 'lost_no_reason',
        title: 'Lost leads with no lost reason',
        items: leads.filter((l) => l.stage === 'Lost' && !l.lost_reason).map(brief),
      },
    ];
    res.json({ today, checks });
  } catch (e) { next(e); }
});

// ---------------------------------------------------------------- reports

crmRouter.get('/reports', async (req, res, next) => {
  try {
    const today = todayFrom(req);
    const { rows: leads } = await pool.query(LEAD_LIST_SQL);
    const { rows: courses } = await pool.query('SELECT * FROM courses ORDER BY id');
    const { rows: enrollments } = await pool.query('SELECT * FROM enrollments');

    const countBy = (list, key) => {
      const m = new Map();
      for (const item of list) {
        const k = typeof key === 'function' ? key(item) : item[key];
        m.set(k ?? 'Not set', (m.get(k ?? 'Not set') ?? 0) + 1);
      }
      return [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
    };
    const enrolledLeadIds = new Set(enrollments.filter((e) => e.payment_status !== 'Unpaid').map((e) => e.lead_id));
    const replyMinutes = leads.filter((l) => l.first_reply_at)
      .map((l) => (new Date(l.first_reply_at) - new Date(l.arrived_at)) / 60000).filter((m) => m >= 0);

    const byChannel = countBy(leads, 'channel').map((row) => {
      const inChannel = leads.filter((l) => (l.channel ?? 'Not set') === row.label);
      return { ...row, enrolled: inChannel.filter((l) => enrolledLeadIds.has(l.id)).length };
    });

    res.json({
      today,
      totals: {
        leads: leads.length,
        open: leads.filter((l) => OPEN_STAGES.includes(l.stage)).length,
        enrolled: enrolledLeadIds.size,
        revenue: enrollments.reduce((s, e) => s + e.amount_paid, 0),
        outstanding: enrollments.filter((e) => e.payment_status !== 'Paid').reduce((s, e) => s + Math.max(0, e.price - e.amount_paid), 0),
        dueToday: leads.filter((l) => OPEN_STAGES.includes(l.stage) && l.next_follow_up === today).length,
        overdue: leads.filter((l) => OPEN_STAGES.includes(l.stage) && l.next_follow_up && l.next_follow_up < today).length,
        medianFirstReplyMinutes: replyMinutes.length ? Math.round(replyMinutes.sort((a, b) => a - b)[Math.floor(replyMinutes.length / 2)]) : null,
      },
      courses: courses.map((c) => {
        const interested = leads.filter((l) => l.course_ids.includes(c.id)).length;
        const ce = enrollments.filter((e) => e.course_id === c.id);
        const paidCount = ce.filter((e) => e.payment_status !== 'Unpaid').length;
        return {
          id: c.id, name: c.name, short_name: c.short_name, active: c.active,
          interested, enrolled: paidCount,
          conversion: interested ? Math.round((paidCount / interested) * 100) : 0,
          revenue: ce.reduce((s, e) => s + e.amount_paid, 0),
        };
      }),
      byStage: countBy(leads, 'stage'),
      byTemperature: countBy(leads.filter((l) => OPEN_STAGES.includes(l.stage)), 'temperature'),
      byChannel,
      byRole: countBy(leads, 'role'),
      lostReasons: countBy(leads.filter((l) => l.stage === 'Lost'), 'lost_reason'),
      objections: countBy(leads.filter((l) => l.main_objection), 'main_objection'),
      byOwner: countBy(leads, (l) => l.owner_name || l.owner_email || 'No owner').map((row) => {
        const own = leads.filter((l) => (l.owner_name || l.owner_email || 'No owner') === row.label);
        return {
          ...row,
          open: own.filter((l) => OPEN_STAGES.includes(l.stage)).length,
          overdue: own.filter((l) => OPEN_STAGES.includes(l.stage) && (!l.next_follow_up || l.next_follow_up < today)).length,
          enrolled: own.filter((l) => enrolledLeadIds.has(l.id)).length,
        };
      }),
    });
  } catch (e) { next(e); }
});
