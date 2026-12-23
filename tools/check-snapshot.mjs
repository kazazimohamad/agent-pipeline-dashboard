// Checks a snapshot (a file or a bridge URL) against what the dashboard needs.
//   node tools/check-snapshot.mjs                         checks data/snapshot.json
//   node tools/check-snapshot.mjs path/to/snapshot.json
//   node tools/check-snapshot.mjs http://127.0.0.1:8790/snapshot
// Exit code 0 = usable (warnings may remain), 1 = errors the page would trip over.
import fs from 'node:fs';
import { buildIndex, jobPath, jobNodes } from '../js/select.js';

const source = process.argv[2] ?? new URL('../data/snapshot.json', import.meta.url);
const NODES = ['scout', 'hold', 'worker', 'formfiller', 'interview', 'hub', 'you'];
const STATUSES = ['queued', 'hold', 'ready', 'applied', 'interview', 'offer', 'rejected', 'skipped', 'dropped'];
const LEVELS = ['info', 'warn', 'error'];
const GROUPS = ['manual', 'gmail', 'api'];
const CHANNEL_STATUS = ['ok', 'degraded', 'error'];
const SCORE_KEYS = ['language', 'location', 'role', 'salary', 'seniority'];
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:?\d\d)$/;

const errors = [], warnings = [];
const count = new Map();
// keep the report readable: at most 5 examples per kind of problem
function report(list, kind, detail) {
  const n = (count.get(kind) ?? 0) + 1;
  count.set(kind, n);
  if (n <= 5) list.push(`${kind}: ${detail}`);
}
const err = (kind, detail) => report(errors, kind, detail);
const warn = (kind, detail) => report(warnings, kind, detail);
const isStr = v => typeof v === 'string' && v.length > 0;
const isTime = v => isStr(v) && ISO.test(v) && !Number.isNaN(Date.parse(v));

async function read() {
  if (typeof source === 'string' && /^https?:\/\//.test(source)) {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const cors = res.headers.get('access-control-allow-origin');
    if (!cors) warn('bridge', 'no Access-Control-Allow-Origin header: the page can only read this if it is served from the same address');
    return res.json();
  }
  return JSON.parse(fs.readFileSync(source, 'utf8'));
}

