import test, { mock, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import ts from 'typescript';

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));


const SUPA = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder'; process.env.CRON_SECRET = 'qa-cron-secret-1263';
const { T } = await import('../lib/tables.ts');

const world = { census: [] as string[], censusError: false, metaError: false, failing: new Set<string>(), timingOut: new Set<string>(), breaking: new Set<string>(), failStatus: 500, censusReads: 0, calls: 0, meta: 0, levelsRequests: 0 };
const venue = { requests: [] as Array<{ type: string; headers: Record<string, unknown>; agent: unknown; signal: unknown; len: number; declared: unknown }>, destroyed: [] as unknown[], uncaught: [] as unknown[] };
/* an 'error' event with no listener would be an uncaught exception that kills the server: the stand-in records it instead of throwing */
const emitSafe = (em: { emit: (n: string, e: Error) => boolean }, e: Error) => { try { em.emit('error', e); } catch (x) { venue.uncaught.push(x); } };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin === SUPA && url.pathname === `/rest/v1/${T.hl_census}`) { world.censusReads++; } if (url.origin === SUPA && url.pathname === `/rest/v1/${T.hl_census}`) return world.censusError ? json(500, { message: 'census read failed' }) : json(200, world.census.map((address) => ({ address })));
  throw new Error(`stray fetch ${req.method} ${req.url} (the venue goes through node:https)`);
}) as typeof fetch;
const https = (await import('node:https')).default;
const { EventEmitter } = await import('node:events');
const { HL_INFO_URL } = await import('../lib/hyperliquid.ts');
const realRequest = https.request, realAgentDestroy = https.Agent.prototype.destroy;
https.Agent.prototype.destroy = function (this: unknown) { venue.destroyed.push(this); return (realAgentDestroy as () => void).call(this); };
(https as { request: unknown }).request = ((url: string | URL, opts: { method?: string; agent?: unknown; headers?: Record<string, unknown>; signal?: unknown }, cb: (res: unknown) => void) => {
  if (String(url) !== HL_INFO_URL) throw new Error(`stray https request ${String(url)}`);
  const req = new EventEmitter() as InstanceType<typeof EventEmitter> & { end: (d: string) => void; destroy: () => void };
  req.destroy = () => {};
  req.end = (data: string) => {
    const body = JSON.parse(data) as { type: string; user?: string };
    venue.requests.push({ type: body.type, headers: { ...(opts.headers ?? {}) }, agent: opts.agent, signal: opts.signal, len: Buffer.byteLength(data), declared: opts.headers?.['content-length'] });
    setImmediate(() => {
      let status = 200; let payload: unknown;
      if (body.type === 'metaAndAssetCtxs') { world.meta++; if (world.metaError) status = 500; payload = [{ universe: [{ name: 'BTC' }] }, [{ markPx: '100000' }]]; }
      else if (body.type === 'clearinghouseState') {
        world.calls++;
        if (world.timingOut.has(body.user!)) { emitSafe(req, Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })); return; }
        if (world.failing.has(body.user!)) status = world.failStatus;
        const n = Number(body.user!.slice(-4));
        payload = { assetPositions: [{ position: { coin: 'BTC', szi: '1', positionValue: String(1000 * (n + 1)), liquidationPx: String(98000 - n * 20) } }] };
      } else { req.emit('error', new Error(`stray venue request ${body.type}`)); return; }
      const res = new EventEmitter() as InstanceType<typeof EventEmitter> & { statusCode: number };
      res.statusCode = status; cb(res);
      const text = JSON.stringify(payload);
      if (body.type === 'clearinghouseState' && world.breaking.has(body.user!)) { res.emit('data', Buffer.from(text.slice(0, 12))); emitSafe(res, new Error('socket hang up')); return; }
      res.emit('data', Buffer.from(text.slice(0, Math.ceil(text.length / 2)))); res.emit('data', Buffer.from(text.slice(Math.ceil(text.length / 2)))); res.emit('end');
    });
  };
  return req;
}) as never;
after(() => { globalThis.fetch = realFetch; (https as { request: unknown }).request = realRequest; https.Agent.prototype.destroy = realAgentDestroy; });
const addr = (n: number) => `0x${'0'.repeat(36)}${String(n).padStart(4, '0')}`;
const realNow = Date.now; let offset = 0; Date.now = () => realNow() + offset; after(() => { Date.now = realNow; });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unhandled: unknown[] = []; process.on('unhandledRejection', (e) => { unhandled.push(e); });
process.env.NEXT_PUBLIC_APP_ENV = 'prod';
type Hl = { hlSnapshot: () => { at: number; accounts: number; positions: unknown[] } | null };
let inst = 0; const fresh = async () => (await import(`../lib/hlSweep.ts?x=${inst++}`)) as Hl;
/* wait until every account was asked, then past the last batch's one second and the sweep's own end */
const quiet = async (before: number, n: number) => { for (let i = 0; i < 150 && world.calls - before < n; i++) await sleep(100); await sleep(2300); };
const reset = () => { world.census = Array.from({ length: 6 }, (_v, i) => addr(i + 1)); world.failing = new Set(); world.timingOut = new Set(); world.breaking = new Set(); world.censusError = false; world.metaError = false; world.failStatus = 500; venue.requests.length = 0; venue.destroyed.length = 0; venue.uncaught.length = 0; };

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const MIN = 60_000;

