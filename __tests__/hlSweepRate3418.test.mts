/* QA: PR #3418 (security review follow-up on the Hyperliquid bands). Two rules, each run for real:
 *   S1 lib/hlSweep.ts replaces the stored snapshot only when at least HALF of the tracked accounts answered (ceil(n/2)); a sweep that reached fewer keeps the earlier one, and with no earlier one there is no snapshot.
 *      The REAL module runs against a stand-in database (the census list) and a stand-in venue (a fixed set of accounts answers 500), with the clock moved forward past the refresh time between sweeps.
 *   R1 /api/hl-levels allows 60 requests a minute per address and answers 429 with empty bands above that: the real rateLimit and getClientIp, and the route's order (the limit is checked BEFORE a sweep can start).
 *   M1 planted defects, each turned red */
import test, { after } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { rateLimit, getClientIp } from '../lib/rateLimit.ts';

/* `server-only` throws outside Next's bundler; the stand-in is an empty module. */
register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
     return next(specifier, context);
   }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/* ───────────────────────── R1: the per-address limit ───────────────────────── */
test('R1. 60 requests a minute per address: the 61st is refused, another address is not, the window resets', () => {
  const key = `hl-levels:test-${Date.now()}`;
  for (let i = 1; i <= 60; i++) assert.equal(rateLimit(key, 60, 60_000), true, `request ${i} of 60 must pass`);
  assert.equal(rateLimit(key, 60, 60_000), false, 'the 61st must be refused');
  assert.equal(rateLimit(key, 60, 60_000), false, 'and the 62nd');
  assert.equal(rateLimit(`${key}-other`, 60, 60_000), true, 'another address is its own bucket');
  const realNow = Date.now;
  try { Date.now = () => realNow() + 60_001; assert.equal(rateLimit(key, 60, 60_000), true, 'after the minute the address may ask again'); } finally { Date.now = realNow; }
  assert.equal(getClientIp(new Request('http://x/api/hl-levels', { headers: { 'cf-connecting-ip': '203.0.113.7' } }), {}), '203.0.113.7', 'the address comes from the platform header');
});

function routeProblems(src: string): string[] {
  const bad: string[] = [];
  if (!/import \{ getClientIp, rateLimit \} from '@\/lib\/rateLimit';/.test(src)) bad.push('the real rate limiter is not imported');
  if (!/const PER_MINUTE_PER_IP = 60;/.test(src)) bad.push('the limit is not 60 a minute');
  const lim = src.indexOf('rateLimit(`hl-levels:${getClientIp(req)}`, PER_MINUTE_PER_IP, 60_000)');
  const snap = src.indexOf('hlSnapshot()');
  if (lim < 0) bad.push('the limit is not keyed by route and client address');
  if (lim >= 0 && snap >= 0 && lim > snap) bad.push('the limit is checked AFTER hlSnapshot(), which can start a sweep');
  if (!/if \(!rateLimit\(`hl-levels:\$\{getClientIp\(req\)\}`, PER_MINUTE_PER_IP, 60_000\)\) return NextResponse\.json\(\{ ready: false, bands: \[\] \}, \{ status: 429 \}\);/.test(src)) bad.push('a refused request is not a 429 with empty bands');
  return bad;
}
test('R1b. the route checks the limit first and refuses with 429 and empty bands', () => {
  assert.deepEqual(routeProblems(read('app/api/hl-levels/route.ts')), []);
});

