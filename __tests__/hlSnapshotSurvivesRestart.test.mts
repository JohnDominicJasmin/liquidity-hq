/* QA: fix/hl-levels-survive-restart (PM 2026-12-24): THE LAST GOOD HYPERLIQUID SWEEP SURVIVES A RESTART. Stacked on #3556. Expected values come from Dev's written rules and PM's list, never read back from the code:
 *   W1  after a GOOD sweep in production: ONE upsert to the snapshot table, key `positions`, payload {v:1, accounts, marks:{coin:price}, pos:[[coin, 1|0, whole usd, liq to 7 digits]...]}, `swept_at` = the sweep's time, no account address anywhere in the row
 *   W2  under half of the accounts answered: nothing written, no snapshot; the heartbeat says not ok. A failing or throwing write changes nothing (the snapshot is in memory, nothing unhandled); a SLOW write never holds the next sweep back
 *   R1  a fresh module reads the row ONCE at its first hlSnapshot() and restores it when `swept_at` is under 45 minutes old and not more than 60 s in the future; the snapshot's time is `swept_at` (never updated_at, never now); one read however many calls come
 *   R2  not restored (a row 50 minutes old, from the future, a read error or throw, no row, v != 1, no marks, not an array of positions): the sweep starts as before
 *   R3  a restored snapshot under 22 minutes old starts no sweep; one between 22 and 45 minutes is served while a sweep runs, then replaced by it
 *   R4  a read that never settles holds the sweep back by 5 s at most; a late answer never replaces the sweep's own snapshot
 *   N1  dev, qa, staging and unset: no read, no write, no heartbeat, the sweep starts at the first call as before
 *   H1  the sweep's heartbeat in production: 'hl-sweep', ok for half or more, not ok under half or when the sweep throws
 *   L1  the REAL /api/hl-levels with a restored snapshot answers ready:true with bands and `at` = the sweep's time
 *   M   planted defects (see the end of the file)
 * The database is stood in at fetch (census, the snapshot table, the health rpc); the venue at node:https as in hlLevelsStayWarm1263. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';

register('data:text/javascript,' + encodeURIComponent(
  `export async function resolve(specifier, context, next) {
     if (specifier === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
     return next(specifier, context);
   }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SUPA = 'http://supabase.invalid';
process.env.NEXT_PUBLIC_SUPABASE_URL = SUPA; process.env.SUPABASE_SERVICE_ROLE_KEY = 'placeholder'; delete process.env.NEXT_PUBLIC_APP_ENV;
const { T } = await import('../lib/tables.ts');
const health = await import('../lib/apiHealth.ts');
const https = (await import('node:https')).default;
const { EventEmitter } = await import('node:events');
const { HL_INFO_URL } = await import('../lib/hyperliquid.ts');

/* ═════════════ the world: census, snapshot table, health rpc, venue ═════════════ */
type Mode = 'row' | 'none' | 'error500' | 'throws' | 'hang' | { slowMs: number };
const world = {
  census: [] as string[], failing: new Set<string>(), metaError: false, calls: 0, meta: 0,
  row: null as null | { payload: unknown; swept_at: string; updated_at: string },
  readMode: 'none' as Mode, writeMode: 'ok' as 'ok' | 'http500' | 'throws' | { slowMs: number },
  reads: 0, writes: [] as Array<{ url: string; body: Record<string, unknown> }>, healthRows: [] as Array<Record<string, unknown>>,
};
const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url); const method = req.method.toUpperCase();
  const signal = init?.signal ?? req.signal;
  if (url.origin !== SUPA) throw new Error(`stray fetch ${method} ${req.url}`);
  if (url.pathname === `/rest/v1/${T.hl_census}`) return json(200, world.census.map((address) => ({ address })));
  if (url.pathname.startsWith('/rest/v1/rpc/')) { const b = JSON.parse(await req.text()) as { p_rows?: Array<Record<string, unknown>> }; world.healthRows.push(...(b.p_rows ?? [])); return json(200, null); }
  if (url.pathname === `/rest/v1/${T.hl_snapshot}`) {
    if (method === 'POST') {
      const body = JSON.parse(await req.text()) as Record<string, unknown>; world.writes.push({ url: req.url, body });
      const m = world.writeMode;
      if (m === 'throws') throw new TypeError('fetch failed');
      if (m === 'http500') return json(500, { message: 'write failed' });
      if (typeof m === 'object') await sleep(m.slowMs);
      return new Response(null, { status: 201 });
    }
    if (method === 'GET') {
      world.reads++;
      const m = world.readMode;
      if (m === 'throws') throw new TypeError('fetch failed');
      if (m === 'error500') return json(500, { message: 'read failed' });
      if (m === 'hang') await new Promise<void>((res) => { signal?.addEventListener('abort', () => res(), { once: true }); });
      if (typeof m === 'object') await sleep(m.slowMs);
      const single = (req.headers.get('accept') ?? '').includes('vnd.pgrst.object');
      if (m === 'none' || !world.row) return single ? json(406, { code: 'PGRST116', details: 'The result contains 0 rows', message: 'JSON object requested, multiple (or no) rows returned' }) : json(200, []);
      const cols = (url.searchParams.get('select') ?? '').split(',').map((c) => c.trim()).filter(Boolean);
      const rowAll = { key: 'positions', ...world.row } as Record<string, unknown>;
      const out = Object.fromEntries(cols.map((c) => [c, rowAll[c]]));
      return single ? json(200, out) : json(200, [out]);
    }
  }
  throw new Error(`stray request ${method} ${req.url}`);
}) as typeof fetch;
const realRequest = https.request;
(https as { request: unknown }).request = ((url: string | URL, opts: { agent?: unknown }, cb: (res: unknown) => void) => {
  if (String(url) !== HL_INFO_URL) throw new Error(`stray https request ${String(url)}`);
  const req = new EventEmitter() as InstanceType<typeof EventEmitter> & { end: (d: string) => void; destroy: () => void };
  req.destroy = () => {};
  req.end = (data: string) => {
    const body = JSON.parse(data) as { type: string; user?: string };
    setImmediate(() => {
      let status = 200; let payload: unknown;
      if (body.type === 'metaAndAssetCtxs') { world.meta++; if (world.metaError) status = 500; payload = [{ universe: [{ name: 'BTC' }] }, [{ markPx: '100000' }]]; }
      else if (body.type === 'clearinghouseState') {
        world.calls++; if (world.failing.has(body.user!)) status = 500;
        const n = Number(body.user!.slice(-4));
        payload = { assetPositions: [{ position: { coin: 'BTC', szi: n % 2 ? '-1' : '1', positionValue: String(1000 * (n + 1) + 0.4), liquidationPx: String(n % 2 ? 101234.5678 + n : 98765.4321 - n) } }] };
      } else { req.emit('error', new Error('stray venue request')); return; }
      const res = new EventEmitter() as InstanceType<typeof EventEmitter> & { statusCode: number };
      res.statusCode = status; cb(res); res.emit('data', Buffer.from(JSON.stringify(payload))); res.emit('end');
    });
  };
  return req;
}) as never;
after(() => { globalThis.fetch = realFetch; (https as { request: unknown }).request = realRequest; });
const unhandled: unknown[] = []; process.on('unhandledRejection', (e) => { unhandled.push(e); });

