// Writes data/snapshot.json: deterministic SAMPLE data shaped like the real pipeline.
// Every company, job and log line is invented; the clock is fixed so the output never changes.
// Run: node tools/make-sample.mjs
import fs from 'node:fs';

const NOW = Date.parse('2026-12-21T20:30:00+01:00');
const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
const iso = ms => new Date(ms + HOUR).toISOString().slice(0, 19) + '+01:00';

// ---- seeded random -------------------------------------------------------
let seed = 20261221;
function rnd() {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (a, b) => a + rnd() * (b - a);
const int = (a, b) => Math.floor(between(a, b + 1));
const pick = arr => arr[Math.floor(rnd() * arr.length)];

// ---- static parts ---------------------------------------------------------
const channels = [
  { id: 'ext', name: 'Browser extension', group: 'manual', fetch: 'the page itself (extract.js)', schedule: 'one click', note: 'Tailscale + PIPELINE_TOKEN' },
  { id: 'tg_link', name: 'Link', group: 'manual', parent: 'telegram', fetch: 'HTTP → hidden Edge → LinkedIn guest view', schedule: 'manual' },
  { id: 'tg_text', name: 'Text', group: 'manual', parent: 'telegram', fetch: 'the pasted text (300+ characters)', schedule: 'manual' },
  { id: 'tg_shots', name: 'Screenshots', group: 'manual', parent: 'telegram', fetch: 'Claude transcribes into JD_<Co>.md', schedule: 'manual' },
  { id: 'inbox', name: 'worker/inbox/*.json', group: 'manual', fetch: 'raw_text in the file', schedule: 'manual · testing' },
  { id: 'indeed', name: 'Indeed', group: 'gmail', parent: 'gmail', fetch: 'Indeed connector', schedule: 'alert email' },
  { id: 'builtin', name: 'Built In', group: 'gmail', parent: 'gmail', fetch: 'public page, else web search', schedule: 'alert email' },
  { id: 'xing', name: 'XING', group: 'gmail', parent: 'gmail', fetch: 'job page, else web search', schedule: 'alert email' },
  { id: 'haystack', name: 'Haystack', group: 'gmail', parent: 'gmail', fetch: 'web search only', schedule: 'alert email' },
  { id: 'linkedin', name: 'LinkedIn', group: 'gmail', parent: 'gmail', fetch: 'public visitor page', schedule: 'alert email (forwarded)' },
  { id: 'stepstone', name: 'StepStone', group: 'gmail', parent: 'gmail', fetch: 'public page from redirect', schedule: 'alert email' },
  { id: 'freehire', name: 'FreeHire API', group: 'api', fetch: 'API text, web search if cut off', schedule: 'every 2 h', note: 'trial: never built automatically' },
].map(c => ({ status: 'ok', statusReason: '', ...c }));
const chan = id => channels.find(c => c.id === id);
Object.assign(chan('linkedin'), { status: 'degraded', statusReason: 'HTTP 429 from the public page; falling back to web search' });

const nodes = [
  { id: 'scout', name: 'Scout', kind: 'agent', role: 'find + score', state: 'idle', stateLine: 'Idle · next scan 21:00' },
  { id: 'hold', name: 'Hold cards', kind: 'hold', role: 'score 50–74 · waiting for Build', state: 'waiting', stateLine: 'Waiting for your decision' },
  { id: 'worker', name: 'Worker', kind: 'agent', role: 'queue + claude -p + Tectonic', state: 'active', stateLine: 'Active · building' },
  { id: 'formfiller', name: 'Formfiller', kind: 'agent', role: 'fills forms · never submits', state: 'idle', stateLine: 'Idle · watchdog ok' },
  { id: 'interview', name: 'Interview loop', kind: 'agent', role: 'manual · transcribe.py', state: 'standby', stateLine: 'Standby · run by hand' },
  { id: 'hub', name: 'Knowledge + tracker', kind: 'hub', role: '02_knowledge · CLAUDE.md · models.env · tracker.sqlite3', state: 'ok', stateLine: 'Source of truth' },
  { id: 'you', name: 'You', kind: 'end', role: 'check + Submit over Chrome Remote Desktop', state: 'manual', stateLine: 'Manual step' },
];

const edge = (from, to, route, style) => ({ id: `${from}>${to}`, from, to, route, style });
const edges = [
  ...['ext', 'tg_link', 'tg_text', 'tg_shots', 'inbox'].map(c => edge(c, 'worker', 'manual', 'solid')),
  ...['indeed', 'builtin', 'xing', 'haystack', 'linkedin', 'stepstone', 'freehire'].map(c => edge(c, 'scout', 'scout', 'solid')),
  edge('scout', 'worker', 'scout', 'solid'),
  edge('scout', 'hold', 'scout', 'solid'),
  edge('hold', 'worker', 'handoff', 'dashed'),
  edge('worker', 'formfiller', 'handoff', 'dashed'),
  edge('formfiller', 'you', 'handoff', 'dashed'),
  edge('worker', 'hub', 'track', 'solid'),
  edge('worker', 'interview', 'interview', 'dotted'),
  ...['scout', 'worker', 'formfiller', 'interview'].map(n => edge('hub', n, 'knowledge', 'dotted')),
];

const models = [
  { step: 'Find a posting via web search', setting: 'SCOUT_SEARCH_*', model: 'Haiku 5.5' },
  { step: 'Find a posting via the Indeed connector', setting: 'SCOUT_INDEED_*', model: 'Haiku 5.5' },
  { step: 'Scoring (all sources)', setting: 'SCOUT_SCORE_* · SCOUT_SCORER=cached_v1', model: 'Opus 5.5' },
  { step: 'Filling forms', setting: 'FORMFILLER_FILL_* (max 90 turns)', model: 'Sonnet 5.5' },
  { step: "Finding the employer's direct form", setting: 'FORMFILLER_SEARCH_*', model: 'Sonnet 5.5' },
  { step: 'Resume, cover letter, /ask', setting: 'CLAUDE_MODEL in worker/.env', model: 'Opus 5.5' },
];
const security = [
  { point: 'Posting text, emails, screenshots', protection: 'Untrusted data; runs have file tools only (no Bash, no web)' },
  { point: 'Gmail', protection: 'IMAP, read-only; nothing marked read or moved' },
  { point: 'Action links in emails', protection: 'Never opened' },
  { point: 'Extension → home laptop', protection: 'Only over Tailscale, with PIPELINE_TOKEN' },
  { point: 'Formfiller', protection: 'Separate sandbox; never submits' },
  { point: 'Bots', protection: 'Answer only your chat id' },
  { point: 'Scout web search', protection: 'WebSearch and WebFetch only, no files or shell' },
  { point: 'Voice to Transcript', protection: 'Fully offline (local Whisper)' },
];
const unsupported = [
  { sender: 'alerts@jobboard.example.de', subject: '5 neue Jobs für Senior Frontend Engineer', count: 4 },
  { sender: 'noreply@talent.example.com', subject: 'New roles matching your profile', count: 2 },
];

const COMPANIES = ['Nordlicht Labs', 'Isarwerk', 'Kiesel Systems', 'Alpenblick Software', 'Tannen Analytics', 'Lumeno', 'Brückenfeld', 'Quellcode GmbH',
  'Mondstein AI', 'Ferngas Digital', 'Rotbuche Tech', 'Hafenkran', 'Silbersee Cloud', 'Kupferdach', 'Wolkenmeer', 'Eisvogel Robotics', 'Zeitfenster',
  'Blaupause', 'Steinadler Data', 'Morgenrot Health', 'Feldweg Mobility', 'Lichtung Labs', 'Sandkorn', 'Uferlos', 'Hochnebel', 'Glasfaser Works',
  'Windrose', 'Kornfeld Energy', 'Tiefblau', 'Edelweiss Pay'];
const TITLES = ['Senior Frontend Engineer', 'Staff Software Engineer', 'Senior Full-Stack Engineer (Angular)', 'Lead Frontend Developer', 'Principal Engineer, Web Platform',
  'Senior Software Engineer, TypeScript', 'Frontend Architect', 'Senior Angular Developer', 'Staff Engineer, Design Systems', 'Senior Engineer, Developer Experience',
  'Software Engineer (m/w/d) Frontend', 'Tech Lead Web'];
const CAPS = [['German required (C1)', 60], ['Full JD not read', 70], ['Management only', 35], ['Core of the role is on the never-claim list', 40], ['Employer not in Germany', 20], ['Unclear whether the employer is in Germany', 70]];
const QUESTIONS = ['Mention the Angular migration as a lead role?', 'Salary expectation field is required: use the standard range?', 'JD asks for German B2: state current level?', 'Relocation question: answer "already in Munich"?'];
const MANUAL = new Set(['ext', 'tg_link', 'tg_text', 'tg_shots', 'inbox']);
const LOG = { scout: 'scout/data/logs/scout.log', worker: 'worker/logs/worker.log', formfiller: 'formfiller/data/formfiller.log', tracker: 'worker/logs/worker.log', interview: 'Voice to Transcript (console)' };

const jobs = [], events = [], runs = [], alerts = [];
let runSeq = 0;
function ev(ts, nodeId, type, message, source, extra = {}) {
  events.push({ ts, nodeId, type, level: 'info', message, source, file: LOG[source], ...extra });
}
function run(nodeId, kind, startedAt, stageDefs, extra = {}) {
  let at = 0;
  const stages = stageDefs.map(([name, d]) => { const s = { name, startMs: at, durationMs: Math.round(d) }; at += Math.round(d); return s; });
  const r = { id: `r${++runSeq}`, nodeId, kind, startedAt, durationMs: at, ok: true, stages, ...extra };
  runs.push(r);
  return r;
}

// ---- one job ---------------------------------------------------------------
// spec: { channel, ago, company?, title?, outcome?, parts?, cap?, decision?, retry?, plan?, form?, fillError? }
function makeJob(spec) {
  const id = `j${jobs.length + 1}`;
  const job = { id, company: spec.company ?? pick(COMPANIES), title: spec.title ?? pick(TITLES), channel: spec.channel, receivedAt: NOW - spec.ago, status: 'queued' };
  const manual = MANUAL.has(spec.channel);
  const src = manual ? 'worker' : 'scout';
  let t = job.receivedAt;
  let cost = 0;
  const E = (nodeId, type, message, source, extra) => { if (t <= NOW) ev(t, nodeId, type, message, source, { jobId: id, ...extra }); };
  const step = (a, b) => { t += between(a, b); return t <= NOW; };

  E(spec.channel, 'received', manual ? `📥 Received from ${chan(spec.channel).parent ? 'Telegram ' + chan(spec.channel).name.toLowerCase() : chan(spec.channel).name}: ${job.title} @ ${job.company}`
    : `${chan(spec.channel).name}: new posting "${job.title}" @ ${job.company}`, src);

  let toWorker = manual;
  if (!manual) {
    const outcome = spec.outcome ?? (rnd() < 0.12 ? 'filtered' : rnd() < 0.11 ? 'duplicate' : rnd() < 0.07 ? 'too_old' : 'scored');
    t += between(5e3, 40e3);
    if (outcome !== 'scored') {
      const [reason, msg] = { filtered: ['title filter', 'Title filter SCOUT_TITLE_EXCLUDE: dropped'], duplicate: ['duplicate', 'Duplicate: same title+employer within 21 days'], too_old: ['too old', 'Posted more than 4 days ago: skipped'] }[outcome];
      E('scout', outcome, `S{S} ${msg}`, 'scout');
      Object.assign(job, { status: 'dropped', endReason: reason });
    } else {
      const parts = spec.parts ?? { role: pick([40, 38, 36, 34, 30, 26, 20, 12]), seniority: pick([15, 15, 15, 7]), location: pick([15, 15, 15, 8]), language: pick([15, 15, 10, 5]), salary: pick([15, 15, 10]) };
      const sum = Object.values(parts).reduce((a, b) => a + b, 0);
      const cap = spec.cap !== undefined ? spec.cap : (rnd() < 0.2 ? pick(CAPS) : null);
      const score = cap ? Math.min(sum, cap[1]) : sum;
      job.score = score; job.scoreParts = parts;
      job.jdRead = !(cap && cap[0] === 'Full JD not read');
      if (cap && sum > cap[1]) job.capApplied = `${cap[0]}: max ${cap[1]}`;
      const dur = between(4e3, 9e3);
      const r = run('scout', 'score', t, [['Prompt cache read', dur * 0.25], ['Score (cached_v1, one turn)', dur * 0.75]], { jobId: id, tokens: int(9000, 14000), costUsd: +between(0.034, 0.047).toFixed(3) });
      cost += r.costUsd;
      t += dur;
      E('scout', 'scored', `S{S} scored ${score}${job.capApplied ? ` (cap: ${job.capApplied})` : ''} · cached_v1`, 'scout');
      if (spec.channel === 'freehire') {
        Object.assign(job, { status: 'dropped', endReason: score >= 50 ? 'FreeHire trial' : 'score below 50' });
        t += 2e3; E('scout', 'digest', `S{S} FreeHire trial: one line in digest, nothing built`, 'scout');
      } else if (score >= 75) {
        toWorker = true; t += 3e3;
        E('scout', 'sent', `S{S} score ≥ 75 → worker/inbox/scout_S{S}.json`, 'scout');
      } else if (score >= 50) {
        job.status = 'hold'; t += 3e3;
        E('hold', 'held', `S{S} hold card sent: 🔨 Build · 👍 · 👎`, 'scout');
        const decision = spec.decision ?? (rnd() < 0.45 ? 'build' : rnd() < 0.5 ? 'rate' : 'wait');
        if (decision === 'rate' && step(20 * MIN, 9 * HOUR)) E('hold', 'rated', `S{S} rated ${rnd() < 0.5 ? '👍 good score' : '👎 score too high'} → scout_feedback.jsonl`, 'worker');
        if (decision === 'build' && step(15 * MIN, 14 * HOUR)) { E('hold', 'build_pressed', `S{S} 🔨 Build pressed → held_S{S}.json`, 'worker'); toWorker = true; }
      } else {
        Object.assign(job, { status: 'dropped', endReason: 'score below 50' });
        t += 2e3; E('scout', 'digest', `S{S} below 50: one line in digest`, 'scout');
      }
    }
  }

  if (toWorker && t <= NOW) {
    job.status = 'queued'; job.queuedAt = t;
    t += between(2e3, 20e3);
    E('worker', 'queued', `📥 Queued #{N}: ${job.title} @ ${job.company}`, 'worker');
    if (spec.plan !== 'queued' && step(1 * MIN, 9 * MIN)) {
      E('worker', 'build_start', `#{N} claude -p started (Automated Pipeline Mode)`, 'worker');
      const retry = spec.retry ?? rnd() < 0.18;
      const stages = [['Load knowledge + JD', between(15e3, 40e3)], ['Draft resume + cover letter', between(70e3, 170e3)], ['Tectonic compile', between(3e3, 6e3)]];
      if (retry) stages.push([rnd() < 0.5 ? 'Condense to 2 pages' : 'Fix LaTeX error', between(25e3, 60e3)], ['Tectonic compile', between(3e3, 6e3)]);
      stages.push(['Append log row', 1500]);
      const total = stages.reduce((a, [, d]) => a + d, 0);
      if (t + total + 10e3 > NOW) { jobs.push(job); return job; }
      const r = run('worker', 'build', t, stages, { jobId: id, tokens: int(60000, 140000), costUsd: +between(0.55, 1.35).toFixed(2) });
      cost += r.costUsd;
      if (retry) { const at = t + stages[0][1] + stages[1][1] + stages[2][1]; ev(at, 'worker', 'retry', `#{N} ${stages[3][0]}: pass 1`, 'worker', { jobId: id, level: 'warn', reason: stages[3][0].startsWith('Fix') ? 'fix' : 'condense' }); }
      t += r.durationMs;
      E('worker', 'built', `#{N} PDFs compiled (resume ≤ 2 pages) → roles/_auto/${job.company.replace(/\W+/g, '')}/custom/`, 'worker');
      t += 2e3; job.status = 'ready';
      E('hub', 'status', `Status #{N}: → MaterialsReady`, 'tracker', { from: 'queued', to: 'ready' });
      if (rnd() < 0.3) job.openQuestions = [pick(QUESTIONS)];

      const plan = spec.plan ?? (() => { const a = rnd(); if (a < 0.1) return 'skipped'; if (a < 0.32) return 'ready'; const b = rnd(); if (b < 0.3) return pick(['interview', 'offer', 'int_rejected']); if (b < 0.5) return 'rejected'; return 'applied'; })();
      const setStatus = (to, label, note = '') => { if (t > NOW) return; E('hub', 'status', `Status #{N}: ${label}${note}`, 'tracker', { from: job.status, to }); job.status = to; };
      if (plan === 'skipped') { if (step(4 * HOUR, 2 * DAY)) setStatus('skipped', 'MaterialsReady -> Skipped'); }
      else if (plan !== 'ready') {
        const viaForm = spec.form ?? rnd() < 0.5;
        if (step(1 * HOUR, 2.5 * DAY)) {
          if (viaForm && t + 12 * MIN < NOW) {
            E('formfiller', 'apply_start', `/apply #{N}: sandbox created, Playwright MCP started`, 'formfiller');
            const fd = between(3 * MIN, 8 * MIN);
            const fr = run('formfiller', 'fill', t, [['Open form', fd * 0.15], ['Fill fields from 08_Form_Answers.md', fd * 0.7], ['Screenshot + needs-you list', fd * 0.15]], { jobId: id, tokens: int(40000, 90000), costUsd: +between(0.2, 0.6).toFixed(2), turns: spec.fillError ? 90 : int(28, 74), fieldsFilled: int(11, 24), needsYou: int(1, 4) });
            cost += fr.costUsd; t += fd;
            if (spec.fillError) { fr.ok = false; E('formfiller', 'error', `#{N} stopped: max 90 turns reached before the last page`, 'formfiller', { level: 'error' }); }
            else E('formfiller', 'filled', `#{N} ${fr.fieldsFilled} fields filled · ${fr.needsYou} need you · stopped before Submit`, 'formfiller');
            t += between(10 * MIN, 3 * HOUR);
            E('you', 'handoff', `#{N} screenshot + needs-you list sent to Telegram: over to you for check and Submit`, 'formfiller');
            t += between(1 * MIN, 10 * MIN);
          }
          if (t <= NOW) {
            setStatus('applied', 'MaterialsReady -> Applied');
            if (plan === 'rejected') { if (step(4 * DAY, 9 * DAY)) setStatus('rejected', 'Applied -> Rejected'); }
            else if (plan !== 'applied' && step(3 * DAY, 7 * DAY)) {
              setStatus('interview', 'Applied -> Interview');
              if (step(1 * DAY, 3 * DAY)) {
                E('interview', 'interview', `Interview with ${job.company} recorded (.m4a)`, 'interview');
                const td = between(18 * MIN, 40 * MIN);
                t += between(1 * HOUR, 5 * HOUR);
                if (t + td + MIN <= NOW) {
                  run('interview', 'transcribe', t, [['Split audio (15 min parts)', td * 0.05], ['Whisper medium', td * 0.93], ['Write transcript.txt + run.json', td * 0.02]], { jobId: id, costUsd: 0 });
                  t += td;
                  E('interview', 'transcribed', `transcribe.py --company ${job.company.split(' ')[0].toLowerCase()} --job {N} → recordings/`, 'interview');
                  if (plan === 'offer' && step(2 * DAY, 4 * DAY)) setStatus('offer', 'Interview -> Offer');
                  if (plan === 'int_rejected' && step(2 * DAY, 4 * DAY)) setStatus('rejected', 'Interview -> Rejected');
                }
              }
            }
          }
        }
      }
    }
  }
  if (cost) job.costUsd = +cost.toFixed(3);
  jobs.push(job);
  return job;
}

// ---- scripted cases (so every state the screen must show exists) -----------
const hi = { role: 38, seniority: 15, location: 15, language: 15, salary: 10 };
const mid = { role: 30, seniority: 7, location: 15, language: 10, salary: 10 };
makeJob({ channel: 'ext', ago: 6 * MIN, company: 'Lumeno', title: 'Staff Software Engineer', plan: 'queued' });
makeJob({ channel: 'ext', ago: 5.2 * DAY, company: 'Isarwerk', title: 'Senior Frontend Engineer', plan: 'ready', retry: false });
makeJob({ channel: 'xing', ago: 19.5 * DAY, company: 'Kiesel Systems', title: 'Lead Frontend Developer', outcome: 'scored', parts: hi, cap: null, plan: 'applied', form: true, retry: true });
makeJob({ channel: 'indeed', ago: 4.3 * DAY, company: 'Tannen Analytics', title: 'Senior Angular Developer', outcome: 'scored', parts: mid, cap: null, decision: 'wait' });
makeJob({ channel: 'linkedin', ago: 18 * DAY, company: 'Falkenhorst Systems', title: 'Senior Frontend Engineer', outcome: 'scored', parts: hi, cap: null, plan: 'offer', form: false, retry: false });
makeJob({ channel: 'tg_link', ago: 12 * DAY, company: 'Morgentau Labs', title: 'Senior Full-Stack Engineer (Angular)', plan: 'interview', form: true });
makeJob({ channel: 'stepstone', ago: 16 * DAY, company: 'Blaupause', title: 'Frontend Architect', outcome: 'scored', parts: hi, cap: null, plan: 'rejected', form: false });
makeJob({ channel: 'tg_shots', ago: 3.1 * DAY, company: 'Wolkenmeer', title: 'Senior Engineer <b>R&D</b> Platform', plan: 'skipped' });
makeJob({ channel: 'freehire', ago: 9 * HOUR, company: 'Mondstein AI', title: 'Principal Engineer, Web Platform', outcome: 'scored', parts: hi, cap: null });
makeJob({ channel: 'indeed', ago: 2.2 * DAY, company: 'Hafenkran', title: 'Tech Lead Web', outcome: 'scored', parts: hi, cap: null, plan: 'applied', form: true, fillError: true });
makeJob({ channel: 'builtin', ago: 26 * HOUR, company: 'Silbersee Cloud', title: 'Senior Software Engineer, TypeScript', outcome: 'scored', parts: mid, cap: null, decision: 'build', plan: 'ready' });
makeJob({ channel: 'xing', ago: 40 * MIN, company: 'Eisvogel Robotics', title: 'Staff Engineer, Design Systems', outcome: 'scored', parts: hi, cap: null, plan: 'ready', retry: false });
makeJob({ channel: 'linkedin', ago: 25 * MIN, company: 'Tiefblau', title: 'Senior Frontend Engineer', outcome: 'scored', parts: mid, cap: null, decision: 'wait' });

// ---- random fill to 80 jobs -------------------------------------------------
const COUNTS = { ext: 6, tg_link: 4, tg_text: 3, tg_shots: 2, inbox: 1, indeed: 14, builtin: 4, xing: 7, haystack: 4, linkedin: 8, stepstone: 6, freehire: 8 };
for (const [channel, n] of Object.entries(COUNTS)) {
  for (let i = 0; i < n; i++) {
    const days = channel === 'haystack' ? int(8, 19) : Math.floor(Math.pow(rnd(), 1.6) * 20);
    let ago = days * DAY + between(-0.5, 13) * HOUR;          // 07:30–21:00 local on that day
    if (ago < 12 * MIN) ago = between(12 * MIN, 5 * HOUR);
    if (ago > 20.5 * DAY) ago = 20.5 * DAY;
    makeJob({ channel, ago });
  }
}

// ---- numbering: #N by queue time, S-N by arrival ---------------------------
let n = 0, s = 0;
for (const j of [...jobs].filter(j => j.queuedAt).sort((a, b) => a.queuedAt - b.queuedAt)) j.pipelineNo = ++n;
for (const j of [...jobs].filter(j => !MANUAL.has(j.channel)).sort((a, b) => a.receivedAt - b.receivedAt)) j.scoutNo = ++s;
const byId = new Map(jobs.map(j => [j.id, j]));
for (const e of events) {
  const j = byId.get(e.jobId);
  if (j) e.message = e.message.replaceAll('{N}', j.pipelineNo ?? '?').replaceAll('{S}', j.scoutNo ?? '?');
}
for (const j of jobs) { delete j.queuedAt; j.receivedAt = iso(j.receivedAt); }

// ---- scans (last 2 days), channel warnings, alerts ---------------------------
for (let t = NOW - 2 * DAY; t <= NOW - 2 * MIN; t += 30 * MIN) {
  const hour = new Date(t + HOUR).getUTCHours() + new Date(t + HOUR).getUTCMinutes() / 60;
  if (hour < 7 || hour > 21) continue;
  const d = between(18e3, 55e3);
  // emails per module in this scan: one per job that arrived since the last scan, plus the odd alert with nothing new
  const emailsBy = {};
  let fresh = 0;
  for (const c of channels.filter(c => c.parent === 'gmail')) {
    const arrived = jobs.filter(j => j.channel === c.id && Date.parse(j.receivedAt) > t - 30 * MIN && Date.parse(j.receivedAt) <= t).length;
    const extra = rnd() < 0.04 ? 1 : 0;
    fresh += arrived;
    if (arrived + extra) emailsBy[c.id] = arrived + extra;
  }
  const emails = Object.values(emailsBy).reduce((a, b) => a + b, 0);
  const r = run('gmail', 'scan', t, [['IMAP fetch (BODY.PEEK)', d * 0.3], ['Parse by source module', d * 0.2], ['Resolve links + full JD', d * 0.5]], { tokens: int(0, 9000), costUsd: +between(0, 0.02).toFixed(3), emailsBy });
  ev(t + d, 'gmail', 'scan', `Scan done: ${emails} emails, ${fresh} new jobs`, 'scout');
  if (rnd() < 0.22) ev(t + d * 0.6, 'linkedin', 'warn', 'HTTP 429 on public visitor page → web search fallback', 'scout', { level: 'warn' });
  if (rnd() < 0.04) { r.ok = false; ev(t + d, 'gmail', 'error', 'IMAP connection reset; will retry next scan', 'scout', { level: 'error' }); }
}
for (let t = NOW - 2 * DAY + 20 * MIN; t <= NOW - 2 * MIN; t += 2 * HOUR) {
  const d = between(6e3, 15e3);
  run('freehire', 'scan', t, [['3 API queries', d * 0.6], ['Germany-only filter', d * 0.4]], { costUsd: 0 });
  ev(t + d, 'freehire', 'scan', `FreeHire: 3 queries, ${int(0, 2)} new after Germany filter`, 'scout');
}
ev(NOW - 23.4 * HOUR, 'scout', 'report', 'Daily report 21:05 sent to the Job Finder bot', 'scout');

const waiting = jobs.filter(j => j.status === 'hold').length;
alerts.push(
  { ts: iso(NOW - 26 * MIN), level: 'warn', nodeId: 'linkedin', title: 'LinkedIn public page returns 429', detail: 'Using web search fallback since 14:12' },
  { ts: iso(NOW - 3 * HOUR), level: 'warn', nodeId: 'scout', title: 'I5: 5 scout tests fail since cached_v1', detail: 'Real scans unaffected · IMPROVEMENTS.md' },
  { ts: iso(NOW - 5 * HOUR), level: 'info', nodeId: 'gmail', title: `${unsupported.length} senders without a source module`, detail: 'Listed in the daily report' },
  { ts: iso(NOW - 2.2 * DAY + 3 * HOUR), level: 'error', nodeId: 'formfiller', jobId: 'j10', title: 'Formfiller hit the 90-turn limit', detail: 'Stopped before the last page; finished by hand' },
  { ts: iso(NOW - 23.4 * HOUR), level: 'info', nodeId: 'scout', title: 'Daily report 21:05 delivered', detail: 'scout/data/reports/2026-12-20.md' },
  { ts: iso(NOW - 2 * DAY), level: 'info', nodeId: 'worker', title: 'Usage-limit pause cleared with /resume', detail: 'Queue resumed after 41 min' },
  { ts: iso(NOW - 10 * MIN), level: 'info', nodeId: 'hold', title: `${waiting} hold cards wait for your decision`, detail: 'Score 50–74 · press 🔨 Build to queue' },
);

events.sort((a, b) => a.ts - b.ts);
for (const e of events) e.ts = iso(e.ts);
runs.sort((a, b) => a.startedAt - b.startedAt);
for (const r of runs) r.startedAt = iso(r.startedAt);
const lastSeen = new Map();
for (const e of events) lastSeen.set(e.nodeId, e.ts);
// lastSeen = when the channel was last checked: for email modules that is the last Gmail scan
for (const c of channels) c.lastSeen = (c.parent === 'gmail' ? lastSeen.get('gmail') : lastSeen.get(c.id)) ?? null;

const snapshot = {
  meta: { generatedAt: iso(NOW), sample: true, source: 'tools/make-sample.mjs (invented data)' },
  gateways: [
    { id: 'gmail', name: 'Gmail IMAP', note: 'read-only · BODY.PEEK · every 30 min 07:00–21:00' },
    { id: 'telegram', name: 'Telegram', note: 'Job Finder bot' },
  ],
  channels, nodes, edges, jobs, events, runs, alerts, unsupported, models, security,
};
fs.mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
fs.writeFileSync(new URL('../data/snapshot.json', import.meta.url), JSON.stringify(snapshot, null, 1) + '\n');
console.log(`snapshot.json: ${jobs.length} jobs, ${events.length} events, ${runs.length} runs`);
