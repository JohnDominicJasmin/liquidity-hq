/* liq_sweep_mss, from lib/strategies/liquiditySweepMss.ts header and its 2026-12-25 note. A SWING HIGH (LOW) is a candle whose high (low) is STRICTLY beyond the 3 candles on each side; it counts only once those 3 later candles have closed, and may stand at most 80 candles back. A SWEEP is a candle that pokes beyond the most recent confirmed swing and CLOSES back inside it. A STRUCTURE SHIFT is the first later candle that CLOSES through the most recent opposite swing that stood BEFORE the sweep. SELL: swing high swept (high above it, close back below), then a close below the latest swing low that stood before the sweep. BUY: the mirror. The sweep candle is one of the last 12 candles before the last; the signal is the shift candle and is current only while it is one of the last 2 closed candles. A call ENDS (wait) when a later closed candle closes back through the invalidation level: the highest high (SELL) / lowest low (BUY) from the sweep candle to the shift candle. Of several, the NEWEST shift candle wins; at the same shift candle the newer sweep, SELL before BUY (the file's own tie order). Needs 30 candles. No call box. Compared: the candle, the side, the swept level, the structure level, the invalidation level. */
import type { Oracle } from './types.mts';
export const compare = ['swept', 'mss', 'inv'];
export const oracle: Oracle = (_h, win) => {
  const c = win; const n = c.length; if (n < 30) return { verdict: 'wait' };
  const isHi = (j: number) => { for (let q = 1; q <= 3; q++) if (!(c[j].high > c[j - q].high && c[j].high > c[j + q].high)) return false; return true; };
  const isLo = (j: number) => { for (let q = 1; q <= 3; q++) if (!(c[j].low < c[j - q].low && c[j].low < c[j + q].low)) return false; return true; };
  const last = (i: number, hi: boolean) => { for (let j = i - 4; j >= Math.max(3, i - 80); j--) if (hi ? isHi(j) : isLo(j)) return j; return -1; };
  let best: { k: number; verdict: 'buy' | 'sell'; swept: number; mss: number; inv: number } | null = null;
  for (let i = n - 2; i >= Math.max(7, n - 13); i--) {
    const sIdx = last(i, true), lIdx = last(i, false); if (sIdx < 0 || lIdx < 0) continue; const S = c[sIdx].high, L = c[lIdx].low;
    if (c[i].high > S && c[i].close < S) for (let k = i + 1; k < n; k++) if (c[k].close < L) { if (k >= n - 2 && (!best || k > best.k)) { const inv = Math.max(...c.slice(i, k + 1).map((b) => b.high)); if (!c.slice(k + 1).some((b) => b.close > inv)) best = { k, verdict: 'sell', swept: S, mss: L, inv }; } break; }
    if (c[i].low < L && c[i].close > L) for (let k = i + 1; k < n; k++) if (c[k].close > S) { if (k >= n - 2 && (!best || k > best.k)) { const inv = Math.min(...c.slice(i, k + 1).map((b) => b.low)); if (!c.slice(k + 1).some((b) => b.close < inv)) best = { k, verdict: 'buy', swept: L, mss: S, inv }; } break; }
  }
  return best ? { verdict: best.verdict, ts: c[best.k].time, swept: best.swept, mss: best.mss, inv: best.inv } : { verdict: 'wait' };
};
