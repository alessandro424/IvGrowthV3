// Métricas de la Fase 1 (definiciones acordadas en la reunión del 11/12/2026):
//  Actividad (Aircall, solo salientes): llamadas, números únicos, conectadas, > 1 min de conversación, talk time.
//  Output (Notion): reuniones agendadas por Booking Date; las de llamada son Canal = Cold/Warm Calling.
//  Estado: actividad mínima y KPI semanal de la hoja de asignación, prorrateados por días laborables.
//  Ranking: % de consecución del KPI, no volumen.
import { db, getSetting, json } from './db.js';
import { eachDay, workdays, today, setHolidays, isWorkday } from './time.js';
import { OUTCOMES } from './ai.js';

export const CALL_CHANNELS = ['Cold Calling', 'Warm Calling'];
const OUTBOUND_MEETING = "COALESCE(m.canal, '') != 'Inbound Email'";
const CALL_MEETING = `m.canal IN (${CALL_CHANNELS.map((c) => `'${c}'`).join(',')})`;
const QL = "m.cuenta_target = 'Si' AND m.interlocutor = 'Si' AND m.status = 'Completed'";

export function statusFor({ activityOk, kpiTarget, kpiOk }) {
  if (!kpiTarget) return activityOk ? 'sin_kpi_ok' : 'sin_kpi_bajo';
  if (kpiOk) return 'on_track';
  return activityOk ? 'revisar' : 'off_track';
}

function bdrList() {
  return db.prepare('SELECT id, name, email, aircall_user_id, min_calls_day FROM bdrs WHERE active = 1 ORDER BY name').all();
}

function kpiWeeklyByBdr() {
  const rows = db.prepare(`SELECT a.bdr_id, SUM(a.kpi_weekly) kpi, COUNT(*) projects
    FROM assignments a JOIN projects p ON p.id = a.project_id AND p.active = 1 GROUP BY a.bdr_id`).all();
  return new Map(rows.map((r) => [r.bdr_id, r]));
}

function callAgg(from, to) {
  const rows = db.prepare(`
    SELECT c.aircall_user_id uid, COUNT(*) calls, COUNT(DISTINCT c.raw_digits) unique_numbers,
      SUM(c.answered_at IS NOT NULL) connected, SUM(c.talk_seconds > 60) over_1min, SUM(c.talk_seconds) talk_seconds,
      SUM(CASE WHEN a.interested = 1 THEN 1 ELSE 0 END) ai_interested,
      SUM(CASE WHEN a.state = 'ok' THEN 1 ELSE 0 END) ai_analyzed
    FROM calls c LEFT JOIN call_ai a ON a.call_id = c.id
    WHERE c.direction = 'outbound' AND c.day BETWEEN ? AND ? GROUP BY c.aircall_user_id`).all(from, to);
  return new Map(rows.map((r) => [r.uid, r]));
}

function meetingAgg(from, to) {
  const rows = db.prepare(`
    SELECT m.bdr_id, COUNT(*) total, SUM(${OUTBOUND_MEETING}) outbound, SUM(${CALL_MEETING}) by_call,
      SUM(m.status = 'Completed') completed, SUM(m.status = 'No-show') no_show, SUM(${QL}) ql
    FROM meetings m WHERE m.archived = 0 AND m.booking_date BETWEEN ? AND ? AND m.bdr_id IS NOT NULL GROUP BY m.bdr_id`).all(from, to);
  return new Map(rows.map((r) => [r.bdr_id, r]));
}

