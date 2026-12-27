/* QA: #3634 (row 209) "what QA asserts" beyond the unit rule (oiTrendRule209): the first load, the life of a label, an unreadable reading, a resume. Written from the PR text.
 *   B1 bootstrapReadings: oi is the points' openInterest as given (contracts), price is the candle open, nothing multiplied in
 *   B2 bootstrapHistory: one reading per point that lines up with a candle; no candle, a bad number or zero left out; oldest first; empty for missing input
 *   B3 points one step behind the candles still answer: 15 candles for 13 points (candles one step ahead) answer; the old 13 candles (the oldest point has none) do not; the first load asks for 15
 *   U1 liveOiTrend: a newest reading with oi NaN, 0 or negative = unreadable, not answered, trend null; readable with a baseline about 60 minutes old = answered; readable without one = neither
 *   U2 an unreadable reading writes oiTrend: null, oiTrendAnswered: false (it clears the label); the size in the patch is still `oi: curOI`; the live reading comes from item.openInterest
 *   L1 the label's life: cleared at 20 minutes and not at 19 (oiLabelExpired and the sweep)     L2 the sweep is on its own 60-second timer, outside the tickers' success path, so a failed tickers read clears it too
 *   R1 the first-load read again: never on a hidden page; at most once per 20 minutes (a coin with NO points at all included); a 2-hour gap with one fresh reading runs it once
 *   R2 the seeded history is in the live poll's price unit (x bybitPriceFactor: 1000PEPE / 1000BONK) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
import { bootstrapReadings, bootstrapHistory, liveOiTrend, oiLabelExpired, noHourOldReading, OI_LABEL_MAX_AGE_MS, OI_TREND_WINDOW_MS, type OiReading } from '../lib/oiTrendWindow.ts';

const MIN = 60_000, T1 = 1_800_000_000_000;
const SRC = readFileSync(new URL('../components/MarketProvider.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const points = (n: number, oi = (i: number) => 1000 + i) => Array.from({ length: n }, (_, i) => ({ timestamp: String(T1 - i * 5 * MIN), openInterest: String(oi(i)) }));   // newest first
const candles = (fromStep: number, toStep: number) => { const out: string[][] = []; for (let s = fromStep; s >= toStep; s--) out.push([String(T1 - s * 5 * MIN), String(50 + s), '0', '0', '0']); return out; };   // step 0 = T1

test('B1. bootstrapReadings: contracts as given, the candle open as the price, nothing multiplied in', () => {
  const r = bootstrapReadings(points(13), candles(12, 0))!;
  assert.deepEqual(r, [{ t: T1 - 60 * MIN, oi: 1012, price: 62 }, { t: T1, oi: 1000, price: 50 }]);
});

test('B2. bootstrapHistory: one reading per point that lines up, no candle / bad number / zero left out, oldest first, empty for missing input', () => {
  const pts = points(13); const kl = candles(12, 0).filter((k) => k[0] !== String(T1 - 3 * 5 * MIN));   // the candle of step 3 is missing
  pts[5] = { ...pts[5], openInterest: 'n/a' }; pts[7] = { ...pts[7], openInterest: '0' };
  const h = bootstrapHistory(pts, kl);
  assert.equal(h.length, 13 - 3, `one reading per point that lines up: expected 10, got ${h.length}`);
  assert.deepEqual(h.map((x) => x.t), [...h.map((x) => x.t)].sort((a, b) => a - b), 'not oldest first');
  assert.ok(!h.some((x) => x.t === T1 - 3 * 5 * MIN || x.t === T1 - 5 * 5 * MIN || x.t === T1 - 7 * 5 * MIN), 'a point with no candle, a bad number or zero is in the history');
  assert.ok(h.every((x) => x.oi > 0 && x.price > 0), 'a reading with no usable number is in the history');
  assert.deepEqual(bootstrapHistory(undefined, kl), []); assert.deepEqual(bootstrapHistory(pts, undefined), []); assert.deepEqual(bootstrapHistory([], []), []);
});

test('B3. points one step behind the candles still answer; the first load asks for 15 candles', () => {
  assert.ok(bootstrapReadings(points(13), candles(13, -1)), 'candles one step ahead of the points (15 candles for 13 points) give no answer');
  assert.equal(bootstrapReadings(points(13), candles(11, -1)), null, 'CONTROL: 13 candles one step ahead leave the oldest point without a candle: no answer (the old fault)');
  assert.match(SRC, /kline-batch\?interval=5&limit=15/, 'the first load does not ask for 15 five-minute candles');
});

test('U1. liveOiTrend: unreadable newest reading, readable with a baseline, readable without one', () => {
  const now = T1 + 5 * MIN; const hist: OiReading[] = [{ t: now - OI_TREND_WINDOW_MS, oi: 1000, price: 100 }];
  for (const bad of [NaN, 0, -5]) { const r = liveOiTrend(hist, { t: now, oi: bad, price: 100 }, now); assert.deepEqual([r.unreadable, r.answered, r.trend], [true, false, null], `oi ${bad}`); }
  const noPrice = liveOiTrend(hist, { t: now, oi: 1000, price: 0 }, now); assert.equal(noPrice.unreadable, true, 'a reading with no price is readable');
  const ok = liveOiTrend(hist, { t: now, oi: 1000, price: 100.4 }, now); assert.deepEqual([ok.answered, ok.unreadable, ok.trend], [true, false, null], 'contracts unchanged, price +0.4 %: answered, no label (not strong_up)');
  const none = liveOiTrend([], { t: now, oi: 1000, price: 100.4 }, now); assert.deepEqual([none.answered, none.unreadable], [false, false], 'no baseline: neither');
});

test('U2. an unreadable reading clears the label; the patch size is still curOI; the live reading comes from item.openInterest', () => {
  assert.match(SRC, /oiRead\.answered \? \{ oiTrend: oiRead\.trend, oiTrendAnswered: true \} : oiRead\.unreadable \? \{ oiTrend: null, oiTrendAnswered: false \} : \{\}/, 'the patch does not clear the label for an unreadable reading');
  assert.match(SRC, /\boi: curOI,/, 'the size in the patch is no longer curOI (the dollar figure the page shows)');
  assert.match(SRC, /const curContracts = parseFloat\(item\.openInterest \?\? ''\);/, 'the live reading is not the tickers\' openInterest');
  assert.match(SRC, /liveOiTrend\([^\n]*\{ t: nowT, oi: curContracts, price: curPrice \}/, 'liveOiTrend is not handed the contracts');
});

const slice = (from: string, to: string) => { const a = SRC.indexOf(from); const b = SRC.indexOf(to, a); assert.ok(a >= 0 && b > a, `block not found: ${from}`); return SRC.slice(a, b); };
/** the component's own closure, run against stubs and a controlled clock */
const makeSweep = (answeredAt: Record<string, number>, now: () => number) => {
  const cleared: Array<[string, unknown]> = []; let rebootstraps = 0;
  const code = slice('    const oiLabelSweep = () => {', '    const oiSweepTimer').replace(/Date\.now\(\)/g, 'NOW()').replace(/\bupdateCoin\(([^;]+)\);/, 'updateCoin($1);').replace(/oiRebootstrapIfNeeded\(\)/g, 'REBOOT()');
  new Function('oiAnsweredAtRef', 'oiLabelExpired', 'updateCoin', 'REBOOT', 'NOW', strip(`${code}; globalThis.__sweep = oiLabelSweep;`))({ current: answeredAt }, oiLabelExpired, (c: string, p: unknown) => cleared.push([c, p]), () => { rebootstraps++; }, now);
  return { run: () => (globalThis as unknown as { __sweep: () => void }).__sweep(), cleared, get rebootstraps() { return rebootstraps; } };
};

