// The left side: channel cards (modules inside their gateways), agents, hub and the wires between them.
import { el, fmtAge } from './util.js';
import { icon, robot, brain } from './icons.js';
import { sparkline } from './charts.js';
import { NODE_COLOR } from './theme.js';
import { countByNode, countByEdge, channelStatus, jobNodes, jobPath, scoutSplit, buckets, eventsFor, nodeStats } from './select.js';

const CHANNEL_ICON = { ext: 'puzzle', inbox: 'inbox', freehire: 'briefcase', indeed: 'search', builtin: 'grid', xing: 'user', haystack: 'target', linkedin: 'briefcase', stepstone: 'flow', tg_link: 'globe', tg_text: 'file', tg_shots: 'camera' };
const TOOLS = {
  scout: [['search', 'Web search (WebSearch + WebFetch only)'], ['plug', 'Indeed connector'], ['target', 'Scorer: cached_v1']],
  worker: [['terminal', 'claude -p (file tools only, no Bash, no web)'], ['tex', 'Tectonic (XeTeX) compile'], ['file', 'Resume + cover letter PDF, 2 pages at most']],
  formfiller: [['cursor', 'Playwright MCP in its own Chromium'], ['camera', 'Screenshot + needs-you list; never submits']],
  interview: [['mic', 'Local Whisper (medium), fully offline'], ['file', 'transcript.txt + run.json']],
};
const AGENTS = ['scout', 'worker', 'formfiller', 'interview'];
// how far to turn the shared (cyan) agent image towards each agent's own colour
const AGENT_HUE = { scout: -12, worker: 72, formfiller: 26, interview: -34 };
const ROUTE_COLOR = { manual: '#22d3ee', scout: '#2ee6d6', handoff: '#ff9d2e', track: '#a78bfa', interview: '#29e3a4', knowledge: '#7c8cff' };
// Wires that do not simply run from a card's right edge to the next card's left edge.
const SPECIAL = {
  'scout>worker': { from: 'lb', to: 'lt', bulge: 38 },
  'scout>hold': { from: 'b', to: 't' },
  'hold>worker': { from: 'b', to: 't' },
  'worker>formfiller': { from: 'lb', to: 'lt', bulge: 34 },
  'worker>interview': { from: 'lb', to: 'lt', bulge: 78 },
  'worker>hub': { fromKey: 'worker:tiles', from: 'r', to: 'hub' },
  'formfiller>you': { fromKey: 'formfiller:tiles', from: 'r', to: 'l' },
};
const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let store, canvas, wiresSvg, cardsRoot;
let built = null;            // signature of the structure the DOM was built for
const signature = view => JSON.stringify([view.snapshot.channels.map(c => [c.id, c.name, c.parent, c.group, c.fetch, c.note]), view.snapshot.nodes.map(n => [n.id, n.name, n.role]), (view.snapshot.edges ?? []).map(e => [e.id, e.route, e.style]), (view.snapshot.gateways ?? []).map(g => [g.id, g.name, g.note]), view.artwork]);
let refs, anchors, wires, strands, slotBox, slotText, coarse = false;
const TG_WIRE = 'telegram>worker';     // used only when jobs are known as plain "telegram"

export function mount(s) {
  store = s;
  canvas = document.getElementById('canvas');
  wiresSvg = document.getElementById('wires');
  cardsRoot = document.getElementById('cards');
  new ResizeObserver(() => drawWires()).observe(canvas);
  document.fonts?.ready.then(() => drawWires());
}

const select = id => () => {
  const sel = store.get().sel;
  store.set({ sel: sel?.kind === 'node' && sel.id === id ? null : { kind: 'node', id } });
};

