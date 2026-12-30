/* QA: PR #3459 (owner, 2026-12-21, option B: "the read results show on the chart, with no new advice text"). lib/readOnChart.ts is pure and runs for real here.
 *   P1 parseRaidRange: a range is two numbers outside brackets, the high at most 20% over the low, within 30% of the price; everything else is null
 *   R1 readDrawingFrom: watch/cancel follow the card's rule per side (bullish watches the nearest resistance and is cancelled by the nearest support, bearish the mirror, flat neither); the server's fixed levels join; bad prices are ignored
 *   R2 near-equal levels (within 0.05%) are one line and the watch/cancel name wins; at most six lines, nearest to the price first, roles kept; null when there is nothing; the band only with a range
 *   S1 strategyCallFrom: null without a marker, an entry or a stop, or when entry equals stop; the R:R is |target - entry| / |entry - stop|; no target is no R:R
 *   C1 callStatus: open / target / stopped from the candles AFTER the signal candle; a candle reaching both is a stop; the signal candle and older ones are ignored; no target never says target; both sides
 *   W1 wiring: the page names the strategy for the chart's box only when there is a live (not wait, not loading) call that was not cleared; the chart draws the box only with that name; the status is read every 5 s
 * WHAT THIS CANNOT PROVE: how the box and lines LOOK (shots at 390/768/1280, light and dark, belong to the runner run) or that the read's own text agrees with them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRaidRange, readDrawingFrom, strategyCallFrom, callStatus, type StrategyCall } from '../lib/readOnChart.ts';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
type R = Parameters<typeof readDrawingFrom>[0];
const mk = (o: Omit<Partial<R>, 'signal'> & { signal: string }): R => ({ levels: [], fixedLevels: undefined, raidTarget: undefined, ...o } as unknown as R);
const lv = (price: number, type: 'support' | 'resistance') => ({ price, type, label: type });

test('P1. parseRaidRange: two numbers outside brackets, high <= 1.2 x low, within 30% of the price; else null', () => {
  assert.deepEqual(parseRaidRange('68,000-69,000', 68_500), { lo: 68_000, hi: 69_000 });
  assert.deepEqual(parseRaidRange('liquidations cluster $68k to $69k', 68_500), { lo: 68_000, hi: 69_000 }, 'k suffix');
  assert.deepEqual(parseRaidRange('69000 down to 68000', 68_500), { lo: 68_000, hi: 69_000 }, 'order does not matter');
  assert.deepEqual(parseRaidRange('68,000 - 69,000 (24h liquidations 5.2M, 3 venues)', 68_500), { lo: 68_000, hi: 69_000 }, 'numbers inside brackets are not part of the range');
  for (const [what, txt] of [['empty', ''], ['spaces', '   '], ['single price', 'sweep of 68,000'], ['three numbers', '67,500 68,000 69,000'], ['too wide (hi/lo > 1.2)', '50,000-70,000'], ['same number twice', '68,000 to 68,000'], ['no number', 'the stops above the range high']] as const) assert.equal(parseRaidRange(txt, 68_500), null, what);
  assert.equal(parseRaidRange(null, 68_500), null); assert.equal(parseRaidRange(undefined, 68_500), null); assert.equal(parseRaidRange(42 as unknown as string, 68_500), null, 'a non-string');
  assert.equal(parseRaidRange('68,000-69,000', 100_000), null, 'a range more than 30% below the price');
  assert.equal(parseRaidRange('68,000-69,000', 40_000), null, 'a range more than 30% above the price');
  assert.deepEqual(parseRaidRange('68,000-69,000', Number.NaN), { lo: 68_000, hi: 69_000 }, 'no usable price: the distance check is skipped, the rest holds');
  assert.deepEqual(parseRaidRange('68,000-81,600', 70_000), { lo: 68_000, hi: 81_600 }, 'exactly 20% is allowed'); assert.equal(parseRaidRange('68,000-81,700', 70_000), null, 'over 20% is not');
});

test('R1. readDrawingFrom: watch and cancel per side, fixed levels join, bad prices ignored', () => {
  const lvls = [lv(100, 'support'), lv(95, 'support'), lv(110, 'resistance'), lv(120, 'resistance')];
  const bull = readDrawingFrom(mk({ signal: 'BULLISH', levels: lvls }), 105)!;
  assert.deepEqual(bull.levels, [{ price: 95, kind: 'support' }, { price: 100, kind: 'cancel' }, { price: 110, kind: 'watch' }, { price: 120, kind: 'resistance' }], 'bullish watches the nearest resistance (110) and is cancelled by the nearest support (100)');
  const bear = readDrawingFrom(mk({ signal: 'BEARISH', levels: lvls }), 105)!;
  assert.deepEqual(bear.levels, [{ price: 95, kind: 'support' }, { price: 100, kind: 'watch' }, { price: 110, kind: 'cancel' }, { price: 120, kind: 'resistance' }], 'bearish is the mirror');
  assert.deepEqual(readDrawingFrom(mk({ signal: 'LEAN BULLISH', levels: lvls }), 105)!.levels.map((l) => l.kind), ['support', 'cancel', 'watch', 'resistance'], 'LEAN counts as its side');
  assert.deepEqual(readDrawingFrom(mk({ signal: 'LEAN BEARISH', levels: lvls }), 105)!.levels.map((l) => l.kind), ['support', 'watch', 'cancel', 'resistance']);
  for (const flat of ['FLAT', 'NEUTRAL', 'WAIT']) assert.deepEqual(readDrawingFrom(mk({ signal: flat, levels: lvls }), 105)!.levels.map((l) => l.kind), ['support', 'support', 'resistance', 'resistance'], `${flat}: neither watch nor cancel`);
  const fixed = readDrawingFrom(mk({ signal: 'BULLISH', levels: [], fixedLevels: { below: 98, above: 112 } } as never), 105)!;
  assert.deepEqual(fixed.levels, [{ price: 98, kind: 'cancel' }, { price: 112, kind: 'watch' }], 'the server\'s fixed nearest levels count');
  const junk = readDrawingFrom(mk({ signal: 'BULLISH', levels: [lv(Number.NaN, 'support'), lv(0, 'support'), lv(-5, 'resistance'), lv(110, 'resistance'), { price: 105, type: 'other' } as never] }), 105)!;
  assert.deepEqual(junk.levels, [{ price: 110, kind: 'watch' }], 'NaN, 0, negative and unknown-type levels draw nothing');
});

test('R2. readDrawingFrom: merge within 0.05%, cap at six nearest-first with roles kept, null when empty, band only with a range', () => {
  const m = readDrawingFrom(mk({ signal: 'BULLISH', levels: [lv(100, 'support'), lv(100.04, 'support'), lv(110, 'resistance'), lv(110.04, 'resistance')] }), 105)!;
  assert.equal(m.levels.length, 2, 'two pairs within 0.05% are two lines'); assert.deepEqual(m.levels.map((l) => l.kind), ['cancel', 'watch'], 'the role name survives the merge');
  const apart = readDrawingFrom(mk({ signal: 'FLAT', levels: [lv(100, 'support'), lv(100.2, 'support')] }), 100)!; assert.equal(apart.levels.length, 2, '0.2% apart stays two lines');
  const many = [lv(50, 'support'), lv(60, 'support'), lv(70, 'support'), lv(80, 'support'), lv(90, 'support'), lv(100, 'support'), lv(110, 'resistance'), lv(120, 'resistance'), lv(130, 'resistance'), lv(140, 'resistance'), lv(150, 'resistance')];
  const six = readDrawingFrom(mk({ signal: 'BULLISH', levels: many }), 105)!;
  assert.equal(six.levels.length, 6, 'at most six lines'); assert.ok(six.levels.some((l) => l.kind === 'watch') && six.levels.some((l) => l.kind === 'cancel'), 'watch and cancel always make the cut');
  assert.deepEqual(six.levels.map((l) => l.price), [80, 90, 100, 110, 120, 130], 'the others are the nearest to the price (105), sorted by price');
  assert.equal(readDrawingFrom(mk({ signal: 'BULLISH' }), 105), null, 'nothing to draw is null');
  assert.equal(readDrawingFrom(mk({ signal: 'BULLISH', raidTarget: 'sweep of 104' } as never), 105), null, 'a single price draws no band and no line');
  const withBand = readDrawingFrom(mk({ signal: 'FLAT', raidTarget: '104-106' } as never), 105)!; assert.deepEqual(withBand, { levels: [], band: { lo: 104, hi: 106 } }, 'a band alone is still a drawing');
  assert.equal(readDrawingFrom(mk({ signal: 'FLAT', levels: [lv(100, 'support')], raidTarget: '104-106 and 108' } as never), 105)!.band, null, 'any other shape: no band');
});

const ov = (marker: { ts: number; dir: 'long' | 'short' } | null, levels: Array<[string, number]>) => ({ marker, levels: levels.map(([labelKey, price]) => ({ labelKey, price })) });
test('S1. strategyCallFrom: needs a marker, an entry and a stop that differ; R:R from the numbers; no target = no R:R', () => {
  assert.equal(strategyCallFrom(null), null); assert.equal(strategyCallFrom(undefined), null);
  assert.equal(strategyCallFrom(ov(null, [['STRAT_OV_ENTRY', 100], ['STRAT_OV_STOP', 95]])), null, 'a wait has no marker: no box');
  assert.equal(strategyCallFrom(ov({ ts: 1, dir: 'long' }, [['STRAT_OV_STOP', 95]])), null, 'no entry'); assert.equal(strategyCallFrom(ov({ ts: 1, dir: 'long' }, [['STRAT_OV_ENTRY', 100]])), null, 'no stop');
  assert.equal(strategyCallFrom(ov({ ts: 1, dir: 'long' }, [['STRAT_OV_ENTRY', 100], ['STRAT_OV_STOP', 100]])), null, 'entry equals stop');
  assert.equal(strategyCallFrom(ov({ ts: 1, dir: 'long' }, [['STRAT_OV_ENTRY', Number.NaN], ['STRAT_OV_STOP', 95]])), null, 'a NaN entry');
  assert.deepEqual(strategyCallFrom(ov({ ts: 7, dir: 'long' }, [['STRAT_OV_ENTRY', 100], ['STRAT_OV_STOP', 95], ['STRAT_OV_TARGET', 115]])), { ts: 7, dir: 'long', entry: 100, stop: 95, target: 115, rr: 3 });
  assert.deepEqual(strategyCallFrom(ov({ ts: 7, dir: 'short' }, [['STRAT_OV_ENTRY', 100], ['STRAT_OV_STOP', 104], ['STRAT_OV_TARGET', 92]])), { ts: 7, dir: 'short', entry: 100, stop: 104, target: 92, rr: 2 }, 'short: the same R:R rule');
  assert.deepEqual(strategyCallFrom(ov({ ts: 7, dir: 'long' }, [['STRAT_OV_ENTRY', 100], ['STRAT_OV_STOP', 95]])), { ts: 7, dir: 'long', entry: 100, stop: 95, target: null, rr: null });
});

test('C1. callStatus: candles after the signal candle decide; a double reach is a stop; the signal candle itself does not count', () => {
  const long: StrategyCall = { ts: 100, dir: 'long', entry: 100, stop: 95, target: 110, rr: 2 }; const short: StrategyCall = { ts: 100, dir: 'short', entry: 100, stop: 105, target: 90, rr: 2 };
  const b = (timestamp: number, low: number, high: number) => ({ timestamp, low, high });
  assert.equal(callStatus([], long), 'open'); assert.equal(callStatus([b(101, 97, 108)], long), 'open', 'inside the box');
  assert.equal(callStatus([b(101, 97, 110)], long), 'target', 'high reaches the target'); assert.equal(callStatus([b(101, 95, 108)], long), 'stopped', 'low reaches the stop');
  assert.equal(callStatus([b(101, 94, 111)], long), 'stopped', 'one candle reaching both is a stop, like the card');
  assert.equal(callStatus([b(101, 97, 105), b(102, 96, 111), b(103, 90, 100)], long), 'target', 'the first candle that decides wins, in time order');
  assert.equal(callStatus([b(100, 80, 120), b(99, 80, 120)], long), 'open', 'the signal candle and older ones are ignored');
  assert.equal(callStatus([b(101, 90, 99)], short), 'target', 'short: the low reaches the target'); assert.equal(callStatus([b(101, 99, 105)], short), 'stopped', 'short: the high reaches the stop'); assert.equal(callStatus([b(101, 89, 106)], short), 'stopped', 'short double reach');
  assert.equal(callStatus([b(101, 50, 200)], { ...long, target: null, rr: null }), 'stopped', 'no target and the stop reached'); assert.equal(callStatus([b(101, 96, 200)], { ...long, target: null, rr: null }), 'open', 'no target never says target');
});

test('W1. wiring: the page names the strategy for the box only on a live, uncleared call; the chart draws the box only with that name; the status is read every 5 s', () => {
  const page = read('app/(main)/arena/page.tsx'), chart = read('components/KLineProChart.tsx');
  assert.match(page, /const key = sr && sdef && sr\.verdict !== 'wait' && !strategyState\.loading \? `\$\{selectedCoin\}:\$\{sdef\.id\}:\$\{sr\.signalTimestamp\}:\$\{sr\.signalDir\}` : '';/, 'the call key is empty on a wait or while loading');
  assert.match(page, /name: key && key !== clearedDraw\.call && sdef \? t\(strategyForTf\(sdef, readTf\)\.nameKey\) : null/, 'a cleared call has no name');
  assert.match(page, /strategyBoxName=\{strategyBox\.name\}/, 'the chart gets the name');
  assert.match(page, /readDrawingFrom\(result, cacheEntry\?\.priceAtAnalysis \?\? 0\)/, 'the read drawing uses the price at the analysis');
  assert.match(chart, /const strategyCall = strategyBoxName != null \? strategyCallFrom\(strategyOverlay\) : null;/, 'no name, no box');
  assert.match(chart, /callStatus\(chartRef\.current\?\.getDataList\(\) \?\? \[\], strategyCall\)/); assert.match(chart, /setInterval\(read, 5000\)/, 'the target / stop status is read every 5 s');
});
