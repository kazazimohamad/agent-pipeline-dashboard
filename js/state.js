// Filters + selection, and their form in the page address (hash).
// No window access here: main.js reads and writes location.

export const RANGES = ['1h', '24h', '7d', 'all'];
export const BANDS = ['hi', 'mid', 'lo', 'none'];
export const STATUSES = ['queued', 'hold', 'ready', 'applied', 'interview', 'offer', 'rejected', 'skipped', 'dropped'];

export const DEFAULT_STATE = Object.freeze({
  filters: Object.freeze({ range: '7d', channels: [], bands: [], statuses: [], problems: false }),
  sel: null,
});

const clone = s => ({ filters: { ...s.filters, channels: [...s.filters.channels], bands: [...s.filters.bands], statuses: [...s.filters.statuses] }, sel: s.sel ? { ...s.sel } : null });

export function createStore(initial) {
  let state = clone(initial);
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = {
        filters: patch.filters ? { ...state.filters, ...patch.filters } : state.filters,
        sel: 'sel' in patch ? patch.sel : state.sel,
      };
      for (const fn of [...subs]) fn(state);
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

export const toggle = (list, value) => (list.includes(value) ? list.filter(v => v !== value) : [...list, value]);

export function encodeHash(state) {
  const f = state.filters, parts = [];
  if (f.range !== DEFAULT_STATE.filters.range) parts.push(`r=${f.range}`);
  if (f.channels.length) parts.push(`c=${f.channels.join(',')}`);
  if (f.bands.length) parts.push(`b=${f.bands.join(',')}`);
  if (f.statuses.length) parts.push(`s=${f.statuses.join(',')}`);
  if (f.problems) parts.push('p=1');
  if (state.sel?.kind === 'node') parts.push(`n=${encodeURIComponent(state.sel.id)}`);
  if (state.sel?.kind === 'job') parts.push(`j=${encodeURIComponent(state.sel.id)}`);
  return parts.length ? `#${parts.join('&')}` : '';
}

// valid = { channels:Set, nodes:Set, jobs:Set }; anything unknown is dropped.
export function decodeHash(hash, valid) {
  const state = clone(DEFAULT_STATE);
  const kv = new Map();
  for (const part of String(hash ?? '').replace(/^#/, '').split('&')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    let v = part.slice(i + 1);
    try { v = decodeURIComponent(v); } catch { continue; }
    kv.set(part.slice(0, i), v);
  }
  const list = (key, ok) => (kv.get(key) ?? '').split(',').filter(v => v && ok(v));
  if (RANGES.includes(kv.get('r'))) state.filters.range = kv.get('r');
  state.filters.channels = list('c', v => valid.channels.has(v));
  state.filters.bands = list('b', v => BANDS.includes(v));
  state.filters.statuses = list('s', v => STATUSES.includes(v));
  state.filters.problems = kv.get('p') === '1';
  if (valid.jobs.has(kv.get('j'))) state.sel = { kind: 'job', id: kv.get('j') };
  else if (valid.nodes.has(kv.get('n'))) state.sel = { kind: 'node', id: kv.get('n') };
  return state;
}