function channelCard(c, small = false) {
  const dot = el('span', { class: 'dot' });
  const count = el('span', { class: 'count' });
  const seen = el('span', { class: 'seen' });
  const root = el('button', { class: `chan${small ? ' chan-module' : ''}`, type: 'button', 'data-id': c.id, 'data-key': `node:${c.id}`, onclick: select(c.id) },
    el('span', { class: 'chan-top' }, dot, icon(CHANNEL_ICON[c.id] ?? 'globe', 15), el('span', { class: 'chan-name' }, c.name), count),
    el('span', { class: 'chan-sub' }, el('span', { class: 'fetch' }, c.note ?? c.fetch), seen));
  refs.set(c.id, { root, dot, count, seen });
  anchors.set(c.id, root);
  return root;
}

function build(view) {
  const { snapshot } = view;
  refs = new Map(); anchors = new Map();
  cardsRoot.replaceChildren();
  const kids = parent => snapshot.channels.filter(c => c.parent === parent);
  const gateway = id => (snapshot.gateways ?? []).find(g => g.id === id) ?? { id, name: id, note: '' };

  // ---- channels ----
  const frameHead = (g, iconName) => {
    const dot = el('span', { class: 'dot' }), count = el('span', { class: 'count' }), seen = el('span', { class: 'seen' });
    const root = el('button', { class: 'frame-head', type: 'button', 'data-id': g.id, 'data-key': `node:${g.id}`, onclick: select(g.id) },
      el('span', { class: 'chan-top' }, dot, icon(iconName, 16), el('span', { class: 'chan-name' }, g.name), count),
      el('span', { class: 'chan-sub' }, el('span', { class: 'fetch' }, g.note), seen));
    refs.set(g.id, { root, dot, count, seen, frame: true });
    return root;
  };
  const gmail = gateway('gmail'), telegram = gateway('telegram');
  slotText = el('span');
  slotBox = el('div', { class: 'slot' }, el('span', { class: 'slot-plus' }, '+'), slotText);
  const slot = slotBox;
  const gmailFrame = el('div', { class: 'frame frame-gmail' }, frameHead(gmail, 'mail'),
    el('div', { class: 'modules' }, kids('gmail').map(c => channelCard(c, true))), slot);
  refs.get('gmail').box = gmailFrame;

  const chips = kids('telegram').map(c => {
    const count = el('span', { class: 'count' });
    const root = el('button', { class: 'chip-chan', type: 'button', 'data-id': c.id, 'data-key': `node:${c.id}`, title: c.fetch, onclick: select(c.id) },
      el('span', null, c.name), count);
    refs.set(c.id, { root, count });
    anchors.set(c.id, root);
    return root;
  });
  const tgFrame = el('div', { class: 'frame frame-tg' }, frameHead(telegram, 'send'), el('div', { class: 'chips-chan' }, chips));
  refs.get('telegram').box = tgFrame;
  anchors.set('telegram', tgFrame);

  const loose = snapshot.channels.filter(c => !c.parent && c.group === 'manual');
  const colChannels = el('div', { class: 'col col-channels' },
    el('div', { class: 'group' }, el('div', { class: 'group-label' }, el('b', null, 'Automatic'), ' · scored first'),
      gmailFrame, snapshot.channels.filter(c => !c.parent && c.group !== 'manual').map(c => channelCard(c))),
    el('div', { class: 'group' }, el('div', { class: 'group-label' }, el('b', null, 'Manual'), ' · built directly, not scored'),
      loose.slice(0, 1).map(c => channelCard(c)), tgFrame, loose.slice(1).map(c => channelCard(c))));

  // ---- agents ----
  const art = key => view.artwork.find(f => f.toLowerCase().startsWith(`${key}.`));
  const agentRow = id => {
    const n = snapshot.nodes.find(x => x.id === id) ?? { id, name: id, role: '' };
    // its own image if there is one; otherwise the shared agent image, tinted to this agent's colour
    const own = art(`agent-${id}`), file = own ?? art('agent');
    const avatar = el('span', { class: `avatar${file ? ' has-art' : ''}` }, robot(), file && el('img', { class: 'art', src: `assets/${file}`, alt: '', style: own ? null : `--hue:${AGENT_HUE[id] ?? 0}deg` }));
    const count = el('span', { class: 'agent-count' });
    const state = el('span', { class: 'agent-state' });
    const extra = el('span', { class: 'agent-extra' });
    const spark = el('span', { class: 'agent-spark' });
    const tiles = el('div', { class: 'tiles' }, TOOLS[id].map(([ic, tip]) => el('span', { class: 'tile', title: tip }, icon(ic, 16))));
    const root = el('button', { class: 'agent', type: 'button', 'data-id': id, 'data-key': `node:${id}`, style: `--c:${NODE_COLOR[id]}`, onclick: select(id) },
      avatar, el('span', { class: 'agent-info' },
        el('span', { class: 'agent-name' }, n.name, count), el('span', { class: 'agent-role' }, n.role), state, spark, extra));
    refs.set(id, { root, count, state, extra, spark, agent: true });
    anchors.set(id, avatar);
    anchors.set(`${id}:tiles`, tiles);
    return el('div', { class: 'agent-row', style: `--c:${NODE_COLOR[id]}` }, root, tiles);
  };
  const holdNode = snapshot.nodes.find(x => x.id === 'hold');
  const holdCount = el('b', { class: 'hold-count' });
  const hold = el('button', { class: 'hold', type: 'button', 'data-id': 'hold', 'data-key': 'node:hold', title: holdNode?.role, onclick: select('hold') },
    icon('pause', 13), holdCount, el('span', null, 'on hold · 50–74'));
  refs.set('hold', { root: hold, count: holdCount });
  anchors.set('hold', hold);
  const colAgents = el('div', { class: 'col col-agents' }, agentRow('scout'), el('div', { class: 'hold-row' }, hold), agentRow('worker'), agentRow('formfiller'), agentRow('interview'));

  // ---- hub + you ----
  const hubFile = art('hub');
  const orb = el('span', { class: `orb${hubFile ? ' has-art' : ''}` }, brain(), hubFile && el('img', { class: 'art', src: `assets/${hubFile}`, alt: '' }));
  const hubCount = el('span', { class: 'hub-count' });
  const hub = el('button', { class: 'hub', type: 'button', 'data-id': 'hub', 'data-key': 'node:hub', style: `--c:${NODE_COLOR.hub}`, onclick: select('hub') },
    orb, el('span', { class: 'hub-name' }, 'Knowledge + tracker'), hubCount);
  refs.set('hub', { root: hub, count: hubCount });
  anchors.set('hub', orb);
  const youCount = el('b', null);
  const you = el('button', { class: 'you', type: 'button', 'data-id': 'you', 'data-key': 'node:you', title: 'Chrome Remote Desktop: you check the form, solve the CAPTCHA and press Submit', onclick: select('you') },
    icon('user', 14), el('span', null, 'You · check + Submit'), youCount);
  refs.set('you', { root: you, count: youCount });
  anchors.set('you', you);
  const colHub = el('div', { class: 'col col-hub' }, hub, you, el('span', { class: 'beam', 'aria-hidden': 'true' }));

  cardsRoot.append(colChannels, colAgents, colHub);

  // ---- wires ----
  wiresSvg.replaceChildren();
  wires = new Map(); strands = [];
  const gStrands = el('g', { class: 'strands' }), gWires = el('g', { class: 'wires' });
  wiresSvg.append(gStrands, gWires);
  const moving = !reduceMotion();
  for (const agent of AGENTS) {
    TOOLS[agent].forEach((_, tileIdx) => {
      for (let k = 0; k < 2; k++) {
        const path = el('path', { class: 'strand', stroke: k ? NODE_COLOR[agent] : ROUTE_COLOR.knowledge });
        const g = el('g', { class: 'strand-g', 'data-agent': agent }, path);
        let motion = null;
        if (moving && k === 0) {
          motion = el('animateMotion', { dur: `${(5 + ((tileIdx * 7 + agent.length) % 5)).toFixed(1)}s`, begin: `-${(tileIdx * 1.3 + agent.length * 0.37).toFixed(2)}s`, repeatCount: 'indefinite', keyPoints: '1;0', keyTimes: '0;1', calcMode: 'linear' });
          g.append(el('circle', { class: 'spark-dot', r: 1.9, fill: NODE_COLOR[agent] }, motion));
        }
        gStrands.append(g);
        strands.push({ agent, tileIdx, k, path, g, motion });
      }
    });
  }
  const drawn = [...(snapshot.edges ?? [])];
  if (drawn.some(e => /^tg_\w+>worker$/.test(e.id))) drawn.push({ id: TG_WIRE, from: 'telegram', to: 'worker', route: 'manual', style: 'solid' });
  for (const e of drawn) {
    if (e.route === 'knowledge') continue;
    const color = ROUTE_COLOR[e.route] ?? '#22d3ee';
    const line = el('path', { class: `wire-line style-${e.style}`, stroke: color });
    const glow = el('path', { class: 'wire-glow', stroke: color });
    const label = el('text', { class: 'wire-count', 'text-anchor': 'middle' });
    const joint = el('circle', { class: 'wire-joint', r: 2.2, fill: color });
    const g = el('g', { class: 'wire', 'data-edge': e.id }, glow, line, joint);
    let motion = null;
    if (moving) {
      motion = el('animateMotion', { dur: `${(2.6 + (wires.size % 5) * 0.45).toFixed(2)}s`, begin: `-${(wires.size * 0.37).toFixed(2)}s`, repeatCount: 'indefinite' });
      g.append(el('circle', { class: 'wire-dot', r: 2.4 }, motion));
    }
    g.append(label);
    gWires.append(g);
    wires.set(e.id, { edge: e, g, line, glow, label, joint, motion });
  }
}

