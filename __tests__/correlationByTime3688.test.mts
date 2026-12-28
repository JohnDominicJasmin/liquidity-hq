/* QA, PR #3688 (row 250): a pair of coins is compared on the candle TIMES both have, never by position. The oracle below is written here from the rule, not taken from the app:
 * a return is keyed by the open time of the candle it ends on; two coins are compared on the keys both have; a gap in a coin's candles is not bridged; Pearson r over the shared pairs (none below 20 -> no value).
 *   T1  a full pair equals the oracle
 *   T2  one coin one candle SHORT (its newest candle missing) equals the oracle over the shared times, and the old position match (pearson on the two return lists) does NOT (row 250: 0.22 where 0.92 is right)
 *   T3  one coin one candle short AT THE START, and a coin with a HOLE in the middle, both equal the oracle over the shared times
 *   T4  fewer than 20 shared times -> null, exactly at 19 and 20
 *   T5  closedByTime drops a forming candle by its time wherever it is in the list, keeps the newest closed one, keeps one row per time (the later row wins), ascending
 *   T6  the device clock 3 hours FAST and 3 hours SLOW: with the server's time learned from a Date header the same candles are closed as with a right clock
 *   T7  timedReturns: a bad close (NaN, 0 as the previous close) empties the series; a gap is not bridged
 * Mutation proofs are in the PR comment. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { closedByTime, timedReturns, pearsonByTime, pearson, MIN_RETURNS } from '../lib/correlationMath.ts';
import { noteServerDateHeader, serverNow, resetServerClock } from '../lib/serverClock.ts';

const H = 3_600_000, T0 = Date.UTC(2026, 11, 20, 0, 0, 0);
/* a repeatable pseudo-random walk: no Math.random */
function rng(seed: number): () => number { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 - 0.5; }; }
function btcRows(n: number): Array<{ t: number; c: number }> { const r = rng(7); let c = 60000; return Array.from({ length: n }, (_, i) => { c *= 1 + r() * 0.02; return { t: T0 + i * H, c }; }); }
/* ETH moves with BTC (0.9 of its return) plus its own noise, so the true correlation is high and a one-candle shift visibly breaks it */
function ethRows(btc: Array<{ t: number; c: number }>): Array<{ t: number; c: number }> { const r = rng(99); let c = 3000; const out = [{ t: btc[0].t, c }]; for (let i = 1; i < btc.length; i++) { c *= 1 + 0.9 * (btc[i].c / btc[i - 1].c - 1) + r() * 0.004; out.push({ t: btc[i].t, c }); } return out; }

/* THE ORACLE: returns keyed by the end candle's time; shared keys only; textbook Pearson */
function oracle(a: Array<{ t: number; c: number }>, b: Array<{ t: number; c: number }>): number | null {
  const ret = (rows: Array<{ t: number; c: number }>) => { const m = new Map<number, number>(); for (let i = 1; i < rows.length; i++) if (rows[i].t - rows[i - 1].t === H) m.set(rows[i].t, rows[i].c / rows[i - 1].c - 1); return m; };
  const ra = ret(a), rb = ret(b); const xs: number[] = [], ys: number[] = [];
  for (const [t, v] of [...ra.entries()].sort((p, q) => p[0] - q[0])) if (rb.has(t)) { xs.push(v); ys.push(rb.get(t)!); }
  if (xs.length < MIN_RETURNS) return null;
  const n = xs.length, mx = xs.reduce((s, v) => s + v, 0) / n, my = ys.reduce((s, v) => s + v, 0) / n;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}
const app = (a: Array<{ t: number; c: number }>, b: Array<{ t: number; c: number }>) => pearsonByTime(timedReturns(a, H), timedReturns(b, H));
const close = (x: number | null, y: number | null, msg: string) => { assert.ok(x !== null && y !== null, `${msg}: a value was expected (app ${x}, oracle ${y})`); assert.ok(Math.abs(x! - y!) < 1e-9, `${msg}: app ${x} vs oracle ${y}`); };

const BTC = btcRows(100), ETH = ethRows(BTC);

test('T1. a full pair equals the oracle, and the pair really is correlated (CONTROL for the cases below)', () => {
  const r = app(BTC, ETH); close(r, oracle(BTC, ETH), 'full pair'); assert.ok(r! > 0.6, `CONTROL: the fixture pair is not strongly correlated (${r})`);
});

test('T2. ETH one candle SHORT at the end: the value over the shared times, not the shifted one (row 250)', () => {
  const short = ETH.slice(0, -1); const r = app(BTC, short); close(r, oracle(BTC, short), 'one candle short');
  const full = app(BTC, ETH)!; assert.ok(Math.abs(r! - full) < 0.05, `one candle fewer must barely move the value (full ${full}, short ${r})`);
  const rb = timedReturns(BTC, H).r, re = timedReturns(short, H).r;
  const byPosition = pearson(rb, re)!; assert.ok(Math.abs(byPosition - full) > 0.3, `CONTROL: the old position match must be badly wrong on this fixture (it read ${byPosition}, right is ${full}); otherwise the case proves nothing`);
});

