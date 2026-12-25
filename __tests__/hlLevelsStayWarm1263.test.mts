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
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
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
    '@/lib/telegramBotInfo': { refreshStoredBotInfo: () => {} },   /* #3559's daily bot-name refresh, imported by the same route (its own order is pinned in telegramBotNameSurvives I1) */
    '@/lib/marketWarm': { warmMarketReads: () => {} },   /* #3558's warm-up, imported by the same route (its own order is pinned in marketFirstAnswers I1) */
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

/* ═════════════ S: the real sweep and the real levels route, over a stood-in database and a stood-in venue ═════════════
 * THE VENUE IS STOOD IN AT node:https (#3556): the sweep sends every account request through `https.request(HL_INFO_URL, { method, agent, headers, signal }, cb)` on the default export, looked up at call time, so a test replaces `https.request`.
 * The census read stays on fetch (Supabase). The stand-in answers with IncomingMessage-like streams (statusCode, 'data', 'end'), and can time out (request 'error'), break in the middle of an answer (response 'error' after one chunk), or answer 500. */
const world = { census: [] as string[], censusError: false, metaError: false, failing: new Set<string>(), timingOut: new Set<string>(), breaking: new Set<string>(), calls: 0, meta: 0, levelsRequests: 0 };
const venue = { requests: [] as Array<{ type: string; headers: Record<string, unknown>; agent: unknown; signal: unknown; len: number; declared: unknown }>, destroyed: [] as unknown[], uncaught: [] as unknown[] };
/* an 'error' event with no listener would be an uncaught exception that kills the server: the stand-in records it instead of throwing */
const emitSafe = (em: { emit: (n: string, e: Error) => boolean }, e: Error) => { try { em.emit('error', e); } catch (x) { venue.uncaught.push(x); } };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin === SUPA && url.pathname === `/rest/v1/${T.hl_census}`) return world.censusError ? json(500, { message: 'census read failed' }) : json(200, world.census.map((address) => ({ address })));
  /* THE STORED LAST GOOD SWEEP (fix/hl-levels-survive-restart): on production the first hlSnapshot() reads lhq_hl_snapshot once before it decides on a sweep. This world has no stored row, and says so AT ONCE (an empty answer; a write is accepted). Left to the stray-fetch error below, the database client retries the read for about 7 s, the read is cut at RESTORE_TIMEOUT_MS (5 s), and the first sweep started 5 s late: the fixed waits of S2 and M2 ended before it. What is stored and restored is pinned in hlSnapshotSurvivesRestart.test.mts. */
  if (url.origin === SUPA && url.pathname === `/rest/v1/${T.hl_snapshot}`) return req.method === 'GET' ? json(200, []) : new Response(null, { status: 204 });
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
        if (world.failing.has(body.user!)) status = 500;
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
const reset = () => { world.census = Array.from({ length: 6 }, (_v, i) => addr(i + 1)); world.failing = new Set(); world.timingOut = new Set(); world.breaking = new Set(); world.censusError = false; world.metaError = false; venue.requests.length = 0; venue.destroyed.length = 0; venue.uncaught.length = 0; };

test('S1. the REAL sweep and the REAL levels route: a sweep started by the ingest call alone makes a later levels request ready; 21 minutes old starts nothing, 23 minutes old starts one; data at 44 minutes is shown, at 46 it is not', { timeout: 180_000 }, async () => {
  reset();
  const { GET } = await import('../app/api/hl-levels/route.ts') as { GET: (req: Request) => Promise<Response> };
  const { hlSnapshot } = await import('../lib/hlSweep.ts') as Hl;   /* the route imports this same file: one module, one state */
  const ask = async () => (await GET(new Request('http://x/api/hl-levels?coin=BTC&tf=1h', { headers: { 'cf-connecting-ip': `203.0.113.${(inst++ % 200) + 1}` } }))).json() as Promise<{ ready: boolean; bands: unknown[] }>;
  /* THE INGEST'S CALL, with nobody on the site: the first thing that touches the sweep is hlSnapshot() */
  const calls0 = world.calls; hlSnapshot(); await quiet(calls0, 6);
  assert.equal(world.meta, 1, 'the ingest call did not start a sweep'); assert.equal(world.calls - calls0, 6, 'the sweep did not ask every tracked account');
  const first = await ask(); assert.equal(first.ready, true, 'a levels request after the warm start is not ready'); assert.ok(first.bands.length > 0, 'ready with no bands');
  assert.deepEqual(await refreshProblems(loadReal), []);   /* 21 minutes old starts nothing, 23 minutes old starts one */
  /* THE ROUTE'S LIMIT: 45 minutes. The venue now fails every account, so no sweep can replace the snapshot */
  const bad = await staleProblems(GET); assert.deepEqual(bad, []);
});

