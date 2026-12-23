// Time range (top bar) and the filter bar. Filters pick a set of jobs; the rest of the page follows that set.
import { el } from './util.js';
import { icon } from './icons.js';
import { toggle, RANGES, BANDS, STATUSES, DEFAULT_STATE } from './state.js';
import { STATUS_LABEL, STATUS_COLOR, BAND_LABEL, RANGE_LABEL } from './theme.js';

let store, bar, rangeBox, channelsOpen = false, drawing = false;

export function mount(s) {
  store = s;
  bar = document.getElementById('filterbar');
  rangeBox = document.getElementById('range');
  document.addEventListener('click', e => {
    if (channelsOpen && !e.target.closest?.('.chan-filter')) { channelsOpen = false; bar.querySelector('.chan-filter')?.removeAttribute('open'); }
  });
}

const setF = patch => store.set({ filters: patch });
const chip = (key, label, pressed, onclick, color) =>
  el('button', { class: 'chip', type: 'button', 'aria-pressed': String(pressed), 'data-key': key, onclick, style: color ? `--chip:${color}` : null }, color && el('span', { class: 'chip-dot' }), label);

export function render({ snapshot, index, state, jobs, rangeJobs }) {
  const f = state.filters;
  rangeBox.replaceChildren(...RANGES.map(r => el('button', { type: 'button', class: 'seg-btn', 'aria-pressed': String(f.range === r), 'data-key': `range:${r}`, onclick: () => setF({ range: r }) }, RANGE_LABEL[r])));

  const groups = [
    ['Gmail IMAP', snapshot.channels.filter(c => c.group === 'gmail')],
    ['FreeHire', snapshot.channels.filter(c => c.group === 'api')],
    // jobs known only as "telegram": one entry instead of the three kinds
    ['Manual', index.coarseTelegram ? [...snapshot.channels.filter(c => c.group === 'manual' && c.parent !== 'telegram'), { id: 'telegram', name: 'Telegram' }] : snapshot.channels.filter(c => c.group === 'manual')],
  ].filter(([, list]) => list.length);
  const name = c => (c.parent === 'telegram' ? `Telegram ${c.name.toLowerCase()}` : c.name);
  const groupBox = ([title, list]) => {
    const ids = list.map(c => c.id);
    const all = ids.every(id => f.channels.includes(id));
    const some = ids.some(id => f.channels.includes(id));
    const head = el('input', { type: 'checkbox', 'data-key': `fg:${title}`, onchange: () => setF({ channels: all ? f.channels.filter(c => !ids.includes(c)) : [...new Set([...f.channels, ...ids])] }) });
    head.checked = all; head.indeterminate = some && !all;
    return el('fieldset', { class: 'chan-group' },
      el('label', { class: 'chan-group-head' }, head, title),
      list.map(c => {
        const box = el('input', { type: 'checkbox', 'data-key': `fc:${c.id}`, onchange: () => setF({ channels: toggle(f.channels, c.id) }) });
        box.checked = f.channels.includes(c.id);
        return el('label', null, box, name(c));
      }));
  };
  const close = (focus) => { channelsOpen = false; details.open = false; if (focus) details.querySelector('summary').focus(); };
  const details = el('details', { class: 'chan-filter', ontoggle: e => { channelsOpen = e.currentTarget.open; },
    onkeydown: e => { if (e.key === 'Escape' && details.open) { e.stopPropagation(); close(true); } },
    onfocusout: e => { if (!drawing && details.open && e.relatedTarget && !details.contains(e.relatedTarget)) close(false); } },
    el('summary', { class: `chip${f.channels.length ? ' on' : ''}`, 'data-key': 'chan-summary' }, 'Channels', f.channels.length ? el('b', null, String(f.channels.length)) : null, icon('chevron', 13)),
    el('div', { class: 'chan-pop' }, groups.map(groupBox)));
  details.open = channelsOpen;

  const active = f.channels.length || f.bands.length || f.statuses.length || f.problems;
  drawing = true;
  queueMicrotask(() => { drawing = false; });
  bar.replaceChildren(
    details,
    el('span', { class: 'fgroup', role: 'group', 'aria-label': 'Score band' }, el('span', { class: 'flabel' }, 'Score'),
      BANDS.map(b => chip(`band:${b}`, BAND_LABEL[b], f.bands.includes(b), () => setF({ bands: toggle(f.bands, b) })))),
    el('span', { class: 'fgroup', role: 'group', 'aria-label': 'Status' }, el('span', { class: 'flabel' }, 'Status'),
      STATUSES.map(s => chip(`status:${s}`, STATUS_LABEL[s], f.statuses.includes(s), () => setF({ statuses: toggle(f.statuses, s) }), STATUS_COLOR[s]))),
    chip('problems', 'Problems only', f.problems, () => setF({ problems: !f.problems }), '#ff5d73'),
    el('span', { class: 'fspacer' }),
    el('span', { class: 'readout', 'aria-live': 'polite' }, el('b', null, String(jobs.length)), ` of ${rangeJobs.length} jobs`),
    el('button', { class: 'btn-clear', type: 'button', disabled: !active, 'data-key': 'clear', onclick: clearFilters }, 'Clear'));
}

export function clearFilters() {
  const d = DEFAULT_STATE.filters;
  setF({ channels: [...d.channels], bands: [...d.bands], statuses: [...d.statuses], problems: d.problems });
}
