// The single door to data. The rest of the page only ever sees a "snapshot" object
// (shape and rules for producing one: docs/DATA_CONTRACT.md).
// Where it comes from is set in js/config.js; nothing here needs editing to go live.
import { SNAPSHOT_URL, STREAM_URL, POLL_SECONDS } from './config.js';

export async function load() {
  const res = await fetch(SNAPSHOT_URL, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${SNAPSHOT_URL}: HTTP ${res.status}`);
  return res.json();
}

// Calls onUpdate(snapshot) whenever newer data arrives and onError(err) when the source
// cannot be reached; the page then keeps its last data and marks it "connection lost".
// Returns a function that stops listening.
export function subscribe(onUpdate, onError) {
  if (STREAM_URL) {
    const es = new EventSource(STREAM_URL);
    es.onmessage = m => { try { onUpdate(JSON.parse(m.data)); } catch (err) { onError(err); } };
    es.onerror = () => onError(new Error('stream lost'));      // EventSource reconnects by itself
    return () => es.close();
  }
  if (POLL_SECONDS > 0) {
    let last = null, stopped = false, busy = false;
    const tick = async () => {
      if (stopped || busy || document.hidden) return;
      busy = true;
      try {
        const snap = await load();
        const stamp = snap?.meta?.generatedAt ?? null;
        if (last === null) last = stamp;                       // first tick: the page already shows this one
        else if (stamp !== last) { last = stamp; onUpdate(snap); }
      } catch (err) { onError(err); } finally { busy = false; }
    };
    const id = setInterval(tick, POLL_SECONDS * 1000);
    document.addEventListener('visibilitychange', tick);
    tick();
    return () => { stopped = true; clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }
  return () => {};                                             // sample data never changes
}

// Artwork dropped into assets/ (listed by tools/serve.py). Missing list = no artwork.
export async function loadArtwork() {
  try {
    const res = await fetch('assets/manifest.json', { cache: 'no-store' });
    const list = res.ok ? await res.json() : [];
    return Array.isArray(list) ? list.filter(f => typeof f === 'string' && /^[\w.-]+\.(png|webp|jpg|jpeg)$/i.test(f)) : [];
  } catch { return []; }
}