/* ───────────────────────── S1: a thin sweep keeps the earlier snapshot ───────────────────────── */
const SUPA = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder'; delete process.env.NEXT_PUBLIC_APP_ENV;
const { T } = await import('../lib/tables.ts');
const world = { census: [] as string[], failing: new Set<string>(), calls: 0, meta: 0 };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
/* THE CENSUS READ IS FETCH (Supabase); THE VENUE IS node:https since #3556 (one keep-alive agent, lean headers): the stand-in replaces https.request and answers with IncomingMessage-like streams. */
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  if (url.origin === SUPA && url.pathname === `/rest/v1/${T.hl_census}`) return json(200, world.census.map((address) => ({ address })));
  throw new Error(`stray request ${req.method} ${req.url}`);
}) as typeof fetch;
const httpsMod = (await import('node:https')).default;
const { EventEmitter } = await import('node:events');
const realHttpsRequest = httpsMod.request;
(httpsMod as { request: unknown }).request = ((url: string | URL, _opts: unknown, cb: (res: unknown) => void) => {
  if (String(url) !== 'https://api.hyperliquid.xyz/info') throw new Error(`stray https request ${String(url)}`);
  const req = new EventEmitter() as InstanceType<typeof EventEmitter> & { end: (d: string) => void };
  req.end = (data: string) => {
    const body = JSON.parse(data) as { type: string; user?: string };
    setImmediate(() => {
      let status = 200; let payload: unknown;
      if (body.type === 'metaAndAssetCtxs') { world.meta++; payload = [{ universe: [{ name: 'BTC' }] }, [{ markPx: '100000' }]]; }
      else if (body.type === 'clearinghouseState') {
        world.calls++;
        if (world.failing.has(body.user!)) status = 500;
        const n = Number(body.user!.slice(-4));
        payload = { assetPositions: [{ position: { coin: 'BTC', szi: '1', positionValue: String(1000 * (n + 1)), liquidationPx: String(90000 - n) } }] };
      } else { req.emit('error', new Error('stray venue request')); return; }
      const res = new EventEmitter() as InstanceType<typeof EventEmitter> & { statusCode: number };
      res.statusCode = status; cb(res); res.emit('data', Buffer.from(JSON.stringify(payload))); res.emit('end');
    });
  };
  return req;
}) as never;
after(() => { globalThis.fetch = realFetch; (httpsMod as { request: unknown }).request = realHttpsRequest; });

const addr = (n: number) => `0x${'0'.repeat(36)}${String(n).padStart(4, '0')}`;
const realNow = Date.now;
let offset = 0;
Date.now = () => realNow() + offset;
after(() => { Date.now = realNow; });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let inst = 0;

type Hl = { hlSnapshot: () => { at: number; accounts: number; positions: unknown[] } | null };
async function sweepSequence(load: () => Promise<Hl>, n: number, failCounts: number[]) {
  world.census = Array.from({ length: n }, (_v, i) => addr(i + 1));
  const m = await load();
  const out: Array<{ accounts: number; at: number } | null> = [];
  for (const fails of failCounts) {
    world.failing = new Set(world.census.slice(0, fails));
    offset += 23 * 60_000;                                  // past the 22 minute refresh and the 1 minute retry gap
    const before = world.calls;
    m.hlSnapshot();                                           // starts the sweep; answered with what there is
    for (let i = 0; i < 120 && world.calls - before < n; i++) await sleep(100);   // every account asked
    await sleep(1800);                                        // the last batch waits out its second, then the sweep writes
    const s = m.hlSnapshot();                                 // read (this may start nothing: the retry gap holds)
    out.push(s ? { accounts: s.accounts, at: s.at } : null);
  }
  return out;
}

