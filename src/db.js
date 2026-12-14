// Base de datos SQLite (módulo nativo node:sqlite, sin dependencias).
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

export const db = new DatabaseSync(path.join(config.dataDir, 'ivgrowth.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  role TEXT NOT NULL CHECK (role IN ('admin','bdr')),
  password_hash TEXT NOT NULL,
  bdr_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS bdrs (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  aircall_user_id INTEGER,
  notion_aliases TEXT NOT NULL DEFAULT '[]',
  sheet_initials TEXT,
  min_calls_day INTEGER,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  notion_client TEXT,
  sheet_match TEXT,
  manager TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS assignments (
  bdr_id INTEGER NOT NULL,
  project_id TEXT NOT NULL,
  kpi_weekly REAL,
  kpi_source TEXT NOT NULL DEFAULT 'seed',
  note TEXT,
  PRIMARY KEY (bdr_id, project_id)
);

CREATE TABLE IF NOT EXISTS aircall_users (
  id INTEGER PRIMARY KEY,
  name TEXT,
  email TEXT
);

CREATE TABLE IF NOT EXISTS numbers (
  id INTEGER PRIMARY KEY,
  name TEXT,
  digits TEXT,
  aircall_user_ids TEXT NOT NULL DEFAULT '[]',
  project_ids TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY,
  aircall_user_id INTEGER,
  number_id INTEGER,
  direction TEXT,
  status TEXT,
  started_at INTEGER,
  answered_at INTEGER,
  ended_at INTEGER,
  duration INTEGER,
  talk_seconds INTEGER NOT NULL DEFAULT 0,
  raw_digits TEXT,
  missed_reason TEXT,
  has_recording INTEGER NOT NULL DEFAULT 0,
  day TEXT
);
CREATE INDEX IF NOT EXISTS calls_day ON calls(day);
CREATE INDEX IF NOT EXISTS calls_user_day ON calls(aircall_user_id, day);

CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY,
  name TEXT,
  ae_notion_id TEXT,
  ae_name TEXT,
  ae_email TEXT,
  bdr_id INTEGER,
  client TEXT,
  booking_date TEXT,
  meeting_date TEXT,
  canal TEXT,
  meeting_type TEXT,
  status TEXT,
  cuenta_target TEXT,
  interlocutor TEXT,
  lead_phone TEXT,
  job_title TEXT,
  url TEXT,
  created_time TEXT,
  last_edited TEXT,
  archived INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS meetings_booking ON meetings(booking_date);

CREATE TABLE IF NOT EXISTS call_ai (
  call_id INTEGER PRIMARY KEY,
  state TEXT NOT NULL,
  outcome TEXT,
  interested INTEGER,
  meeting_booked INTEGER,
  summary TEXT,
  confidence REAL,
  error TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS sync_state (
  source TEXT PRIMARY KEY,
  cursor TEXT
);

CREATE TABLE IF NOT EXISTS sync_log (
  id INTEGER PRIMARY KEY,
  source TEXT,
  started_at TEXT,
  finished_at TEXT,
  ok INTEGER,
  items INTEGER,
  message TEXT
);
`);

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function getSetting(key, fallback) {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? JSON.parse(r.value) : fallback;
}

export function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

export function getCursor(source) {
  return db.prepare('SELECT cursor FROM sync_state WHERE source = ?').get(source)?.cursor ?? null;
}

export function setCursor(source, cursor) {
  db.prepare('INSERT INTO sync_state(source, cursor) VALUES(?, ?) ON CONFLICT(source) DO UPDATE SET cursor = excluded.cursor')
    .run(source, String(cursor));
}

export function clearCursors(...sources) {
  for (const s of sources) db.prepare('DELETE FROM sync_state WHERE source = ?').run(s);
}

export const json = (s, fallback = []) => {
  try { return JSON.parse(s ?? ''); } catch { return fallback; }
};