test('L1. a label is cleared at 20 minutes and not at 19', () => {
  assert.equal(OI_LABEL_MAX_AGE_MS, 20 * MIN, 'the limit is not 20 minutes');
  assert.equal(oiLabelExpired(T1, T1 + 19 * MIN + 59_999), false, 'cleared before 20 minutes'); assert.equal(oiLabelExpired(T1, T1 + 20 * MIN), true, 'not cleared at 20 minutes'); assert.equal(oiLabelExpired(undefined, T1 + 99 * MIN), false, 'a coin with no label is "expired"');
  let now = T1 + 19 * MIN + 59_000; const s = makeSweep({ btc: T1, eth: T1 + MIN }, () => now);
  s.run(); assert.deepEqual(s.cleared, [], 'the sweep cleared a label younger than 20 minutes');
  now = T1 + 20 * MIN; s.run();
  assert.deepEqual(s.cleared, [['btc', { oiTrend: null, oiTrendAnswered: false }]], 'at 20 minutes the sweep clears exactly the label that is 20 minutes old, as { oiTrend: null, oiTrendAnswered: false }');
  now = T1 + 21 * MIN; s.run(); assert.deepEqual(s.cleared.map((c) => c[0]), ['btc', 'eth'], 'the next label is not cleared when it turns 20'); assert.equal(s.rebootstraps, 2, 'a clear on a page in front does not ask the first-load read again');
});

