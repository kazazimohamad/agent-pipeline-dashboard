// Hand-drawn SVG charts. Each returns an <svg> that scales to its container.
import { el } from './util.js';

const svg = (w, h, cls) => el('svg', { class: `chart ${cls}`, viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none', role: 'img' });
const empty = (w, h, cls) => { const s = svg(w, h, cls); s.setAttribute('preserveAspectRatio', 'xMidYMid meet'); s.append(el('text', { x: w / 2, y: h / 2 + 4, 'text-anchor': 'middle', class: 'chart-empty' }, 'no data')); return s; };

// bucketList: [{t0,t1,counts:{key:n}}]; keys drawn in the order given; labelOf(bucket) → tooltip prefix
export function stackedBars(bucketList, keys, colorOf, labelOf = () => '') {
  const W = 300, H = 84;
  const totals = bucketList.map(b => keys.reduce((a, k) => a + (b.counts[k] ?? 0), 0));
  const max = Math.max(...totals, 0);
  if (!max) return empty(W, H, 'bars');
  const s = svg(W, H, 'bars');
  const bw = W / bucketList.length;
  bucketList.forEach((b, i) => {
    let y = H;
    for (const k of keys) {
      const v = b.counts[k] ?? 0;
      if (!v) continue;
      const h = (v / max) * (H - 6);
      y -= h;
      s.append(el('rect', { x: (i * bw + bw * 0.14).toFixed(2), y: y.toFixed(2), width: (bw * 0.72).toFixed(2), height: Math.max(h - 0.6, 0.8).toFixed(2), rx: 1.2, fill: colorOf(k) },
        el('title', null, `${labelOf(b)} ${k}: ${v}`.trim())));
    }
  });
  return s;
}

// rows: [{label, startMs, durationMs, color, ok}] on one shared time axis
export function waterfall(rows, fmt = String) {
  const W = 300, RH = 17;
  if (!rows.length) return empty(W, 60, 'waterfall');
  const end = Math.max(...rows.map(r => r.startMs + r.durationMs), 1);
  const H = rows.length * RH + 2;
  const s = svg(W, H, 'waterfall');
  s.setAttribute('preserveAspectRatio', 'none');
  const X0 = 0, XW = W;
  rows.forEach((r, i) => {
    const y = i * RH + 4;
    s.append(el('line', { x1: X0, x2: W, y1: y + 4.5, y2: y + 4.5, class: 'wf-track' }));
    const x = X0 + (r.startMs / end) * XW, w = Math.max((r.durationMs / end) * XW, 2.5);
    s.append(el('rect', { x: x.toFixed(2), y, width: Math.min(w, W - x).toFixed(2), height: 9, rx: 4.5, fill: r.ok === false ? '#ff5d73' : r.color, class: 'wf-bar' },
      el('title', null, `${r.label}: ${fmt(r.durationMs)}`)));
  });
  return s;
}

// parts: [{label, value, color}]
export function ring(parts, centerText, centerSub = 'Total') {
  const S = 120, R = 46, SW = 15, C = 2 * Math.PI * R;
  const total = parts.reduce((a, p) => a + p.value, 0);
  const s = el('svg', { class: 'chart ring', viewBox: `0 0 ${S} ${S}`, role: 'img' });
  s.append(el('circle', { cx: S / 2, cy: S / 2, r: R, fill: 'none', stroke: 'rgba(120,150,200,.12)', 'stroke-width': SW }));
  let offset = 0;
  for (const p of parts) {
    if (!p.value) continue;
    const len = (p.value / total) * C;
    s.append(el('circle', { cx: S / 2, cy: S / 2, r: R, fill: 'none', stroke: p.color, 'stroke-width': SW, 'stroke-dasharray': `${Math.max(len - 1.5, 0.5).toFixed(2)} ${(C - len + 1.5).toFixed(2)}`, 'stroke-dashoffset': (-offset).toFixed(2), transform: `rotate(-90 ${S / 2} ${S / 2})` },
      el('title', null, `${p.label}: ${p.value}`)));
    offset += len;
  }
  s.append(el('text', { x: S / 2, y: S / 2 + 3, 'text-anchor': 'middle', class: 'ring-total' }, centerText ?? String(total)));
  s.append(el('text', { x: S / 2, y: S / 2 + 17, 'text-anchor': 'middle', class: 'ring-sub' }, centerSub));
  return s;
}

export function sparkline(values, color, w = 80, h = 22) {
  const s = el('svg', { class: 'chart spark', viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none', role: 'img' });
  const max = Math.max(...values, 0);
  if (!values.length || !max) { s.append(el('line', { x1: 0, x2: w, y1: h - 2, y2: h - 2, stroke: color, 'stroke-opacity': 0.25, 'stroke-width': 1 })); return s; }
  const step = w / Math.max(values.length - 1, 1);
  const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 5)).toFixed(1)}`);
  s.append(el('polyline', { points: `0,${h} ${pts.join(' ')} ${w},${h}`, fill: color, 'fill-opacity': 0.12, stroke: 'none' }));
  s.append(el('polyline', { points: pts.join(' '), fill: 'none', stroke: color, 'stroke-width': 1.4, 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' }, el('title', null, `peak ${max}`)));
  return s;
}

// One row per run: its stages as segments filling the row width.
// rows: [{label, right, ok, segments:[{name, durationMs, color}]}]
export function runBars(rows, fmt = String) {
  if (!rows.length) return el('div', { class: 'chart-empty-box' }, 'no runs in this range');
  return el('div', { class: 'runbars' }, rows.map(r => {
    const total = r.segments.reduce((a, s) => a + s.durationMs, 0) || 1;
    return el('div', { class: `runbar${r.ok === false ? ' failed' : ''}` },
      el('span', { class: 'runbar-label' }, r.label),
      el('span', { class: 'runbar-track' }, r.segments.map(s => el('span', { class: 'runbar-seg', style: `flex:${(s.durationMs / total).toFixed(4)} 0 3px;background:${s.color}`, title: `${s.name}: ${fmt(s.durationMs)}` }))),
      el('span', { class: 'runbar-right' }, r.right));
  }));
}