function check(s) {
  for (const key of ['meta', 'channels', 'nodes', 'edges', 'jobs', 'events', 'runs']) if (s[key] == null) err('missing section', key);
  for (const key of ['gateways', 'alerts', 'unsupported', 'models', 'security']) if (s[key] == null) warn('missing section', `${key} (its panel will be empty)`);
  if (errors.length) return;

  if (!isTime(s.meta.generatedAt)) err('meta.generatedAt', `must be an ISO time with an offset, got ${JSON.stringify(s.meta.generatedAt)}`);
  if (typeof s.meta.sample !== 'boolean') err('meta.sample', 'must be true or false (false for live data)');
  const now = Date.parse(s.meta.generatedAt);

  const gateways = new Set((s.gateways ?? []).map(g => g.id));
  const channelIds = new Set();
  for (const c of s.channels) {
    if (!isStr(c.id)) { err('channel id', `not a string: ${JSON.stringify(c.id)}`); continue; }
    if (channelIds.has(c.id)) err('channel id', `duplicate "${c.id}"`);
    channelIds.add(c.id);
    if (!isStr(c.name)) err('channel name', c.id);
    if (!GROUPS.includes(c.group)) err('channel group', `${c.id}: "${c.group}" (use ${GROUPS.join(', ')})`);
    if (!CHANNEL_STATUS.includes(c.status)) err('channel status', `${c.id}: "${c.status}" (use ${CHANNEL_STATUS.join(', ')}; the page works out "idle" itself)`);
    if (c.parent != null && !gateways.has(c.parent)) err('channel parent', `${c.id}: "${c.parent}" is not in gateways`);
    if (c.lastSeen != null && !isTime(c.lastSeen)) err('channel lastSeen', c.id);
    if (!isStr(c.fetch)) warn('channel fetch', `${c.id} has no "fetch" line`);
  }
  const nodeIds = new Set(s.nodes.map(n => n.id));
  for (const id of NODES) if (!nodeIds.has(id)) err('node', `"${id}" is required`);
  for (const id of nodeIds) if (!NODES.includes(id)) warn('node', `"${id}" is not drawn by the page`);
  const known = new Set([...channelIds, ...nodeIds, ...gateways, 'telegram']);

  const edgeIds = new Set();
  for (const e of s.edges) {
    if (e.id !== `${e.from}>${e.to}`) err('edge id', `"${e.id}" must be "${e.from}>${e.to}"`);
    if (!known.has(e.from) || !known.has(e.to)) err('edge ends', `${e.id}: unknown node`);
    if (!isStr(e.route)) err('edge route', e.id);
    edgeIds.add(e.id);
  }
  for (const c of s.channels) if (![...edgeIds].some(id => id.startsWith(`${c.id}>`))) warn('channel wire', `${c.id} has no edge, so no wire is drawn from it`);

  const jobIds = new Set();
  for (const j of s.jobs) {
    if (!isStr(j.id)) { err('job id', `must be a string, got ${JSON.stringify(j.id)}`); continue; }
    if (jobIds.has(j.id)) err('job id', `duplicate "${j.id}"`);
    jobIds.add(j.id);
    if (!channelIds.has(j.channel) && j.channel !== 'telegram') err('job channel', `${j.id}: "${j.channel}"`);
    if (!STATUSES.includes(j.status)) err('job status', `${j.id}: "${j.status}" (use ${STATUSES.join(', ')})`);
    if (!isTime(j.receivedAt)) err('job receivedAt', j.id);
    if (!isStr(j.company) || !isStr(j.title)) warn('job text', `${j.id}: company or title is empty`);
    if (j.pipelineNo == null && j.scoutNo == null) warn('job number', `${j.id} has neither pipelineNo (#N) nor scoutNo (S-N)`);
    if (j.score != null) {
      if (typeof j.score !== 'number' || j.score < 0 || j.score > 100) err('job score', `${j.id}: ${j.score}`);
      if (j.scoreParts) { if (Object.keys(j.scoreParts).sort().join() !== SCORE_KEYS.join()) err('job scoreParts', `${j.id}: keys must be ${SCORE_KEYS.join(', ')}`); }
      else warn('job scoreParts', `${j.id} is scored but has no breakdown`);
    }
    if (j.status === 'dropped' && !isStr(j.endReason)) err('job endReason', `${j.id} is dropped without a reason`);
    if (j.status === 'hold' && !(j.score >= 50 && j.score <= 74)) warn('job hold', `${j.id} is on hold with score ${j.score}`);
  }

  let prev = -Infinity, unsorted = false;
  const lastStatus = new Map(), hasEvent = new Set(), firstNode = new Map();
  for (const e of s.events) {
    if (!isTime(e.ts)) { err('event ts', JSON.stringify(e.ts)); continue; }
    const t = Date.parse(e.ts);
    if (t < prev) unsorted = true;
    prev = t;
    if (t > now + 5 * 60e3) err('event ts', `${e.ts} is after meta.generatedAt`);
    if (!known.has(e.nodeId)) err('event nodeId', `"${e.nodeId}"`);
    if (e.jobId != null && !jobIds.has(e.jobId)) err('event jobId', `"${e.jobId}" (ids must be strings that match jobs[].id)`);
    if (!isStr(e.type)) err('event type', `at ${e.ts}`);
    if (e.level != null && !LEVELS.includes(e.level)) err('event level', `"${e.level}"`);
    if (!isStr(e.message)) warn('event message', `empty at ${e.ts}`);
    if (e.type === 'retry' && !['fix', 'condense'].includes(e.reason)) warn('retry reason', `at ${e.ts}: use "fix" or "condense"`);
    if (e.jobId != null) {
      hasEvent.add(e.jobId);
      if (!firstNode.has(e.jobId)) firstNode.set(e.jobId, e.nodeId);
      if (e.type === 'status' && e.to) lastStatus.set(e.jobId, e.to);
    }
  }
  if (unsorted) warn('events order', 'not sorted by time (the page sorts them itself)');

  for (const r of s.runs) {
    if (!known.has(r.nodeId)) err('run nodeId', `"${r.nodeId}"`);
    if (r.jobId != null && !jobIds.has(r.jobId)) err('run jobId', `"${r.jobId}"`);
    if (!isTime(r.startedAt)) err('run startedAt', r.id);
    if (typeof r.durationMs !== 'number') err('run durationMs', r.id);
    if (typeof r.ok !== 'boolean') err('run ok', r.id);
    if (!isStr(r.kind)) err('run kind', r.id);
    if (!Array.isArray(r.stages) || !r.stages.length) warn('run stages', `${r.id} has no stages (its trace row will be empty)`);
  }
  for (const a of s.alerts ?? []) {
    if (!isTime(a.ts) || !LEVELS.includes(a.level) || !isStr(a.title)) err('alert', JSON.stringify(a).slice(0, 80));
    if (a.nodeId != null && !known.has(a.nodeId)) err('alert nodeId', `"${a.nodeId}"`);
    if (a.jobId != null && !jobIds.has(a.jobId)) err('alert jobId', `"${a.jobId}"`);
  }
  if (errors.length) return;

  // what the page will make of it
  const index = buildIndex(s);
  for (const w of index.warnings) warn('page would skip', w);
  for (const j of s.jobs) {
    if (!hasEvent.has(j.id)) { err('job without events', `${j.id}: the page draws a job's path from its events`); continue; }
    const first = firstNode.get(j.id);
    if (first !== j.channel) warn('job first event', `${j.id}: first event is at "${first}", expected its channel "${j.channel}"`);
    const nodes = jobNodes(j, index), path = jobPath(j, index);
    if (nodes.length > 1 && path.length < nodes.length - 1 - (nodes.filter((n, i) => nodes.indexOf(n) !== i).length)) warn('job path', `${j.id}: visits ${nodes.join(' → ')} but only ${path.length} wires match`);
    if (j.channel === 'freehire' && nodes.some(n => n === 'worker' || n === 'hold')) warn('FreeHire', `${j.id} goes past Scout; the trial never builds or holds`);
    const st = lastStatus.get(j.id);
    if (st && st !== j.status && !['hold', 'queued', 'dropped'].includes(j.status)) warn('job status', `${j.id}: status "${j.status}" but its last status event says "${st}"`);
  }
}

try {
  const snapshot = await read();
  check(snapshot);
  const more = [...count].filter(([, n]) => n > 5).map(([k, n]) => `${k} (${n} in total)`);
  for (const w of warnings) console.log(`warning  ${w}`);
  for (const e of errors) console.log(`ERROR    ${e}`);
  if (more.length) console.log(`...and more of: ${more.join(', ')}`);
  const size = `${snapshot.jobs?.length ?? 0} jobs, ${snapshot.events?.length ?? 0} events, ${snapshot.runs?.length ?? 0} runs`;
  console.log(errors.length ? `\nNOT USABLE: ${count.size} kinds of problem, ${errors.length} errors shown (${size})` : `\nOK: the dashboard can use this snapshot (${size}); ${warnings.length} warnings`);
  process.exit(errors.length ? 1 : 0);
} catch (e) {
  console.log(`ERROR    cannot read ${source}: ${e.message}`);
  process.exit(1);
}
