/* SERVER ONLY. Knows when this process has been told to stop (row 217).
 *
 * The platform sends SIGTERM when it replaces or stops this copy of the server, then waits before it kills it. From that moment the process should
 * start nothing that depends on it staying up. Today one reader uses this: the Telegram Undo (lib/telegramRestore.ts), which keeps its guards in
 * process memory and so stops at shutdown.
 *
 * ARMED AT SERVER START from instrumentation.ts (node runtime), so the line below prints even if no route that reads it was loaded yet. Once per process:
 * the state is one globalThis entry (`__lhqShutdown`), shared by every bundle; lib/telegramRestore.ts reads that entry directly. Keep the name in step.
 *
 * THE PROCESS STILL EXITS. Next's own SIGTERM handler (next start) cleans up and exits; this listener only notes the time and prints one line. If no
 * other listener is left when it runs (a plain node process, a test), it raises SIGTERM again with no listener, so the default action ends the
 * process exactly as it would have without this file.
 *
 * Delivery under `npm start` is not proven yet: the line "[shutdown] SIGTERM received" in the old copy's last logs at a deploy is the proof. */

const g = globalThis as { __lhqShutdown?: { armed: boolean; at: number | null } };
const state = (g.__lhqShutdown ??= { armed: false, at: null });

/** Starts listening for SIGTERM, once per process. Safe to call from anywhere on the server; a no-op where there is no process. */
export function armShutdownSignal(): void {
  if (state.armed || typeof process === 'undefined' || typeof process.once !== 'function') return;
  state.armed = true;
  process.once('SIGTERM', () => {
    state.at = Date.now();
    console.log('[shutdown] SIGTERM received');
    if (process.listenerCount('SIGTERM') === 0) process.kill(process.pid, 'SIGTERM');   // nobody else handles it: keep the default exit
  });
}

/** True once this process has received SIGTERM. */
export function shuttingDown(): boolean {
  return state.at !== null;
}
