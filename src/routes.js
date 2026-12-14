// API REST. Roles: admin (todo el detalle y la configuración) y bdr (sus métricas + scoreboard general).
import { db, tx, json, getSetting, setSetting } from './db.js';
import { login, currentUser, sessionCookie, clearCookie, hashPassword, randomPassword, loginAllowed, recordFailedLogin } from './auth.js';
import { scoreboard, bdrDetail, projectsView, dataQuality } from './metrics.js';
import { runSync, syncStatus, syncSummary, syncRunning } from './sync.js';
import { relinkMeetings } from './notion.js';
import { config } from './config.js';
import { today, addDays, mondayOf, validDay } from './time.js';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function period(q) {
  const t = today();
  let from = q.get('from');
  let to = q.get('to');
  if (!validDay(from) || !validDay(to)) {
    from = mondayOf(t);
    to = t;
  }
  if (from > to) [from, to] = [to, from];
  if (from < addDays(to, -370)) from = addDays(to, -370);
  return { from, to };
}

// Lo que ve un BDR del scoreboard general: ranking, consecución y volumen, sin el detalle de talk time.
const PUBLIC_FIELDS = ['bdr_id', 'name', 'rank', 'status', 'kpi_pct', 'kpi_target', 'meetings_outbound', 'calls', 'over_1min', 'activity_ok', 'min_calls'];

const routes = [];
const route = (method, pattern, role, handler) => routes.push({ method, pattern, role, handler });

route('POST', '/api/login', null, ({ body, req, res }) => {
  const ip = req.socket.remoteAddress;
  if (!loginAllowed(ip)) throw new HttpError(429, 'Demasiados intentos. Prueba en 15 minutos.');
  const user = login(body.email, body.password);
  if (!user) {
    recordFailedLogin(ip);
    throw new HttpError(401, 'Email o contraseña incorrectos');
  }
  res.setHeader('Set-Cookie', sessionCookie(user.id));
  return { ok: true };
});

route('POST', '/api/logout', null, ({ res }) => {
  res.setHeader('Set-Cookie', clearCookie());
  return { ok: true };
});

route('GET', '/api/me', 'any', ({ user }) => {
  const bdr = user.bdr_id ? db.prepare('SELECT id, name FROM bdrs WHERE id = ?').get(user.bdr_id) : null;
  return { id: user.id, email: user.email, name: user.name, role: user.role, bdr, today: today() };
});

route('POST', '/api/me/password', 'any', ({ user, body }) => {
  const full = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
  if (!login(user.email, body.current)) throw new HttpError(400, 'La contraseña actual no es correcta');
  if (String(body.next || '').length < 10) throw new HttpError(400, 'La nueva contraseña debe tener al menos 10 caracteres');
  if (full) db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(body.next), user.id);
  return { ok: true };
});

route('GET', '/api/scoreboard', 'any', ({ user, query }) => {
  const { from, to } = period(query);
  const board = scoreboard(from, to);
  if (user.role === 'admin') return board;
  return {
    from, to, workdays: board.workdays,
    rows: board.rows.map((r) => Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, r[k]]))),
    me: user.bdr_id,
  };
});

route('GET', '/api/me/metrics', 'any', ({ user, query }) => {
  if (!user.bdr_id) throw new HttpError(404, 'Tu usuario no está vinculado a ningún BDR');
  const { from, to } = period(query);
  return bdrDetail(user.bdr_id, from, to);
});

route('GET', '/api/bdrs/:id', 'admin', ({ params, query }) => {
  const { from, to } = period(query);
  const d = bdrDetail(Number(params.id), from, to);
  if (!d) throw new HttpError(404, 'BDR no encontrado');
  return d;
});

route('GET', '/api/projects', 'admin', ({ query }) => {
  const { from, to } = period(query);
  return { from, to, projects: projectsView(from, to) };
});

route('GET', '/api/quality', 'admin', ({ query }) => {
  const { from, to } = period(query);
  return { from, to, ...dataQuality(from, to) };
});

// ---------- Configuración (admin) ----------

route('GET', '/api/admin/config', 'admin', () => ({
  bdrs: db.prepare('SELECT b.*, a.name aircall_name FROM bdrs b LEFT JOIN aircall_users a ON a.id = b.aircall_user_id ORDER BY b.name').all()
    .map((b) => ({ ...b, notion_aliases: json(b.notion_aliases) })),
  projects: db.prepare('SELECT * FROM projects ORDER BY name').all(),
  assignments: db.prepare('SELECT * FROM assignments').all(),
  numbers: db.prepare('SELECT * FROM numbers ORDER BY name').all()
    .map((n) => ({ ...n, project_ids: json(n.project_ids), aircall_user_ids: json(n.aircall_user_ids) })),
  aircall_users: db.prepare('SELECT * FROM aircall_users ORDER BY name').all(),
  users: db.prepare('SELECT id, email, name, role, bdr_id, active, last_login FROM users ORDER BY role, name').all(),
  settings: { min_calls_day: getSetting('min_calls_day', 30), holidays: getSetting('holidays', []) },
}));

