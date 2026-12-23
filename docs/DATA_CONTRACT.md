# Data contract

The dashboard reads one JSON object, the **snapshot**. It holds facts only; the page works out every count, chart, path and flag from it. This document is the full contract for anyone producing a snapshot from a real pipeline (a *bridge*): a small read-only program that turns the pipeline's own logs and databases into this shape.

- A working example of every field: `data/snapshot.json`, written by `tools/make-sample.mjs`.
- A checker for any snapshot, file or URL: `node tools/check-snapshot.mjs [file-or-url]`.
- How to point the page at your snapshot: [CONFIGURATION.md](CONFIGURATION.md).

## 1. Rules for a bridge

1. **Read-only.** A bridge never writes to, locks or migrates the pipeline's files. Open databases in read-only mode; if one is locked, skip that cycle and keep the last good snapshot.
2. **Separate.** Keep the bridge in its own folder with no imports to or from the pipeline, so deleting it breaks nothing.
3. **No secrets in the snapshot.** Never emit tokens, passwords, chat ids or `.env` values other than model names. Do not copy email bodies or full posting text; titles, company names and log lines are enough.
4. **This computer only.** If the bridge serves HTTP, bind `127.0.0.1`. The dashboard has no login.
5. **Text is shown as text.** The page never renders snapshot strings as markup, so nothing needs escaping, and HTML in a message will not render.
6. **Set `meta.generatedAt` every time** to the moment the snapshot was built. The page redraws only when it changes.

---

## 2. The contract

One JSON object. Sections marked *required* must exist (an empty list is fine).

```
meta        required  { generatedAt, sample: false, source }
gateways    optional  [{ id, name, note }]
channels    required  [{ id, name, group, parent?, fetch, schedule, note?, status, statusReason, lastSeen }]
nodes       required  [{ id, name, kind, role, state, stateLine }]
edges       required  [{ id, from, to, route, style }]
jobs        required  [{ id, pipelineNo?, scoutNo?, company, title, channel, receivedAt, status,
                         score?, scoreParts?, capApplied?, jdRead?, endReason?, costUsd?, openQuestions? }]
events      required  [{ ts, jobId?, nodeId, type, level, message, source, file, from?, to?, reason? }]
runs        required  [{ id, nodeId, jobId?, kind, startedAt, durationMs, ok, stages,
                         tokens?, costUsd?, turns?, fieldsFilled?, needsYou?, emailsBy? }]
alerts      optional  [{ ts, level, nodeId?, jobId?, title, detail }]
unsupported optional  [{ sender, subject, count }]
models      optional  [{ step, setting, model }]
security    optional  [{ point, protection }]
```

General rules:

- **Times** are ISO strings with an offset, e.g. `2026-12-21T20:30:00+01:00`. Use one local offset consistently; the page shows clock times in the offset of `meta.generatedAt`.
- **Ids are strings.** `"12"`, not `12`. Job ids only need to be unique and stable; `"job-12"` for pipeline jobs and `"S44"` for scout-only jobs is a good scheme.
- The page sorts events and runs itself.
- **Send facts only.** Do not send a job's path, its flags (retry, waiting, error), "idle" for a channel, or any count. The page derives them (section 3).
- Working example of every field: `data/snapshot.json` as shipped, and `tools/make-sample.mjs`, which wrote it.

### 2.1 Fixed parts: copy these as they are

`nodes`, `edges`, `gateways` and the channel list describe the pipeline's structure, not its data. Start from the sample's values and only change what the notes allow.

**Nodes** (all seven required, ids fixed):

| id | kind | What changes live |
|---|---|---|
| `scout` | agent | `stateLine`, e.g. "Idle · next scan 14:30" or "Scanning" |
| `hold` | hold | — |
| `worker` | agent | `stateLine`, e.g. "Active · building #45" or "Idle" or "Paused: usage limit" |
| `formfiller` | agent | `stateLine`, e.g. "Idle · watchdog ok" or "Off (FORMFILLER_ENABLED=false)" |
| `interview` | agent | `stateLine`: "Standby · run by hand" |
| `hub` | hub | — |
| `you` | end | — |

**Gateways:** `gmail`, `telegram`.

**Channels** (ids fixed for the existing ones):

| id | group | parent | What it is |
|---|---|---|---|
| `ext` | manual | — | browser extension, one click |
| `tg_link` | manual | `telegram` | link sent in Telegram |
| `tg_text` | manual | `telegram` | posting text pasted in Telegram |
| `tg_shots` | manual | `telegram` | screenshots sent in Telegram |
| `inbox` | manual | — | a JSON file copied into the worker inbox by hand |
| `indeed` | gmail | `gmail` | Indeed alert emails |
| `builtin` | gmail | `gmail` | Built In alert emails |
| `xing` | gmail | `gmail` | XING alert emails |
| `haystack` | gmail | `gmail` | Haystack alert emails |
| `linkedin` | gmail | `gmail` | LinkedIn alert emails |
| `stepstone` | gmail | `gmail` | StepStone alert emails |
| `freehire` | api | — | FreeHire API, polled on a schedule |

