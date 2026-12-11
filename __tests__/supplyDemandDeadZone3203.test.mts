/* QA: PR #3203: while waiting, Supply / Demand draws only a zone that no later candle has closed through, also when it was touched once before. The real detector on built candles. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSupplyDemand } from '../lib/strategies/supplyDemand.ts';

const H = 3_600_000;
type K = { time: number; open: number; high: number; low: number; close: number; volume: number };
const ctx = { coin: 'btc', tfMs: H } as Parameters<typeof detectSupplyDemand>[1];
/* 70 flat candles, a demand impulse off the base [99, 101], three candles above it, one touch that holds, then a slow walk down in small bodies (no new impulse) to each close in `tail`. */
function series(tail: number[], mirror: boolean): K[] {
  const rows: Array<[number, number, number, number]> = [];   // open, high, low, close
  for (let i = 0; i < 70; i++) rows.push([100, 101, 99, 100]);
  rows.push([100, 106.5, 99.8, 106]);
  for (let i = 0; i < 3; i++) rows.push([106, 107, 105, 106]);
  rows.push([106, 106.5, 100.5, 105]);
  let last = 105;
  for (const close of tail) { rows.push([last, Math.max(last, close) + 0.3, Math.min(last, close) - 0.3, close]); last = close; }
  return rows.map(([o, h, l, c], i) => (mirror ? { time: i * H, open: 200 - o, high: 200 - l, low: 200 - h, close: 200 - c, volume: 1 } : { time: i * H, open: o, high: h, low: l, close: c, volume: 1 }));
}
const HELD = [104, 103, 102, 101, 100, 99.5];
const BROKEN = [...HELD, 98.5, 98.5, 98.5, 98.5];

for (const [name, mirror, top, bottom, kind] of [['demand', false, 101, 99, 'demand'], ['supply', true, 101, 99, 'supply']] as const) {
  const zones = (tail: number[]) => { const r = detectSupplyDemand(series(tail, mirror), ctx); assert.equal(r.verdict, 'wait', 'CONTROL: not a waiting read'); return (r.overlay?.zones ?? []).filter((z) => z.top === top && z.bottom === bottom && z.kind === kind); };
  test(`Z1. ${name}: a zone touched once and still holding is drawn`, () => { assert.equal(zones(HELD).length, 1); });
  test(`Z2. ${name}: the same zone, later closed through, is not drawn`, () => { assert.equal(zones(BROKEN).length, 0); });
}
