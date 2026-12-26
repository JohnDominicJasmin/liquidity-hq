import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { detectStructureSignals, latestStructureSignal, describeStructureSignal } from '../lib/priceAction.ts';
import { computeSRLevels } from '../lib/srLevels.ts';
import { dropFormingBy, CLOSE_SKEW_MS, TF_MS } from '../lib/candles.ts';
import { currencyPrefix } from '../lib/coins.ts';

/* E4 (Arena numbers): STRUCTURE BREAKS COUNT ONLY ON CLOSED CANDLES, AND AN OPEN CHART GETS A NEW ONE AFTER THE NEXT CLOSE.
 * The statement: a break of structure is a close beyond a swing level. A candle that is still forming (or closed less than CLOSE_SKEW_MS ago, the settle time the rest of the Arena uses) has no close yet, so it never produces a break, in the
 * card, the AI read, the chat line or the chart's markers; and a chart left open recomputes at every candle close, so the break made by the candle that just closed is drawn without a reload.
 * The REAL expressions are cut out of the sources and run on a literal candle series with the real detector (lib/priceAction.ts): 60 bars of an even wave (no break in them) and one more bar that closes 10 above the wave's highest high.
 *   E4a  the Arena page's card / AI-read line (app/(main)/arena/page.tsx)       E4b  the chat's structure line (components/GrokChat.tsx)
 *   E4c  the chart's load (components/KLineProChart.tsx, the markers set on a load)   E4d  the chart's live bar handler (upsertEmaBar): a new candle recomputes on the closed ones
 * Each is run at three moments for the break bar: forming, closed 1 s ago (inside the settle time), closed 5 s ago. WHAT THIS CANNOT PROVE: the markers on a real chart (a browser run with the chart seam). */
const src = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const must = (s: string, re: RegExp, what: string): string => { const m = re.exec(s); assert.ok(m, `CONTROL: ${what} not found`); return m![1]; };
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const page = src('app/(main)/arena/page.tsx'), chat = src('components/GrokChat.tsx'), chart = src('components/KLineProChart.tsx');

const H = 3_600_000, T0 = Date.UTC(2026, 11, 20, 0, 0, 0);
const wave = Array.from({ length: 60 }, (_, i) => { const c = 100 + 5 * Math.sin(i / 3); return { timestamp: T0 + i * H, open: c, high: c + 1, low: c - 1, close: c, volume: 10 }; });
const top = Math.max(...wave.map((b) => b.high));
const breaker = { timestamp: T0 + 60 * H, open: 100, high: top + 12, low: 99, close: top + 10, volume: 10 };
const asPage = (b: typeof breaker) => ({ t: b.timestamp, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume });
/** the three moments: [label, now] */
const MOMENTS: Array<[string, number, boolean]> = [['forming', breaker.timestamp + 30 * 60_000, false], [`closed 1 s ago (inside the ${CLOSE_SKEW_MS} ms settle time)`, breaker.timestamp + H + 1_000, false], ['closed 5 s ago', breaker.timestamp + H + 5_000, true]];
const at = (now: number) => mock.timers.enable({ apis: ['Date'], now });

test('E4 CONTROL. the series: no break without the last bar, one bull break at the last bar with it', () => {
  assert.deepEqual(detectStructureSignals(wave).map((s) => s.timestamp), []);
  assert.deepEqual(detectStructureSignals([...wave, breaker]).map((s) => [s.timestamp, s.dir]), [[breaker.timestamp, 'bull']]);
});

test('E4a. the card / AI-read structure line ignores a candle that has not closed (and one that closed inside the settle time)', () => {
  const expr = must(page, /const structureBreak = (describeStructureSignal\([\s\S]*?currencyPrefix\(selectedCoin\)\));/, 'the structureBreak expression in the Arena page');
  const run = new Function('describeStructureSignal', 'latestStructureSignal', 'dropFormingBy', 'candles', 'TF_MS', 'readTf', 'CLOSE_SKEW_MS', 'currencyPrefix', 'selectedCoin', 'Date', `return (${expr});`);
  const candles = [...wave.map((b) => ({ t: b.timestamp, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume })), asPage(breaker)];
  try {
    for (const [label, now, closed] of MOMENTS) {
      at(now); const line = run(describeStructureSignal, latestStructureSignal, dropFormingBy, candles, TF_MS, '1h', CLOSE_SKEW_MS, currencyPrefix, 'btc', Date) as string; mock.timers.reset();
      if (closed) assert.notEqual(line, '-', `CONTROL: a break on a closed candle must be described (${label})`); else assert.equal(line, '-', `a break was described while the candle was ${label}: ${line}`);
    }
  } finally { mock.timers.reset(); }
});