test('T3. one candle short at the START, and a HOLE in the middle: both equal the oracle over the shared times', () => {
  const lateStart = ETH.slice(1); close(app(BTC, lateStart), oracle(BTC, lateStart), 'starts one candle later');
  const hole = ETH.filter((_, i) => i !== 40); const r = app(BTC, hole); close(r, oracle(BTC, hole), 'hole at candle 40');
  assert.ok(Math.abs(r! - app(BTC, ETH)!) < 0.05, 'a hole at one candle must barely move the value');
  const both = ETH.filter((_, i) => i !== 40 && i !== 41 && i !== 99); close(app(BTC, both), oracle(BTC, both), 'a hole of two candles and one short at the end');
  const swapped = app(ETH.slice(0, -1), BTC); close(swapped, oracle(ETH.slice(0, -1), BTC), 'same, the other way round');
});

test('T4. fewer than 20 shared times gives no value: 19 -> null, 20 -> a value', () => {
  const a = BTC.slice(0, 21), b = ETH.slice(0, 21);   // 20 returns
  assert.ok(app(a, b) !== null, '20 shared returns must give a value'); close(app(a, b), oracle(a, b), 'exactly 20');
  assert.equal(app(BTC.slice(0, 20), ETH.slice(0, 20)), null, '19 shared returns must give no value'); assert.equal(oracle(BTC.slice(0, 20), ETH.slice(0, 20)), null, 'CONTROL: the oracle agrees on 19');
  const apart = ETH.slice(10, 31); assert.equal(app(BTC.slice(0, 20), apart), null, 'series that share no candle time give no value');
});

test('T5. closedByTime: the forming candle is dropped by its time, wherever it sits; one row per time, ascending', () => {
  const now = T0 + 10 * H + 25 * 60_000;   // the candle opened at T0+10H is forming
  const rows = [10, 3, 9, 4, 8, 5, 7, 6, 2, 1, 0].map((i) => ({ t: T0 + i * H, c: 100 + i }));
  const got = closedByTime(rows, H, now); assert.deepEqual(got.map((x) => (x.t - T0) / H), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'the forming candle (open time T0+10H) is dropped, the rest are ascending');
  const dup = closedByTime([{ t: T0, c: 1 }, { t: T0, c: 2 }, { t: T0 + H, c: 3 }], H, T0 + 5 * H); assert.deepEqual(dup, [{ t: T0, c: 2 }, { t: T0 + H, c: 3 }], 'one row per time, the later row wins');
  assert.deepEqual(closedByTime([{ t: T0 + 10 * H, c: 1 }], H, T0 + 11 * H), [{ t: T0 + 10 * H, c: 1 }], 'a candle whose close time equals now is closed (inclusive edge)');
  assert.deepEqual(closedByTime([{ t: T0 + 10 * H, c: 1 }], H, T0 + 11 * H - 1), [], 'one millisecond before the close it is still forming');
  assert.deepEqual(closedByTime([{ t: NaN, c: 1 }], H, T0 + 99 * H), [], 'a non-finite time is dropped');
});

test('T6. a device clock 3 hours fast or 3 hours slow: the server time learned from a Date header closes the same candles as a right clock', () => {
  const serverNowMs = T0 + 60 * H + 25 * 60_000;   // the real time: the candle opened at T0+60H is forming
  const rows = BTC.slice(0, 61);   // candles 0..60; candle 60 is the forming one
  const right = closedByTime(rows, H, serverNowMs).map((x) => x.t);
  assert.equal(right[right.length - 1], T0 + 59 * H, 'CONTROL: with a right clock the newest closed candle is #59');
  for (const skew of [3 * H, -3 * H]) {
    resetServerClock(); const device = serverNowMs + skew;
    const wrong = closedByTime(rows, H, device).map((x) => x.t);
    assert.notDeepEqual(wrong, right, `CONTROL: a device clock ${skew > 0 ? 'fast' : 'slow'} by 3 h read raw must close different candles (else the case proves nothing)`);
    noteServerDateHeader(new Date(serverNowMs).toUTCString(), device);   // what the app learns from our own route's answer
    const fixed = closedByTime(rows, H, serverNow(device)).map((x) => x.t);
    assert.deepEqual(fixed, right, `device clock ${skew > 0 ? '3 h fast' : '3 h slow'}: the server's time must close the same candles as a right clock`);
  }
  resetServerClock();
});

test('T7. timedReturns: a bad close empties the series; a gap is not bridged', () => {
  const ok = [{ t: T0, c: 10 }, { t: T0 + H, c: 11 }, { t: T0 + 2 * H, c: 12.1 }];
  const r = timedReturns(ok, H); assert.deepEqual(r.ts, [T0 + H, T0 + 2 * H]); assert.ok(Math.abs(r.r[0] - 0.1) < 1e-12 && Math.abs(r.r[1] - 0.1) < 1e-12, 'returns are (close / previous - 1)');
  assert.deepEqual(timedReturns([{ t: T0, c: 10 }, { t: T0 + H, c: NaN }, { t: T0 + 2 * H, c: 12 }], H), { ts: [], r: [] }, 'a NaN close empties the series');
  assert.deepEqual(timedReturns([{ t: T0, c: 0 }, { t: T0 + H, c: 5 }], H), { ts: [], r: [] }, 'a zero previous close empties the series');
  const gap = timedReturns([{ t: T0, c: 10 }, { t: T0 + H, c: 11 }, { t: T0 + 3 * H, c: 12 }, { t: T0 + 4 * H, c: 13 }], H); assert.deepEqual(gap.ts, [T0 + H, T0 + 4 * H], 'the return across the missing candle (T0+2H) is not made; the next one is');
});