// ---- geometry ---------------------------------------------------------------
// Wires are cubic Béziers measured from the live layout, so they are redrawn whenever
// the cards move or resize. All coordinates are relative to the canvas (`base`).

// A point on an element's edge. Anchors: 'r' right, 't' top, 'b' bottom, default left;
// 'lb' / 'lt' sit at 45° on the lower-left / upper-left of a round avatar.
function point(elm, anchor, base) {
  const r = elm.getBoundingClientRect();
  const x0 = r.left - base.left, y0 = r.top - base.top, cx = x0 + r.width / 2, cy = y0 + r.height / 2;
  const rad = r.width / 2, d = rad * 0.7071;
  switch (anchor) {
    case 'r': return { x: x0 + r.width, y: cy };
    case 't': return { x: cx, y: y0 };
    case 'b': return { x: cx, y: y0 + r.height };
    case 'lb': return { x: cx - d, y: cy + d };
    case 'lt': return { x: cx - d, y: cy - d };
    default: return { x: x0, y: cy };
  }
}
const cubic = (p0, c1, c2, p3) => `M${p0.x.toFixed(1)},${p0.y.toFixed(1)} C${c1.x.toFixed(1)},${c1.y.toFixed(1)} ${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${p3.x.toFixed(1)},${p3.y.toFixed(1)}`;
// The point at parameter t (0..1) along a cubic Bézier; used to place a wire's count label.
const at = (t, p0, c1, c2, p3) => { const m = 1 - t; return { x: m * m * m * p0.x + 3 * m * m * t * c1.x + 3 * m * t * t * c2.x + t * t * t * p3.x, y: m * m * m * p0.y + 3 * m * m * t * c1.y + 3 * m * t * t * c2.y + t * t * t * p3.y }; };

