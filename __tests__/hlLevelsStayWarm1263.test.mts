/* QA: fix/hl-levels-stay-warm (d033d33cc; #1263, PM 2026-12-24): THE LIQUIDATION BANDS STAY WARM WITHOUT A VISITOR, AND THE "NOT AVAILABLE" LINE LEAVES AFTER 6 SECONDS.
 * Expected values come from Dev's written rules (the PR text and the file headers), never read back from the code under test:
 *   I1  WARM START: /api/market/ingest (POST, cron secret) calls hlSnapshot() right after the auth check, BEFORE the feeds, not awaited, only with NEXT_PUBLIC_APP_ENV=prod; never on a refused request
 *   I2  A FAILING SWEEP NEVER BREAKS THE INGEST: hlSnapshot throwing at once, or never settling (a call that WAS awaited would hang): the ingest answers 200 and writes its feed rows
 *   S1  THE REAL lib/hlSweep.ts + the REAL /api/hl-levels over a stood-in census table and venue, with NO levels request before: after the ingest-style call the sweep runs and a later levels request answers ready:true with bands;
 *       data 14 minutes old: no new sweep; 16 minutes old: one starts
 *   S2  the sweep's three failure modes (census read error, metaAndAssetCtxs 500, fewer than half of the accounts answering): hlSnapshot() never throws, nothing is left unhandled, and the answer is "no data", not bands
 *   H1  components/HlBands.tsx, the REAL component under a small hooks runtime and a moved clock: while the levels are not ready or a read failed it asks again after RETRY_MS (15 s); after a ready answer after 60 s
 *   H2  an aborted effect leaves no timer: the layer switched off, the coin changed, the component removed: no further request, and a late answer of an aborted request starts no timer
 *   H3  the "not available" line (onUnavailable) is on for NOTICE_MS (6 s) after the layer becomes unavailable and then off; layer off then on while unavailable shows it again for 6 s; bands that arrive later clear it with no reload
 *   M   the planted defects of Dev's list, each turned red (see the end of the file)
 * WHAT THIS CANNOT PROVE: the picture of the bands on the chart, the real Hyperliquid venue, the real cron schedule (docs/INFRASTRUCTURE.md), the 12.5-minute sweep of 3,000 accounts (a few accounts here; the timing rules do not depend on the count). */
import test, { mock, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import ts from 'typescript';

register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SUPA = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder'; process.env.CRON_SECRET = 'qa-cron-secret-1263';
const cronAuth = await import('../lib/cronAuth.ts');
const { T } = await import('../lib/tables.ts');

const transpile = (src: string) => ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
const runModule = (src: string, mocks: Record<string, unknown>) => {
  const m: { exports: Record<string, unknown> } = { exports: {} };
  new Function('exports', 'module', 'require', transpile(src))(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`unexpected import: ${id}`); });
  return m.exports;
};

/* ═════════════ I: the ingest route ═════════════ */
type Log = string[];
function loadIngest(src: string, log: Log, hl: () => unknown) {
  const feed = { key: 'qa-feed', health: 'qa:feed', fetchLive: async () => { log.push('feed'); return { payload: { a: 1 }, source: 'qa', ok: 3, total: 3, stopped: false }; } };
  return runModule(src, {
    'next/server': { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ body, status: init?.status ?? 200 }) } },
    '@/lib/cronAuth': cronAuth,
    '@/lib/apiHealth': { recordApiHealth: async () => { log.push('health'); } },
    '@/lib/marketFeeds': { MARKET_FEEDS: [feed], checkSampling: () => ({ ok: true, detail: 'qa' }) },
    '@/lib/marketSnapshot': { writeSnapshot: async () => { log.push('write'); }, readSnapshotChecked: async () => null, mergeCoverage: (_p: unknown, n: unknown) => ({ payload: n, kept: [] }) },
    '@/lib/dryPowderAnalysis': { ensureDryPowderAnalysis: async () => {} },
    '@/lib/dryPowderSeries': { ensureDryPowderNumbers: async () => {} },
    '@/lib/hlSweep': { hlSnapshot: () => { log.push('hl'); return hl(); } },
  }) as { POST: (req: Request) => Promise<{ status: number; body: Record<string, unknown> }> };
}
const post = (route: ReturnType<typeof loadIngest>, secret: string | null) => route.POST(new Request('http://x/api/market/ingest', { method: 'POST', headers: secret ? { 'x-cron-secret': secret } : {} }));
const withEnv = async <T,>(env: string | undefined, fn: () => Promise<T>): Promise<T> => {
  const saved = process.env.NEXT_PUBLIC_APP_ENV;
  if (env === undefined) delete process.env.NEXT_PUBLIC_APP_ENV; else process.env.NEXT_PUBLIC_APP_ENV = env;
  try { return await fn(); } finally { if (saved === undefined) delete process.env.NEXT_PUBLIC_APP_ENV; else process.env.NEXT_PUBLIC_APP_ENV = saved; }
};
const INGEST = read('app/api/market/ingest/route.ts');
const SECRET = process.env.CRON_SECRET!;

