// IVGrowth · Trazabilidad BDR — SPA sin dependencias. Todo el texto que viene de datos se inserta con textContent.
import { dailyChart } from './chart.js';

const app = document.getElementById('app');
const state = { me: null, period: null };

// ---------- utilidades ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v; // CSSOM: compatible con la CSP (sin estilos inline)
    else if (k === 'checked' || k === 'selected' || k === 'value') el[k] = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v; // solo para iconos SVG estáticos
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/login') { state.me = null; go('#/login'); throw new Error('Sesión caducada'); }
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

const nf = new Intl.NumberFormat('es-ES');
const fmt = (n) => nf.format(Math.round(n || 0));
const pct = (x) => (x == null ? '—' : `${Math.round(x * 100)} %`);
const dec = (n) => (n == null ? '—' : new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(n));
function dur(sec) {
  sec = Math.round(sec || 0);
  const hh = Math.floor(sec / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  if (hh) return `${hh} h ${String(mm).padStart(2, '0')} min`;
  if (mm) return `${mm} min ${String(sec % 60).padStart(2, '0')} s`;
  return `${sec} s`;
}
const dayLabel = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dateLabel = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
const timeLabel = (unix) => new Date(unix * 1000).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
function maskPhone(d) {
  if (!d) return '—';
  const s = String(d);
  return s.length > 6 ? `${s.slice(0, s.length - 6)}···${s.slice(-3)}` : s;
}

// ---------- periodo ----------
function iso(d) { return d.toISOString().slice(0, 10); }
function addDays(day, n) { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return iso(d); }
function monday(day) { const wd = new Date(`${day}T12:00:00Z`).getUTCDay(); return addDays(day, wd === 0 ? -6 : 1 - wd); }
const PRESETS = {
  semana: { label: 'Esta semana', range: (t) => [monday(t), t] },
  semana_pasada: { label: 'Semana pasada', range: (t) => [addDays(monday(t), -7), addDays(monday(t), -1)] },
  mes: { label: 'Este mes', range: (t) => [`${t.slice(0, 8)}01`, t] },
  d30: { label: 'Últimos 30 días', range: (t) => [addDays(t, -29), t] },
};
function initPeriod() {
  const saved = JSON.parse(sessionStorage.getItem('ivg_period') || 'null');
  state.period = saved || { preset: 'semana' };
}
function periodRange() {
  const t = state.me?.today || iso(new Date());
  const p = state.period;
  if (p.preset && PRESETS[p.preset]) return PRESETS[p.preset].range(t);
  return [p.from, p.to];
}
const periodQuery = () => { const [from, to] = periodRange(); return `from=${from}&to=${to}`; };

function periodFilter(onChange) {
  const [from, to] = periodRange();
  const setPreset = (k) => { state.period = { preset: k }; sessionStorage.setItem('ivg_period', JSON.stringify(state.period)); onChange(); };
  const fromIn = h('input', { type: 'date', value: from, 'aria-label': 'Desde' });
  const toIn = h('input', { type: 'date', value: to, 'aria-label': 'Hasta' });
  const custom = () => {
    if (!fromIn.value || !toIn.value) return;
    state.period = { from: fromIn.value, to: toIn.value };
    sessionStorage.setItem('ivg_period', JSON.stringify(state.period));
    onChange();
  };
  fromIn.addEventListener('change', custom);
  toIn.addEventListener('change', custom);
  return h('div', { class: 'filters' },
    h('div', { class: 'seg', role: 'group', 'aria-label': 'Periodo' },
      Object.entries(PRESETS).map(([k, p]) => h('button', { class: state.period.preset === k ? 'on' : '', onclick: () => setPreset(k) }, p.label))),
    fromIn, h('span', { class: 'muted' }, '→'), toIn);
}

// ---------- estados ----------
const ICONS = {
  check: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M4.8 8.2l2.1 2.1 4.3-4.5" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  alert: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l7 12.5H1z" fill="currentColor"/><path d="M8 6v4" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><circle cx="8" cy="12" r="1" fill="#fff"/></svg>',
  cross: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="currentColor"/><path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>',
  dash: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5 8h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};
const STATUS = {
  on_track: { label: 'En objetivo', icon: 'check', help: 'KPI de reuniones cumplido en el periodo' },
  revisar: { label: 'Revisar', icon: 'alert', help: 'Hace la actividad mínima pero no llega al KPI: revisar calidad de las llamadas' },
  off_track: { label: 'Por debajo', icon: 'cross', help: 'Ni actividad mínima ni KPI de reuniones' },
  sin_kpi_ok: { label: 'Sin KPI', icon: 'dash', help: 'No tiene KPI semanal asignado' },
  sin_kpi_bajo: { label: 'Sin KPI', icon: 'dash', help: 'No tiene KPI semanal asignado y no llega a la actividad mínima' },
};
const statusChip = (s) => {
  const st = STATUS[s] || STATUS.sin_kpi_ok;
  const el = h('span', { class: `status ${s}`, title: st.help }, st.label);
  el.insertAdjacentHTML('afterbegin', ICONS[st.icon]);
  return el;
};

function meter(p) {
  if (p == null) return h('span', { class: 'muted' }, 'Sin KPI');
  const max = 1.5;
  const fill = Math.min(p, max) / max * 100;
  return h('div', { class: 'meter', title: `${Math.round(p * 100)} % del KPI` },
    h('div', { class: 'bar' },
      h('div', { class: 'fill', style: `width:${fill}%` }),
      h('div', { class: 'target', style: `left:${100 / max}%` })),
    h('span', { class: 'pct' }, pct(p)));
}

const tile = (label, value, sub, hero) => h('div', { class: `tile${hero ? ' hero' : ''}` },
  h('div', { class: 'label' }, label), h('div', { class: 'value' }, value), sub ? h('div', { class: 'sub' }, sub) : null);

function table(headers, rows, opts = {}) {
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, headers.map((x) => h('th', { class: x.r ? 'r' : '' }, x.t ?? x)))),
    h('tbody', {}, rows.length ? rows : h('tr', {}, h('td', { colspan: headers.length, class: 'empty' }, opts.empty || 'Sin datos en este periodo')))));
}
const td = (v, r) => h('td', { class: r ? 'r num' : '' }, v);

