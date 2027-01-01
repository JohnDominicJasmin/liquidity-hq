/* QA, #3635 (row 208): when Bybit refuses, a latest-N live read gets the last good candles for the same request IF they still describe the market now. keptBybitCandles(body, fetchedAt, intervalMs, now) is pure, so it is checked by PROPERTIES of what it serves, not by re-deriving its rule:
 *   K1 a read inside the current candle: all of it is served, forming row included
 *   K2 a candle closed since the read: the half-finished row is never served as a closed one; when nothing current is left, nothing (the route answers 502 as before)
 *   K3 a read made after the close: everything is served
 *   K4 a read within the slack after a close would leave a hole in the middle: nothing is served
 *   K5 bad input gives nothing and the input is never changed; the rest of the body is kept
 *   K6 PROPERTIES over many random moments and timeframes: (a) every served row that has ended by now ended before the answer was stored minus the read slack (it is a real closed row), (b) the served rows are consecutive candles, (c) the newest served row is the candle that just closed or the current one, never older, (d) only rows of the kept answer are served
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { keptBybitCandles, READ_SLACK_MS } from '../lib/keptCandles.ts';

const body = (opens: number[]) => ({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol: 'XAUUSDT', list: opens.map((o, i) => [String(o), '1', '2', '0.5', '1.5', String(10 + i), '0']) }, retExtInfo: {}, time: 1 });
const grid = (tf: number, newestOpen: number, n: number) => Array.from({ length: n }, (_, i) => newestOpen - i * tf);   // newest first
const opensOf = (b: ReturnType<typeof keptBybitCandles>) => (b ? (b.result as { list: string[][] }).list.map((r) => Number(r[0])) : null);
const TF = 15 * 60_000; const BOUNDARY = Math.floor(1_900_000_000_000 / TF) * TF;

test('K1. a read inside the current candle: the whole answer is served, the forming row included', () => {
  const list = grid(TF, BOUNDARY, 6); const out = keptBybitCandles(body(list), BOUNDARY + 100_000, TF, BOUNDARY + 400_000);
  assert.deepEqual(opensOf(out), list, 'the forming row (the current candle) is what a fresh live read returns too');
});

test('K2. a candle closed since the read: its half-finished row is never served as closed; with nothing current left, nothing', () => {
  const list = grid(TF, BOUNDARY - TF, 6);   // the newest row is the candle that was forming when it was read: it ends at BOUNDARY
  const out = keptBybitCandles(body(list), BOUNDARY - 20_000, TF, BOUNDARY + 5_000);
  assert.equal(out, null, 'the row that closed after the read is dropped; the newest left is older than the candle that just closed: 502 as before');
  const mid = keptBybitCandles(body(grid(TF, BOUNDARY - TF, 6)), BOUNDARY - 20_000, TF, BOUNDARY - 1_000); assert.deepEqual(opensOf(mid), grid(TF, BOUNDARY - TF, 6), 'CONTROL: one second before the close nothing has ended yet, all of it is served');
});

test('K3. a read made after the close: everything is served', () => {
  const list = grid(TF, BOUNDARY, 6); const out = keptBybitCandles(body(list), BOUNDARY + 40_000, TF, BOUNDARY + 70_000);
  assert.deepEqual(opensOf(out), list, 'the closed rows were read after they ended (more than the slack ago), the new row is forming');
});

test('K4. a read within the slack after a close would leave a hole in the middle: nothing is served', () => {
  const list = grid(TF, BOUNDARY, 6); const out = keptBybitCandles(body(list), BOUNDARY + 10_000, TF, BOUNDARY + 12_000);
  assert.equal(out, null, 'the candle that just closed may have been read while forming (stored 10 s after the close, read up to 15 s earlier) and is removed; the forming row on one side and older rows on the other would be a hole');
});

test('K5. bad input gives nothing, the input is never changed, the rest of the body is kept', () => {
  const b = body(grid(TF, BOUNDARY, 4)); const before = JSON.stringify(b);
  assert.equal(keptBybitCandles(b, BOUNDARY + 100_000, 0, BOUNDARY + 200_000), null, 'no period'); assert.equal(keptBybitCandles(b, NaN, TF, BOUNDARY + 200_000), null, 'no stored time'); assert.equal(keptBybitCandles(b, BOUNDARY + 1, TF, NaN), null, 'no clock');
  assert.equal(keptBybitCandles({ result: { list: [] } }, 1, TF, 2), null, 'an empty list'); assert.equal(keptBybitCandles(null, 1, TF, 2), null, 'no body'); assert.equal(keptBybitCandles({ result: { list: ['x', 5, null] } }, BOUNDARY, TF, BOUNDARY + 1), null, 'rows that are not rows');
  const out = keptBybitCandles(b, BOUNDARY + 100_000, TF, BOUNDARY + 200_000)!; assert.equal(JSON.stringify(b), before, 'the kept answer itself is not touched');
  assert.equal(out.retCode, 0); assert.equal((out.result as { symbol: string }).symbol, 'XAUUSDT'); assert.equal((out as { retMsg: string }).retMsg, 'OK');
});

test('K6. properties over many random moments and timeframes', () => {
  let seed = 7; const rnd = () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };
  let served = 0, refused = 0;
  for (let i = 0; i < 4000; i += 1) {
    const tf = [60_000, 300_000, 900_000, 3_600_000, 14_400_000][Math.floor(rnd() * 5)]; const nowBoundary = Math.floor(1_900_000_000_000 / tf) * tf;
    const now = nowBoundary + Math.floor(rnd() * tf * 1.4) - Math.floor(tf * 0.2);   // around a boundary, both sides
    const fetchedAt = now - Math.floor(rnd() * tf * 2.2); const newestOpen = Math.floor((fetchedAt - Math.floor(rnd() * 20_000)) / tf) * tf;   // the newest row was forming when it was read
    const list = grid(tf, newestOpen, 2 + Math.floor(rnd() * 8)); const out = keptBybitCandles(body(list), fetchedAt, tf, now); const opens = opensOf(out);
    if (!opens) { refused += 1; continue; } served += 1;
    for (const o of opens) if (o + tf <= now) assert.ok(o + tf <= fetchedAt - READ_SLACK_MS, `(a) a served row that has ended by now was read before it ended: open ${o}, tf ${tf}, stored ${fetchedAt}, now ${now}`);
    for (let k = 1; k < opens.length; k += 1) assert.equal(opens[k - 1] - opens[k], tf, '(b) consecutive candles, no hole');
    const justClosedOpen = Math.floor(now / tf) * tf - tf; assert.ok(opens[0] >= justClosedOpen, `(c) the newest served row is older than the candle that just closed: ${opens[0]} < ${justClosedOpen}`);
    assert.ok(opens.every((o) => list.includes(o)) && opens.length <= list.length, '(d) only rows of the kept answer are served');
  }
  assert.ok(served > 200 && refused > 200, `CONTROL: the sweep reached both outcomes (served ${served}, refused ${refused})`);
});

/* ───────────── the route, cachedPeek and the later try ───────────── */
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { cached, cachedPeek } from '../lib/apiCache.ts';
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const must = (s: string, re: RegExp, what: string) => { const m = re.exec(s); assert.ok(m, `CONTROL: ${what} not found`); return m!; };

