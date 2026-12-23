// The right side: one glass panel whose content follows the focus (overview, a node, or a job).
import { el, fmtAge, fmtClock, fmtDay, fmtDuration, fmtMoney } from './util.js';
import { icon } from './icons.js';
import { stackedBars, waterfall, ring, sparkline, runBars } from './charts.js';
import { STATUS_LABEL, STATUS_COLOR, NODE_COLOR, LEVEL_COLOR, STAGE_COLORS, SCORE_MAX } from './theme.js';
import { buckets, statusCounts, overviewStats, nodeStats, logsFor, alertsFor, jobNodes, jobFlags, runsFor, eventsFor, STATUS_LIST } from './select.js';
import { jobNumber, channelName } from './jobs.js';

const RAIL = [['grid', 'Overview', 'sec-top'], ['pulse', 'Traces and metrics', 'sec-traces'], ['list', 'Logs', 'sec-logs'], ['flow', 'Steps', 'sec-steps'], ['bell', 'Alerts', 'sec-alerts'], ['shield', 'Models and security', 'sec-models']];
let store, root, body, railBtns = [];

export function mount(s) {
  store = s;
  root = document.getElementById('console');
  body = el('div', { class: 'cs-body', tabindex: 0, role: 'region', 'aria-label': 'Console content' });
  const rail = el('div', { class: 'cs-rail', role: 'toolbar', 'aria-label': 'Console sections' },
    el('span', { class: 'cs-eye' }, icon('eye', 18)),
    railBtns = RAIL.map(([ic, label, target]) => el('button', { type: 'button', class: 'rail-btn', title: label, 'aria-label': label, 'data-key': `rail:${target}`, 'data-target': target,
      onclick: () => {
        const sec = body.querySelector(`[data-sec="${target}"]`);
        if (sec) body.scrollTo({ top: sec.offsetTop - 8, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      } }, icon(ic, 17))));
  root.append(rail, body);
  body.addEventListener('scroll', markRail, { passive: true });
}

function markRail() {
  let current = RAIL[0][2];
  for (const sec of body.querySelectorAll('[data-sec]')) if (sec.offsetTop - 40 <= body.scrollTop) current = sec.dataset.sec;
  for (const b of railBtns) {
    b.classList.toggle('active', b.dataset.target === current);
    b.disabled = !body.querySelector(`[data-sec="${b.dataset.target}"]`);
  }
}

const when = iso => el('span', { class: 'ts', title: iso }, `${fmtDay(iso)} ${fmtClock(iso)}`);
const panel = (title, sec, right, ...content) => el('section', { class: 'cs-panel', 'data-sec': sec }, el('h3', null, el('span', null, title), right && el('span', { class: 'h-right' }, right)), content);
const kpis = list => el('div', { class: 'kpis' }, list.map(k => el('div', { class: 'kpi' }, el('span', { class: 'k' }, k.label), el('span', { class: 'v' }, String(k.value)))));
const wide = p => { p.classList.add('wide'); return p; };
const emptyNote = text => el('p', { class: 'cs-empty' }, text);

function logsPanel(view, sel, title = 'Logs') {
  const lines = logsFor(view.index, sel, view.startMs, 60);
  return wide(panel(title, 'sec-logs', `${lines.length} lines`,
    lines.length ? el('div', { class: 'logs' }, lines.map(e => el('div', { class: `log lvl-${e.level}` },
      when(e.ts), el('span', { class: 'lvl', style: `color:${LEVEL_COLOR[e.level] ?? LEVEL_COLOR.info}` }, e.level.toUpperCase()),
      el('span', { class: 'msg' }, el('span', { class: 'src' }, `[${e.source}]`), ' ', e.message, e.file && el('span', { class: 'file' }, e.file)))))
      : emptyNote('No log lines in this time range.')));
}

function alertsPanel(view, sel) {
  const list = alertsFor(view.snapshot, sel);
  const end = view.index.now, start = end - 2 * 86400e3;
  return wide(panel('Alerts', 'sec-alerts', String(list.length),
    list.length ? el('div', { class: 'alerts' }, list.map(a => {
      const evs = a.nodeId ? eventsFor(view.index, a.nodeId) : view.index.events;
      const trend = buckets(a.level === 'info' ? evs : evs.filter(e => e.level !== 'info'), start, end, 16, e => e.t, () => 'n').map(b => b.counts.n ?? 0);
      const color = LEVEL_COLOR[a.level] ?? LEVEL_COLOR.info;
      return el('div', { class: `alert alert-${a.level}`, style: `--c:${color}` },
        el('span', { class: 'alert-ico' }, icon(a.level === 'info' ? 'info' : 'alert', 16)),
        el('span', { class: 'alert-text' }, el('b', null, a.title), el('span', null, a.detail), el('span', { class: 'ts' }, `${fmtAge(end - Date.parse(a.ts))} ago`)),
        el('span', { class: 'alert-spark', title: `${a.level === 'info' ? 'activity' : 'warnings and errors'} ${a.nodeId ? `at ${a.nodeId}` : 'overall'}, last 2 days` }, sparkline(trend, color, 64, 22)));
    })) : emptyNote('No alerts here.')));
}

function statusPanel(jobs, title = 'Task status') {
  const counts = statusCounts(jobs);
  const parts = STATUS_LIST.map(s => ({ label: STATUS_LABEL[s], value: counts[s], color: STATUS_COLOR[s] }));
  return panel(title, 'sec-status', null, el('div', { class: 'ring-wrap' }, ring(parts, String(jobs.length), jobs.length === 1 ? 'job' : 'jobs'),
    el('ul', { class: 'legend' }, parts.filter(p => p.value).map(p => el('li', null, el('span', { class: 'sw', style: `background:${p.color}` }), el('b', null, String(p.value)), p.label)))));
}

function runRows(runs, index) {
  return runs.slice(-6).reverse().map(r => {
    const j = r.jobId != null ? index.jobsById.get(r.jobId) : null;
    return { label: `${r.kind}${j ? ` ${jobNumber(j)}` : ` · ${r.nodeId}`}`, right: fmtDuration(r.durationMs), ok: r.ok,
      segments: (r.stages ?? []).map((s, i) => ({ name: s.name, durationMs: s.durationMs, color: STAGE_COLORS[i % STAGE_COLORS.length] })) };
  });
}

function jobButton(view, j, note) {
  return el('button', { class: 'job-link', type: 'button', 'data-key': `cs-job:${j.id}`, onclick: () => store.set({ sel: { kind: 'job', id: j.id } }) },
    el('b', null, jobNumber(j)), el('span', { class: 'jl-co' }, j.company), el('span', { class: 'jl-note' }, note));
}

function modelsPanel(snapshot) {
  return panel('Models & security', 'sec-models', 'usage/models.env',
    el('table', { class: 'models' }, el('tbody', null, (snapshot.models ?? []).map(m => el('tr', null, el('td', null, m.step), el('td', { class: 'setting' }, m.setting), el('td', { class: 'model' }, m.model))))),
    el('div', { class: 'badges' }, (snapshot.security ?? []).map(s => el('span', { class: 'badge-sec', title: s.protection }, icon('shield', 13), s.point))));
}

function bucketSpan(view) {
  const end = view.index.now;
  const start = Number.isFinite(view.startMs) ? view.startMs : Math.min(view.index.events[0]?.t ?? end, end - 3600e3);
  return [start, end];
}
// bucket start in the data's own time zone
const bucketLabelFor = view => b => { const iso = new Date(b.t0 + view.index.offsetMin * 60e3).toISOString(); return `${fmtDay(iso)} ${iso.slice(11, 16)}`; };

// ---- the three modes -----------------------------------------------------------
function overview(view) {
  const { snapshot, index, jobs, startMs } = view;
  const bucketLabel = bucketLabelFor(view);
  const [start, end] = bucketSpan(view);
  const act = buckets(jobs, start, end, 24, j => Date.parse(j.receivedAt), j => j.status);
  const waiting = jobs.filter(j => jobFlags(j, index).includes('waiting'));
  // when filters narrow the view, traces, numbers and logs follow the filtered jobs
  const narrowed = jobs.length !== view.rangeJobs.length;
  const ids = new Set(jobs.map(j => j.id));
  const runs = index.runs.filter(r => r.t >= startMs && r.kind !== 'scan' && (!narrowed || ids.has(r.jobId)));
  return [
    el('header', { class: 'cs-head', 'data-sec': 'sec-top' }, el('div', null, el('span', { class: 'cs-kicker' }, 'Overview'), el('h2', null, 'Job Finder · Observability')),
      el('span', { class: `live${view.stale ? ' stale' : ''}` }, el('span', { class: 'live-dot' }), view.stale ? 'Stale · connection lost' : snapshot.meta?.sample ? 'Sample snapshot' : 'Live')),
    el('div', { class: 'cs-grid' },
      panel('Traces', 'sec-traces', 'latest runs · stages', runBars(runRows(runs, index), fmtDuration)),
      panel('Metrics', 'sec-metrics', 'jobs received, by status', stackedBars(act, STATUS_LIST, k => STATUS_COLOR[k], bucketLabel), kpis(overviewStats(jobs, index, startMs, narrowed))),
      logsPanel(view, narrowed ? { jobIds: ids } : {}, narrowed ? 'Logs · filtered jobs' : 'Logs'),
      statusPanel(jobs),
      panel('Waiting on you', 'sec-steps', String(waiting.length),
        waiting.length ? el('div', { class: 'job-links' }, waiting.slice(0, 12).map(j => jobButton(view, j, `${STATUS_LABEL[j.status]} · ${fmtAge(index.now - (index.eventsByJob.get(j.id)?.at(-1)?.t ?? index.now))}`)))
          : emptyNote('Nothing is waiting on you in this view.')),
      alertsPanel(view, {})),
    modelsPanel(snapshot),
  ];
}

function nodeMode(view, id) {
  const { snapshot, index, jobs, startMs } = view;
  const ch = snapshot.channels.find(c => c.id === id);
  const node = snapshot.nodes.find(n => n.id === id) ?? (snapshot.gateways ?? []).find(g => g.id === id);
  const name = ch ? (ch.parent === 'telegram' ? `Telegram ${ch.name.toLowerCase()}` : ch.name) : (node?.name ?? id);
  const kind = ch ? (ch.parent === 'gmail' ? 'Source module · Gmail IMAP' : ch.group === 'api' ? 'API channel' : 'Manual channel') : index.childrenOf.has(id) ? 'Gateway' : node?.kind === 'agent' ? 'Agent' : node?.kind === 'hub' ? 'Hub' : 'Step';
  const sub = ch ? `Full posting from: ${ch.fetch} · ${ch.schedule}${ch.statusReason ? ` · ${ch.statusReason}` : ''}` : (node?.role ?? node?.note ?? '');
  const [start, end] = bucketSpan(view);
  const bucketLabel = bucketLabelFor(view);
  const evs = eventsFor(index, id);
  const act = buckets(evs, start, end, 24, e => e.t, e => e.level);
  const family = new Set([id, ...(index.childrenOf.get(id) ?? [])]);
  const mine = jobs.filter(j => jobNodes(j, index).some(n => family.has(n)));
  // a source module has no runs of its own: its work happens inside the gateway's scans
  const own = runsFor(index, id);
  const runs = (own.length || !ch?.parent ? own : runsFor(index, ch.parent)).filter(r => r.t >= startMs);

  let steps;
  if (id === 'hold') {
    const held = mine.filter(j => j.status === 'hold');
    steps = panel('Waiting for Build', 'sec-steps', String(held.length), held.length ? el('div', { class: 'job-links' }, held.map(j => jobButton(view, j, `score ${j.score} · ${fmtAge(index.now - Date.parse(j.receivedAt))}`))) : emptyNote('No hold cards in this view.'));
  } else if (id === 'gmail') {
    steps = panel('Senders without a module', 'sec-steps', String((snapshot.unsupported ?? []).length),
      el('ul', { class: 'plain' }, (snapshot.unsupported ?? []).map(u => el('li', null, el('b', null, u.sender), el('span', null, `${u.subject} · ${u.count} emails`)))),
      el('p', { class: 'cs-hint' }, 'To add a source: one file in scoutlib/sources/, one line in sources/__init__.py, a sample email and a test.'));
  } else if (runs.length && runs.at(-1).stages?.length) {
    const last = runs.at(-1);
    steps = panel('Steps of the latest run', 'sec-steps', `${last.kind} · ${fmtDuration(last.durationMs)}`,
      el('ol', { class: 'steps' }, last.stages.map((s, i) => el('li', { class: i === last.stages.length - 1 ? 'done last' : 'done' }, el('span', null, s.name), el('span', { class: 'ts' }, fmtDuration(s.durationMs))))));
  } else {
    steps = panel('Latest jobs here', 'sec-steps', String(mine.length), mine.length ? el('div', { class: 'job-links' }, mine.slice(0, 8).map(j => jobButton(view, j, STATUS_LABEL[j.status]))) : emptyNote('No jobs passed here in this view.'));
  }
  return [
    head(kind, name, sub, NODE_COLOR[id]),
    el('div', { class: 'cs-grid' },
      panel('Traces', 'sec-traces', own.length || !ch?.parent ? 'latest runs · stages' : `latest ${ch.parent} scans · stages`, runBars(runRows(runs, index), fmtDuration)),
      panel('History', 'sec-metrics', 'events by level', stackedBars(act, ['info', 'warn', 'error'], k => LEVEL_COLOR[k], bucketLabel), kpis(nodeStats(id, snapshot, index, jobs, startMs))),
      logsPanel(view, { nodeId: id }),
      statusPanel(mine, 'Jobs that passed here'),
      steps,
      alertsPanel(view, { nodeId: id })),
    id === 'hub' ? modelsPanel(snapshot) : null,
  ];
}

function jobMode(view, job) {
  const { snapshot, index } = view;
  const evs = index.eventsByJob.get(job.id) ?? [];
  const runs = index.runsByJob.get(job.id) ?? [];
  let at = 0;
  const rows = runs.flatMap(r => (r.stages ?? []).map((s, i) => { const row = { label: `${r.kind} · ${s.name}`, startMs: at, durationMs: s.durationMs, color: STAGE_COLORS[i % STAGE_COLORS.length], ok: r.ok }; at += s.durationMs; return row; }));
  const elapsed = evs.length > 1 ? evs.at(-1).t - evs[0].t : 0;
  const numbers = [
    { label: 'Score', value: typeof job.score === 'number' ? job.score : 'not scored' },
    { label: 'Token cost', value: fmtMoney(job.costUsd ?? 0) },
    { label: 'Intake → latest', value: fmtAge(elapsed).replace('now', '< 1 min') },
    { label: 'Active time', value: fmtDuration(at) },
  ];
  const scorePanel = job.scoreParts ? panel('Score breakdown', 'sec-status', `cached_v1 · ${job.score} / 100`,
    el('div', { class: 'score-parts' }, Object.entries(SCORE_MAX).map(([k, max]) => el('div', { class: 'sp' },
      el('span', { class: 'sp-name' }, k), el('span', { class: 'sp-track' }, el('span', { class: 'sp-fill', style: `width:${((job.scoreParts[k] ?? 0) / max) * 100}%` })),
      el('span', { class: 'sp-val' }, `${job.scoreParts[k] ?? 0} / ${max}`)))),
    job.capApplied ? el('p', { class: 'cap' }, icon('alert', 13), `Cap applied · ${job.capApplied}`) : null)
    : panel('Score', 'sec-status', null, emptyNote('Manual channel: you picked this job yourself, so it was built without scoring.'));
  const flags = jobFlags(job, index);
  return [
    head(`Job ${jobNumber(job)}${job.pipelineNo != null && job.scoutNo != null ? ` · S${job.scoutNo}` : ''}`, `${job.company}`, `${job.title} · via ${channelName(snapshot, job.channel)}`, STATUS_COLOR[job.status],
      el('span', { class: 'status', style: `--chip:${STATUS_COLOR[job.status]}` }, el('span', { class: 'chip-dot' }), STATUS_LABEL[job.status], job.endReason ? ` · ${job.endReason}` : ''),
      flags.map(f => el('span', { class: `flag flag-${f}` }, f))),
    el('div', { class: 'cs-grid' },
      panel('Traces', 'sec-traces', 'active time · waiting between steps not shown',
        rows.length ? [waterfall(rows, fmtDuration), el('ul', { class: 'wf-legend' }, rows.map(r => el('li', null, el('span', { class: 'sw', style: `background:${r.ok === false ? '#ff5d73' : r.color}` }), r.label, el('span', { class: 'ts' }, fmtDuration(r.durationMs)))))] : emptyNote('No Claude runs for this job.')),
      panel('Key numbers', 'sec-metrics', null, kpis(numbers),
        job.openQuestions?.length ? el('div', { class: 'oq' }, el('b', null, 'open_questions'), el('ul', { class: 'plain' }, job.openQuestions.map(q => el('li', null, q)))) : null),
      el('section', { class: 'cs-panel wide', 'data-sec': 'sec-steps' }, el('h3', null, el('span', null, 'Timeline · log lines'), el('span', { class: 'h-right' }, `${evs.length} events`)),
        el('ol', { class: 'timeline' }, evs.map(e => el('li', { class: `lvl-${e.level}`, style: `--c:${NODE_COLOR[e.nodeId] ?? '#22d3ee'}` },
          when(e.ts), el('span', { class: 'tl-node' }, e.nodeId), el('span', { class: 'msg' }, e.message, e.to && el('span', { class: 'tl-to' }, `${STATUS_LABEL[e.from] ?? e.from ?? ''} → ${STATUS_LABEL[e.to] ?? e.to}`), el('span', { class: 'file' }, `[${e.source}] ${e.file ?? ''}`)))))),
      scorePanel,
      alertsPanel(view, { jobId: job.id })),
  ];
}

function head(kicker, title, sub, color, ...extra) {
  return el('header', { class: 'cs-head', 'data-sec': 'sec-top', style: color ? `--c:${color}` : null },
    el('div', null, el('span', { class: 'cs-kicker' }, kicker), el('h2', null, title), sub && el('p', { class: 'cs-sub' }, sub), extra.flat().some(Boolean) && el('div', { class: 'cs-tags' }, extra)),
    el('button', { class: 'btn-back', type: 'button', 'data-key': 'back', onclick: () => store.set({ sel: null }) }, icon('x', 13), 'Back to overview'));
}

let lastKey = '';
export function render(view) {
  const sel = view.state.sel;
  const job = sel?.kind === 'job' ? view.index.jobsById.get(sel.id) : null;
  const key = sel ? `${sel.kind}:${sel.id}` : 'overview';
  const same = key === lastKey;
  const top = same ? body.scrollTop : 0;
  const logsTop = same ? (body.querySelector('.logs')?.scrollTop ?? 0) : 0;
  const hadFocus = root.contains(document.activeElement);
  const content = job ? jobMode(view, job) : sel?.kind === 'node' ? nodeMode(view, sel.id) : overview(view);
  body.replaceChildren(...content.flat().filter(Boolean));
  body.scrollTop = top;
  const logs = body.querySelector('.logs');
  if (logs) logs.scrollTop = logsTop;
  // the control that changed the view is gone: keep keyboard focus inside the console
  if (!same && hadFocus) queueMicrotask(() => { if (!root.contains(document.activeElement)) body.focus({ preventScroll: true }); });
  lastKey = key;
  root.dataset.mode = job ? 'job' : sel ? 'node' : 'overview';
  markRail();
}
