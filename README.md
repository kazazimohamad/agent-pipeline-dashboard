<div align="center">

<img src="docs/media/title.svg" alt="Agent Pipeline Dashboard: every channel, every agent, every hand-off, on one screen" width="100%">

### 🛰️ Mission control for a multi-agent AI pipeline

**Click any job and watch its exact path light up** ⚡ from inbox to interview.

[![License: MIT](https://img.shields.io/badge/license-MIT-22d3ee?style=flat-square)](LICENSE)
![Dependencies: none](https://img.shields.io/badge/dependencies-none-2ee59d?style=flat-square)
![Build step: none](https://img.shields.io/badge/build_step-none-a78bfa?style=flat-square)
![Vanilla JS](https://img.shields.io/badge/vanilla-JS_·_SVG_·_CSS-6f8bff?style=flat-square)
![Sample data included](https://img.shields.io/badge/sample_data-included-ff9d2e?style=flat-square)

[🎬 Demo](#demo) · [🚀 Quickstart](#quickstart) · [🕹️ Try it](#try-it) · [🧠 How it works](#how-it-works) · [📚 Docs](#how-it-works)

</div>

<a name="demo"></a>

## 🎬 See it move

https://github.com/user-attachments/assets/88ab54f4-0748-4e15-92fd-764001d008c4

<details>
<summary>📸 Prefer a still? Open the screenshot</summary>

![The dashboard showing sample data: input channels on the left, agents and the knowledge hub in the middle, the console on the right](docs/media/dashboard.jpg)

</details>

## 🤖 What is this?

A read-only, single-screen observability dashboard for a multi-agent AI pipeline: every input channel, every agent, the flows between them, and the full history of whatever you click.

The pipeline it shows is **Job Finder**, a set of AI agents that collect job postings, score them, build application documents, fill application forms without submitting them, and support interview preparation. The dashboard ships with invented sample data, so it runs on its own; an orange SAMPLE DATA badge stays on screen until real data replaces it.

| | |
|---|---|
| 🧭 **One screen** | Channels, agents, knowledge hub, console and job list together, no tabs to hunt through |
| ⚡ **Follow one job** | Click a row and its path through the agents lights up, with its timeline beside it |
| 🔍 **Ask any node** | Click an agent or channel for its runs, logs, costs and alerts |
| 🪶 **Nothing to install** | Plain HTML, CSS and JavaScript; no framework, no bundler, no packages |
| 🔒 **Read-only and local** | Never writes to the pipeline; serves on `127.0.0.1`; loads nothing from the internet |

<a name="quickstart"></a>

## 🚀 Quickstart

```
git clone https://github.com/kazazimohamad/agent-pipeline-dashboard.git
cd agent-pipeline-dashboard
python tools/serve.py
```

Open <http://127.0.0.1:8787/>. On Windows, double-clicking `serve.bat` does the same.

Needs Python 3 and a current browser. Nothing is installed, and the page makes no requests to the internet.

<a name="try-it"></a>

## 🕹️ Try it: five things in sixty seconds

- [ ] 👆 Click a row in **Jobs**. Its path lights up; everything else dims.
- [ ] ⎋ Press **Esc** to release it.
- [ ] 🤖 Click the **Worker** agent to see its builds, retries and token cost.
- [ ] 🚦 Press **Problems only** in the filter bar to see what is stuck.
- [ ] 🔗 Copy the page address into a new tab. The same view comes back.

## 🖥️ What is on the screen

| Part | What it does |
|---|---|
| Time range | 1 h, 24 h, 7 d, All. A job is "in range" when anything happened to it in that window, counted back from the data's own timestamp. |
| Filter bar | Channel, score band, status, problems only. Cards, wires, job list and console all follow the filtered set. |
| Channels (left) | Automatic sources (alert-email modules inside a Gmail gateway, plus an API source) and manual ones (browser extension, Telegram, inbox file), each with status, last seen and job count. |
| Agents and hub (middle) | Scout, Hold cards, Worker, Formfiller, Interview loop, and the knowledge and tracker hub, with the tools each agent uses. |
| Wires | Solid = automatic route. Dashed = a step a person does. Dotted = interview loop. Fine strands = knowledge files being read. Numbers are jobs in the current view. |
| Console (right) | Overview by default: key numbers, traces, logs, steps, task status, alerts. Click a card for that node's history, or a job for its timeline. |
| Jobs (bottom) | Click a row to light that job's exact path through the graph. Esc releases it. |

Filters and selection are kept in the page address, so a reload or a copied link restores the view.

<a name="how-it-works"></a>

## 🧠 How it works

The page reads one JSON object, the snapshot, which holds facts only: jobs, events, runs and the pipeline's structure. Paths, flags, counts and charts are all derived in the browser.

```mermaid
flowchart LR
  P["Your pipeline's<br/>logs and databases"] --> B["Bridge<br/>(you write this)"]
  B --> S["snapshot.json<br/>file · HTTP · SSE"]
  S --> D["Dashboard<br/>derives and draws"]
```

- 🏗️ Architecture, module map and design decisions: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- ⚙️ Setup, live-data modes, artwork and troubleshooting: [docs/CONFIGURATION.md](docs/CONFIGURATION.md)
- 📜 The snapshot format and rules for producing one: [docs/DATA_CONTRACT.md](docs/DATA_CONTRACT.md)

## 🔌 Going live

Change `js/config.js` only. The simplest setup is a bridge script that rewrites `data/snapshot.json` every few seconds, with `POLL_SECONDS = 15`. Check any snapshot before pointing the page at it:

```
node tools/check-snapshot.mjs [file-or-url]
```

The layout is written for the Job Finder pipeline's fixed node and channel ids. New email source modules appear without code changes; a differently shaped pipeline needs changes in `js/graph.js`.

## 🧰 Tech stack

- Plain HTML, CSS and JavaScript (ES modules). No framework, no bundler, no runtime dependencies.
- Hand-written SVG for the wires, charts and icons.
- Python standard library for the local server.
- Node's built-in test runner for the tests.

## 🗂️ Project structure

<details>
<summary>Open the file map</summary>

```
index.html              page frame
css/dashboard.css       all styling and motion
js/config.js            where the data comes from
js/data.js              the only module that fetches data
js/select.js            pure logic: filtering, paths, counts, histories (tested)
js/state.js             filters and selection, and their form in the URL (tested)
js/util.js              formatting and safe DOM building (tested)
js/main.js              start-up and the redraw loop
js/graph.js             channel, agent and hub cards, and the wires
js/filters.js           time range and filter bar
js/jobs.js              job list
js/console.js           console panels
js/charts.js            SVG charts
js/icons.js             icons and the drawn agent and hub figures
js/theme.js             labels and colours
data/snapshot.json      sample data (generated)
assets/                 optional artwork for the agents and the hub
tools/serve.py          local server
tools/make-sample.mjs   writes the sample data
tools/check-snapshot.mjs  checks a snapshot against the contract
tests/                  Node tests
docs/                   architecture, configuration, data contract, media
```

</details>

## 🛠️ Development

```
npm test                        run the tests (Node.js; no packages to install)
node tools/make-sample.mjs      regenerate the sample data
```

## ♿ Accessibility and motion

Cards, filters and job rows are keyboard-operable, and keyboard focus is kept across redraws. All animation, including the first-load entrance and the moving dots on the wires, is switched off when the system asks for reduced motion.

## 🔒 Security notes

- The dashboard is read-only and has no login. The server binds to `127.0.0.1` by default; see [docs/CONFIGURATION.md](docs/CONFIGURATION.md) before exposing it on another address.
- Text from the snapshot is always inserted as text, never as markup.

## 🤝 Contributing

Ideas, bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 License

Released under the [MIT License](LICENSE).

## 🙏 Acknowledgements

All companies, jobs and log lines in the sample data are invented. Product and service names that appear as channel labels (for example Gmail, Telegram, LinkedIn, Indeed, XING, StepStone) belong to their owners; this project is not affiliated with or endorsed by them.

<div align="center">

**If this is useful to you, a ⭐ helps other people find it.**

</div>
