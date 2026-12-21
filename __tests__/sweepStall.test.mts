/* QA: qa/e2e/_stall.ts, the per-route deadline for the long browser sweeps (contrast light/dark, text-under-control).
 * Why it exists: run 50425057728 saw contrast:480 take 20.4 min and text-under-control:528 take 15.1 min where a calm run takes 2 min; a frozen renderer makes page.evaluate wait forever, so the sweep sat silent until the whole-test budget ended.
 *   G1 a step that answers is returned as is, in route order, nothing recovered
 *   G2 a step that never answers on the first page: the session is closed, a fresh one is opened, that route is retried once and the sweep carries on (recovered names the route)
 *   G3 a route that stalls on the fresh page too throws, naming the route (never a silent pass)
 *   G4 a step that THROWS is not a stall: the error reaches the caller untouched and no fresh page is opened (a real failure must not be retried away)
 *   G5 a hung close() does not hang the sweep
 *   G6 a late rejection from an abandoned step is swallowed (no unhandled rejection)
 *   M1 planted defects, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { stallGuard, guardedSweep, STALLED } from '../qa/e2e/_stall.ts';

const never = () => new Promise<never>(() => {});
const mk = (log: string[], name: string) => ({ page: name, close: async () => { log.push(`close ${name}`); } });

test('G1 answers come back in route order, nothing recovered', async () => {
  const log: string[] = [];
  const session = mk(log, 'p1');
  const r = await guardedSweep({ session, routes: ['/a', '/b', '/c'], open: async () => { log.push('open'); return mk(log, 'p2'); }, step: async (p, route) => `${p}${route}`, stallMs: 200 });
  assert.deepEqual(r.results, [['/a', 'p1/a'], ['/b', 'p1/b'], ['/c', 'p1/c']]);
  assert.deepEqual(r.recovered, []);
  assert.deepEqual(log, []);
});

test('G2 one stall: fresh page, same route retried once, sweep continues', async () => {
  const log: string[] = [];
  const session = mk(log, 'p1');
  const r = await guardedSweep({ session, routes: ['/a', '/b', '/c'], open: async () => { log.push('open'); return mk(log, 'p2'); },
    step: async (p, route) => (route === '/b' && p === 'p1' ? never() : `${p}${route}`), stallMs: 60 });
  assert.deepEqual(r.results, [['/a', 'p1/a'], ['/b', 'p2/b'], ['/c', 'p2/c']]);
  assert.deepEqual(r.recovered, ['/b']);
  assert.deepEqual(log, ['close p1', 'open']);
  assert.equal(session.page, 'p2', 'the caller holds the session object, so its finally{close()} must reach the live page');
});

test('G3 stalls twice on the same route: throws naming it', async () => {
  const session = mk([], 'p1');
  await assert.rejects(guardedSweep({ session, routes: ['/a', '/bad'], open: async () => mk([], 'p2'), step: async (_p, route) => (route === '/bad' ? never() : 'ok'), stallMs: 40 }), /sweep stalled on \/bad/);
});

test('G4 a thrown error is not a stall: it propagates and no fresh page is opened', async () => {
  const log: string[] = [];
  const session = mk(log, 'p1');
  await assert.rejects(guardedSweep({ session, routes: ['/a', '/b'], open: async () => { log.push('open'); return mk(log, 'p2'); }, step: async (_p, route) => { if (route === '/b') throw new Error('B-IS-REAL'); return 'ok'; }, stallMs: 200 }), /B-IS-REAL/);
  assert.deepEqual(log, []);
});

test('G5 a close() that hangs does not hang the sweep', async () => {
  const session = { page: 'p1', close: () => never() as Promise<void> };
  const t0 = Date.now();
  const r = await guardedSweep({ session, routes: ['/a'], open: async () => mk([], 'p2'), step: async (p) => (p === 'p1' ? never() : 'ok'), stallMs: 40 }).catch(e => e);
  assert.ok(Array.isArray((r as { results: unknown[] }).results), String(r));
  assert.ok(Date.now() - t0 < 15_000, 'close guard is 10 s');
});

test('G6 a late rejection of an abandoned step is swallowed', async () => {
  let unhandled = 0; const h = () => { unhandled++; }; process.on('unhandledRejection', h);
  try {
    const out = await stallGuard(30, () => new Promise<string>((_, rej) => setTimeout(() => rej(new Error('late')), 80)));
    assert.equal(out, STALLED);
    await new Promise(r => setTimeout(r, 200));
    assert.equal(unhandled, 0);
  } finally { process.off('unhandledRejection', h); }
});

/* M1: each defect planted in a copy of the real file must make the matching test above fail. */
const SRC = readFileSync(new URL('../qa/e2e/_stall.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const COPY = new URL('./_stall.mutant.mts', import.meta.url);
const mutants: Array<[string, string, string, string]> = [
  ['M1a never stalls (deadline ignored)', 'setTimeout(() => resolve(STALLED), ms)', 'setTimeout(() => resolve(STALLED), 5000)', 'G2'],
  ['M1b no retry on the fresh page (stall result kept)', 'out = await stallGuard(stallMs, () => o.step(o.session.page, route));\n      if', 'if', 'G2'],
  ['M1c second stall passes silently', 'if (out === STALLED) throw new Error(`sweep stalled', 'if (false) throw new Error(`sweep stalled', 'G3'],
  ['M1d errors treated as stalls', 'Promise.race([running,', 'Promise.race([running.catch(() => STALLED as never),', 'G4'],
  ['M1e close not guarded', 'await stallGuard(10_000, () => o.session.close());', 'await o.session.close();', 'G5'],
  ['M1f the fresh page kept in a local, not in the caller\'s session', 'Object.assign(o.session, await o.open());', 'await o.open();', 'G2'],
];
for (const [name, from, to, killer] of mutants) {
  test(`M1 ${name} is caught by ${killer}`, async () => {
    assert.equal(SRC.split(from).length - 1, 1, `mutation anchor not unique/present: ${from.slice(0, 40)}`);
    writeFileSync(COPY, SRC.replace(from, () => to));
    try {
      const m = await import(`${COPY.href}?${Date.now()}`) as typeof import('../qa/e2e/_stall.ts');
      let caught = false;
      const hang = new Promise<void>(r => setTimeout(() => { caught = true; r(); }, 4000)); /* a mutant that never settles is a defect noticed */
      const scenario = (async () => {
        if (killer === 'G2') { const s = mk([], 'p1'); const r = await m.guardedSweep({ session: s, routes: ['/a', '/b'], open: async () => mk([], 'p2'), step: async (p, route) => (route === '/b' && p === 'p1' ? never() : `${p}${route}`), stallMs: 40 }); caught = JSON.stringify(r.results) !== JSON.stringify([['/a', 'p1/a'], ['/b', 'p2/b']]); }
        if (killer === 'G3') { try { await m.guardedSweep({ session: mk([], 'p1'), routes: ['/bad'], open: async () => mk([], 'p2'), step: async () => never(), stallMs: 30 }); caught = true; } catch { caught = false; } }
        if (killer === 'G4') { let opened = 0; try { await m.guardedSweep({ session: mk([], 'p1'), routes: ['/b'], open: async () => { opened++; return mk([], 'p2'); }, step: async () => { throw new Error('REAL'); }, stallMs: 50 }); caught = true; } catch (e) { caught = opened > 0 || !/REAL/.test(String(e)); } }
        if (killer === 'G5') { const t0 = Date.now(); const s = { page: 'p1', close: () => never() as Promise<void> }; const p = m.guardedSweep({ session: s, routes: ['/a'], open: async () => mk([], 'p2'), step: async (pg) => (pg === 'p1' ? never() : 'ok'), stallMs: 30 }); const done = await Promise.race([p.then(() => true), new Promise<boolean>(r => setTimeout(() => r(false), 12_000))]); caught = !done || Date.now() - t0 > 11_000; }
        if (killer === 'G6') { let n = 0; const h = () => { n++; }; process.on('unhandledRejection', h); await m.stallGuard(20, () => new Promise<string>((_, rej) => setTimeout(() => rej(new Error('late')), 60))); await new Promise(r => setTimeout(r, 150)); process.off('unhandledRejection', h); caught = n > 0; }
      })().catch(() => { caught = true; });
      await Promise.race([scenario, hang]);
      assert.ok(caught, `${name}: no test noticed`);
    } finally { rmSync(COPY, { force: true }); }
  });
}
