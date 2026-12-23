// Pure logic: everything the screen shows is worked out here from the snapshot.
// No DOM, no clock: "now" is the snapshot's own generatedAt.

const HOUR = 3600e3, DAY = 86400e3;
const RANGE_MS = { '1h': HOUR, '24h': DAY, '7d': 7 * DAY };
export const STATUS_LIST = ['queued', 'hold', 'ready', 'applied', 'interview', 'offer', 'rejected', 'skipped', 'dropped'];
const TELEGRAM = 'telegram';          // coarse channel id, when the source cannot tell link/text/screenshots apart

const push = (map, key, value) => { const a = map.get(key); if (a) a.push(value); else map.set(key, [value]); };
const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);

export function buildIndex(snapshot) {
  const warnings = [];
  const channels = snapshot.channels ?? [];
  const parentOf = new Map(channels.filter(c => c.parent).map(c => [c.id, c.parent]));
  const channelIds = new Set(channels.map(c => c.id));
  const knownNodes = new Set([...channelIds, ...parentOf.values(), ...(snapshot.nodes ?? []).map(n => n.id), ...(snapshot.gateways ?? []).map(g => g.id), TELEGRAM]);
  const edges = snapshot.edges ?? [];
  const edgeIds = new Set(edges.map(e => e.id));
  // job-carrying edges only: knowledge links are never part of a job's path
  const carry = new Set(edges.filter(e => e.route !== 'knowledge').map(e => e.id));
  // a job known only as "telegram" travels one wire from the Telegram card as a whole
  if (edges.some(e => /^tg_\w+>worker$/.test(e.id))) carry.add(`${TELEGRAM}>worker`);

  const jobsById = new Map();
  for (const j of snapshot.jobs ?? []) {
    if (channelIds.has(j.channel) || j.channel === TELEGRAM) jobsById.set(j.id, j);
    else warnings.push(`job ${j.id}: unknown channel "${j.channel}" (skipped)`);
  }
  const eventsByJob = new Map(), eventsByNode = new Map(), events = [];
  const byTime = list => list.map((x, i) => [x, i, Date.parse(x.ts ?? x.startedAt)]).sort((a, b) => a[2] - b[2] || a[1] - b[1]).map(x => x[0]);
  for (const e of byTime(snapshot.events ?? [])) {
    if (e.jobId != null && !jobsById.has(e.jobId)) continue;            // belongs to a skipped job
    if (!knownNodes.has(e.nodeId)) { warnings.push(`event at ${e.ts}: unknown node "${e.nodeId}" (skipped)`); continue; }
    const ev = { ...e, level: e.level ?? 'info', source: e.source ?? 'unknown', message: e.message ?? '', t: Date.parse(e.ts) };
    events.push(ev);
    if (ev.jobId != null) push(eventsByJob, ev.jobId, ev);
    push(eventsByNode, ev.nodeId, ev);
  }
  const runsByNode = new Map(), runsByJob = new Map(), runs = [];
  for (const r of byTime(snapshot.runs ?? [])) {
    if (!knownNodes.has(r.nodeId) || (r.jobId != null && !jobsById.has(r.jobId))) continue;
    const run = { ...r, t: Date.parse(r.startedAt) };
    runs.push(run);
    push(runsByNode, run.nodeId, run);
    if (run.jobId != null) push(runsByJob, run.jobId, run);
  }
  const childrenOf = new Map();
  for (const [child, parent] of parentOf) push(childrenOf, parent, child);
  const off = /([+-])(\d\d):?(\d\d)$/.exec(snapshot.meta?.generatedAt ?? '');
  const offsetMin = off ? (off[1] === '-' ? -1 : 1) * (Number(off[2]) * 60 + Number(off[3])) : 0;
  const coarseTelegram = [...jobsById.values()].some(j => j.channel === TELEGRAM);
  return { now: Date.parse(snapshot.meta?.generatedAt), offsetMin, coarseTelegram, jobsById, eventsByJob, eventsByNode, runsByNode, runsByJob, events, runs, edgeIds, carry, knownNodes, parentOf, childrenOf, warnings };
}

