/* QA, #3646 (row 158, design B): the chart draws every coin in ONE unit (the Bybit symbol's when the coin has one, else the Binance symbol's); a Binance history is converted once, before it is applied. lib/candleUnit.ts toUnitOf is pure and run as it is; the wiring is pinned by the component's source.
 *   X1 all four coins both ways: sats 1000SATSUSDT -> 10000SATSUSDT x10 (volume /10) and back /10; tag, toshi, turbo per token -> 1000...USDT x1000 (volume /1000) and back; every bar there and back is the same bar
 *   X2 btc and any equal-scale pair, an empty symbol on either side: the SAME OBJECT comes back (byte for byte, nothing allocated); the time is never touched; the result is a new bar with the same extra fields
 *   X3 the chart converts the Binance history ONCE, before applyBars, into the coin's own unit (Bybit symbol, else the Binance symbol) taken from that load's own coin; the Bybit stream, its backfill and the older pages are not converted (they arrive in the Bybit unit)
 *   X4 the source belongs to the candles on screen: histSourceRef is set in applyBars and restored by keepLastGood only (never before a stale check); the last good candles carry it; applyBars is (bars, src)
 *   X5 the toshi example of the PR: 0.0674 on 1000TOSHIUSDT and 0.0000673 per token are the same hour
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toUnitOf, type UnitBar } from '../lib/candleUnit.ts';

const K = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = K.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const bar = (p: number, v = 10): UnitBar => ({ timestamp: 1_900_000_000_000, open: p, high: p * 1.01, low: p * 0.99, close: p, volume: v });
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b), 1e-30);

test('X1. the four coins both ways', () => {
  const cases: Array<[string, string, string, number]> = [   // [coin, bybit symbol, binance symbol, bybit price / binance price]
    ['sats', '10000SATSUSDT', '1000SATSUSDT', 10], ['tag', '1000TAGUSDT', 'TAGUSDT', 1000], ['toshi', '1000TOSHIUSDT', 'TOSHIUSDT', 1000], ['turbo', '1000TURBOUSDT', 'TURBOUSDT', 1000],
  ];
  for (const [coin, by, bn, ratio] of cases) {
    const onBinance = bar(0.0000673, 4); const up = toUnitOf(onBinance, bn, by);   // Binance history into the Bybit unit
    for (const k of ['open', 'high', 'low', 'close'] as const) assert.ok(near(up[k], onBinance[k] * ratio), `${coin}: ${k} into the Bybit unit ${up[k]}`); assert.ok(near(up.volume, onBinance.volume / ratio), `${coin}: volume ${up.volume}`);
    const down = toUnitOf(bar(0.0674, 5), by, bn); assert.ok(near(down.close, 0.0674 / ratio), `${coin}: a Bybit bar into the Binance unit ${down.close}`); assert.ok(near(down.volume, 5 * ratio), `${coin}: its volume ${down.volume}`);
    const there = toUnitOf(onBinance, bn, by), back = toUnitOf(there, by, bn); for (const k of ['open', 'high', 'low', 'close', 'volume'] as const) assert.ok(near(back[k], onBinance[k]), `${coin}: there and back ${k} ${back[k]}`);
  }
});

test('X2. an equal scale or a missing symbol gives the same object back; the time is untouched; extra fields stay', () => {
  const b = bar(64_000, 2); assert.equal(toUnitOf(b, 'BTCUSDT', 'BTCUSDT'), b, 'btc'); assert.equal(toUnitOf(b, 'BTCUSDT', 'ETHUSDT'), b, 'two ordinary symbols'); assert.equal(toUnitOf(b, '', '1000TOSHIUSDT'), b, 'no from-symbol'); assert.equal(toUnitOf(b, 'TOSHIUSDT', ''), b, 'no to-symbol'); assert.equal(toUnitOf(b, '1000TOSHIUSDT', '1000TOSHIUSDT'), b, 'the same symbol');
  const c = toUnitOf({ ...bar(0.0000673), extra: 'kept' }, 'TOSHIUSDT', '1000TOSHIUSDT'); assert.equal(c.timestamp, 1_900_000_000_000, 'the time is untouched'); assert.equal((c as { extra?: string }).extra, 'kept', 'fields the bar carries beyond the six stay');
});

test('X3. the Binance history is converted once, before applyBars, into the coin\'s own unit; nothing else is', () => {
  assert.match(K, /const unitSym = bybitSym \?\? bnSym;\n\s*const bars = raw\.map\(k => toUnitOf\(\{\n[\s\S]*?\}, bnSym, unitSym\)\);/, 'the Binance history rows go through toUnitOf from this load\'s Binance symbol into the Bybit symbol, else the Binance one');
  /* RE-ANCHORED 2 Jan 2027 (a refused older page is read once more, lib/olderPage.ts): the conversion sits further into the branch, so the look-ahead is 3000 characters. RE-ANCHORED for #3656 row 226 (older pages come from the venue that gave the first page): an older page of the BINANCE branch is now converted too, into the same unit as the first page, because it is prepended to candles in the coin's own unit. The rule stands: only Binance rows are converted, and into the one unit; the stream, the backfill and a Bybit older page are not converted. So: TWO conversions, the first page's (before applyBars) and the Binance older-page branch's, and none in the Bybit older-page branch. */
  assert.equal([...code.matchAll(/toUnitOf\(/g)].length, 5, 'five conversions in the component (row 346, and row 366 of #3794 adds the fifth): the first page, the Binance older page, the Binance live frame, the Binance-branch gap backfill rows (only while the history is not Bybit\'s) and OUR SERVER\'S LIVE FEED (the 15 s read of the chart\'s own market, a Binance futures row when neither stream answers); the Bybit stream, the Bybit backfill and a Bybit older page are not converted');
  const olderBybit = K.slice(K.indexOf("if (bybitSym && (histSrc === 'bybit' || !bnSym)) {"), K.indexOf('} else if (bnSym) {', K.indexOf("if (bybitSym && (histSrc === 'bybit' || !bnSym)) {")));
  assert.ok(olderBybit.length > 100 && !olderBybit.includes('toUnitOf('), 'a Bybit older page is already in the coin\'s unit and is not converted');
  const olderBinance = K.slice(K.indexOf('} else if (bnSym) {', K.indexOf("if (bybitSym && (histSrc === 'bybit' || !bnSym)) {")));
  assert.match(olderBinance.slice(0, 3000), /toUnitOf\(\{\n[\s\S]*?\}, bnSym, bybitSym \?\? bnSym\)/, 'the Binance older page goes through toUnitOf from its Binance symbol into the Bybit symbol, else the Binance one: the same unit as the first page (unitSym = bybitSym ?? bnSym)');
  assert.ok(K.indexOf('const bars = raw.map(k => toUnitOf({') < K.indexOf('applyBars(finalBars, finalSrc);'), 'converted before the candles are applied (row 346: the first page is applied as finalBars, after the Bybit retry when the budget cut it)'); assert.match(K, /import \{ toUnitOf \} from '@\/lib\/candleUnit';/);
});