**Adding a source module later** needs no dashboard change: add a channel with `group: "gmail"`, `parent: "gmail"`, and an edge `"<id>>scout"` with `route: "scout"`, `style: "solid"`. It appears inside the Gmail frame with its own wire.

**Edges:** copy the 23 from the sample. `id` is always `from>to`. Routes and what they mean:

| route | Edges | Drawn |
|---|---|---|
| `manual` | `ext>worker`, `tg_link>worker`, `tg_text>worker`, `tg_shots>worker`, `inbox>worker` | solid |
| `scout` | each gmail module and `freehire` `>scout`; `scout>worker`; `scout>hold` | solid |
| `handoff` | `hold>worker`, `worker>formfiller`, `formfiller>you` | dashed (a step a person does) |
| `track` | `worker>hub` | solid |
| `interview` | `worker>interview` | dotted |
| `knowledge` | `hub>scout`, `hub>worker`, `hub>formfiller`, `hub>interview` | fine strands; never carry jobs |

### 2.2 Channels: the live fields

| Field | Meaning |
|---|---|
| `status` | Result of the channel's **latest check**: `ok`, `degraded` (working through a fallback, e.g. LinkedIn 429 → web search) or `error`. Never send `idle`; the page shows that itself when a channel has no events in the chosen time range. |
| `statusReason` | One short line shown on hover and in the console. Empty when ok. |
| `lastSeen` | When the channel was last **checked**: for gmail modules the last Gmail scan, for `freehire` its last API run, for manual channels the last job received. |
| `fetch`, `schedule`, `note` | Fixed description lines; keep the sample's. |

### 2.3 Jobs

One entry per posting the system knows about, whether or not it reached the worker.

