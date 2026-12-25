/* ema_cross, from lib/strategies/emaCross.ts header: golden / death cross of the EMA 50 and 200 (2/(n+1) smoothing seeded with the first close of the WHOLE history). BUY: on the last candle 50 > 200 and on the candle before it was not; SELL the reverse. Entry = close; stop = lowest low (BUY) / highest high (SELL) of the last 20 candles ending at it, and it must lie on the losing side; target = first level at least one risk away; needs 601 candles. */
import { type Oracle, rrOf, firstLevel } from './types.mts';
const ema = (cl: number[], p: number): number[] => { const k = 2 / (p + 1); const out = [cl[0]]; for (let i = 1; i < cl.length; i++) out.push(cl[i] * k + out[i - 1] * (1 - k)); return out; };
/** how close the two averages are around the candle (long history): a gap this small is a tie that a shorter window can move by one candle */
export const tieInfo = (h: { close: number }[]): string => { const cl = h.map((c) => c.close); const e50 = ema(cl, 50), e200 = ema(cl, 200), k = h.length - 1; const g = (i: number) => Math.abs(e50[i] - e200[i]) / e200[i]; return `closest 50/200 gap near the cross ${(Math.min(g(k), g(k - 1)) * 100).toFixed(4)} percent`; };
export const oracle: Oracle = (h, win, env) => {
  const n = win.length; if (n < 601) return { verdict: 'wait' };
  const cl = h.map((c) => c.close); const e50 = ema(cl, 50), e200 = ema(cl, 200), k = h.length - 1;
  const up = e50[k] > e200[k] && !(e50[k - 1] > e200[k - 1]), dn = e50[k] < e200[k] && !(e50[k - 1] < e200[k - 1]); if (!up && !dn) return { verdict: 'wait' };
  const entry = h[k].close; const w20 = h.slice(k - 19, k + 1); const stop = up ? Math.min(...w20.map((c) => c.low)) : Math.max(...w20.map((c) => c.high));
  if (up ? !(stop < entry) : !(stop > entry)) return { verdict: 'wait' };
  const target = firstLevel(env.levelsOf(win, entry), entry, up, Math.abs(entry - stop));
  return { verdict: up ? 'buy' : 'sell', ts: h[k].time, entry, stop, target, rr: rrOf(entry, stop, target) };
};