const addr = (n: number) => `0x${'0'.repeat(36)}${String(n).padStart(4, '0')}`;
type Snap = { at: number; accounts: number; marks: Map<string, number>; positions: Array<{ coin: string; side: string; usd: number; liq: number }> };
type Hl = { hlSnapshot: () => Snap | null };
let inst = 0; const fresh = async (file = 'lib/hlSweep.ts') => (await import(`../${file}?x=${inst++}`)) as Hl;
const iso = (ms: number) => new Date(ms).toISOString();
const MIN = 60_000;
function reset(env: string | undefined, accounts = 2) {
  if (env === undefined) delete process.env.NEXT_PUBLIC_APP_ENV; else process.env.NEXT_PUBLIC_APP_ENV = env;
  world.census = Array.from({ length: accounts }, (_v, i) => addr(i + 1)); world.failing = new Set(); world.metaError = false; world.calls = 0; world.meta = 0;
  world.row = null; world.readMode = 'none'; world.writeMode = 'ok'; world.reads = 0; world.writes = []; world.healthRows = [];
  health._resetApiHealthWriteState(); health._resetApiHealthQueue();
}
const storedPayload = (over: Record<string, unknown> = {}) => ({ v: 1, accounts: 77, marks: { BTC: 100000 }, pos: [['BTC', 1, 5000, 90000], ['BTC', 0, 7000, 110000], ['BTC', 1, 9000, 95000]], ...over });
const setRow = (ageMs: number, payload: unknown = storedPayload(), updatedAgeMs = 1 * MIN) => { world.readMode = 'row'; world.row = { payload, swept_at: iso(Date.now() - ageMs), updated_at: iso(Date.now() - updatedAgeMs) }; };
/* wait for the whole sweep of `n` accounts: every account asked, the last batch's second, the sweep's own end */
const sweepDone = async (n: number) => { for (let i = 0; i < 150 && world.calls < n; i++) await sleep(100); await sleep(1700 + (n > 4 ? 1000 : 0)); };
const flushHealth = () => sleep(1300);