const loadReal = async () => (await import(`../lib/hlSweep.ts?x=${inst++}`)) as Hl;
/* the refresh: data 21 minutes old starts no sweep, 23 minutes old starts exactly one, however many calls come while it runs */
async function refreshProblems(load: () => Promise<Hl>): Promise<string[]> {
  const bad: string[] = []; reset(); const m = await load(); offset += 60 * 60_000;
  const c = world.calls; m.hlSnapshot(); await quiet(c, 6); const meta1 = world.meta;
  offset += 21 * 60_000; m.hlSnapshot(); await sleep(400); if (world.meta !== meta1) bad.push('a sweep started on data 21 minutes old (the refresh is 22)');
  offset += 2 * 60_000; const c2 = world.calls; m.hlSnapshot(); m.hlSnapshot(); m.hlSnapshot(); await quiet(c2, 6);
  if (world.meta !== meta1 + 1) bad.push(`a sweep on data 23 minutes old: expected one start, got ${world.meta - meta1}`);
  return bad;
}
/* the 44 / 46 minute rule, on the real route and the real (shared) sweep state: refresh once with a working venue, then break the venue and move the clock */
async function staleProblems(GET: (req: Request) => Promise<Response>): Promise<string[]> {
  const { hlSnapshot } = await import('../lib/hlSweep.ts') as Hl; const bad: string[] = [];
  const ask = async () => (await GET(new Request('http://x/api/hl-levels?coin=BTC&tf=1h', { headers: { 'cf-connecting-ip': `203.0.114.${(inst++ % 200) + 1}` } }))).json() as Promise<{ ready: boolean }>;
  reset(); offset += 30 * 60_000; const c = world.calls; hlSnapshot(); await quiet(c, 6);   /* a fresh snapshot, taken now */
  if (!(await ask()).ready) bad.push('a fresh snapshot is not ready');
  world.failing = new Set(world.census);               /* every account now answers 500: no later sweep may replace the snapshot */
  offset += 44 * 60_000; const r44 = (await ask()).ready; await sleep(2500);
  if (!r44) bad.push('data 44 minutes old is not shown (the limit is 45)');
  offset += 2 * 60_000; const r46 = (await ask()).ready;
  if (r46) bad.push('data 46 minutes old is shown (the limit is 45)');
  await sleep(3000);                                     /* the failing sweep this last ask started ends before anything else uses the venue stand-in */
  return bad;
}

