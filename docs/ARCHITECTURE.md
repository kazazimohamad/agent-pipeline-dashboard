# Architecture

Agent Pipeline Dashboard is a static web page. It loads one JSON object (the *snapshot*), derives everything it shows from that object in the browser, and never writes anything back. There is no build step, no framework and no runtime dependency.

## The pipeline it visualises

The dashboard is built around one specific pipeline, called Job Finder: a set of AI agents that take job postings from several channels, score them, build tailored application documents, fill application forms up to (but not including) Submit, and support interview preparation.

```mermaid
flowchart LR
  subgraph IN["Input channels"]
    M["Manual: browser extension,<br/>Telegram, inbox file"]
    A["Automatic: alert emails via Gmail,<br/>FreeHire API"]
  end
  A --> SCOUT["Scout<br/>find + score"]
  SCOUT -- "high score" --> WORKER["Worker<br/>build documents"]
  SCOUT -- "middle score" --> HOLD["Hold card"]
  HOLD -. "person presses Build" .-> WORKER
  M --> WORKER
  WORKER -. "person asks to apply" .-> FF["Formfiller<br/>fills, never submits"]
  FF -. "person checks + submits" .-> YOU["You"]
  WORKER --> HUB["Knowledge + tracker hub"]
  WORKER -.-> IV["Interview loop"]
  HUB -. "knowledge files" .-> SCOUT & WORKER & FF & IV
```

Node, channel and edge ids for this pipeline are fixed in the data contract. The page layout (which card sits where, which wires bend how) is written for these ids, so pointing the dashboard at a differently shaped pipeline means changing `js/graph.js`, not only the data.

## Data flow in the page

```mermaid
flowchart TD
  SRC["Snapshot source<br/>file · HTTP poll · SSE stream"] --> DATA["data.js<br/>load / subscribe"]
  CFG["config.js"] --> DATA
  DATA --> MAIN["main.js<br/>setData → buildIndex"]
  SEL["select.js<br/>pure derivations"] --> MAIN
  HASH["URL hash"] <--> STATE["state.js<br/>store: filters + selection"]
  STATE --> MAIN
  MAIN -- "view object" --> F["filters.js"] & G["graph.js"] & J["jobs.js"] & C["console.js"]
  F & G & J & C -- "store.set()" --> STATE
```

1. `data.js` fetches the snapshot from the place named in `config.js`. It is the only module that touches the network.
2. `main.js` passes the snapshot to `buildIndex` (`select.js`), which sorts events and runs by time and builds lookup maps (events by job, events by node, runs by node, job-carrying edges). Entries that reference unknown channels or nodes are skipped with a console warning, not a crash.
3. `state.js` holds the only mutable UI state: the filters and the current selection. It is restored from, and written back to, the URL hash, so a reload or a copied link reproduces the view.
4. On every state or data change, `main.js` builds one `view` object (snapshot, index, state, the filtered job list, the time-range start) and calls `render(view)` on each of the four view modules.
5. View modules change state only through `store.set()`, which triggers the next render.

## Modules

| File | Responsibility | Touches the DOM |
|---|---|---|
| `js/config.js` | Three constants: snapshot URL, optional stream URL, poll interval | no |
| `js/data.js` | `load()`, `subscribe()` (stream or polling), artwork list | fetch only |
| `js/select.js` | Index building, filtering, job paths and flags, counts, time buckets, per-node statistics | no |
| `js/state.js` | Store, default state, URL-hash encoding and validation | no |
| `js/util.js` | Formatting helpers and `el()`, the DOM/SVG element builder | yes |
| `js/theme.js` | Labels and colours shared by all views | no |
| `js/main.js` | Start-up, wiring, redraw loop, focus retention, error banner | yes |
| `js/graph.js` | Channel, agent and hub cards; wire geometry and animation | yes |
| `js/filters.js` | Time range and filter bar | yes |
| `js/jobs.js` | Job table | yes |
| `js/console.js` | Console panels: overview, node history, job timeline | yes |
| `js/charts.js` | SVG charts: stacked bars, waterfall, ring, sparkline, run bars | yes |
| `js/icons.js` | Inline SVG icons and the drawn agent/hub figures | yes |

Each view module exports the same two functions: `mount(store)` once at start-up, and `render(view)` on every change.

## Design decisions

- **Facts in, everything else derived.** The snapshot carries events, runs and job records. A job's path through the graph, its flags (retry, error, waiting), channel idleness and every count are computed in `select.js`. A bridge therefore cannot disagree with the page about a number.
- **Pure logic is separated from drawing.** `select.js` and `state.js` use no DOM and no clock; "now" is the snapshot's own `meta.generatedAt`. That is what makes them testable with plain Node and makes the sample data render identically on any day.
- **Paths come from events.** A job's path is the order of nodes named by its events. Each newly reached node is joined to the most recently visited node that has a job-carrying edge to it (`jobPath`). Knowledge edges from the hub never carry jobs.
- **Text is never markup.** Every snapshot string reaches the page through `textContent` (via `el()`), so posting titles and log lines cannot inject HTML.
- **Wires follow the layout.** Wires are cubic Bézier paths measured from the cards' real positions, and are redrawn by a `ResizeObserver`. The card grid is rebuilt only when the structural parts of the snapshot change; ordinary updates only change classes and numbers.
- **Stale beats blank.** If the source stops answering, the page keeps the last snapshot and marks it "connection lost".

## Motion

- Wires carry small moving dots (`<animateMotion>`) for active routes, and the hub has a slow "breathe" animation.
- On first load the top bar, filter bar, graph, console and job list fade in with a short stagger. The graph only fades, without moving, because wire positions are measured from card positions.
- `prefers-reduced-motion: reduce` switches off all CSS animations and transitions with one rule at the end of `css/dashboard.css`; `graph.js` then leaves out the moving dots, and console scrolling stops being smooth.

## The local server

`tools/serve.py` is a small wrapper around Python's `http.server`:

- binds `127.0.0.1` unless another host is passed on purpose;
- sends `Cache-Control: no-store`, so an edited file or a new snapshot shows on reload;
- answers `/assets/manifest.json` with the list of image files in `assets/`, which is how the page learns which optional artwork exists.

Any static file server works for the page itself; without the manifest route the page falls back to the drawn icons.

## Tests

| File | Covers |
|---|---|
| `tests/select.test.mjs` | index building, filtering, paths, flags, counts, statistics |
| `tests/state.test.mjs` | store behaviour, hash encoding and decoding |
| `tests/util.test.mjs` | escaping and formatting |
| `tests/snapshot.test.mjs` | the shipped sample data against the contract |

The view modules have no automated tests; they are checked by opening the page.
