// Configuración: variables de entorno (y .env en local). Ninguna clave va en el código.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ROOT = path.resolve(import.meta.dirname, '..');

function loadDotEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
loadDotEnv();

const env = process.env;
// Al pegar claves en un panel es fácil arrastrar espacios o saltos de línea.
const clean = (v) => v?.trim() || undefined;
const dataDir = env.DATA_DIR || path.join(ROOT, 'data');
fs.mkdirSync(dataDir, { recursive: true });

// Secreto de sesión: obligatorio en producción; en local se genera y se guarda en data/.
function sessionSecret() {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (env.NODE_ENV === 'production') throw new Error('Falta SESSION_SECRET');
  const f = path.join(dataDir, '.session-secret');
  if (!fs.existsSync(f)) fs.writeFileSync(f, crypto.randomBytes(32).toString('hex'));
  return fs.readFileSync(f, 'utf8').trim();
}

export const config = {
  root: ROOT,
  port: Number(env.PORT || 3000),
  dataDir,
  production: env.NODE_ENV === 'production',
  // En Render, sin DATA_DIR apuntando a un disco, la base se borra en cada reinicio.
  ephemeralStorage: Boolean(env.RENDER) && !env.DATA_DIR,
  sessionSecret: sessionSecret(),
  tz: 'Europe/Madrid',
  syncIntervalMin: Number(env.SYNC_INTERVAL_MIN || 10),
  aircall: {
    id: clean(env.AIRCALL_API_ID),
    token: clean(env.AIRCALL_API_TOKEN),
    backfillDays: Number(env.AIRCALL_BACKFILL_DAYS || 60),
  },
  notion: {
    token: clean(env.NOTION_TOKEN),
    meetingsDb: env.NOTION_MEETINGS_DB || '19f8ed0a-a560-8096-8cdf-f1146b0ec18e',
    backfillDays: Number(env.NOTION_BACKFILL_DAYS || 120),
  },
  openai: {
    key: clean(env.OPENAI_API_KEY),
    transcribeModel: env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe',
    model: env.OPENAI_MODEL || 'gpt-4o-mini',
    maxCallsPerSync: Number(env.AI_MAX_CALLS_PER_SYNC || 20),
    minTalkSeconds: Number(env.AI_MIN_TALK_SECONDS || 60),
  },
  google: {
    serviceAccountJson: env.GOOGLE_SERVICE_ACCOUNT_JSON,
    sheetId: env.ALLOCATION_SHEET_ID || '1T-MQfFJDa50xLPs-iVvzmEEvhWS3OHPZUj77b1IjLmE',
    range: env.ALLOCATION_SHEET_RANGE || 'Project Allocation!A1:I60',
  },
  admin: {
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
    name: env.ADMIN_NAME || 'Administrador',
  },
  // Usuario BDR inicial (opcional). BDR_LINK = email del BDR cuyas métricas ve.
  bdrUser: {
    email: env.BDR_EMAIL?.trim().toLowerCase(),
    password: env.BDR_PASSWORD,
    link: env.BDR_LINK?.trim().toLowerCase(),
  },
};