/* ═════════════ L1 FIRST: the route shares the one module state of lib/hlSweep.ts, so nothing else may have touched it ═════════════ */
test('L1. the REAL /api/hl-levels with a restored snapshot answers ready:true with bands and `at` = the sweep\'s time', { timeout: 60_000 }, async () => {
  reset('prod'); const sweptAt = Date.now() - 10 * MIN; setRow(10 * MIN);
  const { GET } = await import('../app/api/hl-levels/route.ts') as { GET: (req: Request) => Promise<Response> };
  const ask = async (n: number) => (await GET(new Request('http://x/api/hl-levels?coin=BTC&tf=1h', { headers: { 'cf-connecting-ip': `203.0.113.${n}` } }))).json() as Promise<{ ready: boolean; at?: number; bands: unknown[] }>;
  const first = await ask(1);                 /* the first call starts the read: answered with what there is */
  assert.equal(first.ready, false, 'the very first call has nothing yet');
  await sleep(500);
  const a = await ask(2);
  assert.equal(a.ready, true, 'with a restored snapshot the levels are ready'); assert.ok(a.bands.length > 0, 'ready with no bands');
  assert.ok(Math.abs((a.at as number) - sweptAt) < 2000, `the answer's time ${a.at} is not the sweep's time ${sweptAt}`);
  await sleep(300); assert.equal(world.meta, 0, 'a snapshot 10 minutes old must start no sweep'); assert.equal(world.reads, 1, 'the row was read more than once');
});