export const rangeStart = (index, range) => (range === 'all' ? -Infinity : index.now - (RANGE_MS[range] ?? RANGE_MS['7d']));

export function scoreBand(job) {
  if (typeof job.score !== 'number') return 'none';
  return job.score >= 75 ? 'hi' : job.score >= 50 ? 'mid' : 'lo';
}

// Nodes the job touched, in order, without immediate repeats.
export function jobNodes(job, index) {
  const out = [];
  for (const e of index.eventsByJob.get(job.id) ?? []) if (out.at(-1) !== e.nodeId) out.push(e.nodeId);
  return out;
}

// Wires the job travelled: each newly reached node is joined to the most
// recently visited node that has a job-carrying wire to it.
export function jobPath(job, index) {
  const seen = [], path = [];
  for (const node of jobNodes(job, index)) {
    if (seen.includes(node)) continue;
    for (let i = seen.length - 1; i >= 0; i--) {
      const id = `${seen[i]}>${node}`;
      if (index.carry.has(id)) { path.push(id); break; }
    }
    seen.push(node);
  }
  return path;
}

export function jobFlags(job, index) {
  const evs = index.eventsByJob.get(job.id) ?? [];
  const flags = [];
  if (evs.some(e => e.type === 'retry')) flags.push('retry');
  if (evs.some(e => e.level === 'error')) flags.push('error');
  // waiting counts from the step that put the job in its current state; later ratings or form runs do not reset it
  const since = evs.findLast(e => e.type === 'status' || e.type === 'held') ?? evs.at(-1);
  const idle = since ? index.now - since.t : 0;
  const limit = { ready: 3 * DAY, hold: 3 * DAY, applied: 14 * DAY }[job.status];
  if (limit && idle >= limit) flags.push('waiting');
  return flags;
}

const channelMatches = (job, wanted) => wanted.includes(job.channel);

export function filterJobs(snapshot, index, filters) {
  const start = rangeStart(index, filters.range);
  const out = [];
  for (const job of index.jobsById.values()) {
    const evs = index.eventsByJob.get(job.id) ?? [];
    if (!(evs.length ? evs.at(-1).t >= start : Date.parse(job.receivedAt) >= start)) continue;
    if (filters.channels.length && !channelMatches(job, filters.channels)) continue;
    if (filters.bands.length && !filters.bands.includes(scoreBand(job))) continue;
    if (filters.statuses.length && !filters.statuses.includes(job.status)) continue;
    if (filters.problems && !jobFlags(job, index).length) continue;
    out.push(job);
  }
  return out.sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt));
}

export function countByNode(jobs, index) {
  const counts = new Map();
  for (const job of jobs) {
    const nodes = new Set(jobNodes(job, index));
    for (const n of [...nodes]) { const p = index.parentOf.get(n); if (p) nodes.add(p); }
    for (const n of nodes) bump(counts, n);
  }
  return counts;
}

export function countByEdge(jobs, index) {
  const counts = new Map();
  for (const job of jobs) for (const id of jobPath(job, index)) bump(counts, id);
  return counts;
}

export function channelStatus(channel, index, startMs) {
  if (channel.status === 'error' || channel.status === 'degraded') return channel.status;
  return (index.eventsByNode.get(channel.id) ?? []).some(e => e.t >= startMs) ? 'ok' : 'idle';
}

export function statusCounts(jobs) {
  const out = Object.fromEntries(STATUS_LIST.map(s => [s, 0]));
  for (const j of jobs) if (j.status in out) out[j.status]++;
  return out;
}

export function scoutSplit(jobs) {
  const out = { hi: 0, mid: 0, lo: 0, dropped: 0 };
  for (const j of jobs) {
    if (typeof j.score === 'number') out[scoreBand(j)]++;
    else if (j.endReason) out.dropped++;
  }
  return out;
}

// n equal buckets over [startMs, endMs]; a value on a boundary goes to the later bucket.
export function buckets(items, startMs, endMs, n, tsOf, keyOf) {
  const width = (endMs - startMs) / n || 1;
  const out = Array.from({ length: n }, (_, i) => ({ t0: startMs + i * width, t1: startMs + (i + 1) * width, counts: {} }));
  for (const item of items) {
    const t = tsOf(item);
    if (!(t >= startMs && t <= endMs)) continue;
    const b = out[Math.min(n - 1, Math.floor((t - startMs) / width))];
    const key = keyOf(item);
    b.counts[key] = (b.counts[key] ?? 0) + 1;
  }
  return out;
}

