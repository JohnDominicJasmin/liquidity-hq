/* A WATCH ON THE PLAYWRIGHT WORKER ITSELF (Dev's idea, 2026-12-23, for RC3): in the failing runs the page answered nothing wrong (no long task over 79 ms, no frame gap) while Playwright's calls stalled (page.evaluate
 * unanswered for 3 s, a screenshot 8-11 s, scrollIntoViewIfNeeded 5 s). That fits a stalled worker (its Node event loop or the pipe to the browser) rather than a frozen page. This timer, in the worker, measures how late
 * its own 100 ms ticks arrive: a drift of seconds with a quiet page = the worker. `snapshot()` is printed after each test and appended to pickStrategy's failure message. */
export function startWorkerDrift() {
  let last = Date.now(); let max = 0; let maxAt = 0; const t0 = Date.now();
  const timer = setInterval(() => { const now = Date.now(); const d = now - last - 100; if (d > max) { max = d; maxAt = now - t0; } last = now; }, 100); timer.unref?.();
  const snapshot = () => { const m = process.memoryUsage(); const res = (process as unknown as { getActiveResourcesInfo?: () => string[] }).getActiveResourcesInfo?.().length ?? -1; return `worker tick drift max ${max} ms (at +${Math.round(maxAt / 1000)} s of ${Math.round((Date.now() - t0) / 1000)} s), rss ${Math.round(m.rss / 1048576)} MB, heap ${Math.round(m.heapUsed / 1048576)} MB, active resources ${res}`; };
  (globalThis as unknown as { __lhqWorkerSnap?: () => string }).__lhqWorkerSnap = snapshot;
  return { snapshot, reset: () => { max = 0; } };
}