test('I1. warm start: on production the ingest calls hlSnapshot() once, right after the auth check and before the feeds; not on any other environment; never on a refused request', async () => {
  const log: Log = []; const route = loadIngest(INGEST, log, () => null);
  const ans = await withEnv('prod', () => post(route, SECRET));
  assert.equal(ans.status, 200); assert.deepEqual(log.filter((x) => x === 'hl'), ['hl'], 'hlSnapshot was not called exactly once');
  assert.ok(log.indexOf('hl') < log.indexOf('feed'), `hlSnapshot is called after the feeds started (${log.join(' > ')})`);
  assert.ok(log.includes('write'), 'the feed row was not written');
  for (const env of ['dev', 'qa', 'staging', undefined, '', 'production']) {
    const l: Log = []; const r = loadIngest(INGEST, l, () => null);
    const a = await withEnv(env, () => post(r, SECRET));
    assert.equal(a.status, 200, String(env)); assert.ok(!l.includes('hl'), `hlSnapshot was called with NEXT_PUBLIC_APP_ENV=${JSON.stringify(env)}`);
  }
  for (const secret of [null, 'wrong-secret', SECRET + 'x']) {
    const l: Log = []; const r = loadIngest(INGEST, l, () => null);
    const a = await withEnv('prod', () => post(r, secret));
    assert.equal(a.status, 401, String(secret)); assert.deepEqual(l, [], `a refused request (${String(secret)}) started something`);
  }
});

test('I2. a failing sweep never breaks the ingest: hlSnapshot throwing, or never settling (it is not awaited): the ingest answers 200 and writes its rows', async () => {
  const log: Log = []; const thrower = loadIngest(INGEST, log, () => { throw new Error('boom'); });
  const a = await withEnv('prod', () => post(thrower, SECRET));
  assert.equal(a.status, 200); assert.ok(log.includes('write'), 'the feed row was not written after hlSnapshot threw'); assert.ok(log.includes('health'));
  const log2: Log = []; const hanging = loadIngest(INGEST, log2, () => new Promise(() => {}));
  const raced = await Promise.race([withEnv('prod', () => post(hanging, SECRET)), new Promise<'HUNG'>((r) => setTimeout(() => r('HUNG'), 3000))]);
  assert.notEqual(raced, 'HUNG', 'the ingest waited for hlSnapshot: it must not be awaited'); assert.equal((raced as { status: number }).status, 200); assert.ok(log2.includes('write'));
});

/* ═════════════ S: the real sweep and the real levels route ═════════════ */
const world = { census: [] as string[], censusError: false, metaError: false, failing: new Set<string>(), calls: 0, meta: 0, levelsRequests: 0 };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin === SUPA && url.pathname === `/rest/v1/${T.hl_census}`) return world.censusError ? json(500, { message: 'census read failed' }) : json(200, world.census.map((address) => ({ address })));
  if (url.origin === 'https://api.hyperliquid.xyz' && url.pathname === '/info') {
    const body = JSON.parse(await req.text()) as { type: string; user?: string };
    if (body.type === 'metaAndAssetCtxs') { world.meta++; return world.metaError ? json(500, { error: 'meta down' }) : json(200, [{ universe: [{ name: 'BTC' }] }, [{ markPx: '100000' }]]); }
    if (body.type === 'clearinghouseState') {
      world.calls++;
      if (world.failing.has(body.user!)) return json(500, { error: 'boom' });
      const n = Number(body.user!.slice(-4));
      return json(200, { assetPositions: [{ position: { coin: 'BTC', szi: '1', positionValue: String(1000 * (n + 1)), liquidationPx: String(98000 - n * 20) } }] });
    }
  }
  throw new Error(`stray request ${req.method} ${req.url}`);
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; });
const addr = (n: number) => `0x${'0'.repeat(36)}${String(n).padStart(4, '0')}`;
const realNow = Date.now; let offset = 0; Date.now = () => realNow() + offset; after(() => { Date.now = realNow; });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const unhandled: unknown[] = []; process.on('unhandledRejection', (e) => { unhandled.push(e); });
process.env.NEXT_PUBLIC_APP_ENV = 'prod';
type Hl = { hlSnapshot: () => { at: number; accounts: number } | null };
let inst = 0; const fresh = async () => (await import(`../lib/hlSweep.ts?x=${inst++}`)) as Hl;
const quiet = async (before: number, n: number) => { for (let i = 0; i < 120 && world.calls - before < n; i++) await sleep(100); await sleep(2200); };

