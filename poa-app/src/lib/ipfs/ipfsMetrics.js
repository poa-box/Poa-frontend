// Worker results can come from IndexedDB or verified HTTP blocks. The
// worker bridge does not expose which one, so count only known sources.
const counters = { worker: 0, graph: 0, gateway: 0, sessionCache: 0, fileCache: 0, failure: 0 };

let totalFetches = 0;
let visibilityListenerAttached = false;

const DUMP_EVERY_N_FETCHES = 20;

function ensureVisibilityListener() {
  if (visibilityListenerAttached) return;
  if (typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') dumpMetrics();
  });
  visibilityListenerAttached = true;
}

export function recordOutcome(kind) {
  if (kind in counters) counters[kind] += 1;
  totalFetches += 1;
  ensureVisibilityListener();
  if (totalFetches % DUMP_EVERY_N_FETCHES === 0) dumpMetrics();
}

export function dumpMetrics() {
  console.info('[IPFS metrics]', { ...counters, total: totalFetches });
}
