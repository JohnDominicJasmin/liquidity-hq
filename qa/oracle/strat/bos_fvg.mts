/* bos_fvg, from lib/strategies/bosFvg.ts header (swings are liquiditySweepMss's: a candle whose high (low) is STRICTLY beyond the 3 candles each side, confirmed only once those 3 later candles have closed, at most 80 candles back). BUY: a candle b CLOSES above the latest confirmed swing high before it, the first close above it since that swing formed (a bullish break of structure). The leg from the latest confirmed swing low to b holds a bullish 3-candle gap (candle i-2's high below candle i's low; gap = [i-2 high, i low]; i is at least 2 candles after the swing low). STRICT: a gap that ANY candle traded into between its formation and the break (the break candle included; low at or below its top) is mitigated and skipped. The signal is the FIRST candle after the break whose low is at or below the gap's top, with the gap still unfilled (no close below its bottom since it formed) and closing above the gap's bottom, and it must be the last closed candle; no return within 20 candles of the break: wait. SELL: the mirror (a close below the latest swing low, a bearish gap in the leg from the latest swing high, first return up into it, no close above its top, closing below its top). Breaks are tried newest first, then long before short, then the gap nearest the break. Entry = close; stop = the gap's far edge (bottom of a bullish, top of a bearish gap). Target: the nearer of the 20-candle swing before the gap and the first chart level at least one risk away, kept only when at least one risk distance away; otherwise the first chart level at least one risk away; none = no target. Needs 30 candles. Compared: the candle, the side, entry, stop, target, R:R, the broken swing level. */
import { type Oracle, rrOf, firstLevel } from './types.mts';
export const compare = ['entry', 'stop', 'target', 'rr', 'bos'];
export const oracle: Oracle = (_h, win, env) => {
  const c = win; const n = c.length; if (n < 30) return { verdict: 'wait' }; const k = n - 1;
  const isHi = (j: number) => { for (let q = 1; q <= 3; q++) if (!(c[j].high > c[j - q].high && c[j].high > c[j + q].high)) return false; return true; };
  const isLo = (j: number) => { for (let q = 1; q <= 3; q++) if (!(c[j].low < c[j - q].low && c[j].low < c[j + q].low)) return false; return true; };
  const last = (i: number, hi: boolean) => { for (let j = i - 4; j >= Math.max(3, i - 80); j--) if (hi ? isHi(j) : isLo(j)) return j; return -1; };
  for (let b = k - 1; b >= Math.max(7, k - 20); b--) {
    for (const long of [true, false]) {
      const s = last(b, long), legStart = last(b, !long); if (s < 0 || legStart < 0) continue;
      const level = long ? c[s].high : c[s].low; const through = (x: { close: number }) => (long ? x.close > level : x.close < level);
      if (!through(c[b]) || c.slice(s + 1, b).some(through)) continue;
      for (let i = b; i >= legStart + 2; i--) {
        const ok = long ? c[i - 2].high < c[i].low : c[i - 2].low > c[i].high; if (!ok) continue;
        const top = long ? c[i].low : c[i - 2].low, bot = long ? c[i - 2].high : c[i].high;
        if (c.slice(i + 1, b + 1).some((x) => (long ? x.low <= top : x.high >= bot))) continue;   // mitigated
        if (c.slice(i + 1, k + 1).some((x) => (long ? x.close < bot : x.close > top))) continue;  // filled
        let first = -1; for (let j = b + 1; j <= k; j++) if (long ? c[j].low <= top : c[j].high >= bot) { first = j; break; }
        if (first !== k) continue;
        const entry = c[k].close; if (long ? !(entry > bot) : !(entry < top)) continue;
        const stop = long ? bot : top; const risk = Math.abs(entry - stop);
        const pre = c.slice(Math.max(0, i - 22), i - 2); const sr = firstLevel(env.levelsOf(c, entry), entry, long, risk);
        const cands = long ? [Math.max(...pre.map((x) => x.high)), sr].filter((v): v is number => v != null && v > entry) : [Math.min(...pre.map((x) => x.low)), sr].filter((v): v is number => v != null && v < entry);
        const gt = cands.length ? (long ? Math.min(...cands) : Math.max(...cands)) : null;
        const target = gt != null && Math.abs(gt - entry) >= risk ? gt : sr;
        return { verdict: long ? 'buy' : 'sell', ts: c[k].time, entry, stop, target, rr: rrOf(entry, stop, target), bos: level };
      }
    }
  }
  return { verdict: 'wait' };
};
