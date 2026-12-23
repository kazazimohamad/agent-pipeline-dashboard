import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as S from '../js/select.js';

const NOW = Date.parse('2026-12-21T12:00:00Z');
const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const at = ago => new Date(NOW - ago).toISOString();
const e = (ago, jobId, nodeId, type, extra = {}) => ({ ts: at(ago), jobId, nodeId, type, level: 'info', message: `${type} ${jobId}`, source: 'worker', ...extra });
const edge = id => { const [from, to] = id.split('>'); return { id, from, to, route: from === 'hub' ? 'knowledge' : 'x' }; };

function fixture() {
  return {
    meta: { generatedAt: at(0), sample: true },
    channels: ['ext', 'tg_link', 'tg_text', 'tg_shots', 'inbox', 'indeed', 'builtin', 'xing', 'haystack', 'linkedin', 'stepstone', 'freehire'].map(id => ({
      id, status: id === 'linkedin' ? 'degraded' : 'ok',
      parent: id.startsWith('tg_') ? 'telegram' : ['indeed', 'builtin', 'xing', 'haystack', 'linkedin', 'stepstone'].includes(id) ? 'gmail' : undefined })),
    nodes: ['scout', 'hold', 'worker', 'formfiller', 'interview', 'hub', 'you'].map(id => ({ id })),
    edges: ['ext>worker', 'tg_link>worker', 'xing>scout', 'indeed>scout', 'freehire>scout', 'scout>worker', 'scout>hold', 'hold>worker',
      'worker>formfiller', 'formfiller>you', 'worker>hub', 'worker>interview', 'hub>scout', 'hub>worker', 'hub>formfiller', 'hub>interview'].map(edge),
    jobs: [
      { id: 'A', channel: 'ext', receivedAt: at(4 * DAY + HOUR), status: 'ready' },
      { id: 'B', channel: 'xing', receivedAt: at(5 * DAY), status: 'applied', score: 82 },
      { id: 'C', channel: 'indeed', receivedAt: at(HOUR), status: 'hold', score: 68 },
      { id: 'D', channel: 'freehire', receivedAt: at(2 * DAY), status: 'dropped', score: 80, endReason: 'FreeHire trial' },
      { id: 'E', channel: 'telegram', receivedAt: at(2 * DAY), status: 'ready' },
      { id: 'F', channel: 'nope', receivedAt: at(DAY), status: 'ready' },
    ],
    events: [
      e(5 * DAY, 'B', 'xing', 'received'), e(5 * DAY - MIN, 'B', 'scout', 'scored'),
      e(5 * DAY - 2 * MIN, 'B', 'worker', 'queued'), e(5 * DAY - 3 * MIN, 'B', 'worker', 'retry', { level: 'warn' }),
      e(5 * DAY - 6 * MIN, 'B', 'hub', 'status', { to: 'ready' }),
      e(4 * DAY + HOUR, 'A', 'ext', 'received'), e(4 * DAY + 50 * MIN, 'A', 'worker', 'built'), e(4 * DAY + 49 * MIN, 'A', 'hub', 'status'),
      e(2 * DAY, 'D', 'freehire', 'received'), e(2 * DAY - MIN, 'D', 'scout', 'scored'),
      e(2 * DAY, 'E', 'telegram', 'received'), e(2 * DAY - MIN, 'E', 'worker', 'built'), e(2 * DAY - 2 * MIN, 'E', 'hub', 'status'),
      e(DAY, 'F', 'nope', 'received'),
      e(DAY, undefined, 'ghost', 'scan'),
      e(HOUR, 'C', 'indeed', 'received'), e(59 * MIN, 'C', 'scout', 'scored'), e(58 * MIN, 'C', 'hold', 'held'),
      e(40 * MIN, 'B', 'formfiller', 'filled'), e(35 * MIN, 'B', 'you', 'handoff'), e(30 * MIN, 'B', 'hub', 'status', { to: 'applied' }),
    ],
    runs: [], alerts: [], unsupported: [], models: [], security: [],
  };
}
const snap = fixture();
const ix = S.buildIndex(snap);
const job = id => snap.jobs.find(j => j.id === id);
const ids = list => list.map(j => j.id).sort();
const F = over => ({ range: 'all', channels: [], bands: [], statuses: [], problems: false, ...over });