export function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];
}

const withChildren = (index, nodeId) => [nodeId, ...(index.childrenOf.get(nodeId) ?? [])];
export const eventsFor = (index, nodeId) => withChildren(index, nodeId).flatMap(n => index.eventsByNode.get(n) ?? []).sort((a, b) => a.t - b.t);
export const runsFor = (index, nodeId) => withChildren(index, nodeId).flatMap(n => index.runsByNode.get(n) ?? []).sort((a, b) => a.t - b.t);

const money = v => `$${v.toFixed(2)}`;
const dur = ms => (ms < 1000 ? `${Math.round(ms)} ms` : ms < 60e3 ? `${(ms / 1000).toFixed(1)} s` : `${(ms / 60e3).toFixed(1)} min`);
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '0%');

// onlyJobs: count only runs that belong to the given jobs (used when filters narrow the view)
export function overviewStats(jobs, index, startMs, onlyJobs = false) {
  const ids = onlyJobs ? new Set(jobs.map(j => j.id)) : null;
  const runs = index.runs.filter(r => r.t >= startMs && (!ids || ids.has(r.jobId)));
  const first = Number.isFinite(startMs) ? startMs : (index.events[0]?.t ?? index.now);
  const days = Math.max((index.now - first) / DAY, 1 / 24);
  return [
    { label: 'Run time p95', value: dur(percentile(runs.map(r => r.durationMs), 95)) },
    { label: 'Failed runs', value: pct(runs.filter(r => !r.ok).length, runs.length) },
    { label: 'Jobs / day', value: (jobs.length / days).toFixed(1) },
    { label: 'Token cost', value: money(runs.reduce((a, r) => a + (r.costUsd ?? 0), 0)) },
  ];
}