/* ═════════════ QA: #3556, THE SWEEP STOPS WHEN THE VENUE LIMITS US (PM 2026-12-25); expected values are the PR's "What QA asserts", never read back from the code ═════════════
 *   A  every account request answers 429: the sweep sends no more than about 24 account requests (20 plus the batch in flight) and ends
 *   B  after that stop, WITH a snapshot: nothing starts for 15 minutes (14 minutes after the stop: none), one starts after (16 minutes: exactly one); the old snapshot is still served, not replaced, not dropped
 *   C  after the stop with NO snapshot the waits are 2, then 5, then 15 minutes
 *   D  a good answer between misses ends the run of misses: 40 accounts, 16 misses, a good one, 16 misses, a good one: all 40 are asked
 *   E  a failing first request (metaAndAssetCtxs) or a failing census read also holds 15 minutes (with a snapshot)
 * NOT TESTABLE FROM OUTSIDE, said on the PR: "a good sweep resets the waits to 2" (missesWithoutSnap = 0): a good sweep makes a snapshot and with a snapshot the wait is always 15, so the counter is never read again.
 * The levels route and the ingest tick call the same hlSnapshot(): the hold is asked through it (that the ingest calls it is pinned in hlLevelsStayWarm1263 I1, the route in S1). */
type Snap = { at: number; accounts: number; positions: unknown[] };
const loadReal = async () => (await import(`../lib/hlSweep.ts?x=${inst++}`)) as Hl;
const setup = (n: number) => { reset(); world.census = Array.from({ length: n }, (_v, i) => addr(i + 1)); };
/* until no account and no meta request came for 2.6 s: every sweep, stopped or whole, has ended (a batch is one second) */
const settle = async () => { for (let i = 0; i < 80; i++) { const c = world.calls, m = world.meta; await sleep(2600); if (world.calls === c && world.meta === m) return; } };
/* three calls at once (a levels request and two ingest ticks): what they started, counted after everything ended */
async function ask3(m: Hl) {
  const c = world.calls, mt = world.meta, cr = world.censusReads; let snap: Snap | null = null;
  for (let i = 0; i < 3; i++) m.hlSnapshot();
  await settle();
  snap = m.hlSnapshot();   /* read after everything ended (inside a hold this starts nothing) */
  return { calls: world.calls - c, meta: world.meta - mt, census: world.censusReads - cr, snap };
}
const goodSweep = async (m: Hl, n: number, bad: string[], label: string) => {
  offset += 60 * MIN; const r = await ask3(m);
  if (!r.snap || r.snap.accounts !== n) { bad.push(`${label}: the good sweep over ${n} accounts made no snapshot of ${n} (got ${r.snap ? r.snap.accounts : 'none'}): the probe cannot go on`); return null; }
  return r.snap;
};

