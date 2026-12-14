// Orquestador de sincronizaciones. Solo lee de las fuentes: no envía mensajes ni escribe en ellas.
import { db, clearCursors } from './db.js';
import { config } from './config.js';
import { progress } from './progress.js';
import { aircallEnabled, syncUsers, syncNumbers, syncCalls, backfillCalls, backfillPending } from './aircall.js';
import { notionEnabled, syncMeetings, relinkMeetings } from './notion.js';
import { sheetsEnabled, syncAllocation } from './sheets.js';
import { aiEnabled, processPendingCalls } from './ai.js';

let running = null;

async function step(source, fn) {
  const started = new Date().toISOString();
  Object.assign(progress, { step: source, detail: null, items: 0 });
  const log = db.prepare('INSERT INTO sync_log(source, started_at, finished_at, ok, items, message) VALUES(?, ?, ?, ?, ?, ?)');
  try {
    const items = await fn();
    log.run(source, started, new Date().toISOString(), 1, items ?? 0, null);
  } catch (e) {
    console.error(`[sync] ${source}:`, e.message);
    log.run(source, started, new Date().toISOString(), 0, 0, e.message.slice(0, 500));
  }
}

export function syncRunning() {
  return Boolean(running);
}

// Orden: primero lo que se ve en el scoreboard (llamadas recientes y reuniones); el histórico, al final.
export function runSync({ trigger = 'auto', full = false } = {}) {
  if (running) return running;
  Object.assign(progress, { startedAt: new Date().toISOString(), trigger, step: null, detail: null, items: 0 });
  if (full) clearCursors('aircall_calls', 'aircall_backfill', 'notion_meetings');
  running = (async () => {
    if (sheetsEnabled()) await step('google_sheets', syncAllocation);
    if (aircallEnabled()) {
      await step('aircall_usuarios', syncUsers);
      await step('aircall_llamadas', syncCalls);
    }
    if (notionEnabled()) await step('notion_reuniones', async () => { const n = await syncMeetings(); relinkMeetings(); return n; });
    if (aircallEnabled()) {
      await step('aircall_numeros', syncNumbers);
      if (backfillPending()) await step('aircall_historico', backfillCalls);
    }
    if (aiEnabled() && aircallEnabled()) await step('ia_llamadas', processPendingCalls);
    db.prepare("DELETE FROM sync_log WHERE started_at < datetime('now', '-30 days')").run();
  })().catch((e) => console.error('[sync]', e)).finally(() => { running = null; progress.step = null; });
  return running;
}

export function startScheduler() {
  runSync();
  setInterval(runSync, config.syncIntervalMin * 60e3).unref();
}

// Explica en claro los errores más habituales de cada fuente.
export function explainError(message) {
  const m = String(message || '');
  if (/^Aircall 40[13]/.test(m)) return 'Aircall rechaza las claves. Revisa AIRCALL_API_ID y AIRCALL_API_TOKEN en Render.';
  if (/^Aircall 429/.test(m)) return 'Aircall ha limitado las peticiones (60 por minuto). Se reintenta en la próxima sincronización.';
  if (/^Notion 401/.test(m)) return 'Notion rechaza el token. Revisa NOTION_TOKEN en Render.';
  if (/^Notion 40[34]/.test(m)) return 'La integración de Notion no tiene acceso a la base de reuniones. Compártela con ella desde Notion.';
  if (/timeout|aborted/i.test(m)) return 'La fuente no ha respondido a tiempo. Se reintenta en la próxima sincronización.';
  return m;
}

const SOURCES = [
  { key: 'aircall', label: 'Aircall', gives: 'Llamadas, números únicos, conectadas, conversaciones y talk time', enabled: aircallEnabled,
    main: 'aircall_llamadas', steps: ['aircall_usuarios', 'aircall_llamadas', 'aircall_numeros', 'aircall_historico'], env: ['AIRCALL_API_ID', 'AIRCALL_API_TOKEN'] },
  { key: 'notion', label: 'Notion · AE Meeting Tracker', gives: 'Reuniones agendadas y QL', enabled: notionEnabled,
    main: 'notion_reuniones', steps: ['notion_reuniones'], env: ['NOTION_TOKEN'] },
  { key: 'google_sheets', label: 'Google Sheets · hoja de asignación', gives: 'KPI semanal de cada BDR', enabled: sheetsEnabled, optional: true,
    main: 'google_sheets', steps: ['google_sheets'], env: ['GOOGLE_SERVICE_ACCOUNT_JSON'], fallback: 'Se usan los KPIs guardados en Configuración' },
  { key: 'ia', label: 'IA · OpenAI', gives: 'Resultado de las llamadas a partir de la grabación', enabled: aiEnabled, optional: true,
    main: 'ia_llamadas', steps: ['ia_llamadas'], env: ['OPENAI_API_KEY'], fallback: 'Las llamadas no se clasifican' },
];

function sourceStatus(s) {
  const lastOk = db.prepare('SELECT MAX(finished_at) t FROM sync_log WHERE source = ? AND ok = 1').get(s.main).t;
  // El último intento de cada paso es el que cuenta.
  const latest = s.steps.map((k) => db.prepare('SELECT ok, message, finished_at FROM sync_log WHERE source = ? ORDER BY id DESC LIMIT 1').get(k)).filter(Boolean);
  const failed = latest.find((l) => !l.ok);
  let state = 'nunca';
  if (!s.enabled()) state = 'sin_configurar';
  else if (syncRunning() && s.steps.includes(progress.step)) state = 'cargando';
  else if (failed) state = 'error';
  else if (lastOk) state = 'ok';
  else if (syncRunning()) state = 'en_cola';
  return {
    key: s.key, label: s.label, gives: s.gives, optional: Boolean(s.optional), fallback: s.fallback ?? null, state, last_ok: lastOk,
    error: state === 'error' ? explainError(failed.message) : null,
    missing_env: state === 'sin_configurar' ? s.env : [],
  };
}

// Detalle para administradores.
export function syncStatus() {
  const calls = db.prepare('SELECT COUNT(*) n, MIN(day) first_day, MAX(started_at) last_at FROM calls').get();
  const meetings = db.prepare('SELECT COUNT(*) n, MIN(booking_date) first_day, MAX(last_edited) last_at FROM meetings WHERE archived = 0').get();
  return {
    running: syncRunning(),
    progress: syncRunning() ? { ...progress } : null,
    intervalMin: config.syncIntervalMin,
    sources: SOURCES.map(sourceStatus),
    data: {
      aircall: { items: calls.n, first_day: calls.first_day, last_at: calls.last_at ? new Date(calls.last_at * 1000).toISOString() : null, backfill_pending: aircallEnabled() && backfillPending() },
      notion: { items: meetings.n, first_day: meetings.first_day, last_at: meetings.last_at },
    },
    bdrs_unlinked: db.prepare('SELECT name FROM bdrs WHERE active = 1 AND aircall_user_id IS NULL ORDER BY name').all().map((b) => b.name),
    ephemeral: config.ephemeralStorage,
    log: db.prepare('SELECT source, started_at, finished_at, ok, items, message FROM sync_log ORDER BY id DESC LIMIT 25').all()
      .map((l) => ({ ...l, message: l.message ? explainError(l.message) : null })),
  };
}

// Resumen para cualquier usuario: solo si los datos están al día, sin errores técnicos ni configuración.
export function syncSummary() {
  const [aircall, notion] = SOURCES.slice(0, 2).map(sourceStatus);
  return { running: syncRunning(), calls_updated_at: aircall.last_ok, meetings_updated_at: notion.last_ok };
}
