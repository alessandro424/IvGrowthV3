// Carga de llamadas: lo reciente primero, histórico reanudable y errores explicados. Aircall simulado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

Object.assign(process.env, {
  DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ivg-sync-')), SESSION_SECRET: 'x', AIRCALL_API_ID: ' id ', AIRCALL_API_TOKEN: 'token\n', AIRCALL_BACKFILL_DAYS: '21', NOTION_TOKEN: '',
});
let status = 200;
let failAfter = Infinity;
const windows = [];
let auth;
globalThis.fetch = async (url, init) => {
  auth = init.headers.Authorization;
  if (status !== 200) return new Response('{}', { status });
  const u = new URL(url);
  if (u.pathname.endsWith('/calls')) {
    if (windows.length >= failAfter) throw new Error('corte');
    const to = Number(u.searchParams.get('to'));
    windows.push(to);
    return Response.json({ calls: [{ id: to, direction: 'outbound', status: 'done', started_at: to - 60 }], meta: {} });
  }
  return Response.json({ users: [], numbers: [], meta: {} });
};
const { config } = await import('../src/config.js');
const { syncCalls, backfillCalls, backfillPending } = await import('../src/aircall.js');
const { runSync, syncStatus, explainError } = await import('../src/sync.js');

test('recorta espacios de las claves', async () => {
  assert.equal(config.aircall.id, 'id');
  assert.equal(config.aircall.token, 'token');
});

test('clave rechazada: queda en error con explicación y sin bloquear', async () => {
  status = 401;
  await runSync({ trigger: 'manual' });
  const s = syncStatus();
  assert.equal(s.running, false);
  assert.equal(s.sources[0].state, 'error');
  assert.match(s.sources[0].error, /AIRCALL_API_ID/);
  assert.equal(s.sources[1].state, 'sin_configurar');
  assert.deepEqual(s.sources[1].missing_env, ['NOTION_TOKEN']);
  status = 200;
});

test('primero los últimos 7 días; el histórico se reanuda tras un corte', async () => {
  await syncCalls();
  assert.equal(windows.length, 1);
  assert.ok(Date.now() / 1000 - windows[0] < 60);
  assert.equal(backfillPending(), true);
  failAfter = 2;
  await assert.rejects(backfillCalls());
  assert.equal(backfillPending(), true);
  failAfter = Infinity;
  await backfillCalls();
  assert.equal(windows.length, 3);
  for (let i = 1; i < windows.length; i++) assert.equal(windows[i - 1] - windows[i], 7 * 86400);
  assert.equal(backfillPending(), false);
});

test('errores explicados', () => {
  assert.match(explainError('Notion 404'), /acceso/);
  assert.equal(explainError('otro'), 'otro');
});