test('L2. the sweep runs on its own 60-second timer, outside the tickers\' success path, so a failed tickers read clears a label too', () => {
  assert.match(SRC, /const oiSweepTimer = setInterval\(oiLabelSweep, 60_000\);/, 'the sweep is not on a 60-second timer');
  assert.match(SRC, /clearInterval\(oiSweepTimer\);/, 'the sweep timer is never stopped');
  const tickers = slice('const oiRead = liveOiTrend(', 'const markBybit'); assert.ok(!/oiLabelSweep|oiSweepTimer/.test(tickers.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), 'the sweep sits inside the tickers\' read');
});

/** the first-load read again, run on stubs: returns how many times the "bootstrap" ran over a series of fake times */
const makeRebootstrap = (o: { hidden: () => boolean; now: () => number; hist: Record<string, OiReading[] | undefined>; syms: string[] }) => {
  let runs = 0; const ref = { current: 0 };
  const code = slice('    const oiRebootstrapIfNeeded = () => {', '    const oiLabelSweep').replace(/document\.hidden/g, 'HIDDEN()').replace(/Date\.now\(\)/g, 'NOW()').replace(/Object\.keys\(BYBIT_SYMS\)/g, 'SYMS').replace(/oiHistRef\.current/g, 'HIST');
  new Function('HIDDEN', 'NOW', 'SYMS', 'HIST', 'oiBootstrapAtRef', 'OI_LABEL_MAX_AGE_MS', 'noHourOldReading', 'bootstrapOITrend', strip(`${code}; globalThis.__re = oiRebootstrapIfNeeded;`))(o.hidden, o.now, o.syms, o.hist, ref, OI_LABEL_MAX_AGE_MS, noHourOldReading, () => { runs++; ref.current = o.now(); });
  return { run: () => (globalThis as unknown as { __re: () => void }).__re(), get runs() { return runs; } };
};

test('R1. the first-load read again: never on a hidden page, at most once per 20 minutes (a coin with no points included), once after a 2-hour gap with one fresh reading', () => {
  let now = T1; let hidden = true; const hist: Record<string, OiReading[] | undefined> = { btc: [{ t: T1 - 130 * MIN, oi: 1, price: 1 }, { t: T1 - 125 * MIN, oi: 1, price: 1 }, { t: T1 - 1 * MIN, oi: 1, price: 1 }], ghost: undefined };
  const r = makeRebootstrap({ hidden: () => hidden, now: () => now, hist, syms: ['btc', 'ghost'] });
  r.run(); assert.equal(r.runs, 0, 'a hidden page ran the first-load read');
  hidden = false; r.run(); assert.equal(r.runs, 1, 'a page in front with a 2-hour gap (one fresh reading) did not run the read once');
  for (const m of [1, 5, 10, 19]) { now = T1 + m * MIN; r.run(); } assert.equal(r.runs, 1, 'the read ran again inside 20 minutes (a coin with no points at all keeps asking)');
  now = T1 + 20 * MIN; r.run(); assert.equal(r.runs, 2, 'the read did not run again after 20 minutes');
  now = T1 + 20 * MIN + 30_000; r.run(); assert.equal(r.runs, 2, 'it ran twice inside one 20-minute window');
  now += 25 * MIN; hist.btc = [{ t: now - 60 * MIN, oi: 1, price: 1 }]; hist.ghost = [{ t: now - 61 * MIN, oi: 1, price: 1 }]; r.run(); assert.equal(r.runs, 2, 'CONTROL: every coin has an hour-old reading: no read needed');
});

test('R2. the seeded history is in the live poll\'s price unit (x bybitPriceFactor), and the first load stamps its time before any request', () => {
  assert.match(SRC, /const pf = bybitPriceFactor\(coin\);/, 'no price factor'); assert.match(SRC, /oiHistRef\.current\[coin as CoinId\] = hist\.map\(\(r\) => \(\{ \.\.\.r, price: r\.price \* pf \}\)\);/, 'the seeded prices are not multiplied by the factor');
  assert.match(SRC, /const seeded = bootstrapHistory\(/, 'the history is not seeded from bootstrapHistory');
  const boot = slice('const bootstrapOITrend', 'kline-batch'); assert.match(boot, /oiBootstrapAtRef\.current = Date\.now\(\);/, 'the first load does not stamp its time before its request (a failed read must count as a try)');
});
