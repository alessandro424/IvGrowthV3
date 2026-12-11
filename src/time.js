// Fechas en hora de Madrid (los días de actividad se cuentan en hora local).
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });

export const madridDay = (unixSeconds) => dayFmt.format(new Date(unixSeconds * 1000));
export const today = () => dayFmt.format(new Date());

export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function eachDay(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

// Festivos (nacionales por defecto; editables en Configuración → Ajustes).
let holidays = new Set();
export const setHolidays = (list) => { holidays = new Set(list || []); };

export const isWorkday = (day) => {
  const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
  return wd >= 1 && wd <= 5 && !holidays.has(day);
};

// Días laborables (L-V) del periodo, sin contar días futuros.
export function workdays(from, to) {
  const end = to < today() ? to : today();
  if (end < from) return 0;
  return eachDay(from, end).filter(isWorkday).length;
}

export function mondayOf(day) {
  const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, wd === 0 ? -6 : 1 - wd);
}

export const validDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
