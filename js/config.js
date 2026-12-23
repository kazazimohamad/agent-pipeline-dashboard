// Where the dashboard gets its data. This is the ONLY file to change when going live.
// Full instructions: docs/CONFIGURATION.md and docs/DATA_CONTRACT.md
//
// Mode A — file drop (simplest, recommended): a bridge script rewrites data/snapshot.json
//   every few seconds. Keep SNAPSHOT_URL as it is and set POLL_SECONDS to e.g. 15.
// Mode B — HTTP bridge: set SNAPSHOT_URL to the bridge's address and POLL_SECONDS to e.g. 15.
// Mode C — live stream: also set STREAM_URL to a Server-Sent-Events address that sends a
//   full snapshot as JSON in each message. POLL_SECONDS is then ignored.

export const SNAPSHOT_URL = 'data/snapshot.json';   // e.g. 'http://127.0.0.1:8790/snapshot'
export const STREAM_URL = null;                     // e.g. 'http://127.0.0.1:8790/stream'
export const POLL_SECONDS = 0;                      // 0 = load once (sample data). Live: 10–30.