// Key numbers for one node, by what kind of node it is.
export function nodeStats(nodeId, snapshot, index, jobs, startMs) {
  // events and runs tied to a job count only when that job is in the current view
  const ids = new Set(jobs.map(j => j.id));
  const inView = x => x.t >= startMs && (x.jobId == null || ids.has(x.jobId));
  const evs = eventsFor(index, nodeId).filter(inView);
  const runs = runsFor(index, nodeId).filter(inView);
  const sum = (list, f) => list.reduce((a, x) => a + (f(x) ?? 0), 0);
  const n = type => evs.filter(e => e.type === type).length;
  const mine = jobs.filter(j => { const ns = jobNodes(j, index); return ns.includes(nodeId) || ns.some(x => index.parentOf.get(x) === nodeId); });
  const cost = runs.reduce((a, r) => a + (r.costUsd ?? 0), 0);
  const avg = list => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  const isChannel = (snapshot.channels ?? []).some(c => c.id === nodeId) || index.childrenOf.has(nodeId);
  if (isChannel) {
    const scored = mine.filter(j => typeof j.score === 'number').length;
    const out = [{ label: 'Jobs received', value: mine.length }];
    const ch = (snapshot.channels ?? []).find(c => c.id === nodeId);
    if (ch ? ch.group !== 'manual' : nodeId === 'gmail') {
      out.push({ label: 'Duplicates', value: mine.filter(j => j.endReason === 'duplicate').length },
        { label: 'Title-filtered', value: mine.filter(j => j.endReason === 'title filter').length },
        { label: 'Too old', value: mine.filter(j => j.endReason === 'too old').length },
        { label: 'Scored', value: scored },
        { label: 'JD read', value: mine.filter(j => j.jdRead === true).length },
        { label: 'JD not read', value: mine.filter(j => j.jdRead === false).length },
        { label: 'Sent on', value: mine.filter(j => jobNodes(j, index).some(x => x === 'worker' || x === 'hold')).length });
    } else out.push({ label: 'Built', value: mine.filter(j => !['queued'].includes(j.status)).length });
    const gate = ch?.parent ?? nodeId;                      // scans run on the gateway, not on each module
    const scans = (index.runsByNode.get(gate) ?? []).filter(r => r.kind === 'scan' && r.t >= startMs);
    if (scans.some(r => r.emailsBy)) out.splice(1, 0, { label: 'Emails seen', value: sum(scans, r => (ch?.parent ? r.emailsBy?.[nodeId] : Object.values(r.emailsBy ?? {}).reduce((a, b) => a + b, 0))) });
    if (scans.length) out.push({ label: 'Scans', value: scans.length }, { label: 'Failed scans', value: scans.filter(r => !r.ok).length });
    return out;
  }
  switch (nodeId) {
    case 'scout': {
      const s = scoutSplit(mine);
      return [{ label: 'Scored', value: n('scored') }, { label: 'Scans', value: index.runs.filter(r => r.kind === 'scan' && r.t >= startMs).length }, { label: 'Cost / job', value: money(runs.length ? cost / runs.length : 0) },
        { label: '≥ 75', value: s.hi }, { label: '50–74', value: s.mid }, { label: '< 50', value: s.lo }, { label: 'Dropped unscored', value: s.dropped }];
    }
    case 'hold':
      return [{ label: 'Waiting now', value: mine.filter(j => j.status === 'hold').length }, { label: 'Build pressed', value: n('build_pressed') },
        { label: 'Rated 👍/👎', value: n('rated') }, { label: 'Waiting 3+ days', value: mine.filter(j => j.status === 'hold' && jobFlags(j, index).includes('waiting')).length }];
    case 'worker':
      return [{ label: 'Built', value: n('built') }, { label: 'In queue', value: mine.filter(j => j.status === 'queued').length },
        { label: 'Avg build', value: dur(avg(runs.map(r => r.durationMs))) }, { label: 'LaTeX fixes', value: evs.filter(e => e.type === 'retry' && e.reason === 'fix').length }, { label: 'Condense rounds', value: evs.filter(e => e.type === 'retry' && e.reason === 'condense').length }, { label: 'Token cost', value: money(cost) }];
    case 'formfiller':
      return [{ label: 'Form runs', value: runs.length }, { label: 'Stopped early', value: runs.filter(r => !r.ok).length },
        { label: 'Avg turns', value: Math.round(avg(runs.map(r => r.turns ?? 0))) }, { label: 'Fields filled', value: sum(runs, r => r.fieldsFilled) }, { label: 'Needs you', value: sum(runs, r => r.needsYou) }, { label: 'Token cost', value: money(cost) }];
    case 'interview':
      return [{ label: 'Interviews', value: n('interview') }, { label: 'Transcripts', value: n('transcribed') },
        { label: 'Minutes transcribing', value: Math.round(runs.reduce((a, r) => a + r.durationMs, 0) / 60e3) }, { label: 'API cost', value: money(cost) }];
    case 'hub':
      return [{ label: 'Status changes', value: n('status') }, { label: 'Jobs tracked', value: mine.length },
        { label: 'Waiting on you', value: mine.filter(j => jobFlags(j, index).includes('waiting')).length }];
    case 'you':
      return [{ label: 'Handed to you', value: n('handoff') }];
    default:
      return [{ label: 'Events', value: evs.length }];
  }
}

// Newest first. sel = { nodeId? , jobId? }; neither means all.
export function logsFor(index, sel, startMs, limit = 50) {
  let list;
  if (sel?.jobIds) list = index.events.filter(e => sel.jobIds.has(e.jobId));
  else if (sel?.jobId != null) list = index.eventsByJob.get(sel.jobId) ?? [];
  else if (sel?.nodeId != null) list = eventsFor(index, sel.nodeId);
  else list = index.events;
  const out = [];
  for (let i = list.length - 1; i >= 0 && out.length < limit; i--) if (list[i].t >= startMs) out.push(list[i]);
  return out;
}

export function alertsFor(snapshot, sel) {
  const all = [...(snapshot.alerts ?? [])].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  if (sel?.jobId != null) return all.filter(a => a.jobId === sel.jobId);
  if (sel?.nodeId != null) return all.filter(a => a.nodeId === sel.nodeId);
  return all;
}