export function scoreboard(from, to) {
  setHolidays(getSetting('holidays', []));
  const days = workdays(from, to);
  const minDefault = getSetting('min_calls_day', 30);
  const calls = callAgg(from, to);
  const meetings = meetingAgg(from, to);
  const kpis = kpiWeeklyByBdr();
  const rows = bdrList().map((b) => {
    const c = calls.get(b.aircall_user_id) || {};
    const m = meetings.get(b.id) || {};
    const k = kpis.get(b.id);
    const minCalls = (b.min_calls_day ?? minDefault) * days;
    const kpiTarget = k?.kpi ? +(k.kpi * days / 5).toFixed(2) : 0;
    const meetingsOut = m.outbound || 0;
    const activityOk = (c.calls || 0) >= minCalls;
    const kpiOk = kpiTarget > 0 && meetingsOut >= kpiTarget;
    const connected = c.connected || 0;
    return {
      bdr_id: b.id,
      name: b.name,
      linked_aircall: Boolean(b.aircall_user_id),
      calls: c.calls || 0,
      unique_numbers: c.unique_numbers || 0,
      connected,
      over_1min: c.over_1min || 0,
      talk_seconds: c.talk_seconds || 0,
      avg_talk_connected: connected ? Math.round((c.talk_seconds || 0) / connected) : 0,
      over_1min_rate: c.calls ? (c.over_1min || 0) / c.calls : 0,
      ai_interested: c.ai_interested || 0,
      ai_analyzed: c.ai_analyzed || 0,
      meetings_total: m.total || 0,
      meetings_outbound: meetingsOut,
      meetings_by_call: m.by_call || 0,
      meetings_completed: m.completed || 0,
      ql: m.ql || 0,
      min_calls: minCalls,
      activity_ok: activityOk,
      kpi_weekly: k?.kpi || 0,
      kpi_target: kpiTarget,
      kpi_pct: kpiTarget ? meetingsOut / kpiTarget : null,
      status: statusFor({ activityOk, kpiTarget, kpiOk }),
    };
  });
  // Ranking por % de consecución de KPI; desempate por llamadas de más de 1 minuto. Sin KPI, al final.
  rows.sort((a, b) => (b.kpi_pct ?? -1) - (a.kpi_pct ?? -1) || b.over_1min - a.over_1min || b.calls - a.calls);
  rows.forEach((r, i) => { r.rank = r.kpi_pct === null ? null : i + 1; });
  const totals = rows.reduce((t, r) => {
    for (const k of ['calls', 'unique_numbers', 'connected', 'over_1min', 'talk_seconds', 'meetings_total', 'meetings_outbound', 'meetings_by_call']) t[k] = (t[k] || 0) + r[k];
    return t;
  }, {});
  return { from, to, workdays: days, min_calls_day: minDefault, rows, totals };
}

