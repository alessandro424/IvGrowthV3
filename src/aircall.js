// Aircall: usuarios, números y llamadas. Límite de la API: 60 peticiones/minuto por cuenta.
import { config } from './config.js';
import { db, tx, getCursor, setCursor, json } from './db.js';
import { madridDay } from './time.js';

const BASE = 'https://api.aircall.io/v1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastRequest = 0;

export const aircallEnabled = () => Boolean(config.aircall.id && config.aircall.token);

export async function aircall(pathAndQuery) {
  const wait = 1100 - (Date.now() - lastRequest);
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();
  const auth = Buffer.from(`${config.aircall.id}:${config.aircall.token}`).toString('base64');
  const res = await fetch(BASE + pathAndQuery, { headers: { Authorization: `Basic ${auth}` } });
  if (res.status === 429) {
    await sleep(61e3);
    return aircall(pathAndQuery);
  }
  if (!res.ok) throw new Error(`Aircall ${res.status} en ${pathAndQuery.split('?')[0]}`);
  return res.json();
}

async function* paginate(pathname, key, params = {}) {
  for (let page = 1; page <= 200; page++) {
    const q = new URLSearchParams({ ...params, per_page: '50', page: String(page) });
    const data = await aircall(`${pathname}?${q}`);
    for (const item of data[key] || []) yield item;
    if (!data.meta?.next_page_link) return;
  }
}

const normDigits = (s) => (s ? String(s).replace(/[^\d+]/g, '') : null);

export async function syncUsersAndNumbers() {
  const users = [];
  for await (const u of paginate('/users', 'users')) users.push(u);
  const numbers = [];
  for await (const n of paginate('/numbers', 'numbers')) numbers.push(n);
  // El listado no trae los usuarios de cada número: se pide número a número.
  for (const n of numbers) {
    const full = await aircall(`/numbers/${n.id}`);
    n.users = full.number?.users || [];
  }
  tx(() => {
    const upU = db.prepare('INSERT INTO aircall_users(id, name, email) VALUES(?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, email = excluded.email');
    for (const u of users) upU.run(u.id, u.name, (u.email || '').toLowerCase());
    // Vincula cada BDR con su usuario de Aircall por email.
    db.prepare(`UPDATE bdrs SET aircall_user_id = (SELECT id FROM aircall_users a WHERE a.email = lower(bdrs.email))
                WHERE aircall_user_id IS NULL OR aircall_user_id NOT IN (SELECT id FROM aircall_users)`).run();
    const upN = db.prepare(`INSERT INTO numbers(id, name, digits, aircall_user_ids, updated_at) VALUES(?, ?, ?, ?, datetime('now'))
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, digits = excluded.digits, aircall_user_ids = excluded.aircall_user_ids, updated_at = excluded.updated_at`);
    for (const n of numbers) upN.run(n.id, n.name, n.digits, JSON.stringify(n.users.map((u) => u.id)));
  });
  return users.length + numbers.length;
}

const upsertCall = () => db.prepare(`
  INSERT INTO calls(id, aircall_user_id, number_id, direction, status, started_at, answered_at, ended_at, duration, talk_seconds, raw_digits, missed_reason, has_recording, day)
  VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET aircall_user_id = excluded.aircall_user_id, number_id = excluded.number_id, direction = excluded.direction,
    status = excluded.status, answered_at = excluded.answered_at, ended_at = excluded.ended_at, duration = excluded.duration,
    talk_seconds = excluded.talk_seconds, raw_digits = excluded.raw_digits, missed_reason = excluded.missed_reason,
    has_recording = excluded.has_recording, day = excluded.day`);

export function callRow(c) {
  // Talk time = desde que descuelgan hasta que se cuelga. `duration` incluye el tono y no sirve.
  const talk = c.answered_at && c.ended_at ? Math.max(0, c.ended_at - c.answered_at) : 0;
  return [
    c.id, c.user?.id ?? null, c.number?.id ?? null, c.direction, c.status, c.started_at, c.answered_at ?? null,
    c.ended_at ?? null, c.duration ?? null, talk, normDigits(c.raw_digits), c.missed_call_reason ?? null,
    c.recording ? 1 : 0, madridDay(c.started_at),
  ];
}

export async function syncCalls() {
  const now = Math.floor(Date.now() / 1000);
  const cursor = Number(getCursor('aircall_calls')) || 0;
  // Solapa 3 horas para recoger llamadas que seguían en curso en la sincronización anterior.
  let from = cursor ? cursor - 3 * 3600 : now - config.aircall.backfillDays * 86400;
  let count = 0;
  const stmt = upsertCall();
  // Ventanas de 7 días para no superar el máximo de resultados por consulta.
  while (from < now) {
    const to = Math.min(from + 7 * 86400, now);
    const batch = [];
    for await (const c of paginate('/calls', 'calls', { from: String(from), to: String(to), order: 'asc' })) batch.push(c);
    tx(() => { for (const c of batch) stmt.run(...callRow(c)); });
    count += batch.length;
    from = to;
  }
  setCursor('aircall_calls', now);
  return count;
}

// URL de la grabación recién firmada (caduca en 1 hora).
export async function freshRecordingUrl(callId) {
  const data = await aircall(`/calls/${callId}`);
  return data.call?.recording || null;
}

export function numberProjects(numberId) {
  const n = db.prepare('SELECT project_ids FROM numbers WHERE id = ?').get(numberId);
  return n ? json(n.project_ids) : [];
}