async function ruleProblems(load: () => Promise<Hl>): Promise<string[]> {
  const bad: string[] = [];
  /* 8 tracked, half is 4: all answer, then 2 answer (kept), then exactly 4 answer (replaced), then 3 answer (kept) */
  const a = await sweepSequence(load, 8, [0, 6, 4, 5]);
  if (a[0]?.accounts !== 8) bad.push(`first full sweep: ${JSON.stringify(a[0])}`);
  if (a[1]?.accounts !== 8 || a[1]?.at !== a[0]?.at) bad.push(`2 of 8 answered: the earlier snapshot must stay, got ${JSON.stringify(a[1])}`);
  if (a[2]?.accounts !== 4 || !(a[2]!.at > a[0]!.at)) bad.push(`exactly half (4 of 8) answered: the snapshot must be replaced, got ${JSON.stringify(a[2])}`);
  if (a[3]?.accounts !== 4 || a[3]?.at !== a[2]?.at) bad.push(`3 of 8 answered: the earlier snapshot must stay, got ${JSON.stringify(a[3])}`);
  /* 5 tracked, half rounds UP to 3: 2 answer (kept: none yet), then 3 answer (replaced) */
  const b = await sweepSequence(load, 5, [3, 2]);
  if (b[0] !== null) bad.push(`2 of 5 answered with no earlier sweep: there must be no snapshot, got ${JSON.stringify(b[0])}`);
  if (b[1]?.accounts !== 3) bad.push(`3 of 5 answered: half rounded up is reached, got ${JSON.stringify(b[1])}`);
  /* a first-ever sweep that reached fewer than half leaves no snapshot at all */
  const c = await sweepSequence(load, 8, [7]);
  if (c[0] !== null) bad.push(`1 of 8 answered on the first sweep: there must be no snapshot, got ${JSON.stringify(c[0])}`);
  return bad;
}
const loadReal = async () => (await import(`../lib/hlSweep.ts?x=${inst++}`)) as Hl;

test('S1. a sweep that reached fewer than half of the tracked accounts keeps the earlier snapshot; half or more replaces it', { timeout: 240_000 }, async () => {
  assert.deepEqual(await ruleProblems(loadReal), []);
});

/* ───────────────────────── M1: planted defects ───────────────────────── */
test('M1. planted defects are caught', { timeout: 900_000 }, async () => {
  const route = read('app/api/hl-levels/route.ts');
  const mutR = (from: string, to: string) => { const o = route.replace(from, () => to); assert.notEqual(o, route, `mutation did not apply: ${from}`); return o; };
  for (const [name, src] of [
    ['limit 600', mutR('const PER_MINUTE_PER_IP = 60;', 'const PER_MINUTE_PER_IP = 600;')],
    ['no limit check', mutR(/if \(!rateLimit\([^\n]*\n/.exec(route)![0], '')],
    ['429 becomes 200', mutR('{ status: 429 }', '{ status: 200 }')],
    ['limit after the sweep starts', mutR(/(\s*)if \(!rateLimit\([^\n]*\n/.exec(route)![0], '\n') + '\n  hlSnapshot();\n'],
    ['one bucket for everybody', mutR('hl-levels:${getClientIp(req)}', 'hl-levels:all')],
  ] as const) assert.notDeepEqual(routeProblems(src), [], `NOT caught: route ${name}`);

  const sweep = read('lib/hlSweep.ts');
  const muts: Array<[string, string, string]> = [
    ['any answer replaces (the old rule)', 'if (ok >= Math.ceil(list.length / 2))', 'if (ok > 0)'],
    ['half rounds down', 'Math.ceil(list.length / 2)', 'Math.floor(list.length / 2)'],
    ['all must answer', 'Math.ceil(list.length / 2)', 'list.length'],
    ['strictly more than half', 'ok >= Math.ceil(list.length / 2)', 'ok > Math.ceil(list.length / 2)'],
    ['never replaces', 'if (ok >= Math.ceil(list.length / 2))', 'if (false)'],
  ];
  const made: string[] = [];
  try {
    for (const [name, from, to] of muts) {
      const out = sweep.split(from).join(to);   /* EVERY occurrence: the half rule is written twice in the sweep since the heartbeat (its ok flag and the snapshot's if); a mutation of only the first would leave the snapshot rule alone and be 'not caught' */
      assert.notEqual(out, sweep, `mutation did not apply: ${name}`);
      const file = `lib/.mut-hlSweep-${made.length}.ts`; made.push(file);
      writeFileSync(new URL(`../${file}`, import.meta.url), out);
      const caught = (await ruleProblems(async () => (await import(`../${file}?x=${inst++}`)) as Hl)).length > 0;
      assert.ok(caught, `NOT caught: sweep ${name}`);
    }
  } finally { for (const f of made) rmSync(new URL(`../${f}`, import.meta.url), { force: true }); }
});
