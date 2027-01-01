/* The answer /api/draw-structure gives since row 359 (1 Jan 2027): { shapes, tooFew, coin, tf }, every point { timestamp, price } (lib/drawStructure.ts DrawnShape).
 * The specs that stand the route in use this instead of the old { structures } answer. The points are taken from the candles the chart SENT (the route's own request body), so every shape
 * lies on candles the chart really has (the chart drops a shape whose span holds no candle). Not a spec. */
import type { Route } from '@playwright/test';

type Cn = { timestamp: number; open: number; high: number; low: number; close: number };
export const DRAW_NAMES = { double_top: 'Double top', bullish_rectangle: 'Bullish rectangle' } as const;

export function shapesFrom(candles: Cn[]) {
  const n = candles.length; if (n < 80) return [];
  const at = (i: number) => candles[Math.max(0, Math.min(n - 1, i))];
  const hi = (i: number) => ({ timestamp: at(i).timestamp, price: at(i).high }); const lo = (i: number) => ({ timestamp: at(i).timestamp, price: at(i).low });
  const neck = Math.min(at(n - 55).low, at(n - 35).low);
  const doubleTop = { kind: 'double_top', dir: 'bearish', variant: null, finished: false, touches: 3, path: [hi(n - 70), lo(n - 55), hi(n - 40), lo(n - 35)],
    lines: [{ role: 'neckline', a: { timestamp: at(n - 70).timestamp, price: neck }, b: { timestamp: at(n - 20).timestamp, price: neck } }],
    levels: [{ dir: 'short', entry: neck, stop: Math.max(at(n - 70).high, at(n - 40).high), target: neck - (Math.max(at(n - 70).high, at(n - 40).high) - neck), breakTimestamp: null }] };
  const top = Math.max(...candles.slice(n - 30, n - 5).map((c) => c.high)); const bottom = Math.min(...candles.slice(n - 30, n - 5).map((c) => c.low));
  const rectangle = { kind: 'rectangle', dir: 'bullish', variant: null, finished: false, touches: 5, path: [lo(n - 28), hi(n - 22), lo(n - 16), hi(n - 10), lo(n - 6)],
    lines: [{ role: 'upper', a: { timestamp: at(n - 30).timestamp, price: top }, b: { timestamp: at(n - 5).timestamp, price: top } }, { role: 'lower', a: { timestamp: at(n - 30).timestamp, price: bottom }, b: { timestamp: at(n - 5).timestamp, price: bottom } }],
    levels: [] };
  return [doubleTop, rectangle];
}

/** fulfils a POST /api/draw-structure with the new answer built from the candles in the request */
export async function fulfillDrawAnswer(route: Route, opts: { empty?: boolean; tooFew?: boolean } = {}) {
  let body: { coin?: string; tf?: string; candles?: Cn[] } = {};
  try { body = JSON.parse(route.request().postData() ?? '{}'); } catch { /* no body */ }
  const shapes = opts.empty || opts.tooFew ? [] : shapesFrom(body.candles ?? []);
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ shapes, tooFew: opts.tooFew === true, coin: body.coin ?? 'btc', tf: body.tf ?? '4h' }) });
}
