// Permisos por rol: un BDR solo accede a sus métricas y al scoreboard resumido.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

Object.assign(process.env, {
  DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ivg-access-')),
  SESSION_SECRET: 'test-secret',
  NODE_ENV: 'test',
  ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'admin-de-prueba',
  BDR_EMAIL: 'bdr@example.com', BDR_PASSWORD: 'bdr-de-prueba', BDR_LINK: 'atrullols@ivgrowth.com',
});

const { seedIfEmpty } = await import('../src/seed.js');
const { bootstrapUsers } = await import('../src/auth.js');
const { handleApi } = await import('../src/routes.js');
seedIfEmpty();
bootstrapUsers();
bootstrapUsers(); // idempotente

const server = http.createServer(async (req, res) => {
  try {
    const data = await handleApi(req, res, new URL(req.url, 'http://localhost'));
    res.end(JSON.stringify(data));
  } catch (e) { res.statusCode = e.status || 500; res.end(JSON.stringify({ error: e.message })); }
});
await new Promise((r) => server.listen(0, r));
test.after(() => server.close());
const base = `http://localhost:${server.address().port}`;

const call = (method, url, cookie) => fetch(base + url, {
  method, headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) }, body: ['GET', 'DELETE'].includes(method) ? undefined : '{}',
});
async function session(email, password) {
  const r = await fetch(`${base}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
}

// Todas las rutas de administración se leen del propio código, para que una nueva no quede sin probar.
const src = fs.readFileSync(new URL('../src/routes.js', import.meta.url), 'utf8');
const routes = [...src.matchAll(/route\('(\w+)', '([^']+)', (null|'\w+')/g)].map(([, method, url, role]) => ({ method, url: url.replace(/:\w+/, '1'), role }));
const adminRoutes = routes.filter((r) => r.role === "'admin'");

test('toda ruta /api/admin exige rol admin', () => {
  assert.ok(adminRoutes.length >= 15);
  for (const r of routes) if (r.url.startsWith('/api/admin')) assert.equal(r.role, "'admin'", r.url);
});

test('sin sesión: 401; BDR en rutas de admin: 403', async () => {
  const bdr = await session('bdr@example.com', 'bdr-de-prueba');
  for (const r of adminRoutes) {
    assert.equal((await call(r.method, r.url)).status, 401, `${r.method} ${r.url} sin sesión`);
    assert.equal((await call(r.method, r.url, bdr)).status, 403, `${r.method} ${r.url} como BDR`);
  }
});

test('BDR: sus métricas y scoreboard sin el detalle de los demás', async () => {
  const bdr = await session('bdr@example.com', 'bdr-de-prueba');
  const me = await (await call('GET', '/api/me', bdr)).json();
  assert.equal(me.role, 'bdr');
  const mine = await (await call('GET', '/api/me/metrics', bdr)).json();
  assert.equal(mine.bdr.id, me.bdr.id);
  const board = await (await call('GET', '/api/scoreboard', bdr)).json();
  assert.ok(board.rows.length > 1);
  assert.equal(board.totals, undefined);
  for (const row of board.rows) for (const k of ['talk_seconds', 'unique_numbers', 'connected']) assert.ok(!(k in row), k);
});

test('admin: acceso completo de lectura', async () => {
  const admin = await session('admin@example.com', 'admin-de-prueba');
  for (const url of ['/api/scoreboard', '/api/bdrs/1', '/api/projects', '/api/quality', '/api/admin/config', '/api/admin/sync']) {
    assert.equal((await call('GET', url, admin)).status, 200, url);
  }
  const board = await (await call('GET', '/api/scoreboard', admin)).json();
  assert.ok(board.totals);
});

test('estado de los datos: el BDR solo ve cuándo se actualizaron', async () => {
  const bdr = await session('bdr@example.com', 'bdr-de-prueba');
  const s = await (await call('GET', '/api/sync', bdr)).json();
  assert.deepEqual(Object.keys(s).sort(), ['calls_updated_at', 'meetings_updated_at', 'running']);
});
