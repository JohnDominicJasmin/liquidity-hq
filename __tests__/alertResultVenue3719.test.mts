/* QA: #3719 "24 h and 48 h alert results are read from the same exchange as the entry" (#1651; PM 2026-12-29). The asserts of the PR's "How to test", run on the REAL resolver code with the exchanges and the database STOOD IN:
 * every exchange request is recorded (fetch), so each cell asserts WHICH venue was asked, in WHAT order, and WHICH price came back; nothing leaves the process. No live read.
 *   V1  ema_signal_15m with no `source`: Binance futures first (fapi.binance.com), when it refuses Bybit linear (category=linear), when that refuses OKX; the venue that answers ends the asking; all three refusing gives no price
 *   V2  `source` bybit: Bybit linear, then Binance futures, then OKX; `source` okx: OKX, then Binance futures, then Bybit linear; the same for strat_<id>_1h; a recorded venue that answers is the only one asked; an unknown source takes the reader's order
 *   V3  rsi and squeeze on btc: Bybit SPOT (category=spot, BTCUSDT) and nothing else, even when it refuses; on tao and on a coin with no Binance symbol (pepe): Bybit linear only, pepe under its 1000 symbol with the 1000 price factor applied
 *   V4  whales on btc and fet (Bybit lists both; the PR text says fet is not listed, the maps say it is): Bybit linear only; on a universe coin with a Binance symbol and no Bybit one (ase): Binance futures only
 *   V5  an old key (distribution, ema_cross): Binance spot, then Bybit linear, as before
 *   V6  the target time is exactly fired_at + 24 h and + 48 h and the price is the close of the candle that ENDED at or before it, on every venue (a candle that ends after the target is in the answer and must not be taken); the request window brackets the target
 *   V8  rows waiting long past their time: one coin unpriced with its target more than 6 h ago, among coins that price: counted with that coin, waitingHealth not ok and names it, the other rows resolved, `errors` empty; a row unpriced with its target less than 6 h ago is not counted
 *   V9  nothing stuck: count 0, waitingHealth ok; the late-row count is kept out of the job's own `errors` and heartbeat (the GET route reports it on `alert-outcomes:waiting` only)
 * (V7, the fire's `source`, is in alertSourceOnFire3719.test.mts.) THE PREMISES (which coin has which symbol) are asserted first, so a coin list that changes fails a control instead of testing the wrong thing.
 * NOT PROVEN HERE: the real exchanges (their shapes, rate limits), the real database, that the live resolver runs. The route's own source is copied to a dot file next to this test with one export line added (loadPriceAtTarget is not exported); the copy is deleted after the import. */
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { BINANCE_SYMS, BYBIT_SYMS, OKX_SYMS, coinRow } from '@/lib/coins';
import { resultVenues, READER_ORDER, LEGACY_ORDER } from '@/lib/outcomeVenue';
import { _resetExchangeGuard } from '@/lib/exchangeGuard';

const SRC = readFileSync(new URL('../app/api/alert-outcomes/resolve/route.ts', import.meta.url), 'utf8');
const COPY = new URL('./.route3719.copy.mts', import.meta.url);
writeFileSync(COPY, `${SRC}\nexport { loadPriceAtTarget as __load };\n`);
type RouteModule = {
  __load: (rows: Row[], hours: 24 | 48) => Promise<(row: Row) => number | null>;
  resolveWindow: (hours: 24 | 48, prices: Record<string, number>, db: unknown, loadPrices?: (rows: Row[], hours: 24 | 48) => Promise<(row: Row) => number | null>) => Promise<{ resolved: number; error?: string; waiting: { count: number; coins: string[] } }>;
  runResolve: (deps: Record<string, unknown>) => Promise<{ resolved24h: number; resolved48h: number; errors: string[]; waiting?: { count: number; coins: string[] } }>;
  waitingHealth: (w: { count: number; coins: string[] }) => { ok: boolean; detail: string };
  lateRows: (due: Row[], priced: ReadonlySet<number>, hours: 24 | 48, nowMs: number) => { count: number; coins: string[] };
  WAIT_ALARM_MS: number;
};
let route: RouteModule;
try { route = (await import(COPY.href)) as RouteModule; } finally { rmSync(COPY, { force: true }); }

