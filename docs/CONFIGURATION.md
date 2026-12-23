# Setup and configuration

## Requirements

| Tool | Needed for |
|---|---|
| Python 3 | running the local server |
| A current Chrome, Edge or Firefox | viewing the dashboard |
| Node.js (developed and tested with v24) | only for the tests, the snapshot checker and regenerating the sample data |

Nothing is installed with pip or npm, and the page loads nothing from the internet.

## Run it

```
python tools/serve.py
```

Then open <http://127.0.0.1:8787/>. On Windows you can double-click `serve.bat` instead.

```
python tools/serve.py 8788            another port
python tools/serve.py 8787 <host>     another address (see "Who can reach it")
```

Opening `index.html` directly from disk does not work: browsers refuse to load the data file from a `file://` page.

## Where the data comes from: `js/config.js`

This is the only file to change to show real data.

| Setting | Default | Meaning |
|---|---|---|
| `SNAPSHOT_URL` | `'data/snapshot.json'` | Where the snapshot is fetched from |
| `STREAM_URL` | `null` | A Server-Sent-Events address; when set, polling is not used |
| `POLL_SECONDS` | `0` | How often to re-fetch the snapshot. `0` loads once |

Three ways to deliver a live snapshot:

| Mode | The bridge does | `js/config.js` | Notes |
|---|---|---|---|
| **A. File drop** (simplest) | rewrites `data/snapshot.json` every 10–30 s | `POLL_SECONDS = 15` | No second server. Write to a temporary file in the same folder and rename it over `snapshot.json`, so the page never reads half a file. |
| B. HTTP | serves `GET /snapshot` | `SNAPSHOT_URL = 'http://127.0.0.1:8790/snapshot'`, `POLL_SECONDS = 15` | Must send `Access-Control-Allow-Origin` for the dashboard's origin, because the page is on another port. |
| C. Stream | as B, plus an SSE endpoint that sends one **full** snapshot as JSON per message | also `STREAM_URL = 'http://127.0.0.1:8790/stream'` | Same CORS header on the stream. |

In every mode:

- the page redraws when `meta.generatedAt` changes;
- polling pauses while the browser tab is hidden;
- if the source stops answering, the page keeps the last data and shows "connection lost";
- the orange SAMPLE DATA badge is shown while `meta.sample` is true.

What a snapshot must contain: [DATA_CONTRACT.md](DATA_CONTRACT.md). Check one before pointing the page at it:

```
node tools/check-snapshot.mjs [file-or-url]
```

## Optional artwork

The agents and the hub can show images from `assets/` instead of the drawn icons. The **Icons** button in the top bar switches between the two and remembers the choice in the browser.

| File in `assets/` | Used for |
|---|---|
| `agent.*` | all four agents, tinted to each agent's colour |
| `agent-scout.*`, `agent-worker.*`, `agent-formfiller.*`, `agent-interview.*` | that one agent only, shown as it is (wins over `agent`) |
| `hub.*` | the knowledge hub |

`.png`, `.webp`, `.jpg` and `.jpeg` work. Images should be square, with the subject centred inside a glowing ring on a pure black background; the black is blended away. Remove the files to use the drawn icons only.

## Who can reach it

The server listens on `127.0.0.1`, so only programs on the same computer can open the dashboard. The dashboard has no login. If you pass another host to `serve.py`, anyone who can reach that address sees the data, so use a private address and never `0.0.0.0` on an untrusted network.

## Sample data and tests

```
node tools/make-sample.mjs      regenerate data/snapshot.json (same output every time)
npm test                        run all four test files
node tests/select.test.mjs      run one test file
```

## Troubleshooting

| What you see | Cause | Fix |
|---|---|---|
| "Could not load data/snapshot.json" | `index.html` was opened from disk | Start the server and use the `http://127.0.0.1:8787/` address |
| The server says the port is taken | It is already running, or another program uses 8787 | Stop the other one, or pass another port |
| "Python 3 was not found" (`serve.bat`) | Python is not installed or not on PATH | Install Python 3 and run it again |
| Agents show drawn icons, not images | No matching files in `assets/`, or the Icons button says "drawn" | Add the files; click the Icons button |
| "The data could not be drawn (...)" | The snapshot does not match the contract | Run `node tools/check-snapshot.mjs`; it names the problem |
