// Columnas apiladas por día (SVG). Especificaciones: columnas de máx. 24 px, extremo superior redondeado 4 px y base recta,
// 2 px de hueco entre segmentos, rejilla fina, línea de referencia discontinua con nombre y valor, tooltip por columna
// (ratón y teclado). Los nombres se insertan con textContent.
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  return el;
};

function niceMax(v) {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

// Rectángulo con esquinas superiores redondeadas y base recta.
function topRounded(x, y, w, hgt, r) {
  r = Math.min(r, w / 2, hgt);
  return `M${x},${y + hgt}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + hgt}Z`;
}

export function dailyChart(container, data, { reference } = {}) {
  container.replaceChildren();
  if (!data.length) { container.textContent = 'Sin actividad en este periodo'; return; }
  const W = Math.max(320, container.clientWidth || 800);
  const H = 240;
  const m = { t: 16, r: 92, b: 34, l: 40 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const totals = data.map((d) => d.segments.reduce((a, x) => a + x.value, 0));
  const max = niceMax(Math.max(1, ...totals, reference?.value || 0));
  const y = (v) => m.t + ih - (v / max) * ih;
  const band = iw / data.length;
  const bw = Math.min(24, Math.max(4, band * 0.62));

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Llamadas salientes por día' });
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    svg.append(s('line', { class: 'grid-line', x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v) }));
    const t = s('text', { class: 'axis-label', x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' });
    t.textContent = new Intl.NumberFormat('es-ES').format(Math.round(v));
    svg.append(t);
  }

  const every = Math.ceil(data.length / Math.max(1, Math.floor(iw / 64)));
  const tip = document.getElementById('tooltip');
  data.forEach((d, i) => {
    const cx = m.l + band * i + band / 2;
    const g = s('g', { class: 'col' });
    let acc = 0;
    const visible = d.segments.filter((x) => x.value > 0);
    visible.forEach((seg, j) => {
      const y0 = y(acc);
      const y1 = y(acc + seg.value);
      const gap = j > 0 ? 2 : 0;
      const hgt = Math.max(0, y0 - y1 - gap);
      const top = j === visible.length - 1;
      const path = top ? topRounded(cx - bw / 2, y1, bw, hgt, 4) : `M${cx - bw / 2},${y1}h${bw}v${hgt}h${-bw}Z`;
      g.append(s('path', { d: path, fill: seg.color, class: 'mark', transform: `translate(0,${-gap})` }));
      acc += seg.value;
    });
    if (i % every === 0) {
      const t = s('text', { class: 'axis-label', x: cx, y: H - 12, 'text-anchor': 'middle' });
      t.textContent = d.label;
      svg.append(t);
    }
    const hit = s('rect', { class: 'hit', x: m.l + band * i, y: m.t, width: band, height: ih, tabindex: 0, 'aria-label': `${d.label}: ${totals[i]} llamadas` });
    const show = (ev) => {
      tip.replaceChildren();
      const title = document.createElement('div');
      title.className = 't-title';
      title.textContent = d.label;
      tip.append(title);
      const row = (value, name, color) => {
        const r = document.createElement('div');
        r.className = 't-row';
        const b = document.createElement('b');
        b.textContent = new Intl.NumberFormat('es-ES').format(value);
        const k = document.createElement('span');
        k.className = 't-key';
        if (color) k.style.background = color;
        const n = document.createElement('span');
        n.textContent = name;
        r.append(b, k, n);
        tip.append(r);
      };
      row(totals[i], 'Llamadas en total');
      [...d.segments].reverse().forEach((x) => row(x.value, x.name, x.color));
      (d.extra || []).forEach(([name, value]) => row(value, name));
      tip.hidden = false;
      const rect = ev.target.getBoundingClientRect();
      const px = ev.clientX ?? rect.left + rect.width / 2;
      const left = Math.min(window.innerWidth - tip.offsetWidth - 12, px + 14);
      tip.style.left = `${left}px`;
      tip.style.top = `${Math.max(8, (ev.clientY ?? rect.top + 40) - tip.offsetHeight / 2)}px`;
    };
    hit.addEventListener('pointermove', show);
    hit.addEventListener('focus', show);
    hit.addEventListener('pointerleave', () => { tip.hidden = true; });
    hit.addEventListener('blur', () => { tip.hidden = true; });
    svg.append(g, hit);
  });

  if (reference) {
    const ry = y(reference.value);
    svg.append(s('line', { class: 'ref-line', x1: m.l, x2: m.l + iw, y1: ry, y2: ry }));
    const t = s('text', { class: 'ref-label', x: m.l + iw + 6, y: ry + 4 });
    t.textContent = reference.label;
    svg.append(t);
  }
  svg.append(s('line', { x1: m.l, x2: m.l + iw, y1: m.t + ih, y2: m.t + ih, stroke: '#A6AFC1', 'stroke-width': 1 }));
  container.append(svg);
}
