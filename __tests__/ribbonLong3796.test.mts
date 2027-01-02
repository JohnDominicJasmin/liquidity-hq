/* QA, #3796 (row 368): THE EMA RIBBON ON 1W AND 1M. The real closedLong is cut out of lib/useEMAStrategy.ts (the hook file cannot be imported by node) and run; its neighbours are pinned by source.
 *   L1  a weekly candle counts as closed 7 days after it opened, a monthly one when the next UTC month has begun (28, 29, 30 and 31 days), to the millisecond; the week or month still running is never given; only the tail is dropped; nothing in, nothing out
 *   L2  the read of 1W and 1M: the exchange interval tables carry 1w / W and 1M / M; the read repeats hourly; the late-load and newer-candle timing of fixed steps is not used for them
 *   L3  fewer than 60 closed candles on 1W / 1M is the card's "not enough candle history" (INSUFFICIENT_DATA), not a forever Loading: the threshold 60 for them, 55 for the others, the error is a state (loading false)
 *   L4  the Arena page: the ribbon hook is fed the chart's own timeframe, the card and the status field are not "above the ceiling", the sound alerts stay off on 1W and 1M, Research keeps its 1D ceiling
 *   L5  the marks on 1W / 1M are the ribbon's rule: with the stored weekly and monthly candles (qa/data/ema3793), the ribbon marks on the closed candles only equal the strategy's, and the forming one is never marked
 * WHAT THIS CANNOT PROVE: the chart and the card on screen, and the switch 1M to 15m and back (the runner spec). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { detectEMASignals, type OHLCV } from '../lib/strategyCore.ts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (s: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const HOOK = read('lib/useEMAStrategy.ts');
const CLOSE = String.fromCharCode(10) + '}' + String.fromCharCode(10);
const from = HOOK.indexOf('function closedLong<'); assert.ok(from > 0, 'CONTROL: closedLong is gone'); const to = HOOK.indexOf(CLOSE, from) + CLOSE.length;
const closedLong = new Function(`${strip(HOOK.slice(from, to))}\nreturn closedLong;`)() as (c: Array<{ time: number }>, tf: string, nowMs: number) => Array<{ time: number }>;
const U = (y: number, m: number, d = 1) => Date.UTC(y, m - 1, d);
const DAY = 86_400_000;

test('L1. a weekly candle closes 7 days after it opened, a monthly one when the next UTC month begins (28, 29, 30, 31 days), to the millisecond', () => {
  const mon = U(2026, 12, 28);   // a Monday
  assert.equal(closedLong([{ time: mon }], '1w', mon + 7 * DAY - 1).length, 0, 'a week one millisecond before its end is still forming'); assert.equal(closedLong([{ time: mon }], '1w', mon + 7 * DAY).length, 1, 'a week is closed at its end');
  for (const [open, days, label] of [[U(2027, 1), 31, 'January (31)'], [U(2027, 2), 28, 'February 2027 (28)'], [U(2028, 2), 29, 'February 2028 (29)'], [U(2027, 4), 30, 'April (30)'], [U(2027, 12), 31, 'December into the next year (31)']] as const) {
    const end = open + days * DAY;
    assert.equal(new Date(end).getUTCDate(), 1, `CONTROL ${label}: the end is the 1st`);
    assert.equal(closedLong([{ time: open }], '1M', end - 1).length, 0, `${label}: one millisecond before the month ends it is still forming`); assert.equal(closedLong([{ time: open }], '1M', end).length, 1, `${label}: closed when the next month has begun`);
  }
  const weeks = [mon - 14 * DAY, mon - 7 * DAY, mon].map((time) => ({ time })); assert.deepEqual(closedLong(weeks, '1w', mon + 3 * DAY).map((c) => c.time), [weeks[0].time, weeks[1].time], 'the week still running is dropped, the earlier ones stay');
  const months = [U(2026, 10), U(2026, 11), U(2026, 12)].map((time) => ({ time })); assert.deepEqual(closedLong(months, '1M', U(2026, 12, 15)).map((c) => c.time), [months[0].time, months[1].time], 'the month still running is dropped'); assert.deepEqual(closedLong([], '1M', U(2026, 12, 15)), []);
  assert.equal(closedLong(months, '1M', U(2027, 1, 1)).length, 3, 'on the 1st of the next month all three are closed');
});

test('L2. the read of 1W and 1M: the interval tables, the hourly repeat, no fixed-step timing', () => {
  assert.ok(/'1d': '1d', '1w': '1w', '1M': '1M'/.test(HOOK) && /'1d': 'D', '1w': 'W', '1M': 'M'/.test(HOOK), 'the Binance or Bybit interval of 1w / 1M is missing');
  assert.ok(HOOK.includes("const LONG_TFS = new Set(['1w', '1M']);")); assert.ok(HOOK.includes("const intervalMs = longTf ? TF_MS['1h'] : TF_MS[tf] ?? TF_MS['4h'];"), 'the long timeframes are not read again hourly');
  assert.ok(HOOK.includes('lateLoad = !longTf && endsBeforeJustClosed(') && HOOK.includes('if (!longTf && newerCandleClosed('), 'the fixed-step late-load / newer-candle timing still applies to 1W and 1M');
  assert.ok(HOOK.includes("const cRibbon = longTf ? closedLong(rawRibbon, tf, requestedAt - CLOSE_SKEW_MS) : dropForming("), 'the closed candles of 1W / 1M are not counted by closedLong');
});

test('L3. fewer than 60 closed candles on 1W / 1M is "not enough candle history", a state, not a forever Loading', () => {
  assert.ok(HOOK.includes('if (cRibbon.length < (longTf ? 60 : 55) || c1d.length < 5) {'), 'the threshold is not 60 for 1W / 1M and 55 for the rest');
  const at = HOOK.indexOf('if (cRibbon.length < (longTf ? 60 : 55)'); const blk = HOOK.slice(at, at + 700);
  assert.ok(/error: 'INSUFFICIENT_DATA'/.test(blk) && /loading: false/.test(blk), 'the too-few state is not an error state with loading off'); assert.ok(/return false;/.test(blk.slice(0, 600)));
  const card = read('components/EMASignal.tsx'); assert.ok(/INSUFFICIENT_DATA/.test(card), 'the card no longer maps INSUFFICIENT_DATA to its line');
});

test('L4. the Arena page: the ribbon follows the chart\'s timeframe, the card is not above the ceiling, no sound on 1W / 1M, Research keeps the ceiling', () => {
  const page = read('app/(main)/arena/page.tsx');
  assert.ok(page.includes("!tfReady ? '' : readTf,   // '' = no candles read until the timeframe is decided"), 'the ribbon hook is not fed the chart\'s own timeframe'); assert.ok(!/aboveAnalysisCeiling \? '1d' : readTf/.test(page), 'a blanked 1D read is back');
  assert.ok(page.includes('const emaSignal = gatedEmaSignal;'), 'the marks of 1W / 1M are blanked again'); assert.ok(page.includes('aboveCeiling: false, text: w.text'), 'the status field is above the ceiling again'); assert.ok(/<EMASignal signal=\{emaSignal\} tf=\{tfReady \? readTf : ''\} coin=\{selectedCoin\} pullbackWarning/.test(page), 'the card is handed a ceiling again');
  assert.ok(/enabled: settingsLoadStatus === 'ready' && settings\.arena_sound === true && !aboveAnalysisCeiling/.test(page), 'the sound alerts are not off on 1W and 1M');
  assert.ok((page.match(/aboveAnalysisCeiling/g) ?? []).length >= 4, 'Research, Draw Structure and the Confluence Score lost their 1D ceiling (aboveAnalysisCeiling is read in fewer than four places)');
});

type Cn = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
test('L5. on stored 1W and 1M candles the ribbon marks the closed candles only, and the forming candle never gets a mark', () => {
  for (const [name, tf] of [['ETHUSDT-1w', '1w'], ['SOLUSDT-1w', '1w'], ['ETHUSDT-1M', '1M'], ['SOLUSDT-1M', '1M']] as const) {
    const all = (JSON.parse(read(`qa/data/ema3793/${name}.json`)) as Cn[]).map((c) => ({ time: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume })) as OHLCV[];
    const lastOpen = all[all.length - 1].time;
    const nowIn = tf === '1w' ? lastOpen + 3 * DAY : lastOpen + 10 * DAY;   // inside the candle after the last stored one (the stored set holds closed candles only)
    const forming: OHLCV = { time: tf === '1w' ? lastOpen + 7 * DAY : Date.UTC(new Date(lastOpen).getUTCFullYear(), new Date(lastOpen).getUTCMonth() + 1, 1), open: all[all.length - 1].close, high: all[all.length - 1].close * 1.3, low: all[all.length - 1].close * 0.7, close: all[all.length - 1].close * 1.25, volume: 1 };
    const given = closedLong([...all, forming], tf, forming.time + 2 * DAY) as OHLCV[];
    assert.deepEqual(given.map((c) => c.time), all.map((c) => c.time), `${name}: the forming candle was given to the rule`); void nowIn;
    const r = detectEMASignals(given, tf); const marks = [...r.signalLongs, ...r.signalShorts];
    assert.ok(marks.every((s) => s.timestamp <= lastOpen), `${name}: a mark stands on the forming candle`);
    assert.ok(marks.every((s) => s.index >= 59), `${name}: a mark before the 60th candle`); assert.ok(marks.length > 0, `${name}: CONTROL: no mark at all on ${all.length} closed candles`);
  }
});

/* ── the EMA 9/20/50/100 + MA 200 strategy on 1W and 1M (#3796, second part; its marks are right with #3797) ── */
const { findStrategy } = await import('../lib/strategies/index.ts');
const { pastSignals } = await import('../lib/strategies/chartDrawings.ts');
const { alternateMarks } = await import('../lib/strategyAlternate.ts');

