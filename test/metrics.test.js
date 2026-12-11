import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Base de datos temporal para no tocar data/.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ivg-test-'));
process.env.SESSION_SECRET = 'test-secret';

const { statusFor } = await import('../src/metrics.js');
const { callRow } = await import('../src/aircall.js');
const { parseAllocation } = await import('../src/sheets.js');
const { hashPassword, verifyPassword } = await import('../src/auth.js');
const { workdays, setHolidays } = await import('../src/time.js');
const { meetingRow } = await import('../src/notion.js');

test('semáforo acordado: KPI manda; actividad sola da ámbar', () => {
  assert.equal(statusFor({ activityOk: true, kpiTarget: 3, kpiOk: true }), 'on_track');
  assert.equal(statusFor({ activityOk: false, kpiTarget: 3, kpiOk: true }), 'on_track');
  assert.equal(statusFor({ activityOk: true, kpiTarget: 3, kpiOk: false }), 'revisar');
  assert.equal(statusFor({ activityOk: false, kpiTarget: 3, kpiOk: false }), 'off_track');
  assert.equal(statusFor({ activityOk: true, kpiTarget: 0, kpiOk: false }), 'sin_kpi_ok');
});

test('talk time = colgada - descolgada (no la duración con tono)', () => {
  const row = callRow({ id: 1, user: { id: 9 }, number: { id: 5 }, direction: 'outbound', status: 'done', started_at: 1765450000, answered_at: 1765450020, ended_at: 1765450110, duration: 110, raw_digits: '+34 600 11 22 33', recording: 'x' });
  assert.equal(row[9], 90);
  assert.equal(row[10], '+34600112233');
  const missed = callRow({ id: 2, direction: 'outbound', started_at: 1765450000, ended_at: 1765450030, duration: 30 });
  assert.equal(missed[9], 0);
});

test('hoja de asignación: hereda proyecto y numera iniciales repetidas', () => {
  const values = [
    [], ['Cliente y proyecto\nIteración', 'GtM', 'LG', 'SE', 'GTME', 'BDR', 'KPI', 'Op', 'AE'],
    ['Easor002 - "PYME"', 'JD', 'JD', '-', '-', 'EC', '4'],
    ['', '', '', '', '', 'EC', '8'],
    ['', '', '', '', '', 'MH', ''],
    ['IVGrowth - "All in"', 'IO', 'IO', 'IO', 'MA', 'AF', '3 SQL'],
    ['Multiverse', 'SD', 'SD', '-', '-', 'TBD', '-'],
  ];
  assert.deepEqual(parseAllocation(values), [
    { project: 'Easor002 - "PYME"', initials: 'EC', kpi: 4 },
    { project: 'Easor002 - "PYME"', initials: 'EC#2', kpi: 8 },
    { project: 'Easor002 - "PYME"', initials: 'MH', kpi: null },
    { project: 'IVGrowth - "All in"', initials: 'AF', kpi: 3 },
  ]);
});

test('contraseñas con scrypt', () => {
  const h = hashPassword('una-clave-larga');
  assert.ok(verifyPassword('una-clave-larga', h));
  assert.ok(!verifyPassword('otra', h));
});

test('días laborables descuentan fines de semana y festivos', () => {
  setHolidays(['2026-12-08']);
  assert.equal(workdays('2026-12-07', '2026-12-11'), 4);
  setHolidays([]);
  assert.equal(workdays('2026-12-07', '2026-12-13'), 5);
});

test('lectura de una fila de Notion', () => {
  const m = meetingRow({
    id: 'p1', url: 'https://notion.so/p1', created_time: 't', last_edited_time: 't2', archived: false,
    properties: {
      'Meeting Name': { type: 'title', title: [{ plain_text: 'Reunión X' }] },
      'Account Executive': { type: 'people', people: [{ id: 'u1', name: 'Ana', person: { email: 'Ana@ivgrowth.com' } }] },
      Client: { type: 'select', select: { name: 'Easor' } },
      'Booking Date': { type: 'date', date: { start: '2026-12-10' } },
      Canal: { type: 'select', select: { name: 'Cold Calling' } },
      'Meeting Status': { type: 'status', status: { name: 'Scheduled' } },
      'Interlocutor Válido': { type: 'select', select: { name: 'Si' } },
      'Cuenta Target (Facturación +10M)': { type: 'select', select: null },
    },
  });
  assert.equal(m.ae_email, 'ana@ivgrowth.com');
  assert.equal(m.client, 'Easor');
  assert.equal(m.booking_date, '2026-12-10');
  assert.equal(m.canal, 'Cold Calling');
  assert.equal(m.status, 'Scheduled');
  assert.equal(m.interlocutor, 'Si');
  assert.equal(m.cuenta_target, null);
});
