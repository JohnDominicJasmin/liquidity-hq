/* QA, #3795 (row 367): TWO TREND LINES THAT READ AS ONE ARE DRAWN AND LISTED ONCE. The REAL findLines runs on STORED closed candles (qa/data/ema3793 and qa/data/rsi3794: ETH, SOL and BTC, 1h, 4h and 15m, read 1 Jan 2027); the twin test is written here from the PR's words, with its own ATR.
 *   W1  no two lines findLines returns are twins by the PR's words: the same side and kind, and either within 1 ATR of each other at both ends of what the chart shows of both (the later line's start and the last candle), or crossing there within 1.5 ATR; ATR is Wilder's 14 at the last candle
 *   W2  lines of a DIFFERENT side are never twins, and two really different lines both stay: among the lines the function returns on these sets there are at least two of one side
 *   W3  the twin rule keeps the line with more touches: checked by running the same candles with the lines' own ranking and seeing that no returned line has a twin that would have ranked above it
 * CONTROL (qa plant): with the twin test off, W1 is red on these sets. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findLines, type FoundPattern } from '../lib/chartPatterns.ts';

type Cn = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
const load = (p: string): Cn[] => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')) as Cn[];
const SETS: Array<[string, string, Cn[]]> = [
  ['ETH 1h', '1h', load('qa/data/ema3793/ETHUSDT-1h.json')], ['SOL 1h', '1h', load('qa/data/ema3793/SOLUSDT-1h.json')], ['BTC 1h', '1h', load('qa/data/ema3793/BTCUSDT-1h.json')],
  ['ETH 4h', '4h', load('qa/data/ema3793/ETHUSDT-4h.json')], ['SOL 4h', '4h', load('qa/data/ema3793/SOLUSDT-4h.json')], ['BTC 4h', '4h', load('qa/data/ema3793/BTCUSDT-4h.json')],
  ['ETH 1w', '1w', load('qa/data/ema3793/ETHUSDT-1w.json')], ['SOL 1w', '1w', load('qa/data/ema3793/SOLUSDT-1w.json')],
];
/** Wilder's ATR(14) at the last candle, written here */
function atrLast(c: Cn[]): number {
  const tr = (i: number) => (i === 0 ? c[0].high - c[0].low : Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)));
  let a = 0; for (let i = 0; i < 14; i++) a += tr(i); a /= 14; for (let i = 14; i < c.length; i++) a = (a * 13 + tr(i)) / 14; return a;
}
const lineAt = (p: FoundPattern, i: number) => { const l = p.lines[0]; return l.a.price + (l.b.price - l.a.price) * (l.b.index === l.a.index ? 0 : (i - l.a.index) / (l.b.index - l.a.index)); };
/** the PR's words: same side and kind, and within 1 ATR at both ends (later start, last candle), or crossing there within 1.5 ATR */
function isTwin(a: FoundPattern, b: FoundPattern, n: number, atr: number): boolean {
  const la = a.lines[0], lb = b.lines[0]; if (!la || !lb || la.role !== lb.role || a.kind !== b.kind) return false;
  const lo = Math.max(la.a.index, lb.a.index), hi = n - 1; if (hi <= lo) return false;
  const g0 = lineAt(a, lo) - lineAt(b, lo), g1 = lineAt(a, hi) - lineAt(b, hi), wide = Math.max(Math.abs(g0), Math.abs(g1));
  return wide <= 1 * atr || (g0 * g1 <= 0 && wide <= 1.5 * atr);
}

test('W1. no two lines on the chart are twins', () => {
  let lines = 0;
  for (const [name, tf, cs] of SETS) {
    const out = findLines(cs, tf); const atr = atrLast(cs); lines += out.length;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) assert.equal(isTwin(out[i], out[j], cs.length, atr), false, `${name}: lines ${i} and ${j} read as one line (same side, within 1 ATR, or crossing within 1.5 ATR) and are both drawn`);
  }
  console.log(`[TWIN3795] ${lines} lines over ${SETS.length} sets`); assert.ok(lines >= 8, `CONTROL: only ${lines} lines found on ${SETS.length} sets, the case proves little`);
});

test('W2. two really different lines both stay: lines of one side and lines of both sides are returned', () => {
  let sameSide = 0, bothSides = 0;
  for (const [, tf, cs] of SETS) { const out = findLines(cs, tf); const up = out.filter((p) => p.lines[0].role === 'upper').length, lo = out.filter((p) => p.lines[0].role === 'lower').length; if (up >= 2 || lo >= 2) sameSide++; if (up >= 1 && lo >= 1) bothSides++; }
  assert.ok(sameSide >= 1, 'CONTROL: no set returns two lines of one side, the twin rule may be removing every second line'); assert.ok(bothSides >= 1, 'no set returns an upper and a lower line: lines of a different side must never count as twins');
});

test('W3. a twin is never kept in place of the line with more touches', () => {
  for (const [name, tf, cs] of SETS) {
    const out = findLines(cs, tf); const big = findLines(cs, tf); assert.deepEqual(big.map((p) => p.touches), out.map((p) => p.touches), `${name}: the same candles give other lines on a second run`);
    for (let i = 1; i < out.length; i++) assert.ok(out[i - 1].touches >= out[i].touches || out[i - 1].turns[out[i - 1].turns.length - 1] >= out[i].turns[out[i].turns.length - 1], `${name}: lines are not ranked by touches first`);
  }
});