test('buildIndex skips unknown ids and warns', () => {
  assert.equal(ix.jobsById.has('F'), false);
  assert.equal(ix.warnings.length, 2);
  assert.equal(ix.now, NOW);
});
test('jobPath follows the real route', () => {
  assert.deepEqual(S.jobPath(job('B'), ix), ['xing>scout', 'scout>worker', 'worker>hub', 'worker>formfiller', 'formfiller>you']);
  assert.deepEqual(S.jobPath(job('C'), ix), ['indeed>scout', 'scout>hold']);
  assert.deepEqual(S.jobPath(job('D'), ix), ['freehire>scout']);
  assert.deepEqual(S.jobPath(job('E'), ix), ['telegram>worker', 'worker>hub']);
  assert.deepEqual(S.jobNodes(job('C'), ix), ['indeed', 'scout', 'hold']);
});
test('jobFlags', () => {
  assert.deepEqual(S.jobFlags(job('A'), ix), ['waiting']);
  assert.deepEqual(S.jobFlags(job('B'), ix), ['retry']);
  assert.deepEqual(S.jobFlags(job('C'), ix), []);
});
test('scoreBand', () => {
  assert.equal(S.scoreBand({ score: 75 }), 'hi'); assert.equal(S.scoreBand({ score: 74 }), 'mid');
  assert.equal(S.scoreBand({ score: 50 }), 'mid'); assert.equal(S.scoreBand({ score: 49 }), 'lo');
  assert.equal(S.scoreBand({}), 'none');
});
test('filterJobs', () => {
  assert.deepEqual(ids(S.filterJobs(snap, ix, F({ range: '1h' }))), ['B', 'C']);
  assert.deepEqual(ids(S.filterJobs(snap, ix, F({ channels: ['tg_link'] }))), []);
  assert.deepEqual(ids(S.filterJobs(snap, ix, F({ channels: ['telegram'] }))), ['E']);
  assert.equal(ix.coarseTelegram, true);
  assert.deepEqual(ids(S.filterJobs(snap, ix, F({ bands: ['none'] }))), ['A', 'E']);
  assert.deepEqual(ids(S.filterJobs(snap, ix, F({ statuses: ['dropped'] }))), ['D']);
  assert.deepEqual(ids(S.filterJobs(snap, ix, F({ problems: true }))), ['A', 'B']);
  assert.deepEqual(S.filterJobs(snap, ix, F()).map(j => j.id), ['C', 'D', 'E', 'A', 'B']);
});
test('counts per node and wire', () => {
  const all = S.filterJobs(snap, ix, F());
  const n = S.countByNode(all, ix), w = S.countByEdge(all, ix);
  assert.equal(n.get('gmail'), 2); assert.equal(n.get('telegram'), 1);
  assert.equal(n.get('worker'), 3); assert.equal(n.get('scout'), 3);
  assert.equal(w.get('scout>worker'), 1); assert.equal(w.get('freehire>scout'), 1);
  assert.equal(w.has('hub>formfiller'), false);
});
test('channelStatus', () => {
  const ch = id => snap.channels.find(c => c.id === id);
  assert.equal(S.channelStatus(ch('linkedin'), ix, NOW - HOUR), 'degraded');
  assert.equal(S.channelStatus(ch('haystack'), ix, NOW - HOUR), 'idle');
  assert.equal(S.channelStatus(ch('indeed'), ix, NOW - 2 * HOUR), 'ok');
  assert.equal(S.channelStatus(ch('xing'), ix, NOW - HOUR), 'idle');
});
test('empty data gives zeros, not errors', () => {
  const empty = { meta: { generatedAt: at(0) }, channels: [], nodes: [], edges: [], jobs: [], events: [], runs: [], alerts: [] };
  const ex = S.buildIndex(empty);
  assert.deepEqual(S.filterJobs(empty, ex, F()), []);
  assert.equal(S.countByNode([], ex).size, 0);
  const sc = S.statusCounts([]);
  assert.equal(Object.keys(sc).length, 9);
  assert.ok(Object.values(sc).every(v => v === 0));
  assert.ok(Array.isArray(S.overviewStats([], ex, -Infinity)));
  assert.equal(S.buckets([], NOW - HOUR, NOW, 4, x => x, () => 'k').length, 4);
  assert.deepEqual(S.scoutSplit([]), { hi: 0, mid: 0, lo: 0, dropped: 0 });
  assert.deepEqual(S.logsFor(ex, {}, -Infinity), []);
});
test('buckets put boundaries in the later bucket', () => {
  const t0 = NOW - 4 * HOUR;
  const b = S.buckets([t0, t0 + HOUR, t0 + HOUR + 1, NOW], t0, NOW, 4, x => x, () => 'k');
  assert.deepEqual(b.map(x => x.counts.k ?? 0), [1, 2, 0, 1]);
});
test('percentile', () => {
  assert.equal(S.percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 95), 10);
  assert.equal(S.percentile([], 95), 0);
});
test('logsFor a gateway includes its modules', () => {
  const nodes = new Set(S.logsFor(ix, { nodeId: 'gmail' }, -Infinity).map(x => x.nodeId));
  assert.ok(nodes.has('xing') && nodes.has('indeed'));
  assert.equal(S.logsFor(ix, { jobId: 'C' }, -Infinity).length, 3);
});
test('rangeStart', () => {
  assert.equal(S.rangeStart(ix, '1h'), NOW - HOUR);
  assert.equal(S.rangeStart(ix, 'all'), -Infinity);
  assert.equal(S.rangeStart(ix, 'bogus'), NOW - 7 * DAY);
});
test('the real sample file: every path is real', () => {
  const real = JSON.parse(fs.readFileSync(new URL('../data/snapshot.json', import.meta.url), 'utf8'));
  const rx = S.buildIndex(real);
  assert.deepEqual(rx.warnings, []);
  for (const j of real.jobs) {
    const path = S.jobPath(j, rx);
    assert.ok(path.length >= 1, `path for ${j.id}`);
    for (const id of path) assert.ok(rx.edgeIds.has(id) && !id.startsWith('hub>'), id);
    if (j.channel === 'freehire') assert.deepEqual(path, ['freehire>scout']);
    if (j.status === 'hold') assert.equal(path.at(-1), 'scout>hold');
  }
  assert.ok(real.jobs.some(j => S.jobFlags(j, rx).includes('waiting')));
});
test('logs and stats can follow a filtered set of jobs', () => {
  const only = S.logsFor(ix, { jobIds: new Set(['C']) }, -Infinity);
  assert.equal(only.length, 3);
  assert.ok(only.every(x => x.jobId === 'C'));
  const withRuns = fixture();
  withRuns.runs = [
    { id: 'r1', nodeId: 'worker', jobId: 'A', kind: 'build', startedAt: at(4 * DAY), durationMs: 1000, ok: true, costUsd: 1 },
    { id: 'r2', nodeId: 'worker', jobId: 'B', kind: 'build', startedAt: at(4 * DAY), durationMs: 1000, ok: false, costUsd: 2 },
  ];
  const wx = S.buildIndex(withRuns);
  const cost = list => list.find(k => k.label === 'Token cost').value;
  assert.equal(cost(S.overviewStats([withRuns.jobs[0]], wx, -Infinity, true)), '$1.00');
  assert.equal(cost(S.overviewStats([withRuns.jobs[0]], wx, -Infinity)), '$3.00');
});
test('waiting is counted from the last status step, not from later activity', () => {
  const f = fixture();
  f.jobs.push({ id: 'G', channel: 'indeed', receivedAt: at(5 * DAY), status: 'hold', score: 60 },
              { id: 'H', channel: 'ext', receivedAt: at(6 * DAY), status: 'ready' });
  f.events.push(e(5 * DAY, 'G', 'indeed', 'received'), e(5 * DAY - MIN, 'G', 'scout', 'scored'), e(5 * DAY - 2 * MIN, 'G', 'hold', 'held'), e(DAY, 'G', 'hold', 'rated'),
                e(6 * DAY, 'H', 'ext', 'received'), e(6 * DAY - MIN, 'H', 'worker', 'built'), e(6 * DAY - 2 * MIN, 'H', 'hub', 'status', { to: 'ready' }), e(DAY, 'H', 'formfiller', 'filled'));
  f.events.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  const fx = S.buildIndex(f);
  assert.deepEqual(S.jobFlags(f.jobs.find(j => j.id === 'G'), fx), ['waiting']);
  assert.deepEqual(S.jobFlags(f.jobs.find(j => j.id === 'H'), fx), ['waiting']);
});
test('records with missing fields do not break the index', () => {
  const f = fixture();
  delete f.edges; delete f.runs;
  f.events.push({ ts: at(0), jobId: 'A', nodeId: 'worker', type: 'note', message: 'no level' });
  const fx = S.buildIndex(f);
  assert.equal(fx.eventsByJob.get('A').at(-1).level, 'info');
  assert.deepEqual(S.jobPath(f.jobs[0], fx), []);
  assert.equal(S.logsFor(fx, { jobId: 'A' }, -Infinity)[0].source, 'unknown');
});