/* what a sweep over `n` accounts must do, whatever fails: asked of any loaded copy of lib/hlSweep.ts */
async function sweepProblems(load: () => Promise<Hl>): Promise<string[]> {
  const bad: string[] = [];
  const run = async (n: number, setup: () => void, wantAccounts: number | null, label: string, expectCalls = n) => {
    reset(); world.census = Array.from({ length: n }, (_v, i) => addr(i + 1)); setup();
    const m = await load(); const c = world.calls; offset += 60 * 60_000;
    const t0 = realNow(); let threw = false; try { m.hlSnapshot(); } catch { threw = true; }
    if (threw) bad.push(`${label}: hlSnapshot() threw into its caller`);
    await quiet(c, expectCalls);
    const took = realNow() - t0; if (took > 25_000) bad.push(`${label}: the sweep hung (${took} ms)`);
    let s: { accounts: number; positions: unknown[] } | null = null; try { s = m.hlSnapshot(); } catch { threw = true; }
    if (wantAccounts === null && s !== null) bad.push(`${label}: a snapshot was kept, expected none (got ${s.accounts} accounts)`);
    if (wantAccounts !== null && s?.accounts !== wantAccounts) bad.push(`${label}: expected ${wantAccounts} accounts in the snapshot, got ${s ? s.accounts : 'none'}`);
    if (wantAccounts !== null && s && s.positions.length !== wantAccounts) bad.push(`${label}: ${s.positions.length} positions for ${wantAccounts} answering accounts: a skipped account was counted or drawn as empty`);
    if (venue.uncaught.length) bad.push(`${label}: a connection error had no handler (it would have crashed the server): ${String((venue.uncaught[0] as Error).message)}`);
    return { requests: venue.requests.slice(), destroyed: venue.destroyed.slice() };
  };
  /* all answer: ONE keep-alive agent for the whole sweep, only content-type and content-length, a timeout signal, closed at the end */
  const ok = await run(6, () => {}, 6, 'all answer');
  const agents = new Set(ok.requests.map((r) => r.agent));
  if (ok.requests.length !== 7) bad.push(`all answer: ${ok.requests.length} requests, expected 7 (one meta + six accounts)`);
  if (agents.size !== 1) bad.push(`all answer: ${agents.size} agents for one sweep, expected one`);
  const ag = [...agents][0] as { keepAlive?: boolean; maxSockets?: number } | undefined;
  if (!ag || ag.keepAlive !== true) bad.push('the agent is not keep-alive'); if (ag && ag.maxSockets !== 4) bad.push(`the agent allows ${ag.maxSockets} sockets, expected 4 (four accounts a second)`);
  for (const r of ok.requests) {
    const keys = Object.keys(r.headers).map((k) => k.toLowerCase()).sort();
    if (keys.join(',') !== 'content-length,content-type') { bad.push(`request headers are ${keys.join(',')}, expected only content-length and content-type`); break; }
    if (r.declared !== r.len) { bad.push(`content-length ${String(r.declared)} is not the body's ${r.len} bytes`); break; }
    if (!(r.signal instanceof AbortSignal)) { bad.push('a request carries no abort signal (no timeout)'); break; }
  }
  if (ag && ok.destroyed.filter((d) => d === ag).length !== 1) bad.push(`the sweep's agent was closed ${ok.destroyed.filter((d) => d === ag).length} times, expected once after the sweep`);
  /* a timed-out request and a connection broken in the middle of an answer are skipped, never counted as empty; the sweep goes on and ends; 4 of 6 is at least half */
  const mix = await run(6, () => { world.timingOut = new Set([addr(1)]); world.breaking = new Set([addr(2)]); }, 4, 'one timeout, one broken connection');
  const mixAgents = new Set(mix.requests.map((r) => r.agent));
  if ([...mixAgents].some((a) => !mix.destroyed.includes(a))) bad.push('one timeout, one broken connection: the agent was not closed after the sweep');
  /* a plain 500 is skipped too */
  await run(6, () => { world.failing = new Set([addr(3)]); }, 5, 'one 500');
  /* fewer than half answered (2 of 6, by timeout, broken connection, 500 and 500): not shown, no snapshot at all */
  await run(6, () => { world.timingOut = new Set([addr(1)]); world.breaking = new Set([addr(2)]); world.failing = new Set([addr(3), addr(4)]); }, null, 'fewer than half answered');
  /* exactly half (3 of 6) answers: shown */
  await run(6, () => { world.failing = new Set([addr(1), addr(2), addr(3)]); }, 3, 'exactly half answered');
  /* the metaAndAssetCtxs request fails: no snapshot, the agent is still closed, nothing thrown at the caller */
  const meta = await run(6, () => { world.metaError = true; }, null, 'metaAndAssetCtxs 500', 0);
  const metaAgents = new Set(meta.requests.map((r) => r.agent));
  if (metaAgents.size !== 1 || ![...metaAgents].every((a) => meta.destroyed.includes(a))) bad.push('metaAndAssetCtxs 500: the agent was not closed after the failed sweep');
  /* the census read fails: nothing is asked of the venue, no snapshot */
  const cen = await run(6, () => { world.censusError = true; }, null, 'census read error', 0);
  if (cen.requests.length !== 0) bad.push('census read error: the venue was asked anyway');
  return bad;
}

