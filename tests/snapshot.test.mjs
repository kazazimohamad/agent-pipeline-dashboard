import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const snap = JSON.parse(fs.readFileSync(new URL('../data/snapshot.json', import.meta.url), 'utf8'));
const now = Date.parse(snap.meta.generatedAt);
const DAY = 86400e3;
const CH = ['ext','tg_link','tg_text','tg_shots','inbox','indeed','builtin','xing','haystack','linkedin','stepstone','freehire'];
const GMAIL = ['indeed','builtin','xing','haystack','linkedin','stepstone'];
const NODES = ['scout','hold','worker','formfiller','interview','hub','you'];
const EDGES = ['ext>worker','tg_link>worker','tg_text>worker','tg_shots>worker','inbox>worker',
  'indeed>scout','builtin>scout','xing>scout','haystack>scout','linkedin>scout','stepstone>scout','freehire>scout',
  'scout>worker','scout>hold','hold>worker','worker>formfiller','formfiller>you','worker>hub','worker>interview',
  'hub>scout','hub>worker','hub>formfiller','hub>interview'];
const STATUSES = ['queued','hold','ready','applied','interview','offer','rejected','skipped','dropped'];
const evByJob = new Map();
for (const e of snap.events) if (e.jobId) (evByJob.get(e.jobId) ?? evByJob.set(e.jobId, []).get(e.jobId)).push(e);
const lastTs = j => Date.parse(evByJob.get(j.id).at(-1).ts);

test('ids are exactly the agreed vocabulary', () => {
  assert.equal(snap.meta.sample, true);
  assert.deepEqual(snap.channels.map(c => c.id).sort(), [...CH].sort());
  assert.deepEqual(snap.nodes.map(n => n.id).sort(), [...NODES].sort());
  assert.deepEqual(snap.edges.map(e => e.id).sort(), [...EDGES].sort());
});

test('references resolve and times are sane', () => {
  assert.ok(snap.jobs.length >= 70 && snap.jobs.length <= 90, `jobs: ${snap.jobs.length}`);
  const known = new Set([...CH, ...NODES, 'gmail']);
  const jobIds = new Set(snap.jobs.map(j => j.id));
  for (const j of snap.jobs) assert.ok(CH.includes(j.channel), j.channel);
  for (const e of [...snap.events, ...snap.runs]) {
    assert.ok(known.has(e.nodeId), `node ${e.nodeId}`);
    if (e.jobId) assert.ok(jobIds.has(e.jobId), `job ${e.jobId}`);
  }
  let prev = -Infinity;
  for (const e of snap.events) {
    const t = Date.parse(e.ts);
    assert.ok(t >= prev, 'events sorted');
    assert.ok(t <= now && t >= now - 21 * DAY, `ts in window: ${e.ts}`);
    prev = t;
  }
  for (const j of snap.jobs) assert.ok(evByJob.get(j.id)?.length >= 1, `events for ${j.id}`);
});

test('scores follow the scoring rules', () => {
  const manual = new Set(['ext','tg_link','tg_text','tg_shots','inbox']);
  for (const j of snap.jobs) {
    if (manual.has(j.channel)) { assert.equal(j.score, undefined); continue; }
    if (j.score === undefined) continue;
    assert.deepEqual(Object.keys(j.scoreParts).sort(), ['language','location','role','salary','seniority']);
    const sum = Object.values(j.scoreParts).reduce((a, b) => a + b, 0);
    assert.ok(sum <= 100 && sum >= j.score);
    if (sum > j.score) assert.ok(j.capApplied, `cap for ${j.id}`);
  }
});

test('routing matches the architecture', () => {
  for (const j of snap.jobs) {
    assert.ok(STATUSES.includes(j.status), j.status);
    const nodes = evByJob.get(j.id).map(e => e.nodeId);
    if (j.channel === 'freehire') {
      assert.equal(j.status, 'dropped');
      if (j.score >= 50) assert.equal(j.endReason, 'FreeHire trial');
      assert.ok(!nodes.includes('worker') && !nodes.includes('hold'));
    } else if (j.score >= 75) assert.ok(nodes.includes('worker'), `auto-build ${j.id}`);
    if (j.status === 'hold') assert.ok(j.score >= 50 && j.score <= 74);
    if (j.status === 'dropped') assert.ok(j.endReason);
  }
});

test('sample covers the cases the screen must show', () => {
  for (const s of STATUSES) assert.ok(snap.jobs.some(j => j.status === s), `status ${s}`);
  assert.ok(snap.events.some(e => e.type === 'retry'));
  assert.ok(snap.jobs.some(j => j.status === 'ready' && now - lastTs(j) >= 3 * DAY));
  assert.ok(snap.jobs.some(j => j.status === 'applied' && now - lastTs(j) >= 14 * DAY));
  assert.ok(snap.jobs.some(j => j.status === 'hold' && now - lastTs(j) >= 3 * DAY));
  const li = snap.channels.find(c => c.id === 'linkedin');
  assert.equal(li.status, 'degraded');
  assert.match(li.statusReason, /429/);
  const idle = GMAIL.filter(id => !snap.jobs.some(j => j.channel === id && now - Date.parse(j.receivedAt) < 7 * DAY));
  assert.equal(idle.length, 1);
  assert.equal(snap.unsupported.length, 2);
  assert.equal(snap.models.length, 6);
  assert.equal(snap.security.length, 8);
  assert.ok(snap.jobs.some(j => j.title.includes('<b>R&D</b>')));
});

test('sample facts are consistent with themselves', () => {
  const scans = snap.runs.filter(r => r.nodeId === 'gmail' && r.kind === 'scan');
  assert.ok(scans.length > 10 && scans.every(r => r.emailsBy && typeof r.emailsBy === 'object'));
  const fills = snap.runs.filter(r => r.kind === 'fill');
  assert.ok(fills.length && fills.every(r => Number.isInteger(r.fieldsFilled) && Number.isInteger(r.needsYou)));
  for (const r of fills.filter(r => !r.ok)) assert.equal(r.turns, 90);
  assert.ok(snap.events.filter(e => e.type === 'retry').every(e => ['fix', 'condense'].includes(e.reason)));
  for (const j of snap.jobs) if (j.score !== undefined) assert.equal(typeof j.jdRead, 'boolean', j.id);
  const lastScan = snap.events.filter(e => e.nodeId === 'gmail' && e.type === 'scan').at(-1).ts;
  for (const id of GMAIL) assert.equal(snap.channels.find(c => c.id === id).lastSeen, lastScan);
  for (const e of snap.events.filter(e => e.nodeId === 'gmail' && e.type === 'scan')) {
    const m = /(\d+) emails, (\d+) new jobs/.exec(e.message);
    assert.ok(m && Number(m[1]) >= Number(m[2]), e.message);
  }
  assert.ok(!snap.events.some(e => /submitted by hand/i.test(e.message)));
});
