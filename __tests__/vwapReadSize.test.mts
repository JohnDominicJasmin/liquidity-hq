/* REVIEW FINDING c (PM, 2 Jan 2027): "VWAP reclaim on 1m from about 16:40 UTC asks for more than 1500 candles, gets a 400 and reads Bybit" (lib/useStrategySignal.ts 171: fetchN = max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES)). THE RULE HERE: no read of any strategy, on any timeframe, at any minute of the UTC day, asks for more candles than the candle route answers (1500, the top bucket of app/api/market/klines/route.ts and LONG_SET_LIMIT of lib/ribbonCandles.ts). RED on 4305493e5 for VWAP reclaim on 1m at the minutes where the day's candles + 500 pass 1500; the same check for every other strategy and timeframe is the CONTROL that the test is not only about VWAP (it names the offenders).
 *   V1 the size asked for, every minute of the day, every strategy, every timeframe of the chart: at most 1500
 *   V2 CONTROL: the size is really computed per strategy (VWAP on 1m grows through the day; a plain strategy is constant), and the top of the range is read from the route, not typed here */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STRATEGIES } from '../lib/strategies/index.ts';
import { candlesWanted } from '../lib/strategies/types.ts';
import { ALTERNATE_LOOKBACK } from '../lib/strategyAlternate.ts';
import { PAST_MARKS_CANDLES } from '../lib/strategies/chartDrawings.ts';
import { TF_MS } from '../lib/candles.ts';

const route = readFileSync(new URL('../app/api/market/klines/route.ts', import.meta.url), 'utf8');
const TOP = Number(/const BUCKETS = \[[^\]]*?(\d+)\];/.exec(route)?.[1]);   // the top bucket: 1500
const DAY0 = Date.UTC(2027, 0, 2, 0, 0, 0);
const hook = readFileSync(new URL('../lib/useStrategySignal.ts', import.meta.url), 'utf8');
/** the size the hook asks for: its own formula, capped by KLINE_REQUEST_MAX when the hook has the cap (read from the source, so the test is right on the old code too: there the formula is uncapped and VWAP on 1m passes 1500) */
const CAP = /const fetchN = Math\.min\(KLINE_REQUEST_MAX, Math\.max\(wanted \+ ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES\)\);/.test(hook) ? Number(/const KLINE_REQUEST_MAX = (\d+);/.exec(hook)?.[1]) : Infinity;
const fetchN = (def: (typeof STRATEGIES)[number], tfMs: number, now: number) => Math.min(CAP, Math.max(candlesWanted(def, tfMs, now) + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES));

test('V2. CONTROL: the top of the range is read from the route; the size is computed per strategy and minute', () => {
  assert.equal(TOP, 1500, 'the route\'s top bucket'); const vwap = STRATEGIES.find((d) => d.id === 'vwap_reclaim')!; assert.ok(vwap, 'CONTROL: vwap_reclaim is in the registry');
  /* the control measures the formula BEFORE the cap (2 Jan 2027: with Dev's cap the asked size is flat 1500 all day, so the capped number cannot show that the size is computed per minute) */ const raw = (now: number) => Math.max(candlesWanted(vwap, TF_MS['1m'], now) + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES); const early = raw(DAY0 + 2 * 3_600_000), late = raw(DAY0 + 23 * 3_600_000); assert.ok(late > early, `VWAP on 1m asks for more late in the day (${early} at 02:00, ${late} at 23:00)`);
  const plain = STRATEGIES.find((d) => !d.candleLimitFor)!; assert.equal(fetchN(plain, TF_MS['1h'], DAY0), fetchN(plain, TF_MS['1h'], DAY0 + 20 * 3_600_000), 'a plain strategy asks for the same size all day');
});
test('V1. no strategy, timeframe or minute of the day asks for more candles than the route answers', () => {
  const offenders = new Map<string, { at: string; n: number }>();
  for (const def of STRATEGIES) for (const tf of Object.keys(TF_MS)) { const tfMs = TF_MS[tf]; if (!tfMs) continue; for (let m = 0; m < 1440; m++) { const now = DAY0 + m * 60_000; const n = fetchN(def, tfMs, now); if (n > TOP && !offenders.has(def.id + ' ' + tf)) offenders.set(def.id + ' ' + tf, { at: new Date(now).toISOString().slice(11, 16) + 'Z', n }); } }
  assert.deepEqual([...offenders].map(([k, v]) => `${k} from ${v.at} asks for ${v.n}`), [], 'reads that ask for more than ' + TOP + ' candles (first minute and size each)');
});