test('S1. the REAL sweep and the REAL levels route: a sweep started by the ingest call alone (no levels request before) makes a later levels request ready; 14 minutes old starts nothing, 16 minutes old starts one', { timeout: 120_000 }, async () => {
  world.census = Array.from({ length: 6 }, (_v, i) => addr(i + 1)); world.failing = new Set(); world.censusError = false; world.metaError = false;
  const { GET } = await import('../app/api/hl-levels/route.ts') as { GET: (req: Request) => Promise<Response> };
  const { hlSnapshot } = await import('../lib/hlSweep.ts') as Hl;   /* the route imports this same file: one module, one state */
  const ask = async () => (await GET(new Request('http://x/api/hl-levels?coin=BTC&tf=1h', { headers: { 'cf-connecting-ip': `203.0.113.${(inst++ % 200) + 1}` } }))).json() as Promise<{ ready: boolean; bands: unknown[] }>;
  world.levelsRequests = 0;
  /* THE INGEST'S CALL, with nobody on the site: the first thing that touches the sweep is hlSnapshot() */
  const calls0 = world.calls; hlSnapshot(); await quiet(calls0, 6);
  assert.equal(world.meta, 1, 'the ingest call did not start a sweep'); assert.equal(world.calls - calls0, 6, 'the sweep did not ask every tracked account');
  const first = await ask(); assert.equal(first.ready, true, 'a levels request after the warm start is not ready'); assert.ok(first.bands.length > 0, 'ready with no bands');
  /* the data is 14 minutes old: the ingest call must NOT start another sweep */
  offset += 14 * 60_000; const m1 = world.meta; hlSnapshot(); await sleep(400); assert.equal(world.meta, m1, 'a sweep started on data 14 minutes old');
  /* 16 minutes old (2 more minutes): one starts, once, however many calls come while it runs */
  offset += 2 * 60_000; const c2 = world.calls; hlSnapshot(); hlSnapshot(); hlSnapshot(); await quiet(c2, 6);
  assert.equal(world.meta, m1 + 1, `a sweep on data 16 minutes old: expected one start, got ${world.meta - m1}`);
});

test('S2. the sweep\'s failure modes never throw into the caller and leave nothing unhandled: census read error, metaAndAssetCtxs 500, fewer than half of the accounts answering', { timeout: 120_000 }, async () => {
  const modes: Array<[string, () => void, boolean]> = [
    ['census read error', () => { world.censusError = true; world.metaError = false; world.failing = new Set(); }, true],
    ['metaAndAssetCtxs 500', () => { world.censusError = false; world.metaError = true; world.failing = new Set(); }, true],
    ['fewer than half answer', () => { world.censusError = false; world.metaError = false; world.failing = new Set(world.census.slice(0, 4)); }, true],
  ];
  const before = unhandled.length;
  for (const [name, set, none] of modes) {
    world.census = Array.from({ length: 6 }, (_v, i) => addr(i + 1)); set();
    const m = await fresh(); const c = world.calls;
    let threw = false; try { m.hlSnapshot(); } catch { threw = true; }
    assert.equal(threw, false, `${name}: hlSnapshot() threw into its caller`);
    await sleep(name === 'fewer than half answer' ? 4200 : 600); void c;
    let again = false; try { const s = m.hlSnapshot(); again = s === null; } catch { threw = true; }
    assert.equal(threw, false, `${name}: the second call threw`); assert.equal(again === none, true, `${name}: a failed first sweep must leave no snapshot`);
  }
  assert.equal(unhandled.length, before, `a rejection was left unhandled: ${String(unhandled.slice(before)[0])}`);
});