test('S2. the sweep over node:https: one keep-alive agent with two headers, a timed-out or broken request is skipped (never empty) and the sweep ends, under half answered is not shown, exactly half is, sockets are closed after every sweep, failed ones included', { timeout: 300_000 }, async () => {
  const before = unhandled.length;
  assert.deepEqual(await sweepProblems(loadReal), []);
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

test('M2. planted defects in the sweep and the levels route (#3556): each one turns a probe red, the unmodified files pass the same probes', { timeout: 900_000 }, async () => {
  const sweep = read('lib/hlSweep.ts'), route = read('app/api/hl-levels/route.ts');
  const made: string[] = [];
  const mutate = (src: string, from: string, to: string, name: string) => { const o = src.replace(from, () => to); assert.notEqual(o, src, `mutation did not apply: ${name}`); return o; };
  const loadFrom = (code: string, dir: string, ext: string) => { const file = `${dir}/.mut-hl-${made.length}.${ext}`; made.push(file); writeFileSync(new URL(`../${file}`, import.meta.url), code); return file; };
  try {
    const sweepMuts: Array<[string, string, string]> = [
      ['agent never closed', 'agent.destroy();', '/* kept open */'],
      ['one socket at a time is allowed to be many (maxSockets 8)', 'maxSockets: PER_SECOND', 'maxSockets: 8'],
      ['no keep-alive', 'keepAlive: true', 'keepAlive: false'],
      ['an extra header (accept)', "headers: { 'content-type': 'application/json',", "headers: { accept: '*/*', 'content-type': 'application/json',"],
      ['no timeout on the request', 'signal: AbortSignal.timeout(8000)', 'signal: undefined'],
      ['a failed account counted as answered (empty)', 'catch { /* skipped, not empty */ }', 'catch { ok += 1; }'],
      ['a failed account stops the sweep', 'catch { /* skipped, not empty */ }', 'catch (e) { throw e; }'],
      ['a broken connection is never rejected (the sweep hangs)', "res.on('error', reject);", ''],
      ['a non-200 answer is read as data', 'if (res.statusCode !== 200) { reject(new Error(`Hyperliquid ${res.statusCode}`)); return; }', ''],
      ['under half is shown (any answer)', 'if (ok >= Math.ceil(list.length / 2))', 'if (ok > 0)'],
    ];
    for (const [name, from, to] of sweepMuts) {
      const file = loadFrom(mutate(sweep, from, to, name), 'lib', 'ts');
      const bad = await sweepProblems(async () => (await import(`../${file}?x=${inst++}`)) as Hl);
      assert.notDeepEqual(bad, [], `NOT caught: sweep ${name}`);
    }
    for (const [name, from, to] of [['refresh 15 minutes', 'const REFRESH_MS = 22 * 60 * 1000;', 'const REFRESH_MS = 15 * 60 * 1000;'], ['refresh 40 minutes', 'const REFRESH_MS = 22 * 60 * 1000;', 'const REFRESH_MS = 40 * 60 * 1000;']] as const) {
      const file = loadFrom(mutate(sweep, from, to, name), 'lib', 'ts');
      assert.notDeepEqual(await refreshProblems(async () => (await import(`../${file}?x=${inst++}`)) as Hl), [], `NOT caught: sweep ${name}`);
    }
    for (const [name, from, to] of [['route limit 40 minutes', 'const STALE_MS = 45 * 60 * 1000;', 'const STALE_MS = 40 * 60 * 1000;'], ['route limit 50 minutes', 'const STALE_MS = 45 * 60 * 1000;', 'const STALE_MS = 50 * 60 * 1000;']] as const) {
      const file = loadFrom(mutate(route, from, to, name), 'app/api/hl-levels', 'ts');
      const mod = await import(`../${file}?x=${inst++}`) as { GET: (req: Request) => Promise<Response> };
      assert.notDeepEqual(await staleProblems(mod.GET), [], `NOT caught: ${name}`);
    }
    /* CONTROL: the unmodified files pass the same probes */
    assert.deepEqual(await sweepProblems(loadReal), [], 'CONTROL: the real sweep fails its own probe');
    assert.deepEqual(await refreshProblems(loadReal), [], 'CONTROL: the real refresh fails its probe');
  } finally { for (const f of made) rmSync(new URL(`../${f}`, import.meta.url), { force: true }); }
});