interface Row { id: number; coin: string; dir: 'long' | 'short'; price_at_fire: number; fired_at?: string; rule_key?: string | null; source?: string | null }
type Venue = 'binance-futures' | 'binance-spot' | 'bybit-linear' | 'bybit-spot' | 'okx';
const STEP = 300_000;                                           // the 5-minute series: every row below has its target 2 h ago
const HOUR = 3_600_000;

let hits: Array<{ venue: Venue; url: URL }> = [];
let answers = new Set<Venue>();
const venueOf = (u: URL): Venue | null => {
  if (u.host === 'fapi.binance.com') return 'binance-futures';
  if (u.host === 'api.binance.com' && u.pathname.endsWith('/klines')) return 'binance-spot';
  if (u.host === 'api.bybit.com') return u.searchParams.get('category') === 'spot' ? 'bybit-spot' : 'bybit-linear';
  if (u.host === 'www.okx.com') return 'okx';
  return null;
};
/** the close this test puts on the candle that starts at `start` (distinct per candle, so the one that is taken says which candle it was) */
const closeOf = (start: number) => 50_000 + (Math.floor(start / STEP) % 1000);
/** the close the resolver must take for `target`: the latest candle that ENDED at or before it (independent of lib/outcomePriceAt.ts) */
const wantFor = (target: number) => closeOf(Math.floor(target / STEP) * STEP - STEP);
const starts = (target: number) => { const first = Math.floor(target / STEP) * STEP - 8 * STEP; return Array.from({ length: 14 }, (_, i) => first + i * STEP); };   // 8 candles before, 5 after the target's own: the later ones end AFTER the target
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const realFetch = globalThis.fetch;
let currentTarget = 0;
const onWire = (async (input: RequestInfo | URL) => {
  const u = new URL(String(input)); const v = venueOf(u);
  if (!v) throw new Error(`a request left for ${u.host}`);
  hits.push({ venue: v, url: u });
  if (!answers.has(v)) return json(400, { error: 'refused' });
  const ss = starts(currentTarget);
  if (v === 'binance-futures' || v === 'binance-spot') return json(200, ss.map((s) => [s, '1', '2', '0.5', String(closeOf(s)), '10']));
  if (v === 'okx') return json(200, { code: '0', data: [...ss].reverse().map((s) => [String(s), '1', '2', '0.5', String(closeOf(s)), '10', '10', '10', '1']) });
  return json(200, { result: { list: [...ss].reverse().map((s) => [String(s), '1', '2', '0.5', String(closeOf(s)), '10', '10']) } });
}) as typeof fetch;
beforeEach(() => { hits = []; answers = new Set(); _resetExchangeGuard(); globalThis.fetch = onWire; });
afterEach(() => { globalThis.fetch = realFetch; });

let nextId = 1;
const rowFor = (coin: string, ruleKey: string | null, source: string | null, hours: 24 | 48 = 24): Row => {
  const fired = Date.now() - (hours + 2) * HOUR;                  // its target (fired + hours) is 2 h ago
  return { id: nextId++, coin, dir: 'long', price_at_fire: 100, fired_at: new Date(fired).toISOString(), rule_key: ruleKey, source };
};
async function read(row: Row, hours: 24 | 48, answering: Venue[]) {
  answers = new Set(answering); hits = []; currentTarget = Date.parse(row.fired_at!) + hours * HOUR;
  const price = (await route.__load([row], hours))(row);
  return { price, asked: hits.map((h) => h.venue), hits };
}

