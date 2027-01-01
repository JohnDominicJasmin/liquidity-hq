/* QA, #3684 (Dev's 340f416f7 / 5104028f8): what the EMA 20/50/100/200 stack says while it WAITS. Written from Dev's description, with the order and the time of its start worked out here from the four averages (qa/fixtures/arenaRules1228.ts ema, the textbook SMA-seeded average), never read from the app:
 *   order  = 1 when 20 > 50 > 100 > 200 on the last candle, -1 for the reverse (strict), 0 (mixed) otherwise
 *   since  = the first candle of the run of that order that ends on the last candle; a run that reaches the first candle on which the four averages exist (index 199) began at an unknown time, so it gives NO time ("an order that began before the four EMAs exist gives no time")
 *   key    = by state, no time (head 14e61a537): MIXED for order 0; BEAR: STILL_BEAR after a Sell else WAIT_BEAR; BULL: STILL_BULL after a Buy else WAIT_BULL (see wantKey)
 *   E1  on 80 random series with regimes (every order, every kind of run): params.order equals the order worked out here, params.orderSince equals the start candle's time or is absent exactly as above, the reason key follows
 *   E2  a steady trend that holds from the first candle with EMAs gives NO time (the run began before it can be read)
 *   E3  CONTROL: every order, a run with a time and a run without are all exercised (a test that never meets them proves nothing) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { findStrategy } from '../lib/strategies/index.ts';
import { ema } from '../qa/fixtures/arenaRules1228.ts';

const TF = 3_600_000, T0 = 1_760_000_000_000; const def = findStrategy('ema_stack')!;
type C = { time: number; open: number; high: number; low: number; close: number; volume: number };
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function series(n: number, seed: number): C[] {
  const r = rng(seed); let p = 100, drift = 0, left = 0; const out: C[] = [];
  for (let i = 0; i < n; i++) { if (left-- <= 0) { drift = (r() - 0.5) * 0.002; left = 40 + Math.floor(r() * 160);   /* 1 Jan 2027 (#3793): calmer drifts, or nearly every last candle is a chased call and no wait is left to judge */ } const o = p; p = Math.max(1, p * (1 + drift + (r() - 0.5) * 0.008)); out.push({ time: T0 + i * TF, open: o, high: Math.max(o, p) * (1 + r() * 0.002), low: Math.min(o, p) * (1 - r() * 0.002), close: p, volume: 1000 }); }
  return out;
}
function worked(c: C[]) {
  const cl = c.map((x) => x.close); const mean200 = cl.map((_, i) => (i < 199 ? NaN : cl.slice(i - 199, i + 1).reduce((s, v) => s + v, 0) / 200));   // 31 Dec 2026: off 4h the 200 is the plain mean of 200 closes
  const e = [...[20, 50, 100].map((n) => ema(cl, n)), mean200];
  const ord = (i: number): 1 | -1 | 0 => { const v = e.map((a) => a[i]); if (!v.every(Number.isFinite)) return 0; return v[0] > v[1] && v[1] > v[2] && v[2] > v[3] ? 1 : v[0] < v[1] && v[1] < v[2] && v[2] < v[3] ? -1 : 0; };
  const k = c.length - 1, order = ord(k); let j = k; if (order !== 0) while (j > 0 && ord(j - 1) === order) j--;
  const firstWithEmas = 199; const since = order !== 0 && j > firstWithEmas ? c[j].time : null;
  return { order, since, j };
}
const ask = (c: C[]) => def.detect(c, { coin: 'btc', tf: '1h', tfMs: TF } as never);
const keyOf = (r: ReturnType<typeof ask>, lastDir?: 'long' | 'short') => (def.reasonKeyFor as (r: never, d?: string) => string | null)(r as never, lastDir);
/* 28 Dec, head 14e61a537 (PM: the wait says what is true beside the last signal, with no time of its own): mixed = MIXED; bearish = STILL_BEAR when the last signal was a Sell, else WAIT_BEAR; bullish = STILL_BULL after a Buy, else WAIT_BULL. params.order and params.orderSince are unchanged. */
const wantKey = (order: number, lastDir?: 'long' | 'short') => (order === 0 ? 'STRAT_EMASTACK_WAIT_MIXED' : order === -1 ? (lastDir === 'short' ? 'STRAT_EMASTACK_STILL_BEAR' : 'STRAT_EMASTACK_WAIT_BEAR') : (lastDir === 'long' ? 'STRAT_EMASTACK_STILL_BULL' : 'STRAT_EMASTACK_WAIT_BULL'));