/* ═════════════ probes (each runs against any loaded copy of lib/hlSweep.ts) ═════════════ */
type Load = () => Promise<Hl>;
const writeProbe = async (load: Load): Promise<string[]> => {
  const bad: string[] = []; reset('prod', 6); world.readMode = 'none'; const m = await load();
  m.hlSnapshot(); await sweepDone(6); await flushHealth();
  const w = world.writes; if (w.length !== 1) bad.push(`good sweep: ${w.length} writes to the snapshot table, expected exactly one`);
  const row = w[0]?.body as { key?: string; payload?: { v?: number; accounts?: number; marks?: Record<string, number>; pos?: unknown[][] }; swept_at?: string; updated_at?: string } | undefined;
  if (row) {
    if (row.key !== 'positions') bad.push(`key is ${String(row.key)}, expected positions`);
    const p = row.payload; if (p?.v !== 1) bad.push('payload.v is not 1'); if (p?.accounts !== 6) bad.push(`payload.accounts is ${String(p?.accounts)}, expected 6`);
    if (JSON.stringify(p?.marks) !== JSON.stringify({ BTC: 100000 })) bad.push(`payload.marks is ${JSON.stringify(p?.marks)}`);
    if (!Array.isArray(p?.pos) || p!.pos!.length !== 6) bad.push(`payload.pos has ${Array.isArray(p?.pos) ? p!.pos!.length : 'no'} positions, expected 6`);
    else for (const r of p!.pos!) {
      if (!(r.length === 4 && r[0] === 'BTC' && (r[1] === 1 || r[1] === 0) && Number.isInteger(r[2]) && typeof r[3] === 'number')) { bad.push(`a position is not [coin, 1|0, whole usd, liq]: ${JSON.stringify(r)}`); break; }
      if (Number((r[3] as number).toPrecision(7)) !== r[3]) { bad.push(`liq ${String(r[3])} is not rounded to 7 significant digits`); break; }
    }
    /* the first account (n=1, short, 2000.4 usd, liq 101235.5678) as the stand-in made it */
    const sorted = (p?.pos ?? []).map((r) => JSON.stringify(r)); if (!sorted.includes(JSON.stringify(['BTC', 0, 2000, 101235.6]))) bad.push(`the short of account 1 is not stored as ["BTC",0,2000,101235.6]: ${sorted.slice(0, 2).join(' ')}`);
    const text = JSON.stringify(row); if (/0x[0-9a-fA-F]{6,}/.test(text) || world.census.some((a) => text.includes(a))) bad.push('an account address is in the stored row');
    const snap = m.hlSnapshot(); const sweptMs = Date.parse(String(row.swept_at));
    if (!snap || Math.abs(snap.at - sweptMs) > 1) bad.push(`swept_at ${String(row.swept_at)} is not the snapshot's own time ${snap?.at}`);
    if (!row.updated_at) bad.push('updated_at is not written');
    if ('source' in row || 'at' in (p ?? {})) bad.push('the row carries a source or a time inside the payload (the time lives in swept_at)');
  }
  /* under half: nothing written, no snapshot */
  reset('prod', 6); world.failing = new Set([addr(1), addr(2), addr(3), addr(4)]); const m2 = await load(); m2.hlSnapshot(); await sweepDone(6); await flushHealth();
  if (world.writes.length) bad.push(`2 of 6 answered: ${world.writes.length} writes, expected none`); if (m2.hlSnapshot()) bad.push('2 of 6 answered: a snapshot exists');
  return bad;
};
const failingWriteProbe = async (load: Load): Promise<string[]> => {
  const bad: string[] = []; const before = unhandled.length;
  for (const wm of ['http500', 'throws'] as const) {
    reset('prod', 2); world.writeMode = wm; const m = await load(); m.hlSnapshot(); await sweepDone(2);
    const s = m.hlSnapshot(); if (!s || s.accounts !== 2) bad.push(`write ${wm}: the snapshot in memory is ${s ? `${s.accounts} accounts` : 'missing'}`);
  }
  await sleep(300); if (unhandled.length !== before) bad.push(`a failed write left an unhandled rejection: ${String(unhandled.slice(before)[0])}`);
  return bad;
};
const slowWriteProbe = async (load: Load): Promise<string[]> => {
  /* a write that takes 4 s must not hold the NEXT sweep back: 23 minutes later (the clock moved) a sweep is due and must start */
  const bad: string[] = []; reset('prod', 2); world.writeMode = { slowMs: 4000 }; const m = await load();
  m.hlSnapshot(); await sweepDone(2); const meta1 = world.meta;
  const realNow = Date.now; Date.now = () => realNow() + 23 * MIN;
  try { m.hlSnapshot(); await sleep(600); if (world.meta !== meta1 + 1) bad.push('a slow write (4 s) kept the next sweep from starting: the write is awaited'); await sweepDone(4); } finally { Date.now = realNow; }
  await sleep(4200); return bad;
};
const restoreOkProbe = async (load: Load): Promise<string[]> => {
  const bad: string[] = []; reset('prod', 2); const sweptAt = Date.now() - 10 * MIN; setRow(10 * MIN); const m = await load();
  const f = m.hlSnapshot(); if (f !== null) bad.push('the first call answered a snapshot before the read finished');
  for (let i = 0; i < 5; i++) m.hlSnapshot();
  await sleep(500); const s = m.hlSnapshot();
  if (!s) bad.push('a 10 minute old row was not restored'); else {
    if (Math.abs(s.at - sweptAt) > 5) bad.push(`the restored time ${s.at} is not swept_at ${sweptAt} (never updated_at, never now)`);
    if (s.accounts !== 77) bad.push(`restored accounts ${s.accounts}, expected 77`); if (s.positions.length !== 3) bad.push(`restored ${s.positions.length} positions, expected 3`);
    if (s.marks.get('BTC') !== 100000) bad.push('the marks were not restored'); const sides = s.positions.map((p) => p.side).join(','); if (sides !== 'long,short,long') bad.push(`sides ${sides}, expected long,short,long`);
  }
  if (world.reads !== 1) bad.push(`${world.reads} reads of the row, expected exactly one`); if (world.meta !== 0) bad.push('a 10 minute old snapshot started a sweep (the refresh is 22 minutes)');
  /* edges: 44 minutes in, 30 s in the future */
  for (const [label, age] of [['44 minutes old', 44 * MIN], ['30 seconds in the future', -30_000]] as const) {
    reset('prod', 2); setRow(age); const m2 = await load(); m2.hlSnapshot(); await sleep(500); if (!m2.hlSnapshot()) bad.push(`a row ${label} was not restored`);
    await sleep(age > 22 * MIN ? 1800 : 0);
  }
  return bad;
};
const notRestoredProbe = async (load: Load): Promise<string[]> => {
  const bad: string[] = []; const before = unhandled.length;
  const cases: Array<[string, () => void]> = [
    ['50 minutes old', () => setRow(50 * MIN)], ['2 minutes in the future', () => setRow(-2 * MIN)], ['a read error (500)', () => { world.readMode = 'error500'; }],
    ['a read that throws', () => { world.readMode = 'throws'; }], ['no row', () => { world.readMode = 'none'; }], ['v 2', () => setRow(5 * MIN, storedPayload({ v: 2 }))],
    ['no marks', () => setRow(5 * MIN, storedPayload({ marks: {} }))], ['marks missing', () => setRow(5 * MIN, storedPayload({ marks: undefined }))], ['pos not an array', () => setRow(5 * MIN, storedPayload({ pos: 'x' }))],
    ['accounts 0', () => setRow(5 * MIN, storedPayload({ accounts: 0 }))],
  ];
  for (const [label, set] of cases) {
    reset('prod', 2); set(); const m = await load(); const t0 = Date.now(); m.hlSnapshot();
    for (let i = 0; i < 70 && world.meta === 0; i++) await sleep(100);
    const took = Date.now() - t0;   /* the client library may retry a failing read a few times before it gives up: still capped by the 5 s limit */
    if (world.meta !== 1) bad.push(`${label}: the sweep did not start within ${took} ms (meta requests ${world.meta}), expected the old behaviour`);
    else if (took > (label === 'a read that throws' ? 6500 : 1500)) bad.push(`${label}: the sweep started only after ${took} ms`);
    const early = m.hlSnapshot(); if (early && early.accounts === 77) bad.push(`${label}: the stored snapshot was restored`);
    await sweepDone(2);
  }
  await sleep(200); if (unhandled.length !== before) bad.push(`an unreadable store left an unhandled rejection: ${String(unhandled.slice(before)[0])}`);
  return bad;
};
const noClientProbe = async (load: Load): Promise<string[]> => {
  /* the database client cannot even be made (a missing key): the read must end quietly, never throw at the caller, never leave a rejection */
  const bad: string[] = []; const before = unhandled.length; reset('prod', 2); setRow(10 * MIN); const m = await load(); const key = process.env.SUPABASE_SERVICE_ROLE_KEY; process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  /* a planted defect makes a REAL unhandled rejection: the test runner would fail the whole file for it, so only this probe's own listener sees it while the probe runs */
  const saved = process.listeners('unhandledRejection'); process.removeAllListeners('unhandledRejection'); process.on('unhandledRejection', (e) => { unhandled.push(e); });
  try { let threw = false; try { m.hlSnapshot(); await sleep(400); m.hlSnapshot(); } catch { threw = true; } if (threw) bad.push('hlSnapshot() threw when the database client could not be made'); if (m.hlSnapshot()) bad.push('a snapshot appeared with no database client'); await sleep(300); }
  finally { process.env.SUPABASE_SERVICE_ROLE_KEY = key; await sleep(100); process.removeAllListeners('unhandledRejection'); for (const l of saved) process.on('unhandledRejection', l as never); }
  if (unhandled.length !== before) bad.push(`an unusable database client left an unhandled rejection: ${String(unhandled.slice(before)[0])}`);
  return bad;
};
const refreshProbe = async (load: Load): Promise<string[]> => {
  /* 30 minutes old: served while a sweep runs, then replaced by it */
  const bad: string[] = []; reset('prod', 2); setRow(30 * MIN); const m = await load(); m.hlSnapshot(); await sleep(500);
  if (world.meta !== 1) bad.push('a 30 minute old snapshot started no sweep (due after 22)');
  const during = m.hlSnapshot(); if (!during || during.accounts !== 77) bad.push('the 30 minute old snapshot was not served while the sweep runs');
  await sweepDone(2); const after = m.hlSnapshot(); if (!after || after.accounts !== 2) bad.push(`after the sweep the snapshot has ${after ? after.accounts : 'no'} accounts, expected the sweep's 2`);
  return bad;
};
const hangProbe = async (load: Load): Promise<string[]> => {
  const bad: string[] = []; reset('prod', 2); world.readMode = 'hang'; const m = await load(); const t0 = Date.now(); m.hlSnapshot();
  for (let i = 0; i < 90 && world.meta === 0; i++) await sleep(100);
  const waited = Date.now() - t0; if (world.meta === 0) bad.push('a read that never settles held the sweep back for ever'); else if (waited > 7000) bad.push(`the sweep waited ${waited} ms for a read that never settles (limit about 5 s)`); else if (waited < 4000) bad.push(`the sweep started after ${waited} ms: the read was not given its 5 s`);
  await sweepDone(2); return bad;
};
const lateProbe = async (load: Load): Promise<string[]> => {
  /* the read answers at 5.8 s with a valid row (77 accounts): too late, the sweep has started: the sweep's own snapshot must stand */
  const bad: string[] = []; reset('prod', 2); setRow(10 * MIN); world.readMode = { slowMs: 5800 }; const m = await load(); m.hlSnapshot();
  await sleep(7600); const s = m.hlSnapshot(); if (s && s.accounts === 77) bad.push('a late answer of the read replaced the sweep\'s own snapshot'); if (!s) bad.push('no snapshot after the sweep and the late answer');
  await sleep(1200); const s2 = m.hlSnapshot(); if (!s2 || s2.accounts !== 2) bad.push(`the snapshot has ${s2 ? s2.accounts : 'no'} accounts, expected the sweep's 2`);
  return bad;
};
const nonProdProbe = async (load: Load): Promise<string[]> => {
  const bad: string[] = [];
  for (const env of ['dev', 'qa', 'staging', undefined] as const) {
    reset(env, 2); setRow(10 * MIN); const m = await load(); m.hlSnapshot(); await sleep(450);
    if (world.meta !== 1) bad.push(`${String(env)}: the sweep did not start at the first call (a stored row must change nothing here)`);
    if (m.hlSnapshot()?.accounts === 77) bad.push(`${String(env)}: the stored snapshot was restored`);
    await sweepDone(2); await flushHealth();
    if (world.reads) bad.push(`${String(env)}: ${world.reads} reads of the snapshot table`); if (world.writes.length) bad.push(`${String(env)}: ${world.writes.length} writes to the snapshot table`);
    if (world.healthRows.some((r) => r.source === 'hl-sweep')) bad.push(`${String(env)}: a heartbeat was written`);
  }
  return bad;
};
const heartbeatProbe = async (load: Load): Promise<string[]> => {
  const bad: string[] = []; const hb = () => world.healthRows.filter((r) => r.source === 'hl-sweep');
  reset('prod', 2); const m = await load(); m.hlSnapshot(); await sweepDone(2); await flushHealth();
  const g = hb(); if (g.length !== 1 || g[0].ok !== true || g[0].category !== 'market' || g[0].detail !== '2 of 2 accounts' || g[0].items !== 2) bad.push(`good sweep heartbeat: ${JSON.stringify(g)} (expected one ok row, market, "2 of 2 accounts", items 2)`);
  reset('prod', 6); world.failing = new Set([addr(1), addr(2), addr(3), addr(4)]); const m2 = await load(); m2.hlSnapshot(); await sweepDone(6); await flushHealth();
  const u = hb(); if (u.length !== 1 || u[0].ok !== false || u[0].detail !== '2 of 6 accounts') bad.push(`under half heartbeat: ${JSON.stringify(u)} (expected one not-ok row "2 of 6 accounts")`);
  reset('prod', 2); world.metaError = true; const m3 = await load(); m3.hlSnapshot(); await sleep(900); await flushHealth();
  const t = hb(); if (t.length !== 1 || t[0].ok !== false) bad.push(`a sweep that throws: heartbeat ${JSON.stringify(t)}, expected one not-ok row`);
  return bad;
};
const readOnceProbe = async (load: Load): Promise<string[]> => {
  const bad: string[] = []; reset('prod', 2); setRow(10 * MIN); const m = await load();
  for (let i = 0; i < 10; i++) { m.hlSnapshot(); await sleep(60); } await sleep(300); for (let i = 0; i < 5; i++) m.hlSnapshot();
  if (world.reads !== 1) bad.push(`${world.reads} reads of the row over 15 calls, expected exactly one`); return bad;
};
const loadReal: Load = () => fresh();