route('PUT', '/api/admin/settings', 'admin', ({ body }) => {
  const n = Number(body.min_calls_day);
  if (!Number.isFinite(n) || n < 0 || n > 500) throw new HttpError(400, 'Mínimo de llamadas no válido');
  setSetting('min_calls_day', n);
  if (Array.isArray(body.holidays)) setSetting('holidays', [...new Set(body.holidays.filter(validDay))].sort());
  return { ok: true };
});

route('PUT', '/api/admin/bdrs/:id', 'admin', ({ params, body }) => {
  const b = db.prepare('SELECT * FROM bdrs WHERE id = ?').get(Number(params.id));
  if (!b) throw new HttpError(404, 'BDR no encontrado');
  const min = body.min_calls_day === '' || body.min_calls_day == null ? null : Number(body.min_calls_day);
  const aliases = Array.isArray(body.notion_aliases) ? body.notion_aliases.map(String).filter(Boolean) : json(b.notion_aliases);
  db.prepare('UPDATE bdrs SET name = ?, aircall_user_id = ?, min_calls_day = ?, active = ?, notion_aliases = ?, sheet_initials = ? WHERE id = ?').run(
    String(body.name ?? b.name).trim(),
    body.aircall_user_id === '' || body.aircall_user_id == null ? null : Number(body.aircall_user_id),
    Number.isFinite(min) ? min : null,
    body.active === undefined ? b.active : body.active ? 1 : 0,
    JSON.stringify(aliases),
    body.sheet_initials === undefined ? b.sheet_initials : (String(body.sheet_initials).trim() || null),
    b.id,
  );
  relinkMeetings();
  return { ok: true };
});

route('POST', '/api/admin/bdrs', 'admin', ({ body }) => {
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  if (!name || !/^[^@\s]+@[^@\s]+$/.test(email)) throw new HttpError(400, 'Nombre y email son obligatorios');
  const r = db.prepare('INSERT INTO bdrs(name, email, aircall_user_id) VALUES(?, ?, (SELECT id FROM aircall_users WHERE email = ?))').run(name, email, email);
  relinkMeetings();
  return { id: Number(r.lastInsertRowid) };
});

route('PUT', '/api/admin/assignments', 'admin', ({ body }) => {
  const kpi = body.kpi_weekly === '' || body.kpi_weekly == null ? null : Number(body.kpi_weekly);
  if (kpi !== null && (!Number.isFinite(kpi) || kpi < 0)) throw new HttpError(400, 'KPI no válido');
  db.prepare(`INSERT INTO assignments(bdr_id, project_id, kpi_weekly, kpi_source, note) VALUES(?, ?, ?, 'manual', ?)
    ON CONFLICT(bdr_id, project_id) DO UPDATE SET kpi_weekly = excluded.kpi_weekly, kpi_source = 'manual', note = COALESCE(excluded.note, assignments.note)`)
    .run(Number(body.bdr_id), String(body.project_id), kpi, body.note ?? null);
  return { ok: true };
});

route('DELETE', '/api/admin/assignments', 'admin', ({ query }) => {
  db.prepare('DELETE FROM assignments WHERE bdr_id = ? AND project_id = ?').run(Number(query.get('bdr_id')), String(query.get('project_id')));
  return { ok: true };
});

route('PUT', '/api/admin/numbers/:id', 'admin', ({ params, body }) => {
  const valid = new Set(db.prepare('SELECT id FROM projects').all().map((p) => p.id));
  const ids = (Array.isArray(body.project_ids) ? body.project_ids : []).map(String).filter((p) => valid.has(p));
  db.prepare('INSERT INTO numbers(id, project_ids) VALUES(?, ?) ON CONFLICT(id) DO UPDATE SET project_ids = excluded.project_ids')
    .run(Number(params.id), JSON.stringify(ids));
  return { ok: true };
});

route('PUT', '/api/admin/projects/:id', 'admin', ({ params, body }) => {
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(params.id);
  if (!p) throw new HttpError(404, 'Proyecto no encontrado');
  db.prepare('UPDATE projects SET name = ?, notion_client = ?, manager = ?, active = ? WHERE id = ?').run(
    String(body.name ?? p.name).trim(), body.notion_client === undefined ? p.notion_client : (body.notion_client || null),
    body.manager === undefined ? p.manager : (body.manager || null), body.active === undefined ? p.active : body.active ? 1 : 0, p.id);
  return { ok: true };
});