test('R1-R3. the route serves the kept answer only for a latest-N live Bybit read refused with 429 or 418, never stores it, and keeps the 502 otherwise', () => {
  const route = read('app/api/market/klines/route.ts');
  const at = route.indexOf("if (source === 'bybit' && !isRange && !closedOnly && (status === 429 || status === 418)) {"); assert.ok(at > 0, 'CONTROL: the kept path was not found');
  const end = route.indexOf('logDeep502(', at); const block = route.slice(at, end); assert.ok(end > at, 'CONTROL: the 502 follows the kept path');
  assert.equal((route.match(/status === 429 \|\| status === 418\)\) \{\n\s*const iv/g) ?? []).length, 1, 'one kept path');
  assert.match(block, /cachedPeek<unknown>\(key, 2 \* iv\)/, 'it peeks the cache with the key of the read'); assert.match(block, /'Cache-Control': 'no-store'/); assert.match(block, /'X-LHQ-Candles': 'last-good'/); assert.match(block, /'X-LHQ-Candles-Fetched-At'/);
  assert.equal(/\bcached\(|cachedStale\(|\.set\(/.test(block), false, 'nothing is written to the cache: the next good read replaces it at once');
  assert.ok(route.indexOf("if (source === 'bybit' && !isRange && !closedOnly") < route.indexOf("return apiError('market-klines', e, 502"), 'the 502 is the fall-through when nothing good is kept');
  /* the live read stores under readKeyFor(key), the kept path peeks `key`: they are the same for a live read because the late redirect is only ever set by a closed=1 read (whose key carries the closed tag) */
  must(route, /: await cached\(\n\s*readKeyFor\(key\), ttl,/, 'the live read stores under readKeyFor(key)');
  const sets = [...route.matchAll(/lateRedirect\.set\(/g)].map((m) => m.index!); const closedBlock = route.indexOf('if (!isRange && closedOnly && ivMs != null'), closedEnd = route.indexOf('const body = isRange ? raw', closedBlock); assert.ok(sets.length >= 1 && closedBlock > 0 && closedEnd > closedBlock, 'CONTROL: the redirect writes were found');
  assert.ok(sets.every((i) => i > closedBlock && i < closedEnd), 'the late redirect is only set inside the closed=1 branch: a live read is always stored under its own key, so cachedPeek(key) finds it'); assert.match(route, /const key = `klines:\$\{source\}:\$\{symbol\}:\$\{interval\}:\$\{limit\}\$\{closedTag\}\$\{takerOnly \? ':taker' : ''\}`;/, 'a closed read has its own key (the closed tag) AND a taker read has its own (row 374: the suffix), so neither is served the other\'s body');
  assert.match(route, /const takerOnly = q\.get\('taker'\) === '1' && source === 'binance-futures';/, 'the taker read is the Binance futures read with taker=1');
});

test('P1. cachedPeek returns a stored good value under its own key only, and never a held failure', async () => {
  const key = `klines:bybit:XAUUSDT:15:121:${Math.random()}`; await cached(key, 1_000, async () => ({ good: 1 }));
  const hit = cachedPeek<{ good: number }>(key, 60_000); assert.deepEqual(hit?.data, { good: 1 }); assert.ok(hit!.ts <= Date.now() && hit!.ts > Date.now() - 5_000);
  assert.equal(cachedPeek(key.replace(':121:', ':122:'), 60_000), null, 'another limit: nothing'); assert.equal(cachedPeek(key.replace('XAUUSDT', 'BTCUSDT'), 60_000), null, 'another symbol: nothing'); assert.equal(cachedPeek(key, 0), null, 'older than the allowed age: nothing');
  const bad = `klines:bybit:FAILUSDT:15:121:${Math.random()}`; await assert.rejects(cached(bad, 1_000, async () => { throw new Error('refused'); }, { failTtlMs: 30_000 })); assert.equal(cachedPeek(bad, 60_000), null, 'a held failure is never returned');
});

test('L1. the later try: one per coin per poll, 40 to 60 s later, dropped when the provider is off, never scheduled by a later try', () => {
  const src = read('components/MarketProvider.tsx');
  const text = must(src, /(const scheduleLateTry = \(coin: CoinId\) => \{[\s\S]*?\n    \};)\n    const readCoin/, 'scheduleLateTry')[1];
  const fn = strip(`function build(klineLateTryRef: { current: Map<string, unknown> }, enabledRef: { current: boolean }, readCoin: (c: string, late: boolean) => unknown, setTimeout: (f: () => void, ms: number) => unknown) { ${text.replace('(coin: CoinId)', '(coin: string)')}\n return scheduleLateTry; }`);
  const make = (enabled: boolean) => { const timers = new Map<string, unknown>(); const fired: Array<() => void> = []; const delays: number[] = []; const reads: Array<[string, boolean]> = []; const enabledRef = { current: enabled };
    const schedule = (new Function(`${fn}\nreturn build;`)() as (...a: unknown[]) => (c: string) => void)({ current: timers }, enabledRef, (c: string, late: boolean) => { reads.push([c, late]); }, (f: () => void, ms: number) => { fired.push(f); delays.push(ms); return fired.length; });
    return { schedule, timers, fired, delays, reads, enabledRef }; };
  const a = make(true); a.schedule('xau'); a.schedule('xau'); a.schedule('pepe'); assert.equal(a.fired.length, 2, 'one timer per coin: the second ask for the same coin schedules nothing'); assert.ok(a.delays.every((d) => d >= 40_000 && d < 60_000), `40 to 60 s: ${a.delays}`);
  a.fired[0](); assert.deepEqual(a.reads, [['xau', true]], 'it reads that coin once, marked as the later try'); assert.equal(a.timers.has('xau'), false, 'and forgets it'); assert.equal(a.timers.has('pepe'), true);
  const off = make(false); off.schedule('xau'); off.fired[0](); assert.deepEqual(off.reads, [], 'a provider that was switched off reads nothing');
  const body = must(src, /if \(d === null\) \{ if \(!lateTry\) scheduleLateTry\(coin\); return; \}/, 'the failed read schedules the later try only when it is not one itself');
  assert.ok(body[0].includes('!lateTry'), 'a later try that fails schedules nothing');
});