// replaceChildren convierte null en el texto «null»: se filtra antes.
const fill = (el, ...children) => el.replaceChildren(...children.flat().filter((c) => c != null && c !== false));

const footer = () => h('div', { class: 'foot' }, h('span', {}, 'IVGrowth · Estrategias Go-To-Market B2B'), h('span', {}, 'Estrategia que se convierte en crecimiento.'));

// ---------- router ----------
function go(hash) { if (location.hash !== hash) location.hash = hash; else render(); }
window.addEventListener('hashchange', render);

const ROUTES = [
  { re: /^#\/login$/, view: viewLogin, public: true },
  { re: /^#\/$/, view: viewScoreboard },
  { re: /^#\/yo$/, view: viewMine },
  { re: /^#\/bdr\/(\d+)$/, view: (m) => viewBdr(Number(m[1])), admin: true },
  { re: /^#\/proyectos$/, view: viewProjects, admin: true },
  { re: /^#\/calidad$/, view: viewQuality, admin: true },
  { re: /^#\/config$/, view: viewConfig, admin: true },
  { re: /^#\/sync$/, view: viewSync, admin: true },
];

// Página de inicio de cada portal.
const home = () => (state.me?.role !== 'admin' && state.me?.bdr ? '#/yo' : '#/');

async function render() {
  document.getElementById('tooltip').hidden = true;
  let hash = location.hash;
  if (!state.me && hash !== '#/login') {
    try { state.me = await api('/api/me'); } catch { return go('#/login'); }
  }
  if (!hash) hash = home();
  const r = ROUTES.find((x) => x.re.test(hash)) || ROUTES[1];
  if (r.public) return r.view();
  if (r.admin && state.me.role !== 'admin') return go(home()); // la API también responde 403
  shell(hash);
  const main = document.querySelector('main');
  fill(main, h('div', { class: 'loading' }, 'Cargando…'));
  try {
    await r.view(hash.match(r.re));
  } catch (e) {
    fill(main, h('div', { class: 'card' }, h('p', { class: 'error' }, e.message)));
  }
}

function shell(hash) {
  const me = state.me;
  const admin = me.role === 'admin';
  const portal = admin ? 'Portal Admin' : 'Portal BDR';
  document.title = `IVGrowth · ${portal}`;
  const section = (text) => h('div', { class: 'section' }, text);
  const link = (href, text) => h('a', { href, class: hash === href || (href === '#/' && hash.startsWith('#/bdr/')) ? 'active' : '' }, text);
  const nav = admin
    ? [section('Equipo'), link('#/', 'Scoreboard completo'), link('#/proyectos', 'Proyectos'), link('#/calidad', 'Calidad del dato'),
      me.bdr ? link('#/yo', 'Mis métricas') : null,
      section('Control'), link('#/config', 'Usuarios y configuración'), link('#/sync', 'Sincronización')]
    : [section('Mi espacio'), me.bdr ? link('#/yo', 'Mis métricas') : null, link('#/', 'Scoreboard del equipo')];
  app.replaceChildren(h('div', { class: `shell ${admin ? 'portal-admin' : 'portal-bdr'}` },
    h('aside', { class: 'sidebar' },
      h('div', { class: 'portal-head' },
        h('img', { class: 'logo', src: `/img/ivgrowth-logo-${admin ? 'blanco' : 'navy'}.png`, alt: 'IVGrowth' }),
        h('span', { class: 'portal-badge' }, portal)),
      h('nav', {}, nav),
      h('div', { class: 'me' },
        h('strong', {}, me.name || me.email),
        h('span', { class: 'role' }, me.role === 'admin' ? 'Administrador' : 'BDR'),
        h('div', {},
          h('button', { onclick: changePassword }, 'Contraseña'),
          h('button', { onclick: async () => { await api('/api/logout', { method: 'POST', body: {} }); state.me = null; go('#/login'); } }, 'Salir'))),
      h('div', { class: 'sig' }, 'IVGrowth · Estrategias Go-To-Market B2B')),
    h('main', {})));
}

async function changePassword() {
  const current = prompt('Contraseña actual');
  if (!current) return;
  const next = prompt('Nueva contraseña (mínimo 10 caracteres)');
  if (!next) return;
  try { await api('/api/me/password', { method: 'POST', body: { current, next } }); alert('Contraseña actualizada'); } catch (e) { alert(e.message); }
}

// ---------- login ----------
function viewLogin() {
  document.title = 'IVGrowth';
  const err = h('div', { class: 'error', role: 'alert' });
  const email = h('input', { type: 'email', name: 'email', autocomplete: 'username', required: true });
  const password = h('input', { type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn', type: 'submit' }, 'Entrar');
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true;
      err.textContent = '';
      try {
        await api('/api/login', { method: 'POST', body: { email: email.value, password: password.value } });
        state.me = await api('/api/me');
        go(home());
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    },
  },
  h('img', { src: '/img/ivgrowth-logo-navy.png', alt: 'IVGrowth' }),
  h('h2', {}, 'Accede a tu portal'),
  h('p', { class: 'muted', style: 'margin:0 0 6px' }, 'Usa tu email de IVGrowth.'),
  h('label', {}, 'Email', email),
  h('label', {}, 'Contraseña', password),
  err, btn,
  h('p', { class: 'muted small' }, '¿Sin acceso? Pídeselo a tu manager.'));
  app.replaceChildren(h('div', { class: 'login' },
    h('section', { class: 'login-brand' },
      h('img', { src: '/img/ivgrowth-isotipo-blanco.png', alt: '' }),
      h('div', {},
        h('div', { class: 'eyebrow' }, 'Portal del equipo'),
        h('h1', { class: 'wordmark' }, 'IVGrowth'),
        h('p', {}, 'Estrategia que se convierte en crecimiento.')),
      h('footer', {}, 'IVGrowth · Estrategias Go-To-Market B2B')),
    h('section', { class: 'login-form' }, form)));
  email.focus();
}

// ---------- estado de los datos ----------
const SYNC_STATE = {
  ok: { label: 'Al día', cls: 'on_track', icon: 'check' },
  cargando: { label: 'Cargando…', cls: 'revisar', icon: 'dash' },
  en_cola: { label: 'En cola', cls: 'sin_kpi_ok', icon: 'dash' },
  nunca: { label: 'Sin sincronizar', cls: 'sin_kpi_ok', icon: 'dash' },
  error: { label: 'Error', cls: 'off_track', icon: 'cross' },
  sin_configurar: { label: 'Sin configurar', cls: 'off_track', icon: 'alert' },
};
const STEP_LABELS = {
  google_sheets: 'KPIs de la hoja de asignación', aircall_usuarios: 'Usuarios de Aircall', aircall_llamadas: 'Llamadas recientes',
  aircall_numeros: 'Números de Aircall', aircall_historico: 'Histórico de llamadas', notion_reuniones: 'Reuniones de Notion', ia_llamadas: 'Análisis de llamadas con IA',
};
function ago(isoTime) {
  if (!isoTime) return 'nunca';
  const min = Math.max(0, Math.round((Date.now() - new Date(isoTime).getTime()) / 60e3));
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  if (min < 48 * 60) return `hace ${Math.round(min / 60)} h`;
  return `el ${new Date(isoTime).toLocaleDateString('es-ES')}`;
}
function syncChip(s) {
  const optionalOff = s.state === 'sin_configurar' && s.optional;
  const st = optionalOff ? { label: 'No conectada (opcional)', cls: 'sin_kpi_ok', icon: 'dash' } : SYNC_STATE[s.state];
  const el = h('span', { class: `status ${st.cls}` }, st.label);
  el.insertAdjacentHTML('afterbegin', ICONS[st.icon]);
  return el;
}

async function startSync(full) {
  if (full && !confirm('Se volverán a leer todas las llamadas y reuniones del histórico. Tarda varios minutos y no borra nada. ¿Continuar?')) return;
  await api('/api/admin/sync', { method: 'POST', body: { full: Boolean(full) } });
}

// Panel vivo: se actualiza solo mientras está en pantalla. onData se llama cuando entran datos nuevos.
function dataPanel({ onData, detailed = false, onStatus } = {}) {
  const admin = state.me.role === 'admin';
  const box = h('div', { class: admin ? 'card data-panel' : 'data-note muted small' });
  let signature = null;
  let shown = false;

  const draw = (s) => {
    if (!admin) {
      box.textContent = s.running && !s.calls_updated_at ? 'Cargando los datos por primera vez…'
        : `Llamadas actualizadas ${ago(s.calls_updated_at)} · Reuniones actualizadas ${ago(s.meetings_updated_at)}${s.running ? ' · actualizando…' : ''}`;
      return;
    }
    const error = h('div', { class: 'error', role: 'alert' });
    const button = h('button', {
      class: 'btn', disabled: s.running,
      onclick: async (e) => { e.target.disabled = true; try { await startSync(false); tick(); } catch (ex) { error.textContent = ex.message; e.target.disabled = false; } },
    }, s.running ? 'Sincronizando…' : 'Sincronizar ahora');
    const items = s.sources.filter((x) => detailed || !x.optional || x.state === 'error').map((x) => {
      const d = s.data[x.key];
      const unit = { aircall: 'llamadas', notion: 'reuniones' }[x.key];
      return h('div', { class: 'source' },
        h('div', { class: 'source-head' }, h('strong', {}, x.label), syncChip(x)),
        h('div', { class: 'muted small' }, x.gives),
        d ? h('div', { class: 'small' }, d.items ? `${fmt(d.items)} ${unit} guardadas desde el ${dateLabel(d.first_day)}` : `Todavía no hay ${unit} guardadas`) : null,
        x.state === 'sin_configurar'
          ? h('div', { class: x.optional ? 'muted small' : 'error' }, x.optional ? x.fallback : `Falta ${x.missing_env.join(' y ')} en Render → Environment`)
          : h('div', { class: 'small' }, `Última lectura correcta: ${ago(x.last_ok)}`),
        x.error ? h('div', { class: 'error' }, x.error) : null);
    });
    const p = s.progress;
    box.replaceChildren(...[
      h('div', { class: 'card-head' },
        h('div', {}, h('h2', {}, 'Origen y estado de los datos'),
          h('p', {}, p ? `Ahora: ${STEP_LABELS[p.step] || 'preparando'}${p.items ? ` · ${fmt(p.items)} leídos` : ''}${p.detail ? ` · ${p.detail}` : ''}` : `Se actualiza solo cada ${s.intervalMin} minutos.`)),
        h('div', { class: 'row-actions' }, detailed ? null : h('a', { href: '#/sync', class: 'btn ghost' }, 'Ver detalle'), button)),
      h('div', { class: 'sources' }, items),
      s.data.aircall.backfill_pending && s.sources[0].last_ok ? h('div', { class: 'callout', style: 'margin-top:12px' }, 'Los últimos 7 días ya están cargados. El histórico sigue entrando: los periodos más antiguos pueden estar incompletos.') : null,
      s.bdrs_unlinked.length && s.data.aircall.items ? h('div', { class: 'callout accent', style: 'margin-top:12px' }, `Sin usuario de Aircall vinculado, salen con 0 llamadas: ${s.bdrs_unlinked.join(', ')}. Se vinculan en Configuración → BDRs.`) : null,
      s.ephemeral ? h('div', { class: 'callout accent', style: 'margin-top:12px' }, 'Render no tiene configurado DATA_DIR: los datos, usuarios y contraseñas se borran en cada reinicio y hay que cargarlos otra vez. Añade un disco en /var/data y la variable DATA_DIR=/var/data.') : null,
      error,
    ].filter(Boolean));
  };

  async function tick() {
    clearTimeout(box.timer);
    if (shown && !box.isConnected) return;
    let next = 15000;
    try {
      const s = await api(admin ? '/api/admin/sync' : '/api/sync');
      draw(s);
      onStatus?.(s);
      if (s.running) next = 2500;
      const sig = admin ? s.sources.map((x) => x.last_ok).join('|') : `${s.calls_updated_at}|${s.meetings_updated_at}`;
      const changed = signature !== null && sig !== signature;
      signature = sig;
      // No se refresca la tabla mientras se edita una fecha.
      if (changed && onData && box.isConnected && document.activeElement?.type !== 'date') return onData();
    } catch (e) {
      if (!state.me) return;
      box.replaceChildren(h('p', { class: 'error' }, `No se puede leer el estado de los datos: ${e.message}`));
    }
    shown = true;
    box.timer = setTimeout(tick, next);
  }
  return { box, ready: tick() };
}

// ---------- scoreboard ----------
async function viewScoreboard() {
  const main = document.querySelector('main');
  const data = await api(`/api/scoreboard?${periodQuery()}`);
  const admin = state.me.role === 'admin';
  const myId = state.me.bdr?.id;
  const ranked = data.rows.filter((r) => r.rank != null);
  const onTrack = ranked.filter((r) => r.status === 'on_track').length;

  const tiles = admin
    ? h('div', { class: 'tiles' },
      tile('BDRs en objetivo', `${onTrack} / ${ranked.length}`, 'con KPI asignado', true),
      tile('Reuniones agendadas', fmt(data.totals.meetings_outbound), `${fmt(data.totals.meetings_by_call)} por llamada`),
      tile('Llamadas salientes', fmt(data.totals.calls), `${fmt(data.totals.unique_numbers)} números únicos`),
      tile('Conversaciones > 1 min', fmt(data.totals.over_1min), data.totals.calls ? `${pct(data.totals.over_1min / data.totals.calls)} de las llamadas` : ''),
      tile('Talk time', dur(data.totals.talk_seconds), `${data.workdays} días laborables`))
    : (() => {
      const mine = data.rows.find((r) => r.bdr_id === myId);
      if (!mine) return null;
      return h('div', { class: 'tiles' },
        tile('Tu posición', mine.rank ? `${mine.rank}º de ${ranked.length}` : '—', 'por % de KPI', true),
        tile('Tu KPI', pct(mine.kpi_pct), `${fmt(mine.meetings_outbound)} de ${dec(mine.kpi_target)} reuniones`),
        tile('Tus llamadas', fmt(mine.calls), `mínimo ${fmt(mine.min_calls)} en el periodo`),
        tile('Equipo en objetivo', `${onTrack} / ${ranked.length}`));
    })();

  const headers = admin
    ? ['#', 'BDR', 'Estado', 'KPI reuniones', { t: 'Reuniones', r: 1 }, { t: 'Objetivo', r: 1 }, { t: 'Llamadas', r: 1 }, { t: 'Únicos', r: 1 }, { t: 'Conectadas', r: 1 }, { t: '> 1 min', r: 1 }, { t: 'Talk time', r: 1 }]
    : ['#', 'BDR', 'Estado', 'KPI reuniones', { t: 'Reuniones', r: 1 }, { t: 'Objetivo', r: 1 }, { t: 'Llamadas', r: 1 }, { t: '> 1 min', r: 1 }];
  const rows = data.rows.map((r) => {
    const cells = [
      h('td', {}, r.rank ? h('span', { class: `rank${r.rank <= 3 ? ' top' : ''}` }, r.rank) : h('span', { class: 'muted' }, '—')),
      h('td', {}, h('strong', {}, r.name), r.bdr_id === myId ? h('span', { class: 'chip', style: 'margin-left:6px' }, 'Tú') : null),
      h('td', {}, statusChip(r.status)),
      h('td', {}, meter(r.kpi_pct)),
      td(fmt(r.meetings_outbound), 1),
      td(r.kpi_target ? dec(r.kpi_target) : '—', 1),
      h('td', { class: 'r num', title: `Mínimo ${fmt(r.min_calls)}` }, fmt(r.calls), r.activity_ok ? null : h('span', { class: 'chip warn', style: 'margin-left:6px' }, 'bajo mín.')),
    ];
    if (admin) cells.push(td(fmt(r.unique_numbers), 1), td(fmt(r.connected), 1), td(fmt(r.over_1min), 1), td(dur(r.talk_seconds), 1));
    else cells.push(td(fmt(r.over_1min), 1));
    return h('tr', { class: `${admin ? 'click' : ''}${r.bdr_id === myId ? ' me' : ''}`, onclick: admin ? () => go(`#/bdr/${r.bdr_id}`) : null }, cells);
  });

  fill(main, 
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, admin ? 'Scoreboard completo' : 'Scoreboard del equipo'), h('p', {}, 'Ranking por % de consecución del KPI de reuniones, no por volumen. El objetivo se prorratea por días laborables del periodo.')),
      periodFilter(render)),
    admin ? dataPanel({ onData: render }).box : null,
    tiles,
    h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('div', {}, h('h2', {}, 'Ranking del equipo'), h('p', {}, `Del ${dateLabel(data.from)} al ${dateLabel(data.to)} · ${data.workdays} días laborables`)),
        h('div', { class: 'legend' }, Object.entries(STATUS).slice(0, 3).map(([k, s]) => h('span', { title: s.help }, statusChip(k))))),
      table(headers, rows),
      h('p', { class: 'muted small', style: 'margin:10px 0 0' }, 'En objetivo: KPI de reuniones cumplido. Revisar: hace la actividad mínima pero no llega al KPI. Por debajo: ni actividad mínima ni KPI.'),
      admin ? h('p', { class: 'muted small', style: 'margin:10px 0 0' }, 'Haz clic en un BDR para ver su detalle. Reuniones = filas del AE Meeting Tracker con Booking Date en el periodo (sin Inbound). Llamadas = salientes de Aircall.') : dataPanel({ onData: render }).box),
    footer());
}

// ---------- detalle BDR ----------
async function viewMine() {
  if (!state.me.bdr) return go('#/');
  const data = await api(`/api/me/metrics?${periodQuery()}`);
  renderBdr(data, true);
}

async function viewBdr(id) {
  const data = await api(`/api/bdrs/${id}?${periodQuery()}`);
  renderBdr(data, false);
}

function renderBdr(d, own) {
  const main = document.querySelector('main');
  const s = d.summary || {};
  const admin = state.me.role === 'admin';
  const chartBox = h('div', { class: 'chart' });
  const minPerDay = s.min_calls && d.workdays ? s.min_calls / d.workdays : null;
  const days = d.daily.filter((x) => x.calls > 0 || x.workday);

  const projectRows = d.assignments.map((a) => h('tr', {},
    h('td', {}, h('strong', {}, a.name), a.note ? h('div', { class: 'muted small' }, a.note) : null),
    td(a.kpi_weekly != null ? dec(a.kpi_weekly) : '—', 1), td(a.kpi_target != null ? dec(a.kpi_target) : '—', 1), td(fmt(a.meetings), 1),
    h('td', {}, a.kpi_target ? meter(a.meetings / a.kpi_target) : h('span', { class: 'muted' }, 'Sin KPI'))));

  const numberRows = d.by_number.map((n) => h('tr', {},
    td(n.number), h('td', {}, n.projects.length ? n.projects.map((p) => h('span', { class: 'chip' }, p)) : h('span', { class: 'chip warn' }, 'Sin proyecto')),
    td(fmt(n.calls), 1), td(fmt(n.over_1min), 1), td(dur(n.talk_seconds), 1)));

  const meetingRows = d.meetings.map((m) => h('tr', {},
    td(dateLabel(m.booking_date)), td(dateLabel(m.meeting_date)), td(m.client || '—'), td(m.canal || '—'), td(m.status || '—'),
    td([m.cuenta_target, m.interlocutor].every((x) => x === 'Si') ? 'Sí' : (m.cuenta_target || m.interlocutor ? 'No' : '—')),
    h('td', {}, m.url ? h('a', { href: m.url, target: '_blank', rel: 'noopener' }, 'Notion') : '')));

  const hasAi = d.calls.some((c) => c.ai_state);
  const callRows = d.calls.map((c) => h('tr', {},
    td(timeLabel(c.started_at)), td(maskPhone(c.raw_digits)), td(c.number || '—'),
    td(c.connected ? 'Sí' : 'No'), td(c.talk_seconds ? dur(c.talk_seconds) : '—', 1),
    hasAi ? h('td', {}, c.outcome_label ? h('span', { class: 'chip', title: c.summary || '' }, c.outcome_label) : '') : null));

  const dailyRows = days.map((x) => h('tr', {}, td(dayLabel(x.day)), td(fmt(x.calls), 1), td(fmt(x.connected), 1), td(fmt(x.over_1min), 1), td(dur(x.talk_seconds), 1), td(fmt(x.meetings), 1)));

  fill(main, 
    h('div', { class: 'page-head' },
      h('div', {},
        admin && !own ? h('a', { href: '#/', class: 'small' }, '← Scoreboard') : null,
        h('h1', {}, own ? 'Mis métricas' : d.bdr.name),
        h('p', {}, own ? `${d.bdr.name} · del ${dateLabel(d.from)} al ${dateLabel(d.to)}` : `Del ${dateLabel(d.from)} al ${dateLabel(d.to)} · ${d.workdays} días laborables`)),
      periodFilter(render)),
    h('div', { class: 'tiles' },
      h('div', { class: 'tile hero' },
        h('div', { class: 'label' }, 'KPI de reuniones'),
        h('div', { class: 'value' }, pct(s.kpi_pct)),
        h('div', { class: 'sub' }, `${fmt(s.meetings_outbound)} de ${dec(s.kpi_target)} · `, s.rank ? `${s.rank}º del ranking` : 'sin ranking'),
        h('div', { style: 'margin-top:8px' }, statusChip(s.status))),
      tile('Llamadas salientes', fmt(s.calls), `mínimo ${fmt(s.min_calls)} en el periodo`),
      tile('Números únicos', fmt(s.unique_numbers), s.calls ? `${dec(s.calls / Math.max(1, s.unique_numbers))} llamadas por número` : ''),
      tile('Conectadas', fmt(s.connected), s.calls ? `${pct(s.connected / s.calls)} de las llamadas` : ''),
      tile('Conversaciones > 1 min', fmt(s.over_1min), s.calls ? `${pct(s.over_1min_rate)} de las llamadas` : ''),
      tile('Talk time', dur(s.talk_seconds), `media ${dur(s.avg_talk_connected)} por conectada`),
      tile('Reuniones por llamada', fmt(s.meetings_by_call), `${fmt(s.meetings_total)} reuniones en total`)),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' },
        h('div', {}, h('h2', {}, 'Actividad diaria'), h('p', {}, 'Llamadas salientes por día, separando las conversaciones de más de 1 minuto.'))),
      h('div', { class: 'legend' },
        h('span', {}, h('i', { style: 'background:#233858' }), 'Más de 1 min'),
        h('span', {}, h('i', { style: 'background:#547194' }), 'Resto de llamadas'),
        minPerDay ? h('span', {}, h('i', { class: 'dash' }), `Mínimo diario (${fmt(minPerDay)})`) : null),
      chartBox,
      h('details', { class: 'table-view' }, h('summary', {}, 'Ver como tabla'),
        table(['Día', { t: 'Llamadas', r: 1 }, { t: 'Conectadas', r: 1 }, { t: '> 1 min', r: 1 }, { t: 'Talk time', r: 1 }, { t: 'Reuniones', r: 1 }], dailyRows))),
    h('div', { class: 'grid g2' },
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('div', {}, h('h2', {}, 'Proyectos y KPI'), h('p', {}, 'KPI semanal de la hoja de asignación; reuniones por cliente en Notion.'))),
        table(['Proyecto', { t: 'KPI/sem', r: 1 }, { t: 'Objetivo', r: 1 }, { t: 'Reuniones', r: 1 }, 'Consecución'], projectRows, { empty: 'Sin proyectos asignados' })),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('div', {}, h('h2', {}, 'Llamadas por número de Aircall'), h('p', {}, 'Un número compartido entre proyectos no permite repartir las llamadas por cliente.'))),
        table(['Número', 'Proyectos', { t: 'Llamadas', r: 1 }, { t: '> 1 min', r: 1 }, { t: 'Talk time', r: 1 }], numberRows))),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', {}, h('h2', {}, 'Reuniones agendadas'), h('p', {}, 'QL = Cuenta Target y Interlocutor Válido en «Si» (y reunión completada).'))),
      table(['Booking', 'Reunión', 'Cliente', 'Canal', 'Estado', 'QL', ''], meetingRows)),
    h('div', { class: 'card' },
      h('div', { class: 'card-head' }, h('div', {}, h('h2', {}, 'Últimas llamadas'), h('p', {}, `Las 200 más recientes del periodo. ${hasAi ? 'Resultado clasificado por IA a partir de la grabación.' : ''}`))),
      table(['Fecha', 'Teléfono', 'Número', 'Conectada', { t: 'Conversación', r: 1 }, hasAi ? 'Resultado IA' : null].filter(Boolean), callRows)),
    footer());

  const draw = () => dailyChart(chartBox, days.map((x) => ({
    key: x.day, label: dayLabel(x.day),
    segments: [{ name: 'Más de 1 min', value: x.over_1min, color: '#233858' }, { name: 'Resto de llamadas', value: x.calls - x.over_1min, color: '#547194' }],
    extra: [['Conectadas', x.connected], ['Reuniones agendadas', x.meetings]],
  })), { reference: minPerDay ? { value: minPerDay, label: `Mínimo ${fmt(minPerDay)}` } : null });
  draw();
  window.onresize = () => { if (chartBox.isConnected) draw(); };
}