/* ═════════════ H: the real HlBands under a small hooks runtime and a moved clock ═════════════ */
type Slot = { k: 'state'; v: unknown } | { k: 'ref'; v: { current: unknown } } | { k: 'effect'; deps?: unknown[]; cleanup?: () => void };
let CUR: { hooks: ReturnType<typeof makeHooks> } | null = null;
function makeHooks(inst: { slots: Slot[]; idx: number; effects: Array<{ k: number; fn: () => void | (() => void); deps?: unknown[] }>; rerender: () => void; rendering: () => boolean; markDirty: () => void }) {
  return {
    useState(init: unknown) { const k = inst.idx++; if (!inst.slots[k]) inst.slots[k] = { k: 'state', v: typeof init === 'function' ? (init as () => unknown)() : init }; const s = inst.slots[k] as { v: unknown };
      return [s.v, (n: unknown) => { const nv = typeof n === 'function' ? (n as (p: unknown) => unknown)(s.v) : n; if (!Object.is(nv, s.v)) { s.v = nv; if (inst.rendering()) inst.markDirty(); else inst.rerender(); } }]; },
    useRef(init: unknown) { const k = inst.idx++; if (!inst.slots[k]) inst.slots[k] = { k: 'ref', v: { current: init } }; return (inst.slots[k] as { v: unknown }).v; },
    useEffect(fn: () => void | (() => void), deps?: unknown[]) { const k = inst.idx++; const prev = inst.slots[k] as { deps?: unknown[] } | undefined;
      const changed = !prev || !deps || !prev.deps || deps.some((d, j) => !Object.is(d, prev.deps![j]));
      if (!prev) inst.slots[k] = { k: 'effect', deps }; if (changed) inst.effects.push({ k, fn, deps }); },
  };
}
function mountComponent(Comp: (p: Record<string, unknown>) => unknown, first: Record<string, unknown>) {
  const inst = { slots: [] as Slot[], idx: 0, effects: [] as Array<{ k: number; fn: () => void | (() => void); deps?: unknown[] }>, rerender: () => {}, rendering: () => rendering, markDirty: () => { dirty = true; } };
  let props = first, rendering = false, dirty = false, gone = false;
  const hooks = makeHooks(inst);
  const render = () => {
    if (gone) return; rendering = true;
    try { do { dirty = false; inst.idx = 0; inst.effects = []; CUR = { hooks }; Comp(props); CUR = null;
      for (const e of inst.effects) { const slot = inst.slots[e.k] as { cleanup?: () => void; deps?: unknown[] }; slot.cleanup?.(); slot.cleanup = undefined; slot.deps = e.deps; const c = e.fn(); if (typeof c === 'function') slot.cleanup = c; }
    } while (dirty); } finally { rendering = false; CUR = null; }
  };
  inst.rerender = render; render();
  return { setProps(p: Record<string, unknown>) { props = { ...props, ...p }; render(); }, unmount() { gone = true; for (const s of inst.slots) if (s.k === 'effect') s.cleanup?.(); } };
}
const HLSRC = read('components/HlBands.tsx');
const loadBands = (src: string, onUnavailable: (on: boolean) => void) => {
  const exp = runModule(src, {
    'react': { useState: (i: unknown) => CUR!.hooks.useState(i), useRef: (i: unknown) => CUR!.hooks.useRef(i), useEffect: (f: () => void, d?: unknown[]) => CUR!.hooks.useEffect(f, d) },
    'react/jsx-runtime': { jsx: () => null, jsxs: () => null, Fragment: 'fragment' },
    '@/lib/hlLevels': { fmtHlUsd: (n: number) => String(n), hlStepOf: () => 1 },
  }) as { default: (p: Record<string, unknown>) => unknown };
  return { Comp: exp.default, props: (over: Record<string, unknown> = {}) => ({ chartRef: { current: null }, ready: true, coin: 'btc', tf: '1h', show: true, onUnavailable, ...over }) };
};
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