async function stopProblems(load: () => Promise<Hl>, parts: string[]): Promise<string[]> {
  const bad: string[] = []; const on = (p: string) => parts.includes(p);
  /* A: every account answers 429, no snapshot yet */
  if (on('A')) {
    setup(40); world.failing = new Set(world.census); world.failStatus = 429;
    const m = await load(); offset += 60 * MIN; const a = await ask3(m);
    if (a.calls < 20 || a.calls > 24) bad.push(`A: every account answers 429: ${a.calls} account requests were sent over 40 accounts, expected the sweep to stop after about 20 (at most 24)`);
    if (a.meta !== 1) bad.push(`A: expected one sweep, ${a.meta} started`);
  }
  /* B: the stop with a snapshot holds 15 minutes, the old snapshot stays */
  if (on('B')) {
    setup(24); const m = await load(); const snap0 = await goodSweep(m, 24, bad, 'B');
    if (snap0) {
      world.failing = new Set(world.census); world.failStatus = 429; offset += 23 * MIN;
      const b1 = await ask3(m);
      if (b1.meta !== 1 || b1.calls < 20 || b1.calls > 24) bad.push(`B: a stale snapshot, every account 429: expected one sweep of about 20 requests, got ${b1.meta} sweeps and ${b1.calls} requests`);
      if (!b1.snap || b1.snap.at !== snap0.at || b1.snap.accounts !== 24 || b1.snap.positions.length !== snap0.positions.length) bad.push('B: after the stop the old snapshot was replaced or dropped');
      offset += 14 * MIN; const b2 = await ask3(m);
      if (b2.meta !== 0 || b2.calls !== 0) bad.push(`B: 14 minutes after the stop ${b2.meta} sweep(s) and ${b2.calls} account requests started (the hold is 15 minutes)`);
      offset += 2 * MIN; const b3 = await ask3(m);
      if (b3.meta !== 1) bad.push(`B: 16 minutes after the stop expected exactly one sweep, got ${b3.meta}`);
      if (!b3.snap || b3.snap.at !== snap0.at) bad.push('B: the snapshot changed although every sweep was stopped');
    }
  }
  /* C: no snapshot: the waits are 2, 5, 15 minutes (steps: how many of them to walk) */
  if (on('C1') || on('C2') || on('C3')) {
    setup(24); world.failing = new Set(world.census); world.failStatus = 429;
    const m = await load(); offset += 60 * MIN; const c0 = await ask3(m);
    if (c0.meta !== 1) bad.push(`C: the first sweep with no snapshot did not start (${c0.meta})`);
    const ladder = [2, 5, 15].slice(0, on('C3') ? 3 : on('C2') ? 2 : 1);
    for (const w of ladder) {
      offset += w * MIN - 10_000; const before = await ask3(m);
      if (before.meta !== 0) bad.push(`C: 10 seconds before the ${w}-minute wait ended a sweep started`);
      offset += 20_000; const after_ = await ask3(m);
      if (after_.meta !== 1) bad.push(`C: 10 seconds after the ${w}-minute wait expected exactly one sweep, got ${after_.meta}`);
    }
  }
  /* D: a good answer between misses ends the run */
  if (on('D')) {
    setup(40); world.failing = new Set(world.census.filter((a) => a !== addr(17) && a !== addr(37))); world.failStatus = 429;
    const m = await load(); offset += 60 * MIN; const d = await ask3(m);
    if (d.calls !== 40) bad.push(`D: 16 misses, a good answer, 16 misses, a good answer: ${d.calls} of 40 accounts were asked, expected all 40 (a good answer ends the run of misses)`);
  }
  /* E: a failing first request, and a failing census read, hold 15 minutes (with a snapshot) */
  for (const kind of ['meta', 'census']) {
    if (!on(`E-${kind}`)) continue;
    setup(24); const m = await load(); const snap0 = await goodSweep(m, 24, bad, `E ${kind}`);
    if (!snap0) continue;
    if (kind === 'meta') { world.metaError = true; offset += 23 * MIN; } else { world.censusError = true; offset += 31 * MIN; }
    const count = (r: { meta: number; census: number }) => kind === 'meta' ? r.meta : r.census;
    const e1 = await ask3(m); if (count(e1) !== 1) bad.push(`E ${kind}: the failing ${kind === 'meta' ? 'first request' : 'census read'} was tried ${count(e1)} times, expected once`);
    offset += 14 * MIN; const e2 = await ask3(m); if (count(e2) !== 0) bad.push(`E ${kind}: 14 minutes after the failure it was tried again (${count(e2)}); the hold is 15 minutes`);
    offset += 2 * MIN; const e3 = await ask3(m); if (count(e3) !== 1) bad.push(`E ${kind}: 16 minutes after the failure expected one try, got ${count(e3)}`);
    if (!e3.snap || e3.snap.at !== snap0.at) bad.push(`E ${kind}: the old snapshot changed`);
  }
  await settle();
  return bad;
}