/* ── the premises ── */
test('P0. CONTROL: the coins the cells rely on have the symbols the PR text says', () => {
  assert.ok(BINANCE_SYMS.btc && BYBIT_SYMS.btc && OKX_SYMS.btc, 'btc must have a Binance, a Bybit and an OKX symbol');
  assert.ok(BYBIT_SYMS.tao && BINANCE_SYMS.tao, 'tao must have both symbols (it is the coin that is excluded from Bybit spot by name)');
  assert.ok(BYBIT_SYMS.pepe === '1000PEPEUSDT' && !BINANCE_SYMS.pepe, 'pepe: Bybit 1000PEPEUSDT and no Binance symbol');
  /* THE PR TEXT NAMES fet AS THE WHALE COIN WITH NO BYBIT SYMBOL; the maps say otherwise (BYBIT_SYMS.fet exists), so checkWhales's FET-only Binance branch is guarded off (`|| BYBIT_SYMS[coin]`) and fet's whale entry is read from Bybit linear: the result follows it. The Binance-futures whale case is therefore tested on a coin of the universe that has a Binance symbol and no Bybit one (ase). */
  assert.ok(BINANCE_SYMS.fet && BYBIT_SYMS.fet, 'fet: a Bybit linear symbol exists in the app maps (the PR text says it does not)');
  assert.ok(!BINANCE_SYMS.ase && !BYBIT_SYMS.ase && coinRow('ase')?.binance && !coinRow('ase')?.bybit, 'ase: in the universe only, with a Binance symbol and no Bybit symbol');
  assert.deepEqual([...READER_ORDER], ['binance-futures', 'bybit-linear', 'okx']);
  assert.deepEqual([...LEGACY_ORDER], ['binance-spot', 'bybit-linear']);
});

/* ── V1 ── */
test('V1. ema_signal_15m, no source: Binance futures, then Bybit linear, then OKX; the answering venue ends the asking', async () => {
  const row = rowFor('btc', 'ema_signal_15m', null);
  const t = Date.parse(row.fired_at!) + 24 * HOUR;
  const a = await read(row, 24, ['binance-futures', 'bybit-linear', 'okx']);
  assert.deepEqual(a.asked, ['binance-futures'], 'only Binance futures is asked when it answers');
  assert.equal(a.hits[0].url.pathname, '/fapi/v1/klines');
  assert.equal(a.price, wantFor(t));
  const b = await read(row, 24, ['bybit-linear', 'okx']);
  assert.deepEqual(b.asked, ['binance-futures', 'bybit-linear'], 'Binance futures refused: Bybit linear is next, OKX is not asked');
  assert.equal(b.hits[1].url.searchParams.get('category'), 'linear'); assert.equal(b.hits[1].url.searchParams.get('symbol'), BYBIT_SYMS.btc);
  assert.equal(b.price, wantFor(t));
  const c = await read(row, 24, ['okx']);
  assert.deepEqual(c.asked, ['binance-futures', 'bybit-linear', 'okx'], 'both refused: OKX is the last');
  assert.equal(c.hits[2].url.pathname, '/api/v5/market/candles'); assert.equal(c.hits[2].url.searchParams.get('instId'), OKX_SYMS.btc);
  assert.equal(c.price, wantFor(t));
  const d = await read(row, 24, []);
  assert.deepEqual(d.asked, ['binance-futures', 'bybit-linear', 'okx']); assert.equal(d.price, null, 'every venue refusing leaves the row for the next run (no price)');
});

/* ── V2 ── */
for (const key of ['ema_signal_15m', 'strat_ema_stack_1h']) {
  test(`V2. ${key}: the venue in source is asked first, then the reader's order`, async () => {
    const row = (src: string | null) => rowFor('btc', key, src);
    const bybit = await read(row('bybit'), 24, []);
    assert.deepEqual(bybit.asked, ['bybit-linear', 'binance-futures', 'okx'], 'source bybit');
    const okx = await read(row('okx'), 24, []);
    assert.deepEqual(okx.asked, ['okx', 'binance-futures', 'bybit-linear'], 'source okx');
    const bf = await read(row('binance-futures'), 24, []);
    assert.deepEqual(bf.asked, ['binance-futures', 'bybit-linear', 'okx'], 'source binance-futures');
    const unknown = await read(row('some-other-exchange'), 24, []);
    assert.deepEqual(unknown.asked, ['binance-futures', 'bybit-linear', 'okx'], 'an unknown source takes the reader order');
    const r = row('okx'); const t = Date.parse(r.fired_at!) + 24 * HOUR;
    const only = await read(r, 24, ['okx', 'binance-futures']);
    assert.deepEqual(only.asked, ['okx'], 'the recorded venue answers: no other venue is asked'); assert.equal(only.price, wantFor(t));
  });
}
test('V2b. resultVenues itself (pure): the same orders, and a key that only starts like an EMA key', () => {
  const L = { binance: true, bybit: true };
  assert.deepEqual([...resultVenues('ema_signal_4h', 'btc', 'okx', L)], ['okx', 'binance-futures', 'bybit-linear']);
  assert.deepEqual([...resultVenues('strat_sr_flip_15m', 'btc', 'bybit', L)], ['bybit-linear', 'binance-futures', 'okx']);
  assert.deepEqual([...resultVenues('ema_signal_4h', 'btc', undefined, L)], [...READER_ORDER]);
  assert.deepEqual([...resultVenues('ema_cross', 'btc', 'bybit', L)], [...LEGACY_ORDER], 'ema_cross is an old key: its source is ignored');
});

