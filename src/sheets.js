// Google Sheets (opcional): lee la hoja de asignación de proyectos y actualiza los KPIs semanales.
// Necesita una cuenta de servicio de Google con acceso de lectura a la hoja (GOOGLE_SERVICE_ACCOUNT_JSON).
import crypto from 'node:crypto';
import { config } from './config.js';
import { db, tx } from './db.js';

export const sheetsEnabled = () => Boolean(config.google.serviceAccountJson);

async function accessToken() {
  const sa = JSON.parse(config.google.serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${signature}` }),
  });
  if (!res.ok) throw new Error(`Google OAuth ${res.status}`);
  return (await res.json()).access_token;
}

// Convierte la tabla de la hoja en filas {project, initials, kpi}. Las filas sin nombre de proyecto
// heredan el de la fila anterior (celdas combinadas). Si las mismas iniciales se repiten en un mismo
// proyecto, la segunda aparición se marca como "XX#2" (caso de EC en Easor).
export function parseAllocation(values) {
  const header = values.findIndex((r) => String(r[0] || '').startsWith('Cliente y proyecto'));
  const rows = [];
  let project = null;
  const seen = new Map();
  for (const r of values.slice(header + 1)) {
    if (r[0]) project = String(r[0]).trim();
    const initials = String(r[5] || '').trim();
    if (!project || !initials || initials === '-' || initials === 'TBD') continue;
    const key = `${project}|${initials}`;
    const n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    const kpiMatch = String(r[6] || '').match(/\d+(\.\d+)?/);
    rows.push({ project, initials: n > 1 ? `${initials}#${n}` : initials, kpi: kpiMatch ? Number(kpiMatch[0]) : null });
  }
  return rows;
}

export function applyAllocation(rows) {
  const projects = db.prepare('SELECT id, sheet_match FROM projects WHERE sheet_match IS NOT NULL').all();
  const bdrs = db.prepare('SELECT id, sheet_initials FROM bdrs WHERE sheet_initials IS NOT NULL').all();
  const up = db.prepare(`INSERT INTO assignments(bdr_id, project_id, kpi_weekly, kpi_source) VALUES(?, ?, ?, 'sheet')
    ON CONFLICT(bdr_id, project_id) DO UPDATE SET kpi_weekly = excluded.kpi_weekly, kpi_source = 'sheet'
    WHERE assignments.kpi_source != 'manual'`);
  let applied = 0;
  const unmatched = [];
  tx(() => {
    for (const r of rows) {
      const p = projects.find((x) => r.project.includes(x.sheet_match));
      const b = bdrs.find((x) => x.sheet_initials === r.initials);
      if (!p || !b) { unmatched.push(`${r.project} / ${r.initials}`); continue; }
      up.run(b.id, p.id, r.kpi);
      applied++;
    }
  });
  return { applied, unmatched };
}

export async function syncAllocation() {
  const token = await accessToken();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${config.google.sheetId}/values/${encodeURIComponent(config.google.range)}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Google Sheets ${res.status}`);
  const { values = [] } = await res.json();
  const result = applyAllocation(parseAllocation(values));
  if (result.unmatched.length) console.warn('[sheets] Filas sin emparejar:', result.unmatched.join('; '));
  return result.applied;
}
