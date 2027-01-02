/* QA, #3795 (row 366): THE TIMEFRAMES PANEL FOR A COIN THE RSI ROUTE DOES NOT SERVE (AERO and the rest of the wider list). lib/rsiFromCandles.ts is pure and runs as it is; the oracle here has its OWN grouping (Date fields, not the file's week and month arithmetic) and its OWN Wilder RSI.
 *   T1  the chart's timeframe: 15m candles give the 15m, 1h and 4h RSI, each from the last close of every COMPLETE group (an hour, four hours, aligned to UTC); the newest group counts only when it is complete
 *   T2  weekly from the daily candles: weeks open on Monday 00:00 UTC; the week still running is never used; a week is complete 7 days after its Monday
 *   T3  monthly from the daily candles by calendar month; the month still running is never used
 *   T4  a timeframe shorter than the chart's, or not a whole multiple of it, has no reading; the daily reading is the daily candles' own RSI
 *   T5  too few candles: no reading, never a number out of nothing
 *   T6  the panel's rule in MultiTFAlignment: a listed coin waits 20 s or until the feed fails; a coin outside the list waits only for its own candles and shows its rows with no Loading once they are in
 * WHAT THIS CANNOT PROVE: the panel on screen (runner spec); that the route's own values for a listed coin are unchanged (its own cells). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rsiFromCandles } from '../lib/rsiFromCandles.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const H = 3_600_000, DAY = 86_400_000;
type C = { time: number; close: number };

/** textbook Wilder RSI(14), written here: the seed is the plain mean of the first 14 changes, then (previous x 13 + change) / 14; null under 15 closes */
function rsi14(closes: number[]): number | null {
  if (closes.length < 15) return null;
  let g = 0, l = 0; for (let i = 1; i <= 14; i++) { const d = closes[i] - closes[i - 1]; if (d > 0) g += d; else l -= d; } g /= 14; l /= 14;
  for (let i = 15; i < closes.length; i++) { const d = closes[i] - closes[i - 1]; g = (g * 13 + (d > 0 ? d : 0)) / 14; l = (l * 13 + (d < 0 ? -d : 0)) / 14; }
  return l === 0 ? (g === 0 ? null : 100) : 100 - 100 / (1 + g / l);
}
const near = (a: number | undefined, b: number | null, msg: string) => { assert.ok(a != null && b != null, `${msg}: a reading is missing (got ${a}, wanted ${b})`); assert.ok(Math.abs(a! - b!) < 1e-9, `${msg}: ${a} vs ${b}`); };
/** a drifting, wiggling close series from a seed */
const wiggle = (n: number, seed = 1) => { let s = seed; const out: number[] = []; let p = 100; for (let i = 0; i < n; i++) { s = (s * 1103515245 + 12345) % 2147483648; p *= 1 + ((s / 2147483648) - 0.5) * 0.03 + 0.0004; out.push(p); } return out; };
const series = (t0: number, step: number, closes: number[]): C[] => closes.map((close, i) => ({ time: t0 + i * step, close }));
/** the last close of every group of `key`, in time order, oldest first; the newest group dropped when `over(group)` is false */
function groups(cs: C[], key: (t: number) => string, over: (lastTime: number) => boolean): number[] {
  const order: string[] = []; const last = new Map<string, C>();
  for (const c of cs) { const k = key(c.time); if (!last.has(k)) order.push(k); last.set(k, c); }
  const closes = order.map((k) => last.get(k)!.close); const newest = last.get(order[order.length - 1])!;
  return over(newest.time) ? closes : closes.slice(0, -1);
}

test('T1. 15m candles give the 15m, 1h and 4h RSI from complete groups; the newest group only when complete', () => {
  const t0 = Date.UTC(2026, 11, 1, 0, 0); const cs = series(t0, 900_000, wiggle(900, 3)); const lastT = cs[cs.length - 1].time;
  const nowDone = lastT + 900_000;                                    // the 15m candle just closed: the hour and the 4 hours of the last candle are over only if it ends on their boundary
  const r = rsiFromCandles(cs, 900_000, [], nowDone);
  near(r['15m'], rsi14(cs.map((c) => c.close)), '15m');
  for (const [tf, ms] of [['1h', H], ['4h', 4 * H]] as const) {
    const want = rsi14(groups(cs, (t) => String(Math.floor(t / ms)), (lt) => (Math.floor(lt / ms) + 1) * ms <= nowDone)); near(r[tf], want, tf);
  }
  /* a moment inside the newest hour: the same candles, but the hour that holds the newest candle is not complete, so the 1h value is one group shorter */
  const mid = Math.floor(lastT / H) * H + 20 * 60_000;   // 20 minutes into the hour of the newest candle
  const partial = cs.filter((c) => c.time <= mid); const early = rsiFromCandles(partial, 900_000, [], mid); const wantEarly = rsi14(groups(partial, (t) => String(Math.floor(t / H)), (lt) => (Math.floor(lt / H) + 1) * H <= mid)); near(early['1h'], wantEarly, '1h while its newest hour is still running');
});