type Answer = { ready: boolean; fail?: boolean };
async function scenario(src: string, answers: Answer[], body: (h: { mount: ReturnType<typeof mountComponent>; asks: number[]; notices: Array<[number, boolean]>; at: () => number; tick: (ms: number) => Promise<void>; props: (o?: Record<string, unknown>) => Record<string, unknown> }) => Promise<void>) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const t0 = 1_000_000, asks: number[] = [], notices: Array<[number, boolean]> = []; let n = 0;
  const savedFetch = globalThis.fetch; const timeNow = () => Date.now() - t0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    asks.push(timeNow()); const a = answers[Math.min(n++, answers.length - 1)]; const sig = init?.signal;
    await Promise.resolve();
    if (sig?.aborted) throw new DOMException('aborted', 'AbortError');
    if (a.fail) return { ok: false, status: 500, json: async () => ({}) } as unknown as Response;
    return { ok: true, status: 200, json: async () => ({ ready: a.ready, bands: a.ready ? [{ side: 'long', lo: 90000, hi: 90500, usd: 1e6, n: 1 }] : [] }) } as unknown as Response;
  }) as typeof fetch;
  try {
    const { Comp, props } = loadBands(src, (on) => notices.push([timeNow(), on]));
    const mount = mountComponent(Comp as never, props());
    const tick = async (ms: number) => { await flush(); mock.timers.tick(ms); await flush(); };
    await body({ mount, asks, notices, at: timeNow, tick, props });
    mount.unmount();
  } finally { globalThis.fetch = savedFetch; mock.timers.reset(); }
}
const near = (a: number, b: number) => Math.abs(a - b) <= 1;

test('H1. not ready or a failed read: asked again after 15 s; after a ready answer after 60 s', async () => {
  await scenario(HLSRC, [{ ready: false }, { ready: false, fail: true }, { ready: false }, { ready: true }, { ready: true }], async ({ asks, tick }) => {
    await flush(); assert.equal(asks.length, 1, 'the first ask is made on mount');
    await tick(14_999); assert.equal(asks.length, 1, 'asked again BEFORE 15 s'); await tick(1); assert.equal(asks.length, 2, 'not asked again at 15 s after a not-ready answer');
    await tick(15_000); assert.equal(asks.length, 3, 'a failed read (500) is not asked again after 15 s');
    await tick(15_000); assert.equal(asks.length, 4, 'not asked again at 15 s after the third answer (not ready)');
    /* the 4th answer is READY: the next ask comes after 60 s, not 15 */
    await tick(15_000); assert.equal(asks.length, 4, 'after a ready answer it asked again at 15 s'); await tick(44_999); assert.equal(asks.length, 4, 'asked again before 60 s after a ready answer'); await tick(1); assert.equal(asks.length, 5, 'not asked again at 60 s after a ready answer');
    assert.deepEqual(asks.map((x) => Math.round(x / 1000)), [0, 15, 30, 45, 105], `the ask times (s): ${asks.map((x) => Math.round(x / 1000)).join(', ')}`);
  });
});

test('H2. an aborted effect leaves no timer: layer off, coin changed, component removed; a late answer of an aborted request starts none', async () => {
  await scenario(HLSRC, [{ ready: false }], async ({ mount, asks, tick, props }) => {
    await flush(); assert.equal(asks.length, 1);
    mount.setProps(props({ show: false })); await tick(120_000); assert.equal(asks.length, 1, 'the layer is off and it still asked');
    mount.setProps(props({ show: true })); await flush(); assert.equal(asks.length, 2, 'the layer on again did not ask at once'); await tick(15_000); assert.equal(asks.length, 3);
    mount.setProps(props({ coin: 'eth' })); await flush(); assert.equal(asks.length, 4, 'a coin change did not ask at once for the new coin');
    const before = asks.length; await tick(15_000); assert.equal(asks.length, before + 1, 'after a coin change the old coin\'s timer ran as well (two asks in one slot)');
    mount.unmount(); const after1 = asks.length; await tick(300_000); assert.equal(asks.length, after1, 'a removed component still asked');
  });
  /* a late answer of an aborted request: the request is in flight when the layer goes off; its answer must start no timer */
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const savedFetch = globalThis.fetch; let count = 0; let release: (() => void) | null = null;
  globalThis.fetch = (async () => { count++; await new Promise<void>((r) => { release = r; }); return { ok: true, status: 200, json: async () => ({ ready: false, bands: [] }) } as unknown as Response; }) as typeof fetch;
  try {
    const { Comp, props } = loadBands(HLSRC, () => {}); const mount = mountComponent(Comp as never, props());
    await flush(); assert.equal(count, 1); mount.setProps(props({ show: false })); await flush(); release!(); await flush();
    mock.timers.tick(120_000); await flush(); assert.equal(count, 1, 'the late answer of an aborted request started a timer'); mount.unmount();
  } finally { globalThis.fetch = savedFetch; mock.timers.reset(); }
});

