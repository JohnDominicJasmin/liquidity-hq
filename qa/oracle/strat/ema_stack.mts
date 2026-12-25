/* ema_stack, from lib/strategies/emaStack.ts header: EMA 20 / 50 / 100 / 200, each SMA-seeded (the plain average of its first `period` closes of the WHOLE history, then 2/(n+1)). Bullish stack 20 > 50 > 100 > 200, bearish the reverse. The signal is the FORMATION: the first candle of the current unbroken run where the stack is in order AND the close is on the trend side of the 20 (above for bullish, below for bearish), only if the stack had been out of that order for at least 10 candles right before it. It stays current for 3 candles after the formation candle (formation within the last 3 candles) while the stack still holds. Needs 601 candles. No call box (no entry or stop). */
import type { Oracle } from './types.mts';
const smaEma = (cl: number[], p: number): number[] => { const out: number[] = new Array(cl.length).fill(NaN); if (cl.length < p) return out; let s = 0; for (let i = 0; i < p; i++) s += cl[i]; let e = s / p; out[p - 1] = e; const k = 2 / (p + 1); for (let i = p; i < cl.length; i++) { e = cl[i] * k + e * (1 - k); out[i] = e; } return out; };
const cache = new WeakMap<object, number[][]>();
export const compare: string[] = [];
/** the smallest gap between two neighbouring averages over the last 5 candles (long history), in percent of the price: a gap this small is a tie that a shorter window can move by a candle */
export const tieInfo = (h: { close: number }[]): string => { const cl = h.map((c) => c.close); const a = smaEma(cl, 20), b = smaEma(cl, 50), c = smaEma(cl, 100), d = smaEma(cl, 200); const n = h.length; let m = Infinity; for (let i = n - 5; i < n; i++) for (const [x, y] of [[a, b], [b, c], [c, d]] as const) m = Math.min(m, Math.abs(x[i] - y[i]) / y[i]); return `closest neighbouring EMA gap over the last 5 candles ${(m * 100).toFixed(4)} percent`; };
export const oracle: Oracle = (h, win) => {
  if (win.length < 601) return { verdict: 'wait' };
  /* the EMAs are computed once per history array prefix: h is always a prefix of the same recording, so compute on the fly for the prefix */
  const cl = h.map((c) => c.close); const a = smaEma(cl, 20), b = smaEma(cl, 50), c = smaEma(cl, 100), d = smaEma(cl, 200); void cache;
  const n = h.length; const side = (i: number): 1 | -1 | 0 => (a[i] > b[i] && b[i] > c[i] && c[i] > d[i] ? 1 : a[i] < b[i] && b[i] < c[i] && c[i] < d[i] ? -1 : 0);
  const s = side(n - 1); if (s === 0) return { verdict: 'wait' };
  const holds = (i: number) => side(i) === s && (s === 1 ? cl[i] > a[i] : cl[i] < a[i]); if (!holds(n - 1)) return { verdict: 'wait' };
  let first = n - 1; while (first > 0 && holds(first - 1)) first--;
  let gap = 0; for (let q = first - 1; q >= 0 && side(q) !== s; q--) gap++;
  if (gap < 10 || first < n - 3) return { verdict: 'wait' };
  return { verdict: s === 1 ? 'buy' : 'sell', ts: h[first].time };
};