test('W. a good sweep writes one row, under half writes nothing, a failing or slow write changes nothing', { timeout: 120_000 }, async () => {
  assert.deepEqual(await writeProbe(loadReal), []); assert.deepEqual(await failingWriteProbe(loadReal), []); assert.deepEqual(await slowWriteProbe(loadReal), []);
});
test('R1. a fresh module restores the row once: time = swept_at, 44 minutes and 30 s ahead accepted, one read', { timeout: 120_000 }, async () => {
  assert.deepEqual(await restoreOkProbe(loadReal), []); assert.deepEqual(await readOnceProbe(loadReal), []);
});
test('R2. nothing is restored from a bad row (50 min, future, read error or throw, none, v 2, no marks, bad pos, 0 accounts): the sweep starts as before, nothing unhandled', { timeout: 180_000 }, async () => {
  assert.deepEqual(await notRestoredProbe(loadReal), []); assert.deepEqual(await noClientProbe(loadReal), []);
});
test('R3. under 22 minutes old starts no sweep; 30 minutes old is served while a sweep runs, then replaced', { timeout: 60_000 }, async () => {
  assert.deepEqual(await refreshProbe(loadReal), []);
});
test('R4. a read that never settles holds the sweep back by about 5 s; a late answer never replaces the sweep\'s snapshot', { timeout: 60_000 }, async () => {
  assert.deepEqual(await hangProbe(loadReal), []); assert.deepEqual(await lateProbe(loadReal), []);
});
test('N1. dev, qa, staging and unset: no read, no write, no heartbeat, the sweep starts at the first call', { timeout: 60_000 }, async () => {
  assert.deepEqual(await nonProdProbe(loadReal), []);
});
test('H1. the sweep heartbeat in production: ok for half or more, not ok under half or when the sweep throws', { timeout: 60_000 }, async () => {
  assert.deepEqual(await heartbeatProbe(loadReal), []);
});