export function bdrDetail(bdrId, from, to) {
  const b = db.prepare('SELECT id, name, email, aircall_user_id, min_calls_day FROM bdrs WHERE id = ?').get(bdrId);
  if (!b) return null;
  const board = scoreboard(from, to);
  const summary = board.rows.find((r) => r.bdr_id === b.id);
  const uid = b.aircall_user_id ?? -1;

  const callDays = new Map(db.prepare(`SELECT day, COUNT(*) calls, SUM(talk_seconds > 60) over_1min, SUM(answered_at IS NOT NULL) connected, SUM(talk_seconds) talk
    FROM calls WHERE direction = 'outbound' AND aircall_user_id = ? AND day BETWEEN ? AND ? GROUP BY day`).all(uid, from, to).map((r) => [r.day, r]));
  const meetDays = new Map(db.prepare(`SELECT booking_date day, COUNT(*) n FROM meetings m WHERE m.archived = 0 AND bdr_id = ? AND booking_date BETWEEN ? AND ? GROUP BY booking_date`)
    .all(b.id, from, to).map((r) => [r.day, r.n]));
  const last = to < today() ? to : today();
  const daily = eachDay(from, last).map((day) => ({
    day,
    workday: isWorkday(day),
    calls: callDays.get(day)?.calls || 0,
    over_1min: callDays.get(day)?.over_1min || 0,
    connected: callDays.get(day)?.connected || 0,
    talk_seconds: callDays.get(day)?.talk || 0,
    meetings: meetDays.get(day) || 0,
  }));

  const projectsById = new Map(db.prepare('SELECT id, name FROM projects').all().map((p) => [p.id, p.name]));
  const byNumber = db.prepare(`SELECT n.id, n.name, n.project_ids, COUNT(*) calls, SUM(c.talk_seconds > 60) over_1min, SUM(c.talk_seconds) talk
    FROM calls c LEFT JOIN numbers n ON n.id = c.number_id
    WHERE c.direction = 'outbound' AND c.aircall_user_id = ? AND c.day BETWEEN ? AND ? GROUP BY n.id ORDER BY calls DESC`).all(uid, from, to)
    .map((r) => {
      const pids = json(r.project_ids);
      return { number_id: r.id, number: r.name || 'Sin número', projects: pids.map((p) => projectsById.get(p) || p), shared: pids.length !== 1, calls: r.calls, over_1min: r.over_1min, talk_seconds: r.talk };
    });

  const assignments = db.prepare(`SELECT a.project_id, p.name, a.kpi_weekly, a.note,
      (SELECT COUNT(*) FROM meetings m WHERE m.archived = 0 AND m.bdr_id = a.bdr_id AND m.client = p.notion_client AND m.booking_date BETWEEN ? AND ? AND ${OUTBOUND_MEETING}) meetings
    FROM assignments a JOIN projects p ON p.id = a.project_id WHERE a.bdr_id = ? ORDER BY p.name`).all(from, to, b.id)
    .map((a) => ({ ...a, kpi_target: a.kpi_weekly ? +(a.kpi_weekly * board.workdays / 5).toFixed(2) : null }));

  const calls = db.prepare(`SELECT c.id, c.started_at, c.raw_digits, c.talk_seconds, c.answered_at IS NOT NULL connected, n.name number,
      a.state ai_state, a.outcome, a.summary
    FROM calls c LEFT JOIN numbers n ON n.id = c.number_id LEFT JOIN call_ai a ON a.call_id = c.id
    WHERE c.direction = 'outbound' AND c.aircall_user_id = ? AND c.day BETWEEN ? AND ? ORDER BY c.started_at DESC LIMIT 200`).all(uid, from, to)
    .map((c) => ({ ...c, outcome_label: c.outcome ? OUTCOMES[c.outcome] : null }));

  const meetings = db.prepare(`SELECT id, name, client, booking_date, meeting_date, canal, meeting_type, status, cuenta_target, interlocutor, url
    FROM meetings WHERE archived = 0 AND bdr_id = ? AND booking_date BETWEEN ? AND ? ORDER BY booking_date DESC, meeting_date DESC`).all(b.id, from, to);

  return { bdr: { id: b.id, name: b.name }, from, to, workdays: board.workdays, summary, daily, by_number: byNumber, assignments, calls, meetings };
}