test('H3. the "not available" line is on for 6 s after the layer becomes unavailable, then off; layer off then on shows it again for 6 s; bands that arrive later clear it with no reload', async () => {
  await scenario(HLSRC, [{ ready: false }, { ready: false }, { ready: false }, { ready: false }, { ready: true }], async ({ mount, notices, tick, props, at }) => {
    await flush();
    assert.deepEqual(notices.filter(([, on]) => on).map(([t]) => Math.round(t / 1000)), [0], 'the line did not come on once, at the first not-ready answer');
    /* the layer goes off 2 s into the showing and on again at once: a FRESH 6 s, so the line ends at 8 s, not at 6 s */
    await tick(2_000); const n1 = notices.length; mount.setProps(props({ show: false })); await flush(); assert.equal(notices.at(-1)![1], false, 'switching the layer off left the line on'); mount.setProps(props({ show: true })); await flush();
    const reshown = notices.slice(n1).filter(([, on]) => on); assert.equal(reshown.length, 1, 'switching the layer off and on within the 6 s did not show the line again'); const t1 = reshown[0][0];
    await tick(5_999); assert.equal(notices.at(-1)![1], true, 'the second showing ended before its own 6 s (the first showing\'s timer was not reset)'); await tick(1);
    assert.equal(notices.at(-1)![1], false, 'the line is still on 6 s after it was shown again'); assert.ok(near(notices.at(-1)![0] - t1, 6_000), `the second showing lasted ${notices.at(-1)![0] - t1} ms`);
    /* later not-ready answers (the layer is still unavailable) do not switch it on again */
    await tick(20_000); assert.equal(notices.filter(([, on]) => on).length, 2, 'later not-ready answers switched the line on again');
    /* layer off then on after the line has ended, data still not ready: again for 6 s */
    const n2 = notices.length; mount.setProps(props({ show: false })); await flush(); mount.setProps(props({ show: true })); await flush();
    const again = notices.slice(n2).filter(([, on]) => on); assert.equal(again.length >= 1, true, 'switching the layer off and on after the line ended did not show it again');
    const t2 = again[0][0]; await tick(5_999); assert.equal(notices.at(-1)![1], true, 'the third showing ended before 6 s'); await tick(1); assert.equal(notices.at(-1)![1], false);
    assert.ok(at() - t2 >= 6_000, 'the third showing did not last 6 s');
    /* bands arrive (the 5th answer is ready): no new showing and no reload */
    const before = notices.filter(([, on]) => on).length; await tick(60_000);
    assert.equal(notices.filter(([, on]) => on).length, before, 'the line came on again when the bands arrived'); assert.equal(notices.at(-1)![1], false, 'the line is still on after the bands arrived');
  });
});

