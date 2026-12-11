// Orquestador de sincronizaciones. Solo lee de las fuentes: no envía mensajes ni escribe en ellas.
import { db } from './db.js';
import { config } from './config.js';
import { aircallEnabled, syncUsersAndNumbers, syncCalls } from './aircall.js';
import { notionEnabled, syncMeetings, relinkMeetings } from './notion.js';
import { sheetsEnabled, syncAllocation } from './sheets.js';
import { aiEnabled, processPendingCalls } from './ai.js';

let running = null;

async function step(source, fn) {
  const started = new Date().toISOString();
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

export function runSync() {
  if (running) return running;
  running = (async () => {
    if (sheetsEnabled()) await step('google_sheets', syncAllocation);
    if (aircallEnabled()) {
      await step('aircall_numeros', syncUsersAndNumbers);
      await step('aircall_llamadas', syncCalls);
    }
    if (notionEnabled()) {
      await step('notion_reuniones', syncMeetings);
      relinkMeetings();
    }
    if (aiEnabled() && aircallEnabled()) await step('ia_llamadas', processPendingCalls);
    db.prepare("DELETE FROM sync_log WHERE started_at < datetime('now', '-30 days')").run();
  })().finally(() => { running = null; });
  return running;
}

export function startScheduler() {
  runSync();
  setInterval(runSync, config.syncIntervalMin * 60e3).unref();
}

export function syncStatus() {
  const last = db.prepare(`SELECT source, MAX(finished_at) finished_at FROM sync_log WHERE ok = 1 GROUP BY source`).all();
  const errors = db.prepare(`SELECT source, finished_at, message FROM sync_log WHERE ok = 0 ORDER BY id DESC LIMIT 5`).all();
  return {
    running: syncRunning(),
    intervalMin: config.syncIntervalMin,
    sources: {
      aircall: aircallEnabled(),
      notion: notionEnabled(),
      google_sheets: sheetsEnabled(),
      ia: aiEnabled(),
    },
    last,
    errors,
  };
}
