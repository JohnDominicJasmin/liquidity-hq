/* fvg, from lib/strategies/fairValueGap.ts header. A BULLISH GAP: candle i-2's high is below candle i's low (gap = [i-2 high, i low]); a BEARISH gap the mirror (i-2 low above i high; gap = [i high, i-2 low]). The gap must be at least 0.5 x ATR(14) tall (ATR = mean of the 14 true ranges ending at the gap's third candle i). Looked for in the last 100 candles, the newest gap first. BUY: the FIRST candle after a bullish gap whose low is at or below the gap's top is the LAST closed candle, the gap is unfilled (no close below its bottom since), and it closes above the gap's bottom; SELL the mirror (high at or above the gap's bottom; no close above the top; closes below the top). Entry = close; stop = the gap's far edge (bottom of a bullish, top of a bearish gap); the risk (entry to stop) must be at least 0.5 x ATR(14) at the return candle. Target = the nearer, in the trade's direction and beyond the entry, of (a) the highest high / lowest low of the 20 candles before the gap (the 20 candles ending just before the gap's first candle... measured as the 21 candles i-22..i-2 as the file does is NOT assumed: here 20 candles i-22..i-3) and (b) the first chart level at least one risk away; none = no target. Needs 30 candles. */
import { type Oracle, rrOf, firstLevel } from './types.mts';
export const oracle: Oracle = (_h, win, env) => {
  const n = win.length; if (n < 30) return { verdict: 'wait' }; const k = n - 1;
  const atrAt = (i: number): number => { const tr: number[] = []; for (let q = Math.max(1, i - 13); q <= i; q++) tr.push(Math.max(win[q].high - win[q].low, Math.abs(win[q].high - win[q - 1].close), Math.abs(win[q].low - win[q - 1].close))); return tr.reduce((a, v) => a + v, 0) / tr.length; };
  for (let i = k - 1; i >= Math.max(2, k - 100); i--) {
    const bull = win[i - 2].high < win[i].low, bear = win[i - 2].low > win[i].high; if (!bull && !bear) continue;
    const top = bull ? win[i].low : win[i - 2].low, bot = bull ? win[i - 2].high : win[i].high;
    if (top - bot < 0.5 * atrAt(i)) continue;
    let first = -1, filled = false;
    for (let j = i + 1; j <= k; j++) { if (bull ? win[j].close < bot : win[j].close > top) { filled = true; break; } if (first < 0 && (bull ? win[j].low <= top : win[j].high >= bot)) first = j; }
    if (filled || first !== k) continue;
    const x = win[k], entry = x.close; const stop = bull ? bot : top; if (Math.abs(entry - stop) < 0.5 * atrAt(k)) continue;
    if (bull ? !(x.close > bot) : !(x.close < top)) continue;
    const pre = win.slice(Math.max(0, i - 22), i - 2); const risk = Math.abs(entry - stop);
    const sr = firstLevel(env.levelsOf(win, entry), entry, bull, risk);
    const cands = bull ? [Math.max(...pre.map((c) => c.high)), sr].filter((v): v is number => v != null && v > entry) : [Math.min(...pre.map((c) => c.low)), sr].filter((v): v is number => v != null && v < entry);
    const target = cands.length ? (bull ? Math.min(...cands) : Math.max(...cands)) : null;
    return { verdict: bull ? 'buy' : 'sell', ts: x.time, entry, stop, target, rr: rrOf(entry, stop, target) };
  }
  return { verdict: 'wait' };
};
