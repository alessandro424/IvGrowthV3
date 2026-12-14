// Ejecuta una sincronización completa (Aircall, Notion, Sheets e IA si está configurada) y sale.
import '../src/db.js';
import { seedIfEmpty } from '../src/seed.js';
import { runSync, syncStatus } from '../src/sync.js';

seedIfEmpty();
const t = Date.now();
await runSync();
const s = syncStatus();
console.log(`Sincronización terminada en ${Math.round((Date.now() - t) / 1000)} s`);
console.table(s.sources.map(({ label, state, last_ok, error }) => ({ label, state, last_ok, error })));
console.table(s.log);