// ---------- proyectos ----------
async function viewProjects() {
  const main = document.querySelector('main');
  const data = await api(`/api/projects?${periodQuery()}`);
  const rows = data.projects.map((p) => h('tr', {},
    h('td', {}, h('strong', {}, p.name), p.manager ? h('div', { class: 'muted small' }, p.manager) : null),
    h('td', {}, p.bdrs.length ? p.bdrs.map((b) => h('div', { class: 'small' }, `${b.name}`, h('span', { class: 'muted' }, ` · ${b.meetings} reun.${b.kpi_target ? ` de ${dec(b.kpi_target)}` : ''}`))) : h('span', { class: 'muted' }, '—')),
    td(fmt(p.meetings.outbound), 1), td(fmt(p.meetings.by_call), 1), td(p.kpi_target ? dec(p.kpi_target) : '—', 1),
    h('td', {}, p.kpi_target ? meter(p.kpi_pct) : h('span', { class: 'muted' }, 'Sin KPI')),
    td(fmt(p.meetings.completed), 1), td(fmt(p.meetings.ql), 1),
    h('td', { class: 'small' }, p.calls ? `${fmt(p.calls.calls)} llamadas · ${fmt(p.calls.over_1min)} > 1 min` : h('span', { class: 'muted' }, p.shared_numbers.length ? 'Número compartido' : 'Sin número propio'))));
  fill(main, 
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Proyectos'), h('p', {}, 'Reuniones por cliente (Notion) frente al KPI semanal de la hoja de asignación.')),
      periodFilter(render)),
    h('div', { class: 'card' },
      table(['Proyecto', 'BDRs', { t: 'Reuniones', r: 1 }, { t: 'Por llamada', r: 1 }, { t: 'Objetivo', r: 1 }, 'Consecución', { t: 'Completadas', r: 1 }, { t: 'QL', r: 1 }, 'Llamadas (número propio)'], rows),
      h('p', { class: 'muted small', style: 'margin:10px 0 0' }, 'Las llamadas por proyecto solo se pueden atribuir cuando el número de Aircall es exclusivo del proyecto. Completadas y QL dependen de que el manager actualice Meeting Status, Cuenta Target e Interlocutor Válido en Notion.')),
    footer());
}