test('T2. weekly from the daily candles: Monday 00:00 UTC weeks, the running week never used', () => {
  const mon = Date.UTC(2026, 0, 5);                                   // Monday 5 Jan 2026
  assert.equal(new Date(mon).getUTCDay(), 1, 'CONTROL: the start is a Monday');
  const cs = series(mon - 3 * DAY, DAY, wiggle(200, 5));              // starts on a Friday, so the first week is partial and is still a group
  const monday = (t: number) => { const d = new Date(t); const back = (d.getUTCDay() + 6) % 7; return String(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)); };
  for (const [now, label] of [[cs[cs.length - 1].time + DAY, 'the day after the last candle'], [Date.UTC(2026, 6, 20, 0, 0), 'a Monday 00:00 (the week before has just ended)']] as const) {
    const upTo = cs.filter((c) => c.time < now);
    const want = rsi14(groups(upTo, monday, (lt) => Number(monday(lt)) + 7 * DAY <= now)); near(rsiFromCandles([], 900_000, upTo, now)['1w'], want, `1w, ${label}`);
  }
  const sunday = Date.UTC(2026, 6, 19);                               // a Sunday, last day of its week: the week is over only from Monday 00:00
  const sundayDaily = cs.filter((c) => c.time <= sunday); const a = rsiFromCandles([], 900_000, sundayDaily, sunday + DAY - 1)['1w'], b = rsiFromCandles([], 900_000, sundayDaily, sunday + DAY)['1w'];
  near(a, rsi14(groups(sundayDaily, monday, () => false)), 'a millisecond before the week ends it is not used'); near(b, rsi14(groups(sundayDaily, monday, () => true)), 'at Monday 00:00 it is');
});

test('T3. monthly from the daily candles by calendar month; the running month never used', () => {
  const cs = series(Date.UTC(2025, 5, 10), DAY, wiggle(500, 9));
  const month = (t: number) => { const d = new Date(t); return `${d.getUTCFullYear()}-${d.getUTCMonth()}`; };
  const endOf = (t: number) => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };
  for (const now of [cs[cs.length - 1].time + DAY, Date.UTC(2026, 9, 31, 23, 59, 59), Date.UTC(2026, 10, 1)]) {
    const upTo = cs.filter((c) => c.time < now); const want = rsi14(groups(upTo, month, (lt) => endOf(lt) <= now)); near(rsiFromCandles([], 900_000, upTo, now)['1M'], want, `1M at ${new Date(now).toISOString()}`);
  }
});

test('T4. a timeframe shorter than the chart\'s has no reading; the daily one is the daily candles\' own RSI', () => {
  const d = series(Date.UTC(2026, 0, 1), DAY, wiggle(120, 7)); const h4 = series(Date.UTC(2026, 5, 1), 4 * H, wiggle(300, 2)); const now = Date.UTC(2026, 11, 1);
  const r4 = rsiFromCandles(h4, 4 * H, d, now); assert.equal(r4['5m'], undefined); assert.equal(r4['15m'], undefined); assert.equal(r4['1h'], undefined, 'an hour cannot be built from 4h candles'); assert.ok(r4['4h'] != null, 'the chart\'s own timeframe is read');
  near(r4['1d'], rsi14(d.map((c) => c.close)), 'the daily reading is the daily candles\' own RSI'); assert.ok(r4['1w'] != null, 'weekly is built from the daily'); assert.equal(r4['1M'], undefined, 'four months of daily candles are not fifteen months: no monthly reading');
  const r1d = rsiFromCandles(d, DAY, d, now); for (const tf of ['5m', '15m', '1h', '4h'] as const) assert.equal(r1d[tf], undefined, `${tf} cannot be built from daily candles`);
});

test('T5. too few candles: no reading', () => {
  const few = series(Date.UTC(2026, 0, 1), 900_000, wiggle(14, 1)); const r = rsiFromCandles(few, 900_000, series(Date.UTC(2026, 0, 1), DAY, wiggle(10, 1)), Date.UTC(2026, 5, 1));
  assert.deepEqual(r, {}, 'fourteen candles and ten days give no RSI at all'); assert.deepEqual(rsiFromCandles([], 0, [], Date.now()), {}, 'nothing in, nothing out');
});

test('T6. the panel: a listed coin waits 20 s or until the feed fails; a coin outside the list waits for its own candles only', () => {
  const src = read('components/MultiTFAlignment.tsx');
  assert.ok(src.includes('const noDataShown = noData && (fromCandles ? !candleRsiLoading : (graceOver && !rsiPending) || capOver || store.pricesFailed);'), 'the wait rule changed');   /* RE-ANCHORED 2 Jan 2027 (Timeframes wait for the reading): the 20 s grace counts only once the RSI read has answered or failed; a read that never answers is cut after 60 s */ assert.ok(/setTimeout\(\(\) => setGraceOver\(true\), 20_000\)/.test(src), 'the 20 s wait of a listed coin changed');
  assert.ok(src.includes("const fromCandles = !(COINS as readonly string[]).includes(coin);") && src.includes('const cr = fromCandles ? candleRsi ?? {} : null;'), 'the coin outside the list is not the one read from candles');
  assert.ok(/candleRsiLoading = false/.test(src), 'a missing loading flag is not "loaded"'); const ret = src.indexOf('if (noDataShown) return null;'); assert.ok(ret > 0);
});