export function projectsView(from, to) {
  setHolidays(getSetting('holidays', []));
  const days = workdays(from, to);
  const projects = db.prepare('SELECT * FROM projects WHERE active = 1 ORDER BY name').all();
  const numbers = db.prepare('SELECT id, name, project_ids FROM numbers').all().map((n) => ({ ...n, pids: json(n.project_ids) }));
  return projects.map((p) => {
    const bdrs = db.prepare(`SELECT b.id, b.name, a.kpi_weekly,
        (SELECT COUNT(*) FROM meetings m WHERE m.archived = 0 AND m.bdr_id = b.id AND m.client = ? AND m.booking_date BETWEEN ? AND ? AND ${OUTBOUND_MEETING}) meetings
      FROM assignments a JOIN bdrs b ON b.id = a.bdr_id WHERE a.project_id = ? ORDER BY b.name`).all(p.notion_client, from, to, p.id);
    const m = db.prepare(`SELECT COUNT(*) total, SUM(${OUTBOUND_MEETING}) outbound, SUM(${CALL_MEETING}) by_call, SUM(m.status = 'Completed') completed, SUM(${QL}) ql
      FROM meetings m WHERE m.archived = 0 AND m.client = ? AND m.booking_date BETWEEN ? AND ?`).get(p.notion_client, from, to);
    const own = numbers.filter((n) => n.pids.length === 1 && n.pids[0] === p.id);
    const shared = numbers.filter((n) => n.pids.length > 1 && n.pids.includes(p.id));
    let calls = null;
    if (own.length) {
      calls = db.prepare(`SELECT COUNT(*) calls, SUM(talk_seconds > 60) over_1min, SUM(talk_seconds) talk_seconds FROM calls
        WHERE direction = 'outbound' AND day BETWEEN ? AND ? AND number_id IN (${own.map(() => '?').join(',')})`).get(from, to, ...own.map((n) => n.id));
    }
    const kpiWeekly = bdrs.reduce((s, b) => s + (b.kpi_weekly || 0), 0);
    const kpiTarget = kpiWeekly ? +(kpiWeekly * days / 5).toFixed(2) : 0;
    return {
      id: p.id, name: p.name, manager: p.manager, notion_client: p.notion_client,
      bdrs: bdrs.map((b) => ({ ...b, kpi_target: b.kpi_weekly ? +(b.kpi_weekly * days / 5).toFixed(2) : null })),
      meetings: { total: m.total || 0, outbound: m.outbound || 0, by_call: m.by_call || 0, completed: m.completed || 0, ql: m.ql || 0 },
      kpi_weekly: kpiWeekly, kpi_target: kpiTarget, kpi_pct: kpiTarget ? (m.outbound || 0) / kpiTarget : null,
      calls, own_numbers: own.map((n) => n.name), shared_numbers: shared.map((n) => n.name),
    };
  });
}

export function dataQuality(from, to) {
  const t = today();
  const numbers = db.prepare('SELECT id, name, project_ids, aircall_user_ids FROM numbers ORDER BY name').all()
    .map((n) => ({ id: n.id, name: n.name, projects: json(n.project_ids), users: json(n.aircall_user_ids) }));
  const q = (sql, ...a) => db.prepare(sql).get(...a).n;
  const base = 'FROM meetings m WHERE m.archived = 0 AND m.booking_date BETWEEN ? AND ?';
  return {
    numbers_shared: numbers.filter((n) => n.projects.length > 1),
    numbers_unmapped: numbers.filter((n) => n.projects.length === 0),
    meetings_total: q(`SELECT COUNT(*) n ${base}`, from, to),
    meetings_status_stale: q(`SELECT COUNT(*) n ${base} AND m.status = 'Scheduled' AND m.meeting_date < ?`, from, to, t),
    meetings_no_qualification: q(`SELECT COUNT(*) n ${base} AND (m.cuenta_target IS NULL OR m.interlocutor IS NULL) AND m.meeting_date < ?`, from, to, t),
    meetings_call_no_phone: q(`SELECT COUNT(*) n ${base} AND ${CALL_MEETING} AND (m.lead_phone IS NULL OR m.lead_phone = '')`, from, to),
    meetings_no_canal: q(`SELECT COUNT(*) n ${base} AND m.canal IS NULL`, from, to),
    meetings_unknown_bdr: db.prepare(`SELECT COALESCE(m.ae_name, '(vacío)') ae, COUNT(*) n ${base} AND m.bdr_id IS NULL GROUP BY m.ae_name`).all(from, to),
    meetings_unknown_client: db.prepare(`SELECT m.client, COUNT(*) n ${base} AND (m.client IS NULL OR m.client NOT IN (SELECT notion_client FROM projects WHERE notion_client IS NOT NULL)) GROUP BY m.client`).all(from, to),
    calls_long_no_recording: q("SELECT COUNT(*) n FROM calls WHERE direction = 'outbound' AND talk_seconds > 60 AND has_recording = 0 AND day BETWEEN ? AND ?", from, to),
    bdrs_without_aircall: db.prepare('SELECT name FROM bdrs WHERE active = 1 AND aircall_user_id IS NULL').all().map((r) => r.name),
    bdrs_without_kpi: db.prepare(`SELECT b.name FROM bdrs b WHERE b.active = 1 AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.bdr_id = b.id AND a.kpi_weekly > 0)`).all().map((r) => r.name),
  };
}
