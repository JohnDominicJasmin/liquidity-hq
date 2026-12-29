/* SERVER ONLY. Knows when this process has been told to stop (row 217).
 *
 * The platform sends SIGTERM when it replaces or stops this copy of the server, then waits before it kills it. From that moment the process should
 * start nothing that depends on it staying up. Readers: the Telegram Undo (lib/telegramRestore.ts), which keeps its guards in process memory and so stops
 * at shutdown; the AI usage reservation (lib/aiUsage.ts); both AI callers (lib/xai.ts, lib/aiProvider.ts); the liquidation collector (lib/liqCollector.ts).
 *
 * ARMED AT SERVER START from instrumentation.ts (node runtime), so the line below prints even if no route that reads it was loaded yet. Once per process:
 * the state is one globalThis entry (`__lhqShutdown`), shared by every bundle; lib/telegramRestore.ts reads that entry directly. Keep the name in step.
 *
 * THE PROCESS STILL EXITS. Next's own SIGTERM handler (next start) cleans up and exits; this listener only notes the time and prints one line. If no
 * other listener is left when it runs (a plain node process, a test), it raises SIGTERM again with no listener, so the default action ends the
 * process exactly as it would have without this file.
 *
 * Delivery under `npm start` is not proven yet: the line "[shutdown] SIGTERM received" in the old copy's last logs at a deploy is the proof. */

/* THE ONE SIGTERM LISTENER OF THE APP (PM, item P). Besides noting the time it now does two things:
 *  - runs the hooks that must act AT ONCE (the liquidation collector's flush, lib/liqCollector.ts), at the signal, not after the grace;
 *  - gives the running AI calls READ_GRACE_MS to finish, then aborts them through readStopSignal(), which lib/xai.ts and lib/aiProvider.ts join to every call. Each route's own
 *    failure path then gives the use back and answers the page (the same path its deadline takes), and Next's own handler, which waits for the open
 *    requests (next start: server.close() before process.exit(143)), exits inside the platform's grace instead of being killed with the reads in flight.
 * A read that arrives after the signal is refused before its use is reserved (lib/aiUsage.ts incrementUsageColumn): the next try reaches the new server.
 * One line at the end, never one per read, printed when the process exits (or at the fallback timer), so the uses given back by the routes' catches are in it.
 * Plain counters of AI calls: "in flight" = waiting for the answer's headers, "answered" = the headers came, "stopped" = the stop cut it before the headers,
 * and the uses given back, which is the number that proves the stop worked. A body the stop cuts halfway counts as answered and its use as given back. */
export const READ_GRACE_MS = 15_000;
type Reads = { inFlight: number; atSignal: number; startedAfter: number; answered: number; stopped: number; givenBack: number; reported: boolean };
const g = globalThis as { __lhqShutdown?: { armed: boolean; at: number | null; stop?: AbortController; hooks?: Array<() => void>; reads?: Reads } };
const state = (g.__lhqShutdown ??= { armed: false, at: null });
const stopCtl = (state.stop ??= new AbortController());
const hooks = (state.hooks ??= []);
const reads = (state.reads ??= { inFlight: 0, atSignal: 0, startedAfter: 0, answered: 0, stopped: 0, givenBack: 0, reported: false });

function reportReads(): void {
  if (reads.reported || state.at === null) return;
  reads.reported = true;
  console.log(`[shutdown] AI calls: ${reads.atSignal} in flight at SIGTERM, ${reads.startedAfter} started after, ${reads.answered} answered, ${reads.stopped} stopped, ${reads.givenBack} uses given back`);
}

/** Starts listening for SIGTERM, once per process. Safe to call from anywhere on the server; a no-op where there is no process. */
export function armShutdownSignal(): void {
  if (state.armed || typeof process === 'undefined' || typeof process.once !== 'function') return;
  state.armed = true;
  process.once('SIGTERM', () => {
    state.at = Date.now();
    console.log('[shutdown] SIGTERM received');
    reads.atSignal = reads.inFlight;
    for (const fn of hooks.splice(0)) { try { fn(); } catch { /* one hook never stops the others */ } }
    /* THE STOP IS ALWAYS SET (PM's review of P): a read may not be calling the AI at this moment (still collecting market data with its use reserved) or may be
       reading its answer's body; either would otherwise run on until the platform kills it. After the grace every AI call is stopped with a TimeoutError, the
       branch every route already has, and a call that starts later fails at once (its joined signal is already aborted). */
    const t = setTimeout(() => stopCtl.abort(new DOMException('server shutting down', 'TimeoutError')), READ_GRACE_MS);
    t.unref?.();
    /* THE LINE AT EXIT (Next's handler calls process.exit after the open requests end), after every catch has given its use back; the timer is the fallback. */
    process.once('exit', reportReads);
    const last = setTimeout(reportReads, READ_GRACE_MS + 10_000);
    last.unref?.();
    if (process.listenerCount('SIGTERM') === 0) process.kill(process.pid, 'SIGTERM');   // nobody else handles it: keep the default exit
  });
}

/** True once this process has received SIGTERM. */
export function shuttingDown(): boolean {
  return state.at !== null;
}

/** Aborted READ_GRACE_MS after SIGTERM, with a TimeoutError. lib/xai.ts joins it to every AI call. */
export function readStopSignal(): AbortSignal {
  return stopCtl.signal;
}

/** Runs `fn` at SIGTERM, at once (or now, if the signal has already come). Arms the listener if nothing has yet. */
export function onShutdownNow(fn: () => void): void {
  armShutdownSignal();
  if (state.at !== null) { try { fn(); } catch { /* */ } return; }
  hooks.push(fn);
}

/** Counts one AI call for the closing line. Call the returned function once, when its headers came ('answered'), when the shutdown stop cut it before them
 *  ('stopped'), or on any other failure ('failed', counted in neither). */
export function aiCallStarted(): (outcome: 'answered' | 'stopped' | 'failed') => void {
  reads.inFlight++;
  if (state.at !== null) reads.startedAfter++;
  let settled = false;
  return (outcome) => {
    if (settled) return;
    settled = true;
    reads.inFlight--;
    if (state.at === null) return;
    if (outcome === 'answered') reads.answered++;
    else if (outcome === 'stopped') reads.stopped++;
  };
}

/** A use given back after SIGTERM, for the closing line (lib/aiUsage.ts). */
export function noteGivenBackAtShutdown(): void {
  if (state.at !== null) reads.givenBack++;
}