/* ═════════════ M: planted defects, each caught by the probe named ═════════════ */
test('M1. planted defects (Dev\'s list and more): each turns its probe red; the unmodified file passes', { timeout: 1_200_000 }, async () => {
  const src = read('lib/hlSweep.ts'); const made: string[] = [];
  const alsoReplace: Record<string, [string, string]> = { 'read outside the try (neither the read nor the restore catches)': ["catch {\n    return 'error';\n  }", 'catch (e) {\n    throw e;\n  }'] };
  const muts: Array<[string, string, string, Array<(l: Load) => Promise<string[]>>]> = [
    ['the time is now(), not swept_at', 'const at = Date.parse(String((data as { swept_at?: unknown }).swept_at ?? \'\'));', 'const at = Date.now();', [restoreOkProbe]],
    ['the time is updated_at', "select('payload, swept_at')", "select('payload, updated_at')", [restoreOkProbe]],
    ['no 45 minute check', 'now - at > RESTORE_MAX_MS', 'false', [notRestoredProbe]],
    ['no future check', 'at > now + 60_000 ||', '', [notRestoredProbe]],
    ['write awaited', 'void writeStored(snap).catch(', 'await writeStored(snap).catch(', [slowWriteProbe]],
    ['read outside the try (neither the read nor the restore catches)', '} catch { /* an unreadable store is the same as none */ }', '} catch (e) { throw e; }', [noClientProbe]],
    ['no production check', "const persists = (): boolean => process.env.NEXT_PUBLIC_APP_ENV === 'prod';", 'const persists = (): boolean => true;', [nonProdProbe]],
    ['heartbeat in every environment', 'const heartbeats = persists;', 'const heartbeats = (): boolean => true;', [nonProdProbe]],
    ['an address stored', '{ v: 1, accounts: s.accounts,', "{ v: 1, from: '0x0000000000000000000000000000000000000001', accounts: s.accounts,", [writeProbe]],
    ['under half stored too', 'if (ok >= Math.ceil(list.length / 2)) {\n      snap =', 'if (true) {\n      snap =', [writeProbe]],
    ['the row is read on every call', 'if (!restoreStarted) {\n    restoreStarted = true;', 'if (true) {\n    restoreStarted = true;', [readOnceProbe, restoreOkProbe]],
    ['no read timeout (30 s)', 'const RESTORE_TIMEOUT_MS = 5000;', 'const RESTORE_TIMEOUT_MS = 30000;', [hangProbe]],
    ['the restore does not decide a due sweep', 'restoring = false; maybeSweep();', 'restoring = false;', [refreshProbe]],
    ['no heartbeat for a good sweep', "if (heartbeats()) reportHealth('hl-sweep', 'market', ok >= Math.ceil(list.length / 2), `${ok} of ${list.length} accounts`, ok);", '', [heartbeatProbe]],
  ];
  try {
    for (const [name, from, to, probes] of muts) {
      let out = src.replace(from, () => to); assert.notEqual(out, src, `mutation did not apply: ${name}`);
      if (alsoReplace[name]) { const o2 = out.replace(alsoReplace[name][0], () => alsoReplace[name][1]); assert.notEqual(o2, out, `second part of the mutation did not apply: ${name}`); out = o2; }
      const file = `lib/.mut-hlRestore-${made.length}.ts`; made.push(file); writeFileSync(new URL(`../${file}`, import.meta.url), out);
      const load: Load = () => fresh(file); let caught = false;
      for (const probe of probes) { try { if ((await probe(load)).length > 0) { caught = true; break; } } catch { caught = true; break; } }
      assert.ok(caught, `NOT caught: ${name}`);
    }
  } finally { for (const f of made) rmSync(new URL(`../${f}`, import.meta.url), { force: true }); }
});