/* ── V3 ── */
for (const key of ['rsi', 'squeeze']) {
  test(`V3. ${key}: btc reads Bybit spot only; tao and pepe read Bybit linear only`, async () => {
    const btc = rowFor('btc', key, null); const t = Date.parse(btc.fired_at!) + 24 * HOUR;
    const ok = await read(btc, 24, ['bybit-spot', 'binance-futures', 'bybit-linear', 'okx']);
    assert.deepEqual(ok.asked, ['bybit-spot']); assert.equal(ok.hits[0].url.searchParams.get('category'), 'spot'); assert.equal(ok.hits[0].url.searchParams.get('symbol'), 'BTCUSDT'); assert.equal(ok.price, wantFor(t));
    const refused = await read(btc, 24, ['binance-futures', 'bybit-linear', 'okx', 'binance-spot']);
    assert.deepEqual(refused.asked, ['bybit-spot'], 'Bybit spot refusing is not a reason to ask another venue: the entry had one market only'); assert.equal(refused.price, null);
    const tao = rowFor('tao', key, null);
    const taoR = await read(tao, 24, ['bybit-linear', 'bybit-spot']);
    assert.deepEqual(taoR.asked, ['bybit-linear']); assert.equal(taoR.hits[0].url.searchParams.get('category'), 'linear'); assert.equal(taoR.hits[0].url.searchParams.get('symbol'), BYBIT_SYMS.tao);
    const pepe = rowFor('pepe', key, null); const tp = Date.parse(pepe.fired_at!) + 24 * HOUR;
    const pepeR = await read(pepe, 24, ['bybit-linear', 'bybit-spot']);
    assert.deepEqual(pepeR.asked, ['bybit-linear']); assert.equal(pepeR.hits[0].url.searchParams.get('symbol'), '1000PEPEUSDT');
    assert.ok(pepeR.price != null && Math.abs(pepeR.price - wantFor(tp) * 0.001) < 1e-9, `pepe is priced per token (the 1000 factor): ${pepeR.price} against ${wantFor(tp) * 0.001}`);
  });
}

/* ── V4 ── */
test('V4. whales: btc and fet (Bybit lists both) read Bybit linear only; a coin with a Binance symbol and no Bybit one (ase) reads Binance futures only', async () => {
  const btc = rowFor('btc', 'whales', null);
  const a = await read(btc, 24, ['bybit-linear', 'binance-futures']); assert.deepEqual(a.asked, ['bybit-linear']);
  const b = await read(btc, 24, ['binance-futures']); assert.deepEqual(b.asked, ['bybit-linear']); assert.equal(b.price, null, 'Bybit refusing is not a reason to ask Binance for btc');
  const fet = rowFor('fet', 'whales', null); const tf = Date.parse(fet.fired_at!) + 24 * HOUR;
  const f = await read(fet, 24, ['bybit-linear', 'binance-futures']);
  assert.deepEqual(f.asked, ['bybit-linear'], 'fet has a Bybit symbol, so its whale result is read from Bybit linear, where its entry was read'); assert.equal(f.price, wantFor(tf));
  const ase = rowFor('ase', 'whales', null); const t = Date.parse(ase.fired_at!) + 24 * HOUR;
  const c = await read(ase, 24, ['binance-futures', 'bybit-linear']);
  assert.deepEqual(c.asked, ['binance-futures']); assert.equal(c.hits[0].url.pathname, '/fapi/v1/klines'); assert.equal(c.hits[0].url.searchParams.get('symbol'), coinRow('ase')!.binance); assert.equal(c.price, wantFor(t));
});