// ---------- calidad del dato ----------
async function viewQuality() {
  const main = document.querySelector('main');
  const q = await api(`/api/quality?${periodQuery()}`);
  const item = (label, n, help) => h('tr', {}, td(label), td(fmt(n), 1), h('td', { class: 'muted small' }, help));
  fill(main, 
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Calidad del dato'), h('p', {}, 'Lo que hay que corregir en Notion y Aircall para que las métricas sean fiables.')),
      periodFilter(render)),
    h('div', { class: 'grid g2' },
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, `Notion · ${fmt(q.meetings_total)} reuniones en el periodo`)),
        table(['Problema', { t: 'Filas', r: 1 }, 'Por qué importa'], [
          item('Reunión ya pasada y sigue en «Scheduled»', q.meetings_status_stale, 'Sin Meeting Status no se mide show-up ni QL'),
          item('Reunión pasada sin Cuenta Target o Interlocutor', q.meetings_no_qualification, 'Necesario para calcular QL'),
          item('Reunión por llamada sin teléfono del lead', q.meetings_call_no_phone, 'Impide cruzar la reunión con la llamada de Aircall'),
          item('Sin Canal', q.meetings_no_canal, 'No se sabe si viene de llamada'),
        ])),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', {}, 'Asignaciones y números')),
        h('dl', { class: 'kv' },
          h('dt', {}, 'Números compartidos'), h('dd', {}, q.numbers_shared.length ? q.numbers_shared.map((n) => h('div', {}, n.name)) : 'Ninguno'),
          h('dt', {}, 'Números sin proyecto'), h('dd', {}, q.numbers_unmapped.length ? q.numbers_unmapped.map((n) => h('div', {}, n.name)) : 'Ninguno'),
          h('dt', {}, 'BDRs sin usuario de Aircall'), h('dd', {}, q.bdrs_without_aircall.join(', ') || 'Ninguno'),
          h('dt', {}, 'BDRs sin KPI'), h('dd', {}, q.bdrs_without_kpi.join(', ') || 'Ninguno'),
          h('dt', {}, 'Reuniones sin BDR reconocido'), h('dd', {}, q.meetings_unknown_bdr.length ? q.meetings_unknown_bdr.map((r) => h('div', {}, `${r.ae}: ${r.n}`)) : 'Ninguna'),
          h('dt', {}, 'Clientes de Notion sin proyecto'), h('dd', {}, q.meetings_unknown_client.length ? q.meetings_unknown_client.map((r) => h('div', {}, `${r.client || '(vacío)'}: ${r.n}`)) : 'Ninguno'),
          h('dt', {}, 'Llamadas > 1 min sin grabación'), h('dd', {}, fmt(q.calls_long_no_recording))),
        h('p', { class: 'muted small' }, 'Los números y KPIs se corrigen en Configuración.'))),
    footer());
}

