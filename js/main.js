import { load, subscribe, loadArtwork } from './data.js';
import { buildIndex, filterJobs, rangeStart } from './select.js';
import { createStore, decodeHash, encodeHash, DEFAULT_STATE } from './state.js';
import { fmtClock, fmtDay } from './util.js';
import * as graph from './graph.js';
import * as filters from './filters.js';
import * as jobs from './jobs.js';
import * as consolePanel from './console.js';

const modules = [filters, graph, jobs, consolePanel];
const $ = id => document.getElementById(id);
let snapshot, index, store, artwork = [], stale = false;

function fatal(message) {
  const box = $('fatal');
  box.textContent = message;
  box.hidden = false;
}

function validIds() {
  return {
    channels: new Set([...snapshot.channels.map(c => c.id), ...(index.coarseTelegram ? ['telegram'] : [])]),
    nodes: new Set(index.knownNodes),
    jobs: new Set(index.jobsById.keys()),
  };
}

function setData(next) {
  snapshot = next;
  index = buildIndex(snapshot);
  for (const w of index.warnings) console.warn(`[data] ${w}`);
  $('sample-badge').hidden = !snapshot.meta?.sample;
  $('asof').classList.toggle('stale', stale);
  $('asof').textContent = `${stale ? 'connection lost · ' : ''}data as of ${fmtDay(snapshot.meta?.generatedAt)} ${fmtClock(snapshot.meta?.generatedAt).slice(0, 5)}`;
}

function render() {
  try { draw(); } catch (err) {
    console.error(err);
    fatal(`The data could not be drawn (${err.message}). Check the snapshot against docs/DATA_CONTRACT.md.`);
  }
}

function draw() {
  const state = store.get();
  // a selection that no longer exists in the data falls back to the overview
  if (state.sel?.kind === 'job' && !index.jobsById.has(state.sel.id)) state.sel = null;
  const view = {
    snapshot, index, state, store, artwork, stale,
    startMs: rangeStart(index, state.filters.range),
    jobs: filterJobs(snapshot, index, state.filters),
    rangeJobs: filterJobs(snapshot, index, { ...DEFAULT_STATE.filters, range: state.filters.range }),
  };
  const key = document.activeElement?.dataset?.key;       // keep keyboard focus across redraws
  for (const m of modules) m.render(view);
  if (key && document.activeElement?.dataset?.key !== key) document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  const hash = encodeHash(state);
  if (hash !== location.hash) history.replaceState(null, '', hash || location.pathname + location.search);
}

// Images from assets/ or the drawn icons: both stay in the page, this only picks which one shows.
function setupArtToggle() {
  const btn = $('art-toggle');
  const KEY = 'jobfinder-dashboard-icons';   // localStorage key for the icons/images choice
  const hasArt = artwork.some(f => /^(agent|hub)([-.])/i.test(f));
  btn.hidden = !hasArt;
  if (!hasArt) return;
  const apply = drawn => {
    document.body.classList.toggle('no-art', drawn);
    btn.textContent = drawn ? 'Icons: drawn' : 'Icons: images';
    btn.setAttribute('aria-pressed', String(drawn));
    btn.title = drawn ? 'Showing the drawn icons. Click for your images.' : 'Showing your images. Click for the drawn icons.';
  };
  let drawn = false;
  try { drawn = localStorage.getItem(KEY) === 'drawn'; } catch { /* storage blocked: default to images */ }
  apply(drawn);
  btn.addEventListener('click', () => {
    drawn = !drawn;
    try { localStorage.setItem(KEY, drawn ? 'drawn' : 'images'); } catch { /* not remembered */ }
    apply(drawn);
  });
}

async function start() {
  try {
    setData(await load());
  } catch (err) {
    console.error(err);
    fatal('Could not load data/snapshot.json. Start the local server with serve.bat and open http://127.0.0.1:8787/.');
    return;
  }
  artwork = await loadArtwork();
  setupArtToggle();
  store = createStore(decodeHash(location.hash, validIds()));
  for (const m of modules) m.mount(store);
  store.subscribe(render);
  render();

  window.addEventListener('hashchange', () => {
    if (location.hash === encodeHash(store.get())) return;
    const next = decodeHash(location.hash, validIds());
    store.set({ filters: next.filters, sel: next.sel });
  });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && store.get().sel && !e.target.closest?.('details[open]')) store.set({ sel: null });
  });
  subscribe(
    next => { try { stale = false; setData(next); } catch (err) { console.error(err); stale = true; setData(snapshot); } render(); },
    () => { stale = true; setData(snapshot); render(); });
}

start();