test('E1/E3. order, start time and reason key on 80 random series, every case exercised', () => {
  const seen = { '1': 0, '-1': 0, '0': 0, withTime: 0, noTimeOrdered: 0 }; const bad: string[] = [];
  for (let s = 1; s <= 160; s++) {
    const c = series(620 + (s % 5) * 37, 3000 + s); const r = ask(c); if (r.verdict !== 'wait' || r.params.chased === true || r.params.stopAtEntry === true) continue;   // a call has its own text, and so has a wait that says the signal was skipped (chased, stop at the entry: judged in batchJSVW30dec J1 and the chase cells); only plain waits are judged here (1 Jan 2027, #3793: the rule fires often, so more calls are skipped ones)
    const w = worked(c); const p = r.params as Record<string, unknown>; seen[String(w.order) as '1'] += 1;
    if (p.order !== w.order) { bad.push(`seed ${3000 + s}: order ${p.order}, worked out ${w.order}`); continue; }
    if (w.since === null ? 'orderSince' in p : p.orderSince !== w.since) bad.push(`seed ${3000 + s}: orderSince ${p.orderSince}, worked out ${w.since}`);
    for (const ld of [undefined, 'long', 'short'] as const) { const want = wantKey(w.order, ld); if (keyOf(r, ld) !== want) bad.push(`seed ${3000 + s} last ${ld}: key ${keyOf(r, ld)}, wanted ${want}`); }
    if (w.since !== null) seen.withTime++; else if (w.order !== 0) seen.noTimeOrdered++;
  }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} waits differ from the written reading`);
  assert.ok(seen['1'] >= 3 && seen['-1'] >= 3 && seen['0'] >= 3, `CONTROL: orders met ${JSON.stringify(seen)}`); assert.ok(seen.withTime >= 3, `CONTROL: only ${seen.withTime} ordered runs with a time`);
});

test('E2. a steady trend that holds from the first candle with EMAs gives no time', () => {
  for (const dir of [1, -1]) {
    let p = 100; const c: C[] = Array.from({ length: 700 }, (_, i) => { const o = p; p = p * (1 + dir * 0.0015 + (i % 2 ? 0.0003 : -0.0003)); return { time: T0 + i * TF, open: o, high: Math.max(o, p) * 1.0005, low: Math.min(o, p) * 0.9995, close: p, volume: 1000 }; });
    /* 1 Jan 2027 (#3793): a steady trend is a call on every candle, a chased one (STRAT_WAIT_CHASED) after the first; the case is about the plain wait, so the LAST candle is pulled back by 1 percent against the trend: no call, the order of the four lines is the same */
    const lastC = c[c.length - 1], pulled = lastC.close * (1 - dir * 0.01); c[c.length - 1] = { ...lastC, close: pulled, high: Math.max(lastC.open, pulled) * 1.0005, low: Math.min(lastC.open, pulled) * 0.9995 };
    const r = ask(c); assert.equal(r.verdict, 'wait', 'CONTROL: the pulled-back last candle gives a wait'); assert.ok(r.params.chased !== true, 'CONTROL: the wait is the plain one');
    const w = worked(c); assert.equal(w.order, dir, `CONTROL: the steady series is in ${dir > 0 ? 'bullish' : 'bearish'} order`); assert.equal(w.since, null, 'CONTROL: its run reaches the first candle with EMAs');
    assert.ok(!('orderSince' in (r.params as object)), `${dir > 0 ? 'bullish' : 'bearish'} run from the first candle with EMAs: the app gives a time (${(r.params as Record<string, unknown>).orderSince}) for a run that began at an unknown moment`);
    assert.equal(keyOf(r), wantKey(dir), 'the state text shows, with no time'); assert.equal(keyOf(r, dir > 0 ? 'long' : 'short'), wantKey(dir, dir > 0 ? 'long' : 'short'), 'still-in-order text after the same-direction signal');
  }
});