// ---------- configuración ----------
async function viewConfig() {
  const main = document.querySelector('main');
  const cfg = await api('/api/admin/config');
  const tab = sessionStorage.getItem('ivg_cfg_tab') || 'usuarios';
  const body = h('div', {});
  const tabs = { usuarios: 'Usuarios', bdrs: 'BDRs', kpis: 'KPIs por proyecto', numeros: 'Números de Aircall', ajustes: 'Ajustes' };
  const setTab = (k) => { sessionStorage.setItem('ivg_cfg_tab', k); render(); };
  fill(main, 
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, 'Configuración'), h('p', {}, 'Usuarios, vinculación de fuentes y objetivos.'))),
    h('div', { class: 'card' },
      h('div', { class: 'tabs' }, Object.entries(tabs).map(([k, v]) => h('button', { class: tab === k ? 'on' : '', onclick: () => setTab(k) }, v))),
      body),
    footer());
  const bdrName = (id) => cfg.bdrs.find((b) => b.id === id)?.name || '—';
  const save = async (fn) => { try { await fn(); render(); } catch (e) { alert(e.message); } };

  if (tab === 'usuarios') {
    const out = h('div', {});
    const showSecrets = (list) => out.replaceChildren(h('div', { class: 'callout accent', style: 'margin-bottom:12px' },
      h('strong', {}, 'Contraseñas generadas: cópialas ahora, no se vuelven a mostrar.'),
      list.map((x) => h('div', {}, `${x.name || x.email} · ${x.email} · `, h('span', { class: 'secret' }, x.password)))));
    const email = h('input', { type: 'email', placeholder: 'email@ivgrowth.com' });
    const role = h('select', {}, h('option', { value: 'bdr' }, 'BDR'), h('option', { value: 'admin' }, 'Administrador'));
    const bdr = h('select', {}, h('option', { value: '' }, '(vincular a BDR)'), cfg.bdrs.map((b) => h('option', { value: b.id }, b.name)));
    body.append(out,
      h('div', { class: 'filters', style: 'margin-bottom:14px' }, email, role, bdr,
        h('button', { class: 'btn', onclick: async () => { try { const r = await api('/api/admin/users', { method: 'POST', body: { email: email.value, role: role.value, bdr_id: bdr.value || null } }); showSecrets([r]); } catch (e) { alert(e.message); } } }, 'Crear usuario'),
        h('button', { class: 'btn ghost', onclick: async () => { const r = await api('/api/admin/users/bulk-bdrs', { method: 'POST', body: {} }); if (r.created.length) showSecrets(r.created); else alert('Todos los BDRs activos ya tienen usuario'); } }, 'Crear acceso a todos los BDRs')),
      table(['Usuario', 'Rol', 'BDR', 'Último acceso', 'Activo', ''], cfg.users.map((u) => h('tr', {},
        h('td', {}, h('strong', {}, u.name || ''), h('div', { class: 'muted small' }, u.email)),
        td(u.role === 'admin' ? 'Administrador' : 'BDR'), td(u.bdr_id ? bdrName(u.bdr_id) : '—'), td(u.last_login ? new Date(`${u.last_login}Z`).toLocaleString('es-ES') : 'Nunca'),
        td(u.active ? 'Sí' : 'No'),
        h('td', {}, h('div', { class: 'row-actions' },
          h('button', { class: 'btn ghost sm', onclick: async () => { if (!confirm(`¿Generar una nueva contraseña para ${u.email}?`)) return; try { const r = await api(`/api/admin/users/${u.id}/reset`, { method: 'POST', body: {} }); showSecrets([{ ...u, ...r }]); } catch (e) { alert(e.message); } } }, 'Nueva contraseña'),
          h('button', { class: 'btn ghost sm', onclick: () => save(() => api(`/api/admin/users/${u.id}`, { method: 'PUT', body: { active: !u.active } })) }, u.active ? 'Desactivar' : 'Activar')))))));
  }

  if (tab === 'bdrs') {
    body.append(h('p', { class: 'muted small', style: 'margin-top:0' }, 'Cada BDR se vincula a su usuario de Aircall (por email) y a su persona en Notion (por email o alias). El mínimo de llamadas diario vacío usa el valor general.'),
      table(['BDR', 'Usuario de Aircall', 'Alias en Notion', 'Iniciales hoja', { t: 'Mín. llamadas/día', r: 1 }, 'Activo', ''], cfg.bdrs.map((b) => {
        const ac = h('select', {}, h('option', { value: '' }, '(sin vincular)'), cfg.aircall_users.map((u) => h('option', { value: u.id, selected: u.id === b.aircall_user_id }, u.name)));
        const aliases = h('input', { type: 'text', value: b.notion_aliases.join(', '), placeholder: 'p. ej. jmfloriano' });
        const ini = h('input', { type: 'text', class: 'inline-input', value: b.sheet_initials || '' });
        const min = h('input', { type: 'number', class: 'inline-input', min: 0, value: b.min_calls_day ?? '', placeholder: String(cfg.settings.min_calls_day) });
        const active = h('input', { type: 'checkbox', checked: Boolean(b.active) });
        return h('tr', {}, h('td', {}, h('strong', {}, b.name), h('div', { class: 'muted small' }, b.email)), h('td', {}, ac), h('td', {}, aliases), h('td', {}, ini), h('td', { class: 'r' }, min), h('td', {}, active),
          h('td', {}, h('button', { class: 'btn sm', onclick: () => save(() => api(`/api/admin/bdrs/${b.id}`, { method: 'PUT', body: { aircall_user_id: ac.value, notion_aliases: aliases.value.split(',').map((x) => x.trim()).filter(Boolean), sheet_initials: ini.value, min_calls_day: min.value, active: active.checked } })) }, 'Guardar')));
      })));
  }

  if (tab === 'kpis') {
    const projects = cfg.projects.filter((p) => p.active);
    const bSel = h('select', {}, cfg.bdrs.filter((b) => b.active).map((b) => h('option', { value: b.id }, b.name)));
    const pSel = h('select', {}, projects.map((p) => h('option', { value: p.id }, p.name)));
    const kIn = h('input', { type: 'number', class: 'inline-input', min: 0, step: 0.5, placeholder: 'KPI' });
    body.append(
      h('p', { class: 'muted small', style: 'margin-top:0' }, 'KPI mínimo de reuniones outbound por semana (hoja «Estructura Organizativa de Proyectos»). Los cambios hechos aquí no se sobrescriben al sincronizar la hoja.'),
      h('div', { class: 'filters', style: 'margin-bottom:14px' }, bSel, pSel, kIn,
        h('button', { class: 'btn', onclick: () => save(() => api('/api/admin/assignments', { method: 'PUT', body: { bdr_id: bSel.value, project_id: pSel.value, kpi_weekly: kIn.value } })) }, 'Añadir o actualizar')),
      table(['BDR', 'Proyecto', { t: 'KPI/semana', r: 1 }, 'Origen', 'Nota', ''], cfg.assignments
        .sort((a, b) => bdrName(a.bdr_id).localeCompare(bdrName(b.bdr_id)))
        .map((a) => {
          const k = h('input', { type: 'number', class: 'inline-input', min: 0, step: 0.5, value: a.kpi_weekly ?? '' });
          return h('tr', {}, td(bdrName(a.bdr_id)), td(cfg.projects.find((p) => p.id === a.project_id)?.name || a.project_id), h('td', { class: 'r' }, k),
            td({ seed: 'Hoja (carga inicial)', sheet: 'Hoja', manual: 'Manual' }[a.kpi_source] || a.kpi_source), h('td', { class: 'muted small' }, a.note || ''),
            h('td', {}, h('div', { class: 'row-actions' },
              h('button', { class: 'btn sm', onclick: () => save(() => api('/api/admin/assignments', { method: 'PUT', body: { bdr_id: a.bdr_id, project_id: a.project_id, kpi_weekly: k.value } })) }, 'Guardar'),
              h('button', { class: 'btn ghost sm', onclick: () => confirm('¿Quitar esta asignación?') && save(() => api(`/api/admin/assignments?bdr_id=${a.bdr_id}&project_id=${encodeURIComponent(a.project_id)}`, { method: 'DELETE' })) }, 'Quitar'))));
        })));
  }

  if (tab === 'numeros') {
    const userName = (id) => cfg.aircall_users.find((u) => u.id === id)?.name || id;
    body.append(h('p', { class: 'muted small', style: 'margin-top:0' }, 'Proyecto(s) de cada número de Aircall. Con un solo proyecto, sus llamadas cuentan para ese proyecto; con varios, solo cuentan para el BDR.'),
      table(['Número', 'Usuarios', 'Proyectos', ''], cfg.numbers.map((n) => {
        const sel = h('select', { multiple: true, size: 4, style: 'min-width:220px' }, cfg.projects.map((p) => h('option', { value: p.id, selected: n.project_ids.includes(p.id) }, p.name)));
        return h('tr', {}, h('td', {}, h('strong', {}, n.name || `#${n.id}`), h('div', { class: 'muted small' }, n.digits || '')), td(n.aircall_user_ids.map(userName).join(', ') || '—'), h('td', {}, sel),
          h('td', {}, h('button', { class: 'btn sm', onclick: () => save(() => api(`/api/admin/numbers/${n.id}`, { method: 'PUT', body: { project_ids: [...sel.selectedOptions].map((o) => o.value) } })) }, 'Guardar')));
      })));
  }

  if (tab === 'ajustes') {
    const min = h('input', { type: 'number', min: 0, value: cfg.settings.min_calls_day, class: 'inline-input' });
    const hol = h('textarea', { rows: 4, style: 'width:100%;max-width:520px;font:inherit;border:1px solid #A6AFC1;border-radius:8px;padding:8px' });
    hol.value = cfg.settings.holidays.join(', ');
    body.append(h('dl', { class: 'kv' },
      h('dt', {}, 'Mínimo de llamadas salientes por día laborable'), h('dd', {}, min),
      h('dt', {}, 'Festivos (no cuentan como día laborable)'), h('dd', {}, hol, h('div', { class: 'muted small' }, 'Fechas AAAA-MM-DD separadas por comas. Por defecto, los festivos nacionales.')),
      h('dt', {}, ''), h('dd', {}, h('button', { class: 'btn sm', onclick: () => save(() => api('/api/admin/settings', { method: 'PUT', body: { min_calls_day: min.value, holidays: hol.value.split(/[\s,;]+/).filter(Boolean) } })) }, 'Guardar'))),
    h('div', { class: 'callout', style: 'margin-top:14px' }, 'Pendiente de validar con el equipo: el mínimo de actividad diario. Mientras tanto se aplica este valor a todos los BDRs salvo que tengan uno propio en la pestaña BDRs.'));
  }
}