/* ═════════════ M: planted defects ═════════════ */
test('M1. planted defects (Dev\'s list): each one turns a test above red', async () => {
  const mutIngest = (from: string | RegExp, to: string) => { const o = INGEST.replace(from, () => to); assert.notEqual(o, INGEST, `ingest mutation did not apply: ${String(from)}`); return o; };
  const mutBands = (from: string, to: string) => { const o = HLSRC.replace(from, () => to); assert.notEqual(o, HLSRC, `HlBands mutation did not apply: ${from}`); return o; };
  const ingestRed = async (src: string): Promise<boolean> => {
    try {
      const a: Log = []; const r1 = loadIngest(src, a, () => null);
      const ans = await withEnv('prod', () => post(r1, SECRET)); if (ans.status !== 200 || !a.includes('hl') || a.indexOf('hl') > a.indexOf('feed')) return true;
      const b: Log = []; const r2 = loadIngest(src, b, () => null); await withEnv('dev', () => post(r2, SECRET)); if (b.includes('hl')) return true;
      const c: Log = []; const r3 = loadIngest(src, c, () => { throw new Error('x'); }); const a3 = await withEnv('prod', () => post(r3, SECRET)); if (a3.status !== 200 || !c.includes('write')) return true;
      const d: Log = []; const r4 = loadIngest(src, d, () => new Promise(() => {}));
      const raced = await Promise.race([withEnv('prod', () => post(r4, SECRET)), new Promise<'HUNG'>((r) => setTimeout(() => r('HUNG'), 600))]); if (raced === 'HUNG') return true;
      return false;
    } catch { return true; }
  };
  for (const [name, src] of [
    ['no prod check', mutIngest("if (process.env.NEXT_PUBLIC_APP_ENV === 'prod') { try { hlSnapshot(); } catch { /* the ingest never fails because of the bands */ } }", 'try { hlSnapshot(); } catch { /* the ingest never fails because of the bands */ }')],
    ['awaited call', mutIngest("try { hlSnapshot(); }", 'try { await hlSnapshot(); }')],
    ['call outside the try', mutIngest("{ try { hlSnapshot(); } catch { /* the ingest never fails because of the bands */ } }", '{ hlSnapshot(); }')],
    ['called after the feeds', mutIngest(/\n  if \(process\.env\.NEXT_PUBLIC_APP_ENV === 'prod'\) \{ try \{ hlSnapshot\(\); \} catch \{[^\n]*\n/, '\n').replace('  await recordApiHealth(health);', "  await recordApiHealth(health);\n  if (process.env.NEXT_PUBLIC_APP_ENV === 'prod') { try { hlSnapshot(); } catch { /* x */ } }")],
  ] as const) assert.equal(await ingestRed(src), true, `NOT caught: ingest ${name}`);
  const hRed = async (src: string, which: 'H1' | 'H2' | 'H3'): Promise<boolean> => {
    try {
      if (which === 'H1') { let bad = false; await scenario(src, [{ ready: false }, { ready: false }, { ready: true }, { ready: true }], async ({ asks, tick }) => { await flush(); await tick(15_000); if (asks.length !== 2) bad = true; await tick(15_000); await tick(15_000); if (asks.length !== 3) bad = true; await tick(44_000); if (asks.length !== 3) bad = true; await tick(1_000); if (asks.length !== 4) bad = true; }); return bad; }
      if (which === 'H3') { let bad = false; await scenario(src, [{ ready: false }], async ({ notices, tick, mount, props }) => { await flush(); await tick(2_000); const n = notices.length; mount.setProps(props({ show: false })); await flush(); mount.setProps(props({ show: true })); await flush(); if (!notices.slice(n).some(([, on]) => on)) bad = true; await tick(5_999); if (notices.at(-1)![1] !== true) bad = true; await tick(2_000); if (notices.at(-1)![1] !== false) bad = true; }); return bad; }
      let bad = false; await scenario(src, [{ ready: false }], async ({ asks, tick, mount }) => { await flush(); mount.unmount(); const k = asks.length; await tick(300_000); if (asks.length !== k) bad = true; }); return bad;
    } catch { return true; }
  };
  assert.equal(await hRed(mutBands('const RETRY_MS = 15_000;', 'const RETRY_MS = 60_000;'), 'H1'), true, 'NOT caught: RETRY_MS 60 s');
  assert.equal(await hRed(mutBands('const NOTICE_MS = 6_000;', 'const NOTICE_MS = 600_000_000;'), 'H3'), true, 'NOT caught: NOTICE_MS never ends');
  assert.equal(await hRed(mutBands("if (!unavailable) { setNoticeOn(false); return; }", "if (!unavailable) { return; }"), 'H3'), true, 'NOT caught: notice not reset when the layer goes off');
  assert.equal(await hRed(mutBands('return () => { ctl.abort(); if (timer) clearTimeout(timer); };', 'return () => { ctl.abort(); };'), 'H2'), true, 'NOT caught: the aborted effect leaves its timer');
  assert.equal(await hRed(mutBands('ok ? POLL_MS : RETRY_MS', 'RETRY_MS'), 'H1'), true, 'NOT caught: a ready answer asked again after 15 s');
  /* CONTROL: the unmutated files pass the same probes */
  assert.equal(await ingestRed(INGEST), false, 'CONTROL: the real ingest fails the probes'); for (const w of ['H1', 'H2', 'H3'] as const) assert.equal(await hRed(HLSRC, w), false, `CONTROL: the real HlBands fails probe ${w}`);
});