function drawWires() {
  if (!built || !canvas.isConnected) return;
  const base = canvas.getBoundingClientRect();
  if (!base.width) return;
  wiresSvg.setAttribute('viewBox', `0 0 ${base.width} ${base.height}`);
  wiresSvg.setAttribute('width', base.width);
  wiresSvg.setAttribute('height', base.height);

  const orb = anchors.get('hub').getBoundingClientRect();
  const hub = { x: orb.left - base.left + orb.width / 2, y: orb.top - base.top + orb.height / 2, r: orb.width / 2 };
  // Where a wire lands on the hub's left rim: the higher it starts, the higher it lands.
  // The angle is clamped (±1.25 rad) so wires never wrap round to the hub's right side.
  const hubPoint = (fromY, shift = 0) => {
    const a = Math.max(-1.25, Math.min(1.25, ((fromY - hub.y) / (base.height / 2)) * 1.35 + shift));
    return { x: hub.x - Math.cos(a) * hub.r, y: hub.y + Math.sin(a) * hub.r };
  };

  for (const w of wires.values()) {
    const spec = SPECIAL[w.edge.id];
    const swapped = coarse ? /^tg_/.test(w.edge.from) : w.edge.id === TG_WIRE;
    w.g.style.display = !swapped && anchors.get(spec?.fromKey ?? w.edge.from) && anchors.get(w.edge.to) ? '' : 'none';
  }
  // incoming wires on an avatar fan out over its left side, ordered by where they come from
  const incoming = new Map();
  for (const w of wires.values()) {
    if (SPECIAL[w.edge.id] || w.g.style.display === 'none') continue;
    const src = anchors.get(w.edge.from), dst = anchors.get(w.edge.to);
    if (!src || !dst) continue;
    const list = incoming.get(w.edge.to) ?? incoming.set(w.edge.to, []).get(w.edge.to);
    const p0 = point(src, 'r', base);
    const frame = src.closest('.frame-tg');           // Telegram chips leave from the frame's edge, not from inside it
    if (frame) p0.x = frame.getBoundingClientRect().right - base.left;
    list.push({ w, p0 });
  }
  for (const [to, list] of incoming) {
    const r = anchors.get(to).getBoundingClientRect();
    const c = { x: r.left - base.left + r.width / 2, y: r.top - base.top + r.height / 2, rad: r.width / 2 };
    list.sort((a, b) => a.p0.y - b.p0.y);
    list.forEach(({ w, p0 }, i) => {
      const a = list.length === 1 ? 0 : -0.95 + (1.9 * i) / (list.length - 1);
      const p3 = { x: c.x - Math.cos(a) * c.rad, y: c.y + Math.sin(a) * c.rad };
      const dx = Math.max(30, (p3.x - p0.x) * 0.55);
      setWire(w, p0, { x: p0.x + dx, y: p0.y }, { x: p3.x - dx * 0.8, y: p3.y + Math.sin(a) * 14 }, p3, 0.2);
    });
  }
  for (const [id, spec] of Object.entries(SPECIAL)) {
    const w = wires.get(id);
    const src = anchors.get(spec.fromKey ?? w?.edge.from), dst = anchors.get(w?.edge.to);
    if (!w || !src || !dst) continue;
    const p0 = point(src, spec.from, base);
    if (spec.to === 'hub') {
      const p3 = hubPoint(p0.y, 0.1), dx = (p3.x - p0.x) * 0.5;
      setWire(w, p0, { x: p0.x + dx, y: p0.y }, { x: p3.x - dx * 0.6, y: p3.y + (p0.y - p3.y) * 0.25 }, p3);
    } else if (spec.bulge) {
      const p3 = point(dst, spec.to, base);
      setWire(w, p0, { x: p0.x - spec.bulge, y: p0.y + 26 }, { x: p3.x - spec.bulge, y: p3.y - 26 }, p3);
    } else if (spec.from === 'b') {
      const p3 = point(dst, spec.to, base), dy = (p3.y - p0.y) * 0.5;
      setWire(w, p0, { x: p0.x, y: p0.y + dy }, { x: p3.x, y: p3.y - dy }, p3);
    } else {
      const p3 = point(dst, spec.to, base), dx = Math.max(24, (p3.x - p0.x) * 0.5);
      setWire(w, p0, { x: p0.x + dx, y: p0.y }, { x: p3.x - dx, y: p3.y }, p3);
    }
  }
  // knowledge strands: from every tool tile into the hub
  for (const s of strands) {
    const tiles = anchors.get(`${s.agent}:tiles`).children[s.tileIdx];
    if (!tiles) continue;
    const p0 = point(tiles, 'r', base);
    p0.y += s.k ? 5 : -5;
    const p3 = hubPoint(p0.y, s.k ? 0.16 : -0.12), dx = p3.x - p0.x;
    const d = cubic(p0, { x: p0.x + dx * 0.45, y: p0.y + (s.k ? 10 : -6) }, { x: p3.x - dx * 0.42, y: p3.y + (p0.y - p3.y) * 0.3 }, p3);
    s.path.setAttribute('d', d);
    s.motion?.setAttribute('path', d);
  }
}

