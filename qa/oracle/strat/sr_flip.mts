/* sr_flip, from lib/strategies/srFlip.ts header. LEVELS WATCHED: the chart's own support / resistance levels (lib/srLevels.ts, taken as facts, those made by at least 2 swing points) as they stood just before each candle in the last 120 that closed through one; levels within 0.3% of each other are one level; the 6 nearest to the last close are kept. BREAK: a close at least 0.1 x ATR(14) beyond the level, the close before it not already that far beyond. BUY: after the LATEST break of L being upward, the FIRST candle at least 4 candles after the break candle that touches L (low <= L) is the last closed candle and closes above L; SELL the mirror (high >= L, close below L, latest break downward). One flip per level and direction. Of several levels the one with the latest break wins. Entry = close; stop = min(L, low) / max(L, high); target = the first chart level beyond the entry in the direction at least one risk away, from the chart's levels as they stood just before the retest candle (L itself excluded), else none. Needs 40 candles. */
import { type Oracle, rrOf, firstLevel } from './types.mts';
import { computeSRLevels } from '../../../lib/srLevels.ts';
export const oracle: Oracle = (_h, win, env) => {
  const n = win.length; if (n < 40) return { verdict: 'wait' };
  const k = n - 1; const atrAt = (i: number): number => { const from = Math.max(1, i - 13); const tr: number[] = []; for (let q = from; q <= i; q++) tr.push(Math.max(win[q].high - win[q].low, Math.abs(win[q].high - win[q - 1].close), Math.abs(win[q].low - win[q - 1].close))); return tr.length ? tr.reduce((a, v) => a + v, 0) / tr.length : win[i].high - win[i].low; };
  const atb: number[] = [];
  for (let i = Math.max(1, k - 120); i < k; i++) { const c = win[i].close, p = win[i - 1].close; for (const lv of computeSRLevels(win.slice(0, i).map((x) => ({ high: x.high, low: x.low, close: x.close })), p) as Array<{ price: number; touches: number }>) if (lv.touches >= 2 && ((c > lv.price && p <= lv.price) || (c < lv.price && p >= lv.price))) atb.push(lv.price); }
  const merged: number[] = []; for (const L of [...atb].sort((a, b) => a - b)) { const last = merged[merged.length - 1]; if (last != null && Math.abs(L - last) / last < 0.003) continue; merged.push(L); }
  const watched = merged.sort((a, b) => Math.abs(a - win[k].close) - Math.abs(b - win[k].close)).slice(0, 6);
  const from = Math.max(1, k - 120); const atr = win.map((_, i) => (i === 0 ? 0 : atrAt(i)));
  let best: { broke: number; long: boolean; L: number } | null = null;
  for (const L of watched) {
    let up = -1, down = -1;
    for (let i = from; i <= k; i++) { const m = 0.1 * atr[i], mp = 0.1 * atr[i - 1]; if (win[i].close >= L + m && !(win[i - 1].close >= L + mp)) up = i; if (win[i].close <= L - m && !(win[i - 1].close <= L - mp)) down = i; }
    if (up >= 0 && up > down && up < k) { let first = -1; for (let i = up + 4; i <= k; i++) if (win[i].low <= L) { first = i; break; } if (first === k && win[k].close > L && (!best || up > best.broke)) best = { broke: up, long: true, L }; }
    if (down >= 0 && down > up && down < k) { let first = -1; for (let i = down + 4; i <= k; i++) if (win[i].high >= L) { first = i; break; } if (first === k && win[k].close < L && (!best || down > best.broke)) best = { broke: down, long: false, L }; }
  }
  if (!best) return { verdict: 'wait' };
  const x = win[k], entry = x.close, stop = best.long ? Math.min(best.L, x.low) : Math.max(best.L, x.high);
  const tl = env.levelsOf(win.slice(0, n - 1), win[n - 2].close).filter((p) => p !== best!.L); const target = firstLevel(tl, entry, best.long, Math.abs(entry - stop));
  return { verdict: best.long ? 'buy' : 'sell', ts: x.time, entry, stop, target, rr: rrOf(entry, stop, target) };
};
