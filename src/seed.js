// Carga inicial de proyectos, BDRs, asignaciones y números desde config/seed.json.
// Solo se ejecuta si la base está vacía: después manda lo que se edite en Configuración.
import fs from 'node:fs';
import path from 'node:path';
import { db, tx, setSetting, getSetting } from './db.js';
import { ROOT } from './config.js';

export function seedIfEmpty() {
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'seed.json'), 'utf8'));
  // Ajustes nuevos que aún no existan en la base (sin tocar los ya editados).
  for (const [k, v] of Object.entries(seed.settings || {})) if (getSetting(k) === undefined) setSetting(k, v);
  const hasProjects = db.prepare('SELECT COUNT(*) n FROM projects').get().n > 0;
  if (hasProjects) return false;
  tx(() => {
    const insP = db.prepare('INSERT INTO projects(id, name, notion_client, sheet_match, manager) VALUES(?, ?, ?, ?, ?)');
    for (const p of seed.projects) insP.run(p.id, p.name, p.notion_client, p.sheet_match, p.manager);
    const insB = db.prepare('INSERT INTO bdrs(name, email, sheet_initials, notion_aliases) VALUES(?, ?, ?, ?)');
    for (const b of seed.bdrs) insB.run(b.name, b.email.toLowerCase(), b.sheet_initials, JSON.stringify(b.notion_aliases || []));
    const bdrId = db.prepare('SELECT id FROM bdrs WHERE email = ?');
    const insA = db.prepare("INSERT INTO assignments(bdr_id, project_id, kpi_weekly, kpi_source, note) VALUES(?, ?, ?, 'seed', ?)");
    for (const a of seed.assignments) {
      const b = bdrId.get(a.bdr.toLowerCase());
      if (b) insA.run(b.id, a.project, a.kpi_weekly, a.note || null);
    }
    const insN = db.prepare('INSERT INTO numbers(id, project_ids) VALUES(?, ?) ON CONFLICT(id) DO UPDATE SET project_ids = excluded.project_ids');
    for (const [id, projects] of Object.entries(seed.numbers || {})) insN.run(Number(id), JSON.stringify(projects));
  });
  console.log('[seed] Proyectos, BDRs, asignaciones y números cargados desde config/seed.json');
  return true;
}