| Field | Rule |
|---|---|
| `id` | Unique, stable string. |
| `pipelineNo` | The `#N` number, if the job reached the worker queue. |
| `scoutNo` | The `S‌N` number, for every scout job. A job can have both (the tracker's `links` table joins them). |
| `channel` | The finest channel id known. If Telegram jobs cannot be told apart, send `"telegram"` for all of them (see section 3, point 4). A `scout_S*` or `held_S*` file taken from `worker/inbox/` is **not** channel `inbox`: it keeps its scout channel. |
| `receivedAt` | First time the system saw it. |
| `status` | Exactly one of the nine values in 2.4. |
| `score`, `scoreParts` | Scout jobs that were scored. `scoreParts` has exactly the keys `role` (max 40), `seniority`, `location`, `language`, `salary` (max 15 each): the points **before** caps. |
| `capApplied` | Text, only when a cap lowered the score, e.g. `"German required (C1): max 60"`. |
| `jdRead` | `true`/`false`: was the full posting read before scoring. |
| `endReason` | Required when `status` is `dropped`. Use these exact strings so the counters work: `title filter`, `duplicate`, `too old`, `score below 50`, `FreeHire trial`. |
| `costUsd` | Sum of this job's Claude runs. |
| `openQuestions` | List of strings: questions the build left for a person to decide. |

### 2.4 Status values

| Snapshot `status` | Pipeline state |
|---|---|
| `queued` | in the worker queue or being built; no PDFs delivered yet |
| `hold` | score 50–74, hold card sent, Build not pressed |
| `ready` | Materials ready (the tracker's starting state) |
| `applied` | Applied / log "Submitted" |
| `interview` | Interview / "Interviewing" |
| `offer` | Offer |
| `rejected` | Rejected |
| `skipped` | Skipped / "Dropped" by the operator after the documents |
| `dropped` | ended inside the scout: filtered, duplicate, too old, score < 50, or FreeHire trial |

Jobs that were built but have no tracker entry count as `ready`.

A failed build is not a status: keep the job `queued` and emit an `error` event.

### 2.5 Events: the most important section

The page draws each job's path, lights wires, counts per node, and decides "waiting" **only from events**. Every event names the node where it happened.

Minimum per job: one event at every node the job touched, in time order, **the first one at its channel**.

| When | `nodeId` | `type` | Extra fields | Read by the page for |
|---|---|---|---|---|
| Posting arrives | the channel id (`xing`, `ext`, ...) | `received` | | channel activity, path start |
| Scout drops it | `scout` | `filtered` / `duplicate` / `too_old` | | path |
| Scout scores it | `scout` | `scored` | | "Scored" count |
| Hold card sent | `hold` | `held` | | start of the hold waiting clock |
| 👍 / 👎 pressed | `hold` | `rated` | | count only; never changes status |
| 🔨 Build pressed | `hold` | `build_pressed` | | count |
| Enters worker queue | `worker` | `queued` | | path (`scout>worker` or `hold>worker` or `<channel>>worker`) |
| Compile fix or condense round | `worker` | `retry` | `reason`: `fix` or `condense`, `level: warn` | retry flag, counters |
| PDFs delivered | `worker` | `built` | | "Built" count |
| Any tracker change, including the first "Materials ready" | `hub` | `status` | `from`, `to` (snapshot status values) | path to hub, timeline, waiting clock |
| Form run finished | `formfiller` | `filled` | | path |
| Form handed over for Submit | `you` | `handoff` | | path to "You" |
| Interview recorded | `interview` | `interview` | | count |
| Transcript written | `interview` | `transcribed` | | count |
| Something failed | where it failed | `error` | `level: error` | error flag |
| A Gmail scan ended | `gmail` | `scan` | | gateway activity |
| A FreeHire run ended | `freehire` | `scan` | | channel activity |

Other fields on every event:

- `level`: `info`, `warn` or `error`.
- `message`: the line a person reads. Use the real log line where there is one.
- `source`: `scout`, `worker`, `formfiller`, `tracker` or `interview` (shown as a `[tag]`).
- `file`: the log path it came from, shown as plain text, e.g. `worker/logs/worker.log`.
- `jobId`: set whenever the event belongs to a job. Events without one (scans, reports) appear in node history only.

You may emit other `type` values; they show in logs and timelines and are otherwise ignored.

**Order matters at the hub.** A job that is built, then form-filled, then applied should have: `built` at `worker` → `status` at `hub` (to `ready`) → `filled` at `formfiller` → `handoff` at `you` → `status` at `hub` (to `applied`).

**The `you` node:** the system cannot see the operator pressing Submit. Emit `handoff` when the formfiller sends its screenshot and needs-you list. Whether the application was sent is the later `status` event.

### 2.6 Runs

One entry per Claude run or scan. They fill the Traces panels, durations, token cost and failure rate.

| `kind` | `nodeId` | Notes |
|---|---|---|
| `scan` | `gmail` or `freehire` | Add `emailsBy`: `{ "xing": 2, "indeed": 5 }`, emails seen per module in that scan. |
| `score` | `scout` | `jobId` set. |
| `build` | `worker` | `jobId` set. |
| `fill` | `formfiller` | `jobId` set; add `turns`, `fieldsFilled`, `needsYou`. `ok: false` when it stopped early (e.g. hit 90 turns). |
| `transcribe` | `interview` | `jobId` if `run.json` names one; `costUsd: 0`. |

`stages` is a list of `{ name, startMs, durationMs }` with `startMs` counted from the run's start. If you only know the total, send one stage named after the kind. Split further when the logs allow (for a build: load knowledge, draft, Tectonic compile, condense, append log row).

### 2.7 The remaining sections

- **`alerts`**: things the operator should notice, newest relevant ones only. Suggested: a channel that is degraded or failing; senders without a module; a usage-limit pause; a form run that stopped early; the daily report being delivered. `level` decides the colour. `nodeId` and `jobId` decide where else the alert shows.
- **`unsupported`**: from the scout's `unsupported` table: sender, latest subject, count.
- **`models`**: one row per pipeline step that uses a model; `model` is the current value.
- **`security`**: fixed text; copy the sample's eight rows.

---

## 3. What the page works out by itself

So that you do not duplicate it, and can predict what the page will show.

1. **Path.** For each job, the nodes named by its events in time order. Each newly reached node is joined to the most recently visited node that has a non-knowledge edge to it. A job whose events are only at its channel and at `scout` ends at Scout.
2. **Flags.** `retry`: any `retry` event. `error`: any event with `level: error`. `waiting`: status `ready` or `hold` for 3+ days, or `applied` for 14+ days, counted from the job's last `status` or `held` event up to `meta.generatedAt`.
3. **Time range.** A job is "in" 1 h / 24 h / 7 d when any of its events falls in that window, counted back from `meta.generatedAt`.
4. **Plain `telegram`.** If any job has channel `"telegram"`, the page draws one wire from the Telegram card, turns the three chips into labels, and offers one "Telegram" filter entry. Events for those jobs must use `nodeId: "telegram"` for the `received` event.
5. **Idle.** A channel with no events in the range shows as idle unless its `status` is `degraded` or `error`.
6. **Counts.** Everything on cards, wires, rings and key-number tiles.

---

## 4. Size and history

- Keep about 30 days of jobs and their events, plus any older job that is still `ready`, `hold`, `applied` or `interview` (so the waiting rules can fire).
- Keep scan events and scan runs for about 7 days.
- The page is comfortable with a few hundred jobs and a few thousand events. Beyond roughly 1,000 jobs, trim the window before reaching for optimisation.
- Rebuilding the whole snapshot each cycle is fine at this size.

---

## 5. Check a snapshot

1. **Shape.** Run the checker until it prints `OK`:
   ```
   node tools/check-snapshot.mjs data/snapshot.json
   node tools/check-snapshot.mjs http://127.0.0.1:8790/snapshot
   ```
   Fix every `ERROR`. Read every `warning`: several mean "this will look wrong", for example a job whose first event is not at its channel.
2. **Switch the page over** as described in [CONFIGURATION.md](CONFIGURATION.md), with `meta.sample` set to `false`. The orange SAMPLE DATA badge must disappear.
3. **Follow a few real jobs** in the page. Each should light the path the job really took, and its timeline should match the logs.
4. **Liveness.** Stop the bridge and see "connection lost" appear; start it and see it clear.