/* ── V5 ── */
test('V5. an old key reads Binance spot, then Bybit linear, as fetchKlines did', async () => {
  for (const key of ['distribution', 'ema_cross']) {
    const row = rowFor('btc', key, 'okx'); const t = Date.parse(row.fired_at!) + 24 * HOUR;
    const a = await read(row, 24, ['binance-spot', 'binance-futures', 'bybit-linear']);
    assert.deepEqual(a.asked, ['binance-spot'], key); assert.equal(a.hits[0].url.pathname, '/api/v3/klines'); assert.equal(a.price, wantFor(t));
    const b = await read(row, 24, ['bybit-linear', 'okx', 'binance-futures']);
    assert.deepEqual(b.asked, ['binance-spot', 'bybit-linear'], `${key}: Binance spot refused, Bybit linear next, then nothing`); assert.equal(b.hits[1].url.searchParams.get('category'), 'linear'); assert.equal(b.price, wantFor(t));
  }
});

/* ── V6 ── */
const CASES: Array<{ key: string; src: string | null; venue: Venue }> = [
  { key: 'ema_signal_15m', src: null, venue: 'binance-futures' }, { key: 'ema_signal_15m', src: 'bybit', venue: 'bybit-linear' }, { key: 'strat_ema_stack_1h', src: 'okx', venue: 'okx' },
  { key: 'rsi', src: null, venue: 'bybit-spot' }, { key: 'whales', src: null, venue: 'bybit-linear' }, { key: 'distribution', src: null, venue: 'binance-spot' },
];
for (const hours of [24, 48] as const) for (const c of CASES) test(`V6. ${hours} h, ${c.key}${c.src ? ' (' + c.src + ')' : ''} on ${c.venue}: the target is fired_at + ${hours} h and the price is the close of the candle that ended at or before it`, async () => {
  const row = rowFor('btc', c.key, c.src, hours); const target = Date.parse(row.fired_at!) + hours * HOUR;
  const r = await read(row, hours, [c.venue]);
  assert.deepEqual(r.asked, [c.venue]); assert.equal(r.price, wantFor(target), `the close of the candle ending at or before ${new Date(target).toISOString()} was not taken`);
  const later = starts(target).filter((s) => s + STEP > target).map(closeOf);
  assert.ok(!later.includes(r.price!) || later.length === 0 || r.price === wantFor(target), 'a candle that ends after the target was taken');
  const u = r.hits[0].url;
  if (c.venue === 'okx') { const after = Number(u.searchParams.get('after')), limit = Number(u.searchParams.get('limit')); assert.ok(after > target && after - limit * STEP <= target, `the OKX window (before ${after}, ${limit} bars) does not cover the target ${target}`); }
  else { const lo = Number(u.searchParams.get('startTime') ?? u.searchParams.get('start')), hi = Number(u.searchParams.get('endTime') ?? u.searchParams.get('end')); assert.ok(lo <= target && target <= hi, `the request window ${lo}..${hi} does not bracket the target ${target}`); }
  /* 24 and 48 h of the same fire give two different targets and so two different closes */
  if (hours === 48) { const r24 = await read({ ...row, id: nextId++ }, 24, [c.venue]); assert.notEqual(r24.price, r.price, 'the 24 h and the 48 h results of one fire are read at the same time'); }
});

/* ── V8, V9: the late rows (the database and the price loader are doubles) ── */
type DbRow = { id: number; coin: string; dir: 'long' | 'short'; price_at_fire: number; fired_at: string };
function makeDb(rows: DbRow[]) {
  const rpcs: Array<Record<string, unknown>> = [];
  const chain = { select: () => chain, eq: () => chain, gte: () => chain, lte: () => chain, order: () => chain, limit: async () => ({ data: rows, error: null }) };
  return { rpcs, db: { from: () => chain, rpc: async (_fn: string, args: Record<string, unknown>) => { rpcs.push(args); return { data: (args.p_rows as unknown[]).length, error: null }; } } };
}
const ago = (h: number) => new Date(Date.now() - h * HOUR).toISOString();
const dbRow = (id: number, coin: string, firedHoursAgo: number): DbRow => ({ id, coin, dir: 'long', price_at_fire: 100, fired_at: ago(firedHoursAgo) });
/** a price loader that prices the coins in `priced` only */
const loaderFor = (priced: string[]) => async () => (row: Row) => (priced.includes(row.coin) ? 101 : null);

