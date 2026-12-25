/* supply_demand, from lib/strategies/supplyDemand.ts header. An IMPULSE is a candle whose body (|close - open|) is at least 1.5 x the average true range of the 14 candles before it and which closes beyond the whole range of the candle just before it (the BASE): up = close above the base high, down = close below the base low. A bullish impulse leaves a DEMAND zone = the base candle's range, a bearish one a SUPPLY zone. A zone is alive until a candle closes through its far side (demand: below its low; supply: above its high). It is used ONCE: the first candle after the impulse that trades back into the zone (demand: low at or below the zone top; supply: high at or above the zone bottom) is the retest. BUY: that retest candle CLOSES above the zone's top; SELL the mirror (closes below the zone's bottom). Impulses are looked for in the last 80 candles; the retest must be one of the last 2 closed candles; the NEWEST retest wins. A call ENDS (wait) when a later closed candle closes through the zone's far side. BTC CHECK (every coin but BTC): a buy needs BTC (same timeframe, the candles the app reads) to close above its own EMA50, a sell below it; against or without BTC candles (fewer than 55): wait. Needs 60 candles. No call box. Compared: the candle, the side, the zone top and bottom and the invalidation level. */
import type { Oracle } from './types.mts';
export const compare = ['zoneHi', 'zoneLo', 'inv'];
const ema = (cl: number[], p: number): number[] => { const k = 2 / (p + 1); const out = [cl[0]]; for (let i = 1; i < cl.length; i++) out.push(cl[i] * k + out[i - 1] * (1 - k)); return out; };
export const oracle: Oracle = (_h, win, env) => {
  const c = win; const n = c.length; if (n < 60) return { verdict: 'wait' };
  const tr = (i: number) => Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close));
  let best: { k: number; up: boolean; zHi: number; zLo: number } | null = null;
  for (let j = n - 3; j >= Math.max(15, n - 80); j--) {
    let s = 0; for (let q = j - 14; q < j; q++) s += tr(q); const atr = s / 14; const x = c[j], base = c[j - 1];
    if (!(atr > 0) || Math.abs(x.close - x.open) < 1.5 * atr) continue;
    const up = x.close > x.open; if (up ? !(x.close > base.high) : !(x.close < base.low)) continue;
    const zHi = base.high, zLo = base.low;
    for (let k = j + 1; k < n; k++) {
      if (up ? c[k].close < zLo : c[k].close > zHi) break;
      if (!(up ? c[k].low <= zHi : c[k].high >= zLo)) continue;
      const rejected = up ? c[k].close > zHi : c[k].close < zLo; const ended = c.slice(k + 1).some((y) => (up ? y.close < zLo : y.close > zHi));
      if (rejected && !ended && k >= n - 2 && (!best || k > best.k)) best = { k, up, zHi, zLo };
      break;
    }
  }
  if (!best) return { verdict: 'wait' };
  if (env.coin !== 'btc') { const b = (env.btc ?? []).slice(-300); if (b.length < 55) return { verdict: 'wait' }; const cl = b.map((q) => q.close); const e = ema(cl, 50)[cl.length - 1]; const side = cl[cl.length - 1] > e ? 1 : cl[cl.length - 1] < e ? -1 : 0; if (side !== (best.up ? 1 : -1)) return { verdict: 'wait' }; }
  return { verdict: best.up ? 'buy' : 'sell', ts: c[best.k].time, zoneHi: best.zHi, zoneLo: best.zLo, inv: best.up ? best.zLo : best.zHi };
};
