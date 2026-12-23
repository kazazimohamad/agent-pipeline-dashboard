// The job list under the canvas. Click a row to follow that job along its path.
import { el, fmtAge } from './util.js';
import { icon } from './icons.js';
import { jobFlags, scoreBand } from './select.js';
import { STATUS_LABEL, STATUS_COLOR, FLAG_LABEL } from './theme.js';
import { clearFilters } from './filters.js';

const hasFilters = f => f.channels.length || f.bands.length || f.statuses.length || f.problems;

let store, root, collapsed = false, lastSelected = null;

export function mount(s) {
  store = s;
  root = document.getElementById('joblist');
}

export const jobNumber = j => (j.pipelineNo != null ? `#${j.pipelineNo}` : j.scoutNo != null ? `S${j.scoutNo}` : '–');
export function channelName(snapshot, id) {
  const c = snapshot.channels.find(x => x.id === id);
  if (!c) return id === 'telegram' ? 'Telegram' : id;
  return c.parent === 'telegram' ? `Telegram ${c.name.toLowerCase()}` : c.name;
}

export function render({ snapshot, index, state, jobs, rangeJobs }) {
  const selId = state.sel?.kind === 'job' ? state.sel.id : null;
  const pick = id => store.set({ sel: selId === id ? null : { kind: 'job', id } });
  const head = el('div', { class: 'jl-head' },
    el('button', { class: 'jl-toggle', type: 'button', 'aria-expanded': String(!collapsed), 'data-key': 'jl-toggle', onclick: () => { collapsed = !collapsed; store.set({}); } },
      icon('chevron', 14), el('span', null, 'Jobs'), el('b', null, String(jobs.length))),
    el('span', { class: 'jl-hint' }, 'Click a job to follow its path through the pipeline · Esc to release'));
  root.classList.toggle('collapsed', collapsed);
  if (collapsed) { root.replaceChildren(head); return; }

  if (!jobs.length) {
    const rangeOnly = !rangeJobs.length;       // nothing happened in this time range at all
    root.replaceChildren(head, el('div', { class: 'jl-empty' }, rangeOnly ? 'Nothing happened in this time range.' : 'No jobs match these filters.',
      rangeOnly ? el('button', { class: 'btn-clear', type: 'button', 'data-key': 'jl-all', onclick: () => store.set({ filters: { range: 'all' } }) }, 'Show all time')
        : el('button', { class: 'btn-clear', type: 'button', 'data-key': 'jl-clear', onclick: clearFilters }, 'Clear filters')));
    return;
  }
  const hidden = selId && !jobs.some(j => j.id === selId) ? index.jobsById.get(selId) : null;
  const note = hidden && el('div', { class: 'jl-note-bar' }, `Job ${jobNumber(hidden)} (${hidden.company}) is selected, but it is outside the current ${hasFilters(state.filters) ? 'filters' : 'time range'}, so it has no row below.`,
    el('button', { class: 'btn-clear', type: 'button', 'data-key': 'jl-release', onclick: () => store.set({ sel: null }) }, 'Release'));
  const th = (label, cls) => el('th', { scope: 'col', class: cls }, label);
  const rows = jobs.map(j => {
    const flags = jobFlags(j, index);
    const band = scoreBand(j);
    return el('tr', { class: selId === j.id ? 'sel' : null, tabindex: 0, 'data-key': `job:${j.id}`, 'aria-current': selId === j.id ? 'true' : null,
      onclick: () => pick(j.id), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(j.id); } } },
      el('td', { class: 'num' }, jobNumber(j)),
      el('td', { class: 'co' }, j.company),
      el('td', { class: 'ti' }, j.title),
      el('td', null, channelName(snapshot, j.channel)),
      el('td', { class: `score band-${band}` }, typeof j.score === 'number' ? String(j.score) : '–'),
      el('td', null, el('span', { class: 'status', style: `--chip:${STATUS_COLOR[j.status]}` }, el('span', { class: 'chip-dot' }), STATUS_LABEL[j.status] ?? j.status),
        j.endReason && el('span', { class: 'reason' }, j.endReason)),
      el('td', { class: 'age' }, fmtAge(index.now - Date.parse(j.receivedAt))),
      el('td', null, flags.map(f => el('span', { class: `flag flag-${f}` }, FLAG_LABEL[f]))));
  });
  const scroller = el('div', { class: 'jl-scroll' }, el('table', null,
    el('thead', null, el('tr', null, th('#', 'num'), th('Company'), th('Title'), th('Channel'), th('Score'), th('Status'), th('Age'), th('Flags'))),
    el('tbody', null, rows)));
  const top = root.querySelector('.jl-scroll')?.scrollTop ?? 0;
  root.replaceChildren(...[head, note, scroller].filter(Boolean));
  scroller.scrollTop = top;
  if (selId && selId !== lastSelected) scroller.querySelector('tr.sel')?.scrollIntoView({ block: 'nearest' });
  lastSelected = selId;
}