test('V8. a coin unpriced with its target more than 6 h ago is counted with its name, the others resolve, the job does not fail', async () => {
  /* 24 h window: btc fired 40 h ago (target 16 h ago: late), sol fired 25 h ago (target 1 h ago: not late), eth fired 40 h ago and priced */
  const { db, rpcs } = makeDb([dbRow(1, 'btc', 40), dbRow(2, 'eth', 40), dbRow(3, 'sol', 25)]);
  const w = await route.resolveWindow(24, { eth: 1 }, db, loaderFor(['eth']));
  assert.equal(w.error, undefined, 'late rows must not make the window an error');
  assert.equal(w.resolved, 1, 'the priced row is resolved'); assert.deepEqual((rpcs[0].p_rows as Array<{ id: number }>).map((r) => r.id), [2]);
  assert.deepEqual(w.waiting, { count: 1, coins: ['btc'] }, 'only btc (target 16 h ago) is counted; sol (target 1 h ago) is not');
  const h = route.waitingHealth(w.waiting); assert.equal(h.ok, false); assert.match(h.detail, /btc/); assert.match(h.detail, /1 rows? waiting/);
  const run = await route.runResolve({ db, fetchPrices: async () => ({ eth: 1 }), loadPrices: loaderFor(['eth']) });
  assert.deepEqual(run.errors, [], 'the late rows never reach the job\'s errors'); assert.equal(run.waiting?.coins.includes('btc'), true); assert.equal(run.waiting?.coins.includes('sol'), false);
});
test('V8b. lateRows: the edge is WAIT_ALARM_MS, rows priced are never late, coins are listed once and sorted', () => {
  const now = Date.now(); const mk = (id: number, coin: string, targetAgoMs: number): Row => ({ id, coin, dir: 'long', price_at_fire: 1, fired_at: new Date(now - targetAgoMs - 24 * HOUR).toISOString() });
  const due = [mk(1, 'sol', route.WAIT_ALARM_MS + 60_000), mk(2, 'btc', route.WAIT_ALARM_MS + 120_000), mk(3, 'btc', route.WAIT_ALARM_MS + 180_000), mk(4, 'eth', route.WAIT_ALARM_MS - 60_000), mk(5, 'ada', route.WAIT_ALARM_MS + 240_000)];
  assert.deepEqual(route.lateRows(due, new Set([5]), 24, now), { count: 3, coins: ['btc', 'sol'] });
  assert.equal(route.WAIT_ALARM_MS, 6 * HOUR);
});
test('V9. nothing stuck: count 0, ok, and the job answers as before', async () => {
  const { db, rpcs } = makeDb([dbRow(1, 'btc', 40), dbRow(2, 'eth', 40)]);
  const w = await route.resolveWindow(24, { btc: 1, eth: 1 }, db, loaderFor(['btc', 'eth']));
  assert.deepEqual(w.waiting, { count: 0, coins: [] }); assert.equal(w.resolved, 2); assert.equal(rpcs.length, 1); assert.equal(w.error, undefined);
  const h = route.waitingHealth(w.waiting); assert.equal(h.ok, true);
  const run = await route.runResolve({ db, fetchPrices: async () => ({ btc: 1, eth: 1 }), loadPrices: loaderFor(['btc', 'eth']) });
  assert.deepEqual(run.errors, []); assert.deepEqual(run.waiting, { count: 0, coins: [] });
  /* the heartbeat and the late-row health are two separate reports: the GET route's heartbeat line does not read `waiting`, the late rows have their own key */
  const get = SRC.slice(SRC.indexOf('export async function GET'));
  const beat = get.split('\n').find((l) => /reportHealth\('alert-outcomes', 'market'/.test(l)) ?? '';
  assert.ok(beat && !/waiting/.test(beat), 'the job heartbeat reads the late rows');
  assert.match(get, /reportHealth\('alert-outcomes:waiting', 'market'/);
});