test('X4. the source belongs to the candles on screen', () => {
  const assigns = [...code.matchAll(/histSourceRef\.current = ([^;]+);/g)].map((m) => m[1]).sort(); assert.deepEqual(assigns, ["bars.length ? src : (bnSym ? 'binance-futures' : 'bybit')", "bnSym ? 'binance-futures' : 'bybit'", 'kept.src'], 'histSourceRef is set in applyBars (with the venue of an empty answer: the coin\'s own FIRST venue since #3794, Binance futures for a coin Binance lists, else Bybit), in getBars\' catch path (the same first venue) and in keepLastGood only');
  assert.match(K, /const applyBars = \(bars: \{[^}]*\}\[\], src: 'binance' \| 'binance-futures' \| 'bybit'\) => \{\n(?:\s*\/\*[^\n]*\*\/\n)?\s*histSourceRef\.current = bars\.length \? src : \(bnSym \? 'binance-futures' : 'bybit'\);\n\s*if \(bars\.length\) lastGoodRef\.current = \{ key: loadKey, bars, src \};/, 'applyBars(bars, src) sets the source (row 346: the coin\'s own venue when nothing was delivered) and the last good candles carry it');
  assert.match(K, /deliveredGenRef\.current = myGen;\n\s*histSourceRef\.current = kept\.src;/, 'keepLastGood restores the kept candles\' own source');
  assert.equal(/screenSymRef|toScreenScale/.test(code), false, 'the first design (a ref and a helper per bar) is gone');
});

test('X5. the toshi hour of the PR: the two quotes are one price', () => {
  const frame = bar(0.0674, 5); const asBinance = toUnitOf(frame, '1000TOSHIUSDT', 'TOSHIUSDT'); assert.ok(Math.abs(asBinance.close - 0.0000673) / 0.0000673 < 0.01, `0.0674 per 1000 is ${asBinance.close} per token, against 0.0000673 on Binance (1 %)`);
  const hist = toUnitOf(bar(0.0000673), 'TOSHIUSDT', '1000TOSHIUSDT'); assert.ok(Math.abs(hist.close - 0.0673) / 0.0673 < 1e-9, `the Binance hour in the Bybit unit ${hist.close}`);
});