function setWire(w, p0, c1, c2, p3, labelAt = 0.5) {
  const d = cubic(p0, c1, c2, p3);
  w.line.setAttribute('d', d);
  w.glow.setAttribute('d', d);
  w.motion?.setAttribute('path', d);
  w.joint.setAttribute('cx', p0.x); w.joint.setAttribute('cy', p0.y);
  const m = at(labelAt, p0, c1, c2, p3);
  w.label.setAttribute('x', m.x.toFixed(1)); w.label.setAttribute('y', (m.y - 5).toFixed(1));
}

// ---- state → classes and numbers ---------------------------------------------
export function render(view) {
  const sig = signature(view);
  if (built !== sig) { build(view); built = sig; }
  const { snapshot, index, state, jobs, startMs } = view;
  const perNode = countByNode(jobs, index), perEdge = countByEdge(jobs, index);
  coarse = index.coarseTelegram;
  if (coarse) perEdge.set(TG_WIRE, [...perEdge].filter(([id]) => id === TG_WIRE || /^tg_\w+>worker$/.test(id)).reduce((a, [, n]) => a + n, 0));
  const stat = (id, label) => nodeStats(id, snapshot, index, jobs, startMs).find(k => k.label === label)?.value ?? 0;
  const sel = state.sel;
  const job = sel?.kind === 'job' ? index.jobsById.get(sel.id) : null;
  const jobNodeSet = new Set(), jobEdgeSet = new Set();
  if (job) {
    for (const n of jobNodes(job, index)) { jobNodeSet.add(n === 'telegram' ? 'telegram' : n); const p = index.parentOf.get(n); if (p) jobNodeSet.add(p); }
    for (const e of jobPath(job, index)) jobEdgeSet.add(coarse && /^tg_\w+>worker$/.test(e) ? TG_WIRE : e);
  }
  const selNode = sel?.kind === 'node' ? sel.id : null;
  const family = new Set(selNode ? [selNode, ...(index.childrenOf.get(selNode) ?? [])] : []);
  const lastSeen = id => { const evs = eventsFor(index, id); return evs.length ? `${fmtAge(index.now - evs.at(-1).t)} ago`.replace('now ago', 'just now') : 'never'; };
  const rank = { error: 3, degraded: 2, ok: 1, idle: 0 };
  const senders = snapshot.unsupported ?? [];
  slotText.textContent = `no module yet: ${senders.length} senders`;
  slotBox.title = senders.map(u => `${u.sender} (${u.count})`).join('\n');

  for (const [id, r] of refs) {
    const count = perNode.get(id) ?? 0;
    const target = r.box ?? r.root;
    r.count.textContent = id === 'hold' ? String(jobs.filter(j => j.status === 'hold').length) : String(count);
    target.classList.toggle('dim', job ? !jobNodeSet.has(id) : (id !== 'hub' && count === 0));
    target.classList.toggle('lit', !!job && jobNodeSet.has(id));
    r.root.classList.toggle('sel', selNode === id);
    r.root.setAttribute('aria-pressed', String(selNode === id));
    if (r.root.classList.contains('chip-chan')) {          // plain "telegram" jobs: the three kinds are unknown, so the chips are only labels
      r.root.disabled = coarse; r.root.classList.toggle('plain', coarse);
      if (coarse) { r.count.textContent = ''; target.classList.remove('dim'); }
    }
    if (r.dot) {
      const c = snapshot.channels.find(x => x.id === id);
      let status, reason = '';
      if (c) { status = channelStatus(c, index, startMs); reason = c.statusReason || (status === 'idle' ? 'nothing in this time range' : 'ok'); }
      else {
        const kids = snapshot.channels.filter(x => x.parent === id);
        status = kids.map(k => channelStatus(k, index, startMs)).sort((a, b) => rank[b] - rank[a])[0] ?? 'idle';
        if (status === 'idle' && eventsFor(index, id).some(e => e.t >= startMs)) status = 'ok';   // activity known only at gateway level
        reason = kids.filter(k => k.statusReason).map(k => `${k.name}: ${k.statusReason}`).join('\n') || status;
      }
      r.dot.className = `dot st-${status}`;
      r.dot.title = `${status}: ${reason}`;
      r.dot.setAttribute('role', 'img');
      r.dot.setAttribute('aria-label', `status ${status}`);
      r.root.dataset.status = status;
      r.seen.textContent = c?.lastSeen ? `${fmtAge(index.now - Date.parse(c.lastSeen))} ago`.replace('now ago', 'just now') : lastSeen(id);
      r.seen.title = c?.lastSeen ? 'last checked' : 'last activity';
    }
    if (r.agent) {
      r.state.textContent = snapshot.nodes.find(x => x.id === id)?.stateLine ?? '';
      const end = index.now, start = Number.isFinite(startMs) ? startMs : (index.events[0]?.t ?? end);
      const b = buckets(eventsFor(index, id), start, end, 20, e => e.t, () => 'n');
      r.spark.replaceChildren(sparkline(b.map(x => x.counts.n ?? 0), NODE_COLOR[id], 96, 16));
      if (id === 'scout') {
        const s = scoutSplit(jobs.filter(j => jobNodes(j, index).includes('scout')));
        r.extra.textContent = `≥75 ${s.hi} · 50–74 ${s.mid} · <50 ${s.lo} · unscored drop ${s.dropped}`;
      } else if (id === 'worker') r.extra.textContent = `${stat(id, 'Built')} built · ${stat(id, 'LaTeX fixes') + stat(id, 'Condense rounds')} retries · ${stat(id, 'In queue')} in queue`;
      else if (id === 'formfiller') r.extra.textContent = `${stat(id, 'Form runs')} runs · ${stat(id, 'Needs you')} fields need you`;
      else if (id === 'interview') r.extra.textContent = `${stat(id, 'Interviews')} interviews · ${stat(id, 'Transcripts')} transcripts`;
      else r.extra.textContent = '';
    }
  }

  for (const [id, w] of wires) {
    const count = perEdge.get(id) ?? 0;
    const lit = job ? jobEdgeSet.has(id) : (family.has(w.edge.from) || family.has(w.edge.to));
    w.g.classList.toggle('lit', lit);
    w.g.classList.toggle('dim', job ? !lit : count === 0);
    w.g.classList.toggle('flow', count > 0 && (!job || lit));
    w.label.textContent = count > 0 && !job ? String(count) : '';
  }
  const hubLit = selNode === 'hub';
  for (const s of strands) {
    s.g.classList.toggle('lit', hubLit || selNode === s.agent);
    s.g.classList.toggle('dim', !!job || (!!selNode && !hubLit && selNode !== s.agent));
  }
  canvas.classList.toggle('focus-job', !!job);
  requestAnimationFrame(drawWires);
}
