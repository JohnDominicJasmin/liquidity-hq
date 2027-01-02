/* ONE ALERT PASS AT A TIME, AND EVERY PASS ENDS BY ITS DEADLINE (row 354, PM 1 Jan 2027).
 *
 * app/api/telegram/alert/route.ts runs one alert pass at a time: a call within ALERT_RUN_LOCK_MS of a running pass's start is turned away. Every
 * pass ends by a set time, and a stuck check costs only its own alerts. The rules:
 *   - the checks run in their own pass, cut at checksCutoffAt (ALERT_CHECKS_CUTOFF_MS from the pass's start, at least ALERT_CHECKS_MIN_MS of checks):
 *     their sends on their way are awaited and their marks kept, then that pass is closed without a commit or a discard (closeChecksAtCutoff). A
 *     check still open then may answer later; it runs inside that closed pass (AsyncLocalStorage), so it neither sends (sendAllowed) nor marks
 *     (markAllowed, read by lib/alertCooldown.ts markSent). A hung check costs only its own alerts: the others are flushed as always.
 *   - the flush and the push run in the outer pass, which has ALERT_PASS_DEADLINE_MS from its start, less than the lock. A flush cut there starts
 *     no new send; a send already on its way is awaited and the marks its caller sets after it are kept; what was delivered is committed (never
 *     discarded); the pass ends (closeAtDeadline).
 *   - the lock is cleared only by the pass that holds it (releaseLock).
 * Outside a pass (no store) everything is allowed, exactly as before.
 *
 * Moved out of the route for the same reason as lib/alertCooldown.ts: a route file may only export its route fields, and QA tests these directly. */
import { AsyncLocalStorage } from 'node:async_hooks';

/** The longest a pass runs, from its start. Under ALERT_RUN_LOCK_MS, so every pass has ended before its lock runs out. */
export const ALERT_PASS_DEADLINE_MS = 4 * 60_000;
/** A call within this long of a running pass's start is turned away (the route's one-run-at-a-time lock). */
export const ALERT_RUN_LOCK_MS = 5 * 60_000;
/** The checks' own cutoff, from the pass's start (PM, 1 Jan): a hung check costs only its own alerts, the others are flushed as always. */
export const ALERT_CHECKS_CUTOFF_MS = 3 * 60_000;
/** The least time the checks get, when the reads before them took long. */
export const ALERT_CHECKS_MIN_MS = 30_000;

/** When the checks' cutoff falls: 3 min from the pass's start, but never under 30 s after the checks began. */
export function checksCutoffAt(passStartedAt: number, checksStartedAt: number): number {
  return Math.max(passStartedAt + ALERT_CHECKS_CUTOFF_MS, checksStartedAt + ALERT_CHECKS_MIN_MS);
}

export interface AlertPass {
  /** Past the deadline: no new send starts. */
  closing: boolean;
  /** Closed: the pass has committed or discarded its marks; nothing it still runs may mark. */
  closed: boolean;
  /** The sends on their way (Telegram and web push), so the deadline can await them. */
  inflight: Set<Promise<unknown>>;
}

const store = new AsyncLocalStorage<AlertPass>();

export function newAlertPass(): AlertPass {
  return { closing: false, closed: false, inflight: new Set() };
}

/** Runs `fn` as the pass `pass`: every send and mark it starts, directly or later, belongs to that pass. */
export function runInPass<T>(pass: AlertPass, fn: () => T): T {
  return store.run(pass, fn);
}

/** May a new send start now? False only inside a pass past its deadline. */
export function sendAllowed(): boolean {
  const p = store.getStore();
  return !p || !p.closing;
}

/** May a cooldown mark be set now? False only inside a closed pass. */
export function markAllowed(): boolean {
  const p = store.getStore();
  return !p || !p.closed;
}

/** Notes a send on its way in the current pass until it settles, and hands it back unchanged. */
export function trackSend<T>(send: Promise<T>): Promise<T> {
  const p = store.getStore();
  if (p) {
    p.inflight.add(send);
    const done = () => { p.inflight.delete(send); };
    send.then(done, done);
  }
  return send;
}

/** Is a pass that started at `startedAt` still holding the lock at `now`? */
export function runLockHeld(startedAt: number | null, now: number): boolean {
  return startedAt !== null && now - startedAt < ALERT_RUN_LOCK_MS;
}

/** The lock after a pass that started at `own` ends: cleared only when it is still that pass's own. */
export function releaseLock(current: number | null, own: number): number | null {
  return current === own ? null : current;
}

export const DEADLINE = Symbol('alert-pass-deadline');

/** A promise that resolves to DEADLINE at `deadlineAt` (epoch ms), and a stop for its timer. */
export function deadlineAt(at: number, now: number = Date.now()): { hit: Promise<typeof DEADLINE>; stop: () => void } {
  let t: ReturnType<typeof setTimeout> | undefined;
  const hit = new Promise<typeof DEADLINE>(resolve => { t = setTimeout(() => resolve(DEADLINE), Math.max(0, at - now)); });
  return { hit, stop: () => clearTimeout(t) };
}

/** `work`'s answer, or DEADLINE if the deadline comes first. `work` is not stopped: what it does later is held by sendAllowed and markAllowed. */
export function beforeDeadline<T>(work: Promise<T>, hit: Promise<typeof DEADLINE>): Promise<T | typeof DEADLINE> {
  return Promise.race([work, hit]);
}

/**
 * The end of a pass at its deadline: no new send starts, the sends on their way are awaited (each has its own timeout), their callers' marks land
 * (one timer turn after them), then the marks are committed when anything was delivered, else discarded, and the pass is closed. Returns which.
 */
export async function closeAtDeadline(pass: AlertPass, delivered: () => number, commit: () => void, discard: () => void): Promise<'committed' | 'discarded'> {
  await drainSends(pass);
  const out = delivered() > 0 ? 'committed' : 'discarded';
  if (out === 'committed') commit(); else discard();
  pass.closed = true;
  return out;
}

/** No new send starts; the sends on their way are awaited, and their callers' marks land (one timer turn after them). */
async function drainSends(pass: AlertPass): Promise<void> {
  pass.closing = true;
  while (pass.inflight.size > 0) await Promise.allSettled([...pass.inflight]);
  await new Promise<void>(resolve => setTimeout(resolve, 0));
}

/**
 * The checks' cutoff: the checks' own pass is closed the way the deadline closes a pass (the sends on their way awaited, their marks kept),
 * but the marks are neither committed nor discarded here; the outer pass does that as in a normal pass. `atClose` runs at the very moment the
 * pass is closed (the route copies its signal queue there), so an entry a check queued before it has its mark, and one queued after it has neither.
 */
export async function closeChecksAtCutoff(pass: AlertPass, atClose: () => void): Promise<void> {
  await drainSends(pass);
  atClose();
  pass.closed = true;
}