route('POST', '/api/admin/projects', 'admin', ({ body }) => {
  const name = String(body.name || '').trim();
  if (!name) throw new HttpError(400, 'El nombre es obligatorio');
  const id = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  db.prepare('INSERT INTO projects(id, name, notion_client, manager) VALUES(?, ?, ?, ?)').run(id, name, body.notion_client || null, body.manager || null);
  return { id };
});

route('POST', '/api/admin/users', 'admin', ({ body }) => {
  const email = String(body.email || '').trim().toLowerCase();
  const role = body.role === 'admin' ? 'admin' : 'bdr';
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new HttpError(400, 'Email no válido');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'Ya existe un usuario con ese email');
  const bdr = body.bdr_id ? Number(body.bdr_id) : db.prepare('SELECT id FROM bdrs WHERE lower(email) = ?').get(email)?.id ?? null;
  if (role === 'bdr' && !bdr) throw new HttpError(400, 'Un usuario BDR tiene que estar vinculado a un BDR');
  const password = randomPassword();
  const name = body.name || (bdr ? db.prepare('SELECT name FROM bdrs WHERE id = ?').get(bdr)?.name : null) || email;
  db.prepare('INSERT INTO users(email, name, role, password_hash, bdr_id) VALUES(?, ?, ?, ?, ?)').run(email, name, role, hashPassword(password), bdr);
  return { email, password };
});

route('POST', '/api/admin/users/:id/reset', 'admin', ({ params }) => {
  const password = randomPassword();
  const r = db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), Number(params.id));
  if (!r.changes) throw new HttpError(404, 'Usuario no encontrado');
  return { password };
});

route('PUT', '/api/admin/users/:id', 'admin', ({ params, body, user }) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(params.id));
  if (!target) throw new HttpError(404, 'Usuario no encontrado');
  if (target.id === user.id && (body.active === false || body.role === 'bdr')) throw new HttpError(400, 'No puedes desactivarte ni quitarte el rol de admin');
  db.prepare('UPDATE users SET active = ?, role = ?, bdr_id = ? WHERE id = ?').run(
    body.active === undefined ? target.active : body.active ? 1 : 0,
    body.role === 'admin' || body.role === 'bdr' ? body.role : target.role,
    body.bdr_id === undefined ? target.bdr_id : (body.bdr_id ? Number(body.bdr_id) : null),
    target.id,
  );
  return { ok: true };
});

route('POST', '/api/admin/users/bulk-bdrs', 'admin', () => {
  // Crea de una vez el acceso de cada BDR activo que aún no tiene usuario. Devuelve las contraseñas una sola vez.
  const missing = db.prepare('SELECT b.id, b.name, b.email FROM bdrs b WHERE b.active = 1 AND b.email IS NOT NULL AND NOT EXISTS (SELECT 1 FROM users u WHERE (u.bdr_id = b.id AND u.email <> ?) OR lower(u.email) = lower(b.email))').all(config.bdrUser.email || '');
  const created = [];
  tx(() => {
    for (const b of missing) {
      const password = randomPassword();
      db.prepare("INSERT INTO users(email, name, role, password_hash, bdr_id) VALUES(?, ?, 'bdr', ?, ?)").run(b.email.toLowerCase(), b.name, hashPassword(password), b.id);
      created.push({ name: b.name, email: b.email, password });
    }
  });
  return { created };
});

route('GET', '/api/admin/sync', 'admin', () => syncStatus());

route('POST', '/api/admin/sync', 'admin', ({ body }) => {
  if (syncRunning()) return { started: false };
  runSync({ trigger: 'manual', full: body.full === true });
  return { started: true };
});

route('GET', '/api/sync', 'any', () => syncSummary());

// ---------- Router ----------

export async function handleApi(req, res, url) {
  const match = routes.find((r) => r.method === req.method && matchPath(r.pattern, url.pathname));
  if (!match) throw new HttpError(404, 'No encontrado');
  const params = matchPath(match.pattern, url.pathname);
  const user = currentUser(req);
  if (match.role && !user) throw new HttpError(401, 'Inicia sesión');
  if (match.role === 'admin' && user.role !== 'admin') throw new HttpError(403, 'Solo para administradores');
  let body = {};
  if (req.method !== 'GET' && req.method !== 'DELETE') {
    // Protección CSRF: solo JSON y desde el mismo origen.
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'Se espera JSON');
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Origen no permitido');
    body = await readJson(req);
  }
  return match.handler({ req, res, user, params, query: url.searchParams, body });
}

function matchPath(pattern, pathname) {
  const p = pattern.split('/');
  const a = pathname.split('/');
  if (p.length !== a.length) return null;
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 100_000) { reject(new HttpError(413, 'Petición demasiado grande')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); } catch { reject(new HttpError(400, 'JSON no válido')); }
    });
    req.on('error', reject);
  });
}

export { HttpError };