test('E4b. the chat\'s structure line ignores a candle that has not closed', () => {
  const expr = must(chat, /setStructureLine\((describeStructureSignal\([^\n]+\))\);/, 'the structure line expression in the chat');
  const run = new Function('describeStructureSignal', 'latestStructureSignal', 'dropFormingBy', 'candles', 'CLOSE_SKEW_MS', 'Date', `return (${expr});`);
  try {
    for (const [label, now, closed] of MOMENTS) {
      at(now); const line = run(describeStructureSignal, latestStructureSignal, dropFormingBy, [...wave, breaker], CLOSE_SKEW_MS, Date) as string; mock.timers.reset();
      if (closed) assert.notEqual(line, '-', `CONTROL: a break on a closed candle must be described (${label})`); else assert.equal(line, '-', `the chat described a break while the candle was ${label}: ${line}`);
    }
  } finally { mock.timers.reset(); }
});

test('E4c. the chart\'s markers set on a load use closed candles only', () => {
  const expr = must(chart, /paSetRef\.current\((detectStructureSignals\(dropFormingBy\(bars,[^\n]+\.slice\(-PA_MAX\))\);/, 'the markers expression in the chart load');
  const paMax = Number(must(chart, /const PA_MAX = (\d+);/, 'PA_MAX'));
  const run = new Function('detectStructureSignals', 'dropFormingBy', 'bars', 'TF_MS', 'tf', 'CLOSE_SKEW_MS', 'PA_MAX', 'Date', `return (${expr});`);
  try {
    for (const [label, now, closed] of MOMENTS) {
      at(now); const marks = run(detectStructureSignals, dropFormingBy, [...wave, breaker], TF_MS, '1h', CLOSE_SKEW_MS, paMax, Date) as Array<{ timestamp: number }>; mock.timers.reset();
      assert.equal(marks.some((m) => m.timestamp === breaker.timestamp), closed, closed ? `CONTROL: the break of a closed candle must be marked (${label})` : `a marker was drawn on the candle while it was ${label}`);
    }
  } finally { mock.timers.reset(); }
});

test('E4d. an open chart: a new candle recomputes the markers on the closed ones, so the break of the candle that just closed appears without a reload; the new candle itself never marks', () => {
  const open = 'const upsertEmaBar = useCallback((bar: { timestamp: number; close: number }) => {'; const a = chart.indexOf(open), z = chart.indexOf('  }, [syncEmaRibbon]);', a);
  assert.ok(a > 0 && z > a, 'CONTROL: upsertEmaBar not found');
  const fn = stripTypeScriptTypes(`function _x(bar: { timestamp: number; close: number }) {${chart.slice(a + open.length, z)}}`);
  const paMax = Number(must(chart, /const PA_MAX = (\d+);/, 'PA_MAX'));
  const make = (bars: unknown[]) => {
    const calls: Array<Array<{ timestamp: number }>> = []; let synced = 0;
    const upsert = new Function('emaBarsRef', 'paSetRef', 'srSetRef', 'computeSRLevels', 'detectStructureSignals', 'PA_MAX', 'syncEmaRibbon', `${fn}\nreturn _x;`)({ current: bars }, { current: (v: Array<{ timestamp: number }>) => calls.push(v) }, { current: () => {} } /* RE-ANCHORED 2026-12-25 (#3587): a new candle also recomputes the support/resistance set on the closed bars (srSetRef, computeSRLevels): inert stand-ins, the markers are what this cell pins */, computeSRLevels, detectStructureSignals, paMax, () => { synced++; }) as (b: unknown) => void;
    return { upsert, calls, synced: () => synced };
  };
  /* the break bar is the newest bar while it forms; updates to it recompute nothing */
  const w = make([...wave, { ...breaker }]); w.upsert({ ...breaker, close: breaker.close - 1 });
  assert.equal(w.calls.length, 0, 'an update to the forming candle recomputed the markers');
  /* the next candle opens: the break bar is closed now, and the markers are recomputed on closed bars */
  const next = { timestamp: breaker.timestamp + H, open: breaker.close, high: breaker.close + 1, low: breaker.close - 1, close: breaker.close, volume: 10 };
  w.upsert(next);
  assert.equal(w.calls.length, 1, 'a new candle must recompute the markers once'); assert.deepEqual(w.calls[0].map((m) => m.timestamp), [breaker.timestamp], 'the break of the candle that just closed must be marked');
  /* the new candle itself, even when its first tick is beyond a level, never marks */
  const v = make([...wave]); const early = { timestamp: breaker.timestamp, open: 100, high: top + 12, low: 99, close: top + 10, volume: 10 }; v.upsert(early);
  assert.ok(v.calls.length === 0 || v.calls.every((c) => c.every((m) => m.timestamp !== early.timestamp)), 'the candle that has just opened was marked on its first tick');
  assert.ok(w.synced() >= 2, 'CONTROL: the ribbon is still synced on each update');
});