const stat = (list, label) => list.find(k => k.label === label)?.value;
test('node numbers follow the filtered jobs', () => {
  const all = S.filterJobs(snap, ix, F());
  assert.equal(stat(S.nodeStats('scout', snap, ix, all, -Infinity), 'Scored'), 3);
  assert.equal(stat(S.nodeStats('scout', snap, ix, [job('B')], -Infinity), 'Scored'), 1);
});
test('events and runs are sorted by the index, and the data time offset is read', () => {
  const f = fixture();
  f.events.reverse();
  f.meta.generatedAt = '2026-12-21T13:00:00+01:00';
  const fx = S.buildIndex(f);
  const ts = fx.eventsByJob.get('B').map(x => x.t);
  assert.deepEqual(ts, [...ts].sort((a, b) => a - b));
  assert.equal(fx.offsetMin, 60);
  assert.equal(ix.offsetMin, 0);
  assert.deepEqual(S.jobPath(f.jobs[1], fx), ['xing>scout', 'scout>worker', 'worker>hub', 'worker>formfiller', 'formfiller>you']);
});
test('numbers come from the data, not from fixed text', () => {
  const f = fixture();
  f.jobs.find(j => j.id === 'C').jdRead = false;
  f.jobs.find(j => j.id === 'B').jdRead = true;
  f.events.push(e(3 * DAY, 'A', 'worker', 'retry', { reason: 'fix' }), e(3 * DAY, 'A', 'worker', 'retry', { reason: 'condense' }), e(3 * DAY, 'A', 'worker', 'retry', { reason: 'condense' }));
  f.runs = [
    { id: 'r1', nodeId: 'formfiller', jobId: 'B', kind: 'fill', startedAt: at(HOUR), durationMs: 1000, ok: true, fieldsFilled: 14, needsYou: 3, turns: 40 },
    { id: 'r2', nodeId: 'gmail', kind: 'scan', startedAt: at(2 * HOUR), durationMs: 1000, ok: true, emailsBy: { xing: 2, indeed: 5 } },
    { id: 'r3', nodeId: 'gmail', kind: 'scan', startedAt: at(HOUR), durationMs: 1000, ok: true, emailsBy: { xing: 1 } },
  ];
  const fx = S.buildIndex(f);
  const all = S.filterJobs(f, fx, F());
  const ff = S.nodeStats('formfiller', f, fx, all, -Infinity);
  assert.equal(stat(ff, 'Fields filled'), 14);
  assert.equal(stat(ff, 'Needs you'), 3);
  assert.equal(stat(ff, 'Submitted by it'), undefined);
  const w = S.nodeStats('worker', f, fx, all, -Infinity);
  assert.equal(stat(w, 'LaTeX fixes'), 1);
  assert.equal(stat(w, 'Condense rounds'), 2);
  assert.equal(stat(S.nodeStats('xing', f, fx, all, -Infinity), 'Emails seen'), 3);
  assert.equal(stat(S.nodeStats('gmail', f, fx, all, -Infinity), 'Emails seen'), 8);
  assert.equal(stat(S.nodeStats('gmail', f, fx, all, -Infinity), 'JD not read'), 1);
  assert.equal(stat(S.nodeStats('scout', f, fx, all, -Infinity), 'Scans'), 2);
});
