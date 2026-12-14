// Notion: reuniones del AE Meeting Tracker (SOP de Reporting y Resultados).
import { config } from './config.js';
import { db, tx, getCursor, setCursor, json } from './db.js';
import { addDays, today } from './time.js';
import { progress } from './progress.js';

export const notionEnabled = () => Boolean(config.notion.token);

async function query(body) {
  const res = await fetch(`https://api.notion.com/v1/databases/${config.notion.meetingsDb}/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.notion.token}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30e3),
  });
  if (res.status === 429) {
    await new Promise((r) => setTimeout(r, 2000));
    return query(body);
  }
  if (!res.ok) throw new Error(`Notion ${res.status}`);
  return res.json();
}

const text = (p) => (p?.[p?.type] || []).map?.((t) => t.plain_text).join('') || null;
const select = (p) => p?.[p.type]?.name ?? null;
const date = (p) => p?.date?.start?.slice(0, 10) ?? null;

// Busca la propiedad por nombre exacto o, si cambia algún acento, por su forma normalizada.
function prop(props, name) {
  if (props[name]) return props[name];
  const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const key = Object.keys(props).find((k) => norm(k).startsWith(norm(name)));
  return key ? props[key] : undefined;
}

export function meetingRow(page) {
  const p = page.properties;
  const ae = prop(p, 'Account Executive')?.people?.[0] || null;
  return {
    id: page.id,
    name: text(prop(p, 'Meeting Name')),
    ae_notion_id: ae?.id ?? null,
    ae_name: ae?.name ?? null,
    ae_email: ae?.person?.email?.toLowerCase() ?? null,
    client: select(prop(p, 'Client')),
    booking_date: date(prop(p, 'Booking Date')),
    meeting_date: date(prop(p, 'Meeting Date')),
    canal: select(prop(p, 'Canal')),
    meeting_type: select(prop(p, 'Meeting Type')),
    status: select(prop(p, 'Meeting Status')),
    cuenta_target: select(prop(p, 'Cuenta Target')),
    interlocutor: select(prop(p, 'Interlocutor V')),
    lead_phone: prop(p, 'Lead Phone Number')?.phone_number ?? null,
    job_title: text(prop(p, 'Job Title')),
    url: page.url,
    created_time: page.created_time,
    last_edited: page.last_edited_time,
    archived: page.archived || page.in_trash ? 1 : 0,
  };
}

function bdrResolver() {
  const bdrs = db.prepare('SELECT id, name, email, notion_aliases FROM bdrs').all();
  const norm = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  return (m) => {
    for (const b of bdrs) {
      if (m.ae_email && b.email && m.ae_email === b.email.toLowerCase()) return b.id;
    }
    for (const b of bdrs) {
      const names = [b.name, ...json(b.notion_aliases)].map(norm);
      if (m.ae_name && names.includes(norm(m.ae_name))) return b.id;
    }
    return null;
  };
}

export function relinkMeetings() {
  const resolve = bdrResolver();
  const rows = db.prepare('SELECT id, ae_name, ae_email FROM meetings').all();
  const up = db.prepare('UPDATE meetings SET bdr_id = ? WHERE id = ?');
  tx(() => { for (const r of rows) up.run(resolve(r), r.id); });
}

export async function syncMeetings() {
  const cursor = getCursor('notion_meetings');
  const filter = cursor
    ? { timestamp: 'last_edited_time', last_edited_time: { on_or_after: new Date(new Date(cursor).getTime() - 3600e3).toISOString() } }
    : { property: 'Booking Date', date: { on_or_after: addDays(today(), -config.notion.backfillDays) } };
  const startedAt = new Date().toISOString();
  const resolve = bdrResolver();
  const cols = ['id', 'name', 'ae_notion_id', 'ae_name', 'ae_email', 'bdr_id', 'client', 'booking_date', 'meeting_date', 'canal',
    'meeting_type', 'status', 'cuenta_target', 'interlocutor', 'lead_phone', 'job_title', 'url', 'created_time', 'last_edited', 'archived'];
  const stmt = db.prepare(`INSERT INTO meetings(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})
    ON CONFLICT(id) DO UPDATE SET ${cols.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')}`);
  let count = 0;
  let next;
  do {
    const data = await query({ page_size: 100, filter, ...(next ? { start_cursor: next } : {}) });
    const rows = data.results.map(meetingRow).map((m) => ({ ...m, bdr_id: resolve(m) }));
    tx(() => { for (const m of rows) stmt.run(...cols.map((c) => m[c])); });
    count += rows.length;
    progress.items = count;
    next = data.has_more ? data.next_cursor : null;
  } while (next);
  setCursor('notion_meetings', startedAt);
  return count;
}