// ---------- sincronización ----------
async function viewSync() {
  const main = document.querySelector('main');
  const history = h('div', {});
  const panel = dataPanel({
    detailed: true,
    onStatus: (s) => history.replaceChildren(table(['Paso', 'Resultado', { t: 'Leídos', r: 1 }, { t: 'Duración', r: 1 }, 'Terminó', 'Detalle'], s.log.map((l) => h('tr', {},
      td(STEP_LABELS[l.source] || l.source),
      h('td', {}, syncChip({ state: l.ok ? 'ok' : 'error' })),
      td(l.ok ? fmt(l.items) : '—', 1), td(dur((new Date(l.finished_at) - new Date(l.started_at)) / 1000), 1),
      td(new Date(l.finished_at).toLocaleString('es-ES')), td(l.message || ''))), { empty: 'Aún no ha terminado ninguna lectura' })),
  });
  fill(main,
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Sincronización'), h('p', {}, 'La app solo lee: no envía mensajes ni escribe en Aircall, Notion ni Drive.')),
      h('button', { class: 'btn ghost', onclick: async () => { try { await startSync(true); render(); } catch (e) { alert(e.message); } } }, 'Recargar todo el histórico')),
    panel.box,
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('div', {}, h('h2', {}, 'Historial de lecturas'), h('p', {}, 'Los últimos 25 pasos, del más reciente al más antiguo.'))), history),
    footer());
}

initPeriod();
render();
