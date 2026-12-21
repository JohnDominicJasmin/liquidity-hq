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
  /** deadline for opening the fresh page after a stall (default 60 s; opening on a hung browser can hang too) */
  openMs?: number;
  /** when set, every route prints a start line and a done line (`[sweep] <label> route n/N <route> start (Xs in)`), and a stall or a fresh page says so, so the last start line without a done line names the page a stall sat on */
  label?: string;
  log?: (message: string) => void;
}

/** Runs `work` and prints how long it took (`[sweep] <label> <what> start` / `done in Ys`), so a hang outside a route (opening the first page, closing the last) is named too. Returns what `work` returns; a throw is printed as failed and rethrown. */
export async function timed<T>(label: string, what: string, work: () => Promise<T>, log: (message: string) => void = console.log): Promise<T> {
  const t0 = Date.now();
  log(`[sweep] ${label} ${what} start`);
  try { const out = await work(); log(`[sweep] ${label} ${what} done in ${Math.round((Date.now() - t0) / 1000)}s`); return out; }
  catch (e) { log(`[sweep] ${label} ${what} FAILED after ${Math.round((Date.now() - t0) / 1000)}s`); throw e; }
}

export async function guardedSweep<P, R>(o: GuardedSweep<P, R>): Promise<{ results: Array<[string, R]>; recovered: string[] }> {
  const stallMs = o.stallMs ?? 180_000;
  const results: Array<[string, R]> = [];
  const recovered: string[] = [];
  const openMs = o.openMs ?? 60_000;
  const say = o.label ? (o.log ?? console.log) : () => {};
  const t0 = Date.now(); let n = 0;
  const tag = () => `[sweep] ${o.label}`;
  for (const route of o.routes) {
    const t1 = Date.now(); n++;
    say(`${tag()} route ${n}/${o.routes.length} ${route} start (${Math.round((t1 - t0) / 1000)}s in)`);
    let out = await stallGuard(stallMs, () => o.step(o.session.page, route));
    if (out === STALLED) {
      recovered.push(route);
      say(`${tag()} route ${n}/${o.routes.length} ${route} STALLED after ${Math.round(stallMs / 1000)}s: closing the page and opening a fresh one`);
      await stallGuard(10_000, () => o.session.close()); /* closing a frozen renderer can hang too */
      const fresh = await stallGuard(openMs, () => o.open()); /* and so can opening one */
      if (fresh === STALLED) throw new Error(`sweep stalled on ${route}, and a fresh page could not be opened in ${Math.round(openMs / 1000)} s (earlier stalls: ${recovered.join(', ')}). The runner or the browser is hung, not slow.`);
      Object.assign(o.session, fresh); /* in place: the caller holds this object, and its finally{close()} must reach the live page */
      say(`${tag()} route ${n}/${o.routes.length} ${route} fresh page open, trying again`);
      out = await stallGuard(stallMs, () => o.step(o.session.page, route));
      if (out === STALLED) throw new Error(`sweep stalled on ${route}: no answer in ${Math.round(stallMs / 1000)} s, and again on a fresh page (earlier stalls: ${recovered.join(', ')}). The runner or the page is hung, not slow.`);
    }
    say(`${tag()} route ${n}/${o.routes.length} ${route} done in ${Math.round((Date.now() - t1) / 1000)}s`);
    results.push([route, out as R]);
  }
  return { results, recovered };
}