test('L6. the EMA stack gives its call and marks on 1W and 1M; the golden / death cross stays lines only there', () => {
  const stack = findStrategy('ema_stack')!, cross = findStrategy('ema_cross')!;
  assert.equal(stack.callOnLongTf, true, 'the EMA stack has no call on 1W and 1M'); assert.ok(!cross.callOnLongTf, 'the golden / death cross must stay lines only on 1W and 1M'); assert.ok((cross.lineOnlyPeriods ?? []).length > 0, 'CONTROL: the cross still names its lines');
  const sig = read('lib/useStrategySignal.ts'); assert.ok(sig.includes("if (def?.lineOnlyPeriods && !def.callOnLongTf && (tf === '1w' || tf === '1M')) {"), 'the lines-only branch no longer leaves out a strategy that gives a call');
  assert.ok(sig.includes('const closedOf = <T extends { time: number }>(c: readonly T[]) => (longTf ? closedLong(c, tf, cutoff) : dropForming(c, tfMs, cutoff));'), 'the strategy does not count closed candles of 1W / 1M by closedLong');
  assert.ok(sig.includes('late = !longTf && endsBeforeJustClosed(') && sig.includes('longTf ? 3_600_000 :'), 'the fixed-step timing still applies to the strategy on 1W / 1M');
});

