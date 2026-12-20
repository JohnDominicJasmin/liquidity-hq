/* A route sweep walks ~32 routes in ONE browser page. Playwright's page.evaluate and friends have no timeout of their own, so when the renderer freezes (a stalled runner: run 50425057728 saw contrast:480 at 20.4 min and text-under-control:528 at 15.1 min where a calm run takes 2 min) the sweep sits silent until the whole-test budget ends, then the retry re-runs everything. This guard gives every route a deadline, opens a fresh page when one stalls, retries that route once, and names the route if it stalls twice. No imports on purpose: __tests__/sweepStall.test.mts runs it under plain node. */

export const STALLED = Symbol('stalled');

/** Runs `work`; resolves STALLED if it has not settled in `ms`. The work itself cannot be cancelled; Promise.race keeps a handler on it, so a late rejection after the stall is not an unhandled one. */
export async function stallGuard<T>(ms: number, work: () => Promise<T>): Promise<T | typeof STALLED> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const running = work();
  try {
    return await Promise.race([running, new Promise<typeof STALLED>(resolve => { timer = setTimeout(() => resolve(STALLED), ms); })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface Session<P> { page: P; close: () => Promise<void> }

export interface GuardedSweep<P, R> {
  /** the open page; its fields are replaced in place when a stall forces a fresh one, so the caller's `finally { await session.close() }` closes the live one */
  session: Session<P>;
  routes: readonly string[];
  open: () => Promise<Session<P>>;
  step: (page: P, route: string) => Promise<R>;
  /** per-route deadline in ms (default 180 s; a calm route takes about 4 s) */
  stallMs?: number;
}

export async function guardedSweep<P, R>(o: GuardedSweep<P, R>): Promise<{ results: Array<[string, R]>; recovered: string[] }> {
  const stallMs = o.stallMs ?? 180_000;
  const results: Array<[string, R]> = [];
  const recovered: string[] = [];
  for (const route of o.routes) {
    let out = await stallGuard(stallMs, () => o.step(o.session.page, route));
    if (out === STALLED) {
      recovered.push(route);
      await stallGuard(10_000, () => o.session.close()); /* closing a frozen renderer can hang too */
      Object.assign(o.session, await o.open()); /* in place: the caller holds this object, and its finally{close()} must reach the live page */
      out = await stallGuard(stallMs, () => o.step(o.session.page, route));
      if (out === STALLED) throw new Error(`sweep stalled on ${route}: no answer in ${Math.round(stallMs / 1000)} s, and again on a fresh page (earlier stalls: ${recovered.join(', ')}). The runner or the page is hung, not slow.`);
    }
    results.push([route, out as R]);
  }
  return { results, recovered };
}