test('T1. every account answers 429: about 20 requests and the sweep ends (A); a good answer between misses is not stopped (D)', { timeout: 300_000 }, async () => {
  const before = unhandled.length;
  assert.deepEqual(await stopProblems(loadReal, ['A', 'D']), []);
  assert.equal(unhandled.length, before, `a rejection was left unhandled: ${String(unhandled.slice(before)[0])}`);
});
test('T2. after the stop, with a snapshot, nothing starts for 15 minutes, then one sweep; the old snapshot is served and not replaced (B)', { timeout: 300_000 }, async () => {
  assert.deepEqual(await stopProblems(loadReal, ['B']), []);
});
test('T3. after the stop with no snapshot the waits are 2, 5, 15 minutes (C)', { timeout: 400_000 }, async () => {
  assert.deepEqual(await stopProblems(loadReal, ['C3']), []);
});
test('T4. a failing first request, or a failing census read, also holds 15 minutes (E)', { timeout: 300_000 }, async () => {
  assert.deepEqual(await stopProblems(loadReal, ['E-meta', 'E-census']), []);
});

test('M3. planted defects in the stop and the hold (#3556): each turns the part named red; the unmodified file passes (CONTROL is T1-T4)', { timeout: 900_000 }, async () => {
  const sweep = read('lib/hlSweep.ts'); const made: string[] = [];
  const mutate = (from: string, to: string, name: string) => { const o = sweep.replace(from, () => to); assert.notEqual(o, sweep, `mutation did not apply: ${name}`); return o; };
  const STOP = 'if (failsInARow >= STOP_AFTER_FAILS) { holdAfterMiss(); return; }';
  const muts: Array<[string, string, string, string[]]> = [
    ['no stop at all', STOP, '/* no stop */', ['A']],
    ['stop after 8 misses', 'const STOP_AFTER_FAILS = 20;', 'const STOP_AFTER_FAILS = 8;', ['A']],
    ['stop after 40 misses', 'const STOP_AFTER_FAILS = 20;', 'const STOP_AFTER_FAILS = 40;', ['A']],
    ['the stop sets no hold', STOP, 'if (failsInARow >= STOP_AFTER_FAILS) { return; }', ['B']],
    ['the hold is 5 minutes', 'const HOLD_MS = 15 * 60 * 1000;', 'const HOLD_MS = 5 * 60 * 1000;', ['B']],
    ['the hold is 30 minutes', 'const HOLD_MS = 15 * 60 * 1000;', 'const HOLD_MS = 30 * 60 * 1000;', ['B']],
    ['the stop drops the old snapshot', STOP, 'if (failsInARow >= STOP_AFTER_FAILS) { holdAfterMiss(); snap = null; return; }', ['B']],
    ['with a snapshot the wait is the short ladder', 'if (!snap) { wait', 'if (true) { wait', ['B']],
    ['a good answer does not end the run of misses', 'failsInARow = ok === okBefore ? failsInARow + batch.length : 0;', 'failsInARow = ok === okBefore ? failsInARow + batch.length : failsInARow;', ['D']],
    ['no wait ladder (15 at once)', 'const EMPTY_HOLDS_MS = [2 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];', 'const EMPTY_HOLDS_MS = [HOLD_MS, HOLD_MS, HOLD_MS];', ['C1']],
    ['ladder starts at 1 minute', 'const EMPTY_HOLDS_MS = [2 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];', 'const EMPTY_HOLDS_MS = [1 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];', ['C1']],
    ['ladder second step is 3 minutes', 'const EMPTY_HOLDS_MS = [2 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];', 'const EMPTY_HOLDS_MS = [2 * 60 * 1000, 3 * 60 * 1000, HOLD_MS];', ['C2']],
    ['a failing first request or census read sets no hold', 'sweep().catch(() => { holdAfterMiss(); /* the next try waits */ })', 'sweep().catch(() => { /* the next try waits */ })', ['E-meta', 'E-census']],
  ];
  try {
    for (const [name, from, to, parts] of muts) {
      const file = `lib/.mut-stop-${made.length}.ts`; made.push(file); writeFileSync(new URL(`../${file}`, import.meta.url), mutate(from, to, name));
      const bad = await stopProblems(async () => (await import(`../${file}?x=${inst++}`)) as Hl, parts);
      assert.notDeepEqual(bad, [], `NOT caught: ${name}`);
    }
  } finally { for (const f of made) rmSync(new URL(`../${f}`, import.meta.url), { force: true }); }
});