test('L7. the lines without history are named under the call: which, how many candles they need, how many there are', () => {
  const sig = read('lib/useStrategySignal.ts'); const a = sig.indexOf("const periods = longTf ? def.lineOnlyPeriods ?? [] : [];"); const b = sig.indexOf('setState({ result: carried.length', a); assert.ok(a > 0 && b > a && b - a < 900, 'CONTROL: the lines-missing lines moved');
  const run = new Function('def', 'longTf', 'loaded', 'tf', `${strip(`function f(def: any, longTf: boolean, loaded: any[], tf: string) {\n${sig.slice(a, b)}\nreturn linesMissing;\n}`)}\nreturn f;`)() as (def: unknown, longTf: boolean, loaded: unknown[], tf: string) => { tf: string; have: number; need: number; missingNames: string[] } | undefined;
  const def = { lineOnlyPeriods: [9, 20, 50, 100, 200], lineOnlyMa: [200] }; const n = (k: number) => new Array(k).fill(0);
  assert.deepEqual(run(def, true, n(90), '1M'), { tf: '1M', have: 90, need: 201, missingNames: ['EMA 100', 'MA 200'] }, '90 monthly candles: the EMA 100 and the MA 200 need more');
  assert.deepEqual(run(def, true, n(150), '1M')?.missingNames, ['MA 200'], '150: only the MA 200'); assert.equal(run(def, true, n(201), '1M'), undefined, '201 candles draw every line: nothing is named');
  assert.equal(run(def, true, n(200), '1M')?.missingNames.join(), 'MA 200', 'a line needs one candle more than its length: 200 candles do not draw the MA 200'); assert.equal(run(def, false, n(90), '1h'), undefined, 'on the other timeframes nothing is named');
});

test('L8. on stored 1W and 1M candles the strategy\'s marks stand on exactly the ribbon\'s candles (the two read one rule, and the walk keeps the first candle of a run)', async () => {
  const stack = findStrategy('ema_stack')!; let compared = 0;
  for (const [name, tf] of [['ETHUSDT-1w', '1w'], ['SOLUSDT-1w', '1w'], ['ETHUSDT-1M', '1M'], ['SOLUSDT-1M', '1M']] as const) {
    const cs = (JSON.parse(read(`qa/data/ema3793/${name}.json`)) as Cn[]).map((c) => ({ time: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume })) as OHLCV[];
    const idx = new Map(cs.map((c, i) => [c.time, i] as const));
    const strat = alternateMarks(await pastSignals(stack, cs, { coin: 'eth', tf, tfMs: tf === '1w' ? 7 * DAY : 30 * DAY } as never, {}), (ts) => idx.get(ts) ?? -1).map((m) => `${m.dir}:${m.ts}`).sort();
    const r = detectEMASignals(cs, tf); const ribbon = [...r.signalLongs, ...r.signalShorts].filter((s) => s.index < cs.length - 1).map((s) => `${s.dir}:${s.timestamp}`).sort();
    assert.deepEqual(strat, ribbon, `${name}: the strategy's past marks are not the ribbon's`); compared += ribbon.length;
  }
  assert.ok(compared >= 10, `CONTROL: only ${compared} marks compared over the four sets`);
});
