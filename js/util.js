// Small formatting and DOM helpers. Everything that comes from the data file
// goes through textContent (el) or esc(), never raw into innerHTML.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = v => (v == null ? '' : String(v).replace(/[&<>"']/g, c => ESC[c]));

export function fmtAge(ms) {
  if (!Number.isFinite(ms)) return '–';
  if (ms < 60e3) return 'now';
  if (ms < 3600e3) return `${Math.floor(ms / 60e3)} min`;
  if (ms < 86400e3) return `${Math.floor(ms / 3600e3)} h`;
  return `${Math.floor(ms / 86400e3)} d`;
}

export function fmtDuration(ms) {
  if (!Number.isFinite(ms)) return '–';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60e3) return `${(ms / 1000).toFixed(1)} s`;
  const m = Math.floor(ms / 60e3), s = Math.round((ms % 60e3) / 1000);
  return s ? `${m} min ${s} s` : `${m} min`;
}

export const fmtMoney = usd => `$${(Number(usd) || 0).toFixed(2)}`;

// The time as written in the string (the pipeline's own zone), not the viewer's.
export const fmtClock = iso => (/T(\d\d:\d\d:\d\d)/.exec(iso ?? '')?.[1] ?? '');
export const fmtDay = iso => { const m = /^\d{4}-(\d\d)-(\d\d)/.exec(iso ?? ''); return m ? `${m[2]}.${m[1]}.` : ''; };

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'circle', 'rect', 'g', 'line', 'text', 'title', 'defs', 'linearGradient', 'radialGradient', 'stop', 'animateMotion', 'mpath', 'filter', 'feGaussianBlur', 'ellipse', 'polyline', 'tspan']);

// el('div', {class:'x', onclick: fn}, 'text', childEl, [more])
export function el(tag, attrs, ...children) {
  const node = SVG_TAGS.has(tag) ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}
