/* rsi_divergence, from lib/strategies/rsiDivergence.ts header and the detector it names (lib/divergence.ts comments) and the RSI of lib/rsi.ts comments. RSI = Wilder RSI(14) computed from the WHOLE history: first average gain / loss = the plain mean of the first 14 changes, then avg = (avg x 13 + current) / 14, RSI = 100 - 100 / (1 + gain / loss); no loss at all reads 100, no move at all has no RSI. SWINGS (on the app's window): a candle whose high (low) is at least as high (low) as the 3 candles on each side, with a finite RSI. Each swing is compared with the PREVIOUS swing of the same type: BEARISH = price higher high and RSI lower high; BULLISH = price lower low and RSI higher low; one event per pair at the later swing. TRIGGER: a later candle that CLOSES back through the swing candle's far side (above its high after a bullish event, below its low after a bearish one). The divergence stays valid only while price has not made a new extreme beyond the swing since (bullish: no later low below the swing low; bearish: no later high above the swing high), only while the swing is at most 20 candles old (index >= n - 21). SIGNAL candle = the later of the trigger candle and the swing + 3 candles; it must exist and be one of the last 2 closed candles. The NEWEST event that qualifies wins. Needs 60 candles. No call box. Compared: the signal candle, the side, the swing price, the trigger price, the invalidation level. */
import type { Oracle } from './types.mts';
export const compare = ['swing', 'trigger', 'inv'];
const wilder = (cl: number[]): number[] => { const n = cl.length; const out: number[] = new Array(n).fill(NaN); if (n <= 14) return out; const g: number[] = [], l: number[] = []; for (let i = 1; i < n; i++) { const d = cl[i] - cl[i - 1]; g.push(d > 0 ? d : 0); l.push(d < 0 ? -d : 0); } let ag = g.slice(0, 14).reduce((s, v) => s + v, 0) / 14, al = l.slice(0, 14).reduce((s, v) => s + v, 0) / 14; const f = (a: number, b: number) => (b === 0 ? (a === 0 ? NaN : 100) : 100 - 100 / (1 + a / b)); out[14] = f(ag, al); for (let i = 14; i < g.length; i++) { ag = (ag * 13 + g[i]) / 14; al = (al * 13 + l[i]) / 14; out[i + 1] = f(ag, al); } return out; };
export const oracle: Oracle = (h, win) => {
  const c = win; const n = c.length; if (n < 60) return { verdict: 'wait' };
  const rsiAll = wilder(h.map((x) => x.close)); const off = h.length - n; const rsi = (i: number) => rsiAll[off + i];
  const highs: Array<{ i: number; p: number; r: number }> = [], lows: Array<{ i: number; p: number; r: number }> = [];
  for (let i = 3; i < n - 3; i++) { if (!Number.isFinite(rsi(i))) continue; let hi = true, lo = true; for (let q = 1; q <= 3; q++) { if (c[i - q].high > c[i].high || c[i + q].high > c[i].high) hi = false; if (c[i - q].low < c[i].low || c[i + q].low < c[i].low) lo = false; } if (hi) highs.push({ i, p: c[i].high, r: rsi(i) }); if (lo) lows.push({ i, p: c[i].low, r: rsi(i) }); }
  const ev: Array<{ index: number; bull: boolean }> = [];
  for (let q = 1; q < highs.length; q++) if (highs[q].p > highs[q - 1].p && highs[q].r < highs[q - 1].r) ev.push({ index: highs[q].i, bull: false });
  for (let q = 1; q < lows.length; q++) if (lows[q].p < lows[q - 1].p && lows[q].r > lows[q - 1].r) ev.push({ index: lows[q].i, bull: true });
  ev.sort((a, b) => a.index - b.index);
  for (let e = ev.length - 1; e >= 0; e--) {
    const x = ev[e]; if (x.index < n - 1 - 20) break; const sw = c[x.index]; let invalid = false, trigger = -1;
    for (let k = x.index + 1; k < n; k++) { if (x.bull ? c[k].low < sw.low : c[k].high > sw.high) { invalid = true; break; } if (trigger < 0 && (x.bull ? c[k].close > sw.high : c[k].close < sw.low)) trigger = k; }
    if (invalid || trigger < 0) continue;
    const signalAt = Math.max(trigger, x.index + 3); if (signalAt >= n || signalAt < n - 2) continue;
    return { verdict: x.bull ? 'buy' : 'sell', ts: c[signalAt].time, swing: x.bull ? sw.low : sw.high, trigger: x.bull ? sw.high : sw.low, inv: x.bull ? sw.low : sw.high };
  }
  return { verdict: 'wait' };
};
